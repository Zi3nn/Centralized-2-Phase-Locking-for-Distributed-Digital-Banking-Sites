from __future__ import annotations

from pathlib import Path
import csv
import json
import random
import sqlite3
import threading
import time
from typing import Callable, Optional


PROJECT_ROOT = Path(__file__).resolve().parents[1]
DATA_DIR = PROJECT_ROOT / "data"
ACCOUNTS_FILE = DATA_DIR / "accounts.csv"
SITES_DIR = DATA_DIR / "sites"
SITE_STATUS_FILE = DATA_DIR / "site_status.json"
ALL_BRANCH_IDS = [f"B{i:02d}" for i in range(1, 11)]


class SiteUnavailableError(Exception):
    """Raised when a transaction tries to access a branch site that is down."""


class DistributedBankDatabase:
    """Routes account operations to branch-specific SQLite database files."""

    def __init__(
        self,
        accounts_csv: Path = ACCOUNTS_FILE,
        sites_dir: Path = SITES_DIR,
        logger: Optional[Callable[[str], None]] = None,
        local_latency: tuple[float, float] = (0.001, 0.004),    # 1-4ms cho truy cập local
        remote_latency: tuple[float, float] = (0.006, 0.015),       # 6-15ms cho truy cập remote
    ):
        self.accounts_csv = accounts_csv
        self.sites_dir = sites_dir
        self.logger = logger
        self.local_latency = local_latency
        self.remote_latency = remote_latency
        self.account_to_branch = self._load_metadata()
        # ↑ Dict: {"A0001": "B03", "A0002": "B07", ...}
        # Đọc từ CSV để biết account nào ở branch nào
        self.site_status = self._load_site_status()
        # ↑ Trạng thái UP/DOWN của mỗi site
        self._site_locks = {branch_id: threading.RLock() for branch_id in self.site_status}
        # ↑ Mỗi site có 1 RLock riêng → nhiều site có thể truy cập đồng thời
        #   Nhưng CÙNG 1 site chỉ 1 thread truy cập SQLite tại 1 thời điểm

    def _load_metadata(self) -> dict[str, str]:
        if not self.accounts_csv.exists():
            raise FileNotFoundError(f"Cannot find {self.accounts_csv}")

        metadata: dict[str, str] = {}
        with self.accounts_csv.open("r", newline="", encoding="utf-8") as file:
            reader = csv.DictReader(file)
            for row in reader:
                metadata[row["AccountID"]] = row["BranchID"]
        return metadata

    def account_ids(self) -> list[str]:
        return sorted(self.account_to_branch)

    def branch_ids(self) -> list[str]:
        return sorted(self.site_status)

    def get_account_site(self, account_id: str) -> str:
        try:
            return self.account_to_branch[account_id]
        except KeyError as exc:
            raise KeyError(f"Unknown account_id: {account_id}") from exc

    def read_balance(self, account_id: str, transaction_id: str = "SYS", origin_branch: str = "") -> int:
        branch_id = self.get_account_site(account_id)       # Tra cứu account ở site nào
        self._access_delay(branch_id, origin_branch)        # Mô phỏng latency
        self._ensure_site_up(branch_id)     # Kiểm tra site có hoạt động
        self._log(f"{transaction_id} ACCESS SITE {branch_id} account={account_id} operation=READ")

        # Truy cập đúng SQLite file của branch
        with self._site_locks[branch_id], self._connect(branch_id) as connection:
            row = connection.execute(
                "SELECT balance FROM accounts WHERE account_id = ?",
                (account_id,),
            ).fetchone()
        if row is None:
            raise KeyError(f"Account {account_id} not found in site {branch_id}")
        return int(row[0])

    def update_balance(
        self,
        account_id: str,
        delta: int,
        transaction_id: str = "SYS",
        origin_branch: str = "",
    ) -> None:
        branch_id = self.get_account_site(account_id)
        self._access_delay(branch_id, origin_branch)
        self._ensure_site_up(branch_id)
        sign = "+" if delta >= 0 else ""
        self._log(f"{transaction_id} UPDATE SITE {branch_id} account={account_id} delta={sign}{delta}")

        with self._site_locks[branch_id], self._connect(branch_id) as connection:
            current = connection.execute(
                "SELECT balance FROM accounts WHERE account_id = ?",
                (account_id,),
            ).fetchone()
            if current is None:
                raise KeyError(f"Account {account_id} not found in site {branch_id}")
            new_balance = int(current[0]) + delta
            if new_balance < 0:
                raise ValueError("Insufficient balance")
            connection.execute(
                "UPDATE accounts SET balance = ? WHERE account_id = ?",
                (new_balance, account_id),
            )
            connection.commit()

    def transfer(
        self,
        from_account: str,
        to_account: str,
        amount: int,
        transaction_id: str = "SYS",
        origin_branch: str = "",
    ) -> None:
        from_site = self.get_account_site(from_account)
        to_site = self.get_account_site(to_account)
        self._ensure_site_up(from_site)
        self._ensure_site_up(to_site)
        if self.read_balance(from_account, transaction_id, origin_branch) < amount:
            raise ValueError("Insufficient balance")
        self.update_balance(from_account, -amount, transaction_id, origin_branch)
        self.update_balance(to_account, amount, transaction_id, origin_branch)

    def total_balance(self) -> int:
        total = 0
        for branch_id in self.branch_ids():
            self._ensure_site_up(branch_id)
            with self._site_locks[branch_id], self._connect(branch_id) as connection:
                total += int(connection.execute("SELECT COALESCE(SUM(balance), 0) FROM accounts").fetchone()[0])
        return total

    def _load_site_status(self) -> dict[str, bool]:
        status = {branch_id: True for branch_id in ALL_BRANCH_IDS}
        for branch_id in set(self.account_to_branch.values()):
            status.setdefault(branch_id, True)

        if SITE_STATUS_FILE.exists():
            try:
                stored = json.loads(SITE_STATUS_FILE.read_text(encoding="utf-8"))
                for branch_id, is_up in stored.items():
                    if branch_id in status:
                        status[branch_id] = bool(is_up)
            except (json.JSONDecodeError, OSError):
                pass
        return status

    def _persist_site_status(self) -> None:
        SITE_STATUS_FILE.parent.mkdir(parents=True, exist_ok=True)
        payload = {branch_id: self.site_status.get(branch_id, True) for branch_id in ALL_BRANCH_IDS}
        SITE_STATUS_FILE.write_text(json.dumps(payload, indent=2) + "\n", encoding="utf-8")

    def set_site_status(self, branch_id: str, is_up: bool) -> None:
        if branch_id not in self.site_status:
            raise KeyError(f"Unknown branch_id: {branch_id}")
        self.site_status[branch_id] = is_up
        self._persist_site_status()
        state = "UP" if is_up else "DOWN"
        self._log(f"SITE_{state} {branch_id}")

    def is_site_up(self, branch_id: str) -> bool:
        return self.site_status.get(branch_id, False)

    def _db_path(self, branch_id: str) -> Path:
        path = self.sites_dir / f"{branch_id}.db"
        if not path.exists():
            raise FileNotFoundError(f"Missing SQLite site database: {path}")
        return path

    def _connect(self, branch_id: str) -> sqlite3.Connection:
        connection = sqlite3.connect(self._db_path(branch_id))      # B01.db, B02.db, ...
        connection.execute("PRAGMA journal_mode=OFF")
        return connection

    def _ensure_site_up(self, branch_id: str) -> None:
        if not self.is_site_up(branch_id):
            raise SiteUnavailableError(f"SITE_DOWN {branch_id}")
            # ↑ Transaction sẽ catch exception này → ABORT → release all locks

    def _access_delay(self, site_branch: str, origin_branch: str) -> None:
        latency = self.local_latency if origin_branch == site_branch else self.remote_latency
        time.sleep(random.uniform(*latency))

    def _log(self, message: str) -> None:
        if self.logger:
            self.logger(message)


SiteDatabaseManager = DistributedBankDatabase
