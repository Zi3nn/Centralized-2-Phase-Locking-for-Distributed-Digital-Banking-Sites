from __future__ import annotations

from dataclasses import dataclass
import random
import time
from typing import Any, Callable, Optional, Protocol

from lock_manager import LockTimeoutError, READ, WRITE
from site_database import DistributedBankDatabase, SiteUnavailableError


@dataclass
class TransactionResult:
    transaction_id: str
    operation_type: str
    origin_branch: str
    success: bool
    wait_time: float
    run_time: float
    cross_site: bool
    error: str = ""

class LockManagerInterface(Protocol):
    def acquire(self, transaction_id: str, account_id: str, lock_type: str, timeout: float = 10.0) -> float:
        ...

    def release_all(self, transaction_id: str, held_locks: list[tuple[str, str]]) -> None:
        ...


class BankingTransaction:
    """Strict 2PL banking transaction over multiple SQLite branch sites."""

    def __init__(
        self,
        transaction_id: str,
        origin_branch: str,
        operation: dict[str, Any],
        database: DistributedBankDatabase,
        lock_manager: LockManagerInterface,
        logger: Optional[Callable[[str], None]] = None,
        lock_timeout: float = 10.0,
        min_work_delay: float = 0.005,
        max_work_delay: float = 0.02,
    ):
        self.transaction_id = transaction_id
        self.origin_branch = origin_branch
        self.operation = operation
        self.database = database
        self.lock_manager = lock_manager
        self.logger = logger
        self.lock_timeout = lock_timeout
        self.min_work_delay = min_work_delay
        self.max_work_delay = max_work_delay

    def run(self) -> TransactionResult:
        start_time = time.perf_counter()
        total_wait_time = 0.0
        held_locks: list[tuple[str, str]] = []      # ← Danh sách lock đang giữ
        operation_type = self.operation["type"]
        cross_site = self._is_cross_site()

        self._log(f"{self.transaction_id} BEGIN FROM_BRANCH {self.origin_branch} {self._operation_text()}")

        try:
            # ═══════════════════════════════════════════════════
            # PHA 1: GROWING PHASE - Xin tất cả lock cần thiết
            # ═══════════════════════════════════════════════════
            for account_id, lock_type in self._lock_plan():
                #  ↑ _lock_plan() trả về danh sách (account, lock_type)
                #    ĐÃ SẮP XẾP theo account_id → ngăn deadlock
                site = self.database.get_account_site(account_id)
                self._log(f"{self.transaction_id} FROM_BRANCH {self.origin_branch} REQUEST {lock_type} {account_id} SITE {site}")
                wait_time = self.lock_manager.acquire(
                    self.transaction_id,
                    account_id,
                    lock_type,
                    timeout=self.lock_timeout,
                )
                total_wait_time += wait_time
                held_locks.append((account_id, lock_type))
                # ↑ Ghi nhận lock đã lấy → để release sau

            # ═══════════════════════════════════════════════════
            # PHA 2: EXECUTE PHASE - Thực hiện đọc/ghi dữ liệu
            # ═══════════════════════════════════════════════════
            time.sleep(random.uniform(self.min_work_delay, self.max_work_delay))    # Simulate processing time
            self._execute_operation()       # ← Đọc/ghi SQLite sites

            run_time = time.perf_counter() - start_time
            self._log(f"{self.transaction_id} COMMIT wait_total={total_wait_time:.4f}s run_time={run_time:.4f}s")
            # ═══════════════════════════════════════════════════
            # COMMIT - Transaction thành công
            # ═══════════════════════════════════════════════════
            return TransactionResult(self.transaction_id, operation_type, self.origin_branch, True, total_wait_time, run_time, cross_site)

        except (LockTimeoutError, SiteUnavailableError, ValueError, KeyError, FileNotFoundError) as exc:
            # ABORT - Transaction thất bại
            run_time = time.perf_counter() - start_time
            self._log(f"{self.transaction_id} ABORT wait_total={total_wait_time:.4f}s run_time={run_time:.4f}s reason={exc}")
            return TransactionResult(
                self.transaction_id,
                operation_type,
                self.origin_branch,
                False,
                total_wait_time,
                run_time,
                cross_site,
                str(exc),
            )

        finally:
            # ═══════════════════════════════════════════════════
            # PHA 3: SHRINKING PHASE - Release TẤT CẢ lock
            # ═══════════════════════════════════════════════════
            self.lock_manager.release_all(self.transaction_id, held_locks)
            # ↑ STRICT 2PL: chỉ release lock SAU KHI commit/abort
            #   finally block đảm bảo LUÔN release dù thành công hay thất bại

    # Ngăn deadlock
    def _lock_plan(self) -> list[tuple[str, str]]:
        required: dict[str, str] = {}
        if self.operation["type"] == "transfer":
            required[self.operation["from_account"]] = WRITE        # Account nguồn: WRITE
            required[self.operation["to_account"]] = WRITE      # Account đích: WRITE
        elif self.operation["type"] == "update":
            required[self.operation["account_id"]] = WRITE      # Account cần update: WRITE
            check_account = self.operation.get("check_account")
            if check_account and check_account not in required:
                required[check_account] = READ      # Account kiểm tra: READ
        else:
            raise ValueError(f"Unknown operation type: {self.operation['type']}")
        return sorted(required.items(), key=lambda item: item[0])
        #            ^^^^^^
        #  SẮP XẾP THEO account_id → LOCK ORDERING → NGĂN DEADLOCK

    def _execute_operation(self) -> None:
        if self.operation["type"] == "transfer":
            # Transfer: trừ tiền account nguồn, cộng tiền account đích
            self.database.transfer(
                # ↑ Có thể truy cập 2 SITE KHÁC NHAU (cross-site transaction)
                self.operation["from_account"],
                self.operation["to_account"],
                self.operation["amount"],
                self.transaction_id,
                self.origin_branch,
            )
            return

        if self.operation["type"] == "update":
            check_account = self.operation.get("check_account")
            if check_account:
                self.database.read_balance(check_account, self.transaction_id, self.origin_branch)  # Đọc số dư để kiểm tra (nếu có)
            self.database.update_balance(   # Cập nhật balance (WRITE lock)
                self.operation["account_id"],
                self.operation["delta"],
                self.transaction_id,
                self.origin_branch,
            )
            return

        raise ValueError(f"Unknown operation type: {self.operation['type']}")

    def _operation_text(self) -> str:
        if self.operation["type"] == "transfer":
            return (
                f"TRANSFER amount={self.operation['amount']} "
                f"from={self.operation['from_account']} to={self.operation['to_account']}"
            )
        return (
            f"UPDATE account={self.operation['account_id']} "
            f"delta={self.operation['delta']} check_account={self.operation.get('check_account')}"
        )

    def _is_cross_site(self) -> bool:
        sites = {self.database.get_account_site(account_id) for account_id, _ in self._lock_plan()}
        return len(sites) > 1 or any(site != self.origin_branch for site in sites)

    def _log(self, message: str) -> None:
        if self.logger:
            self.logger(message)
