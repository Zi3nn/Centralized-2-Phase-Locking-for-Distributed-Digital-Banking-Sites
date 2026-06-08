from __future__ import annotations

from collections import defaultdict, deque
from dataclasses import dataclass, field
import threading
import time
from typing import Any, Callable, Deque, Optional


READ = "READ"
WRITE = "WRITE"


class LockTimeoutError(Exception):
    """Loi khi transaction cho lock qua lau."""


@dataclass
class LockRequest:
    transaction_id: str     # Ví dụ: "TX-10-001"
    account_id: str     # Ví dụ: "A0001"
    lock_type: str      # "READ" hoặc "WRITE"
    requested_at: float = field(default_factory=time.perf_counter)      # Timestamp khi request được tạo (dùng để tính wait time)


@dataclass
class LockState:
    readers: set[str] = field(default_factory=set)       # Tập các transaction_id đang giữ READ lock
    writer: Optional[str] = None                       # Transaction_id đang giữ WRITE lock (chỉ 1 hoặc None)
    queue: Deque[LockRequest] = field(default_factory=deque)    # Hàng đợi FIFO các request đang chờ


class GlobalLockManager:
    """
    Global Lock Manager trung tam cho Centralized 2-Phase Locking.

    Moi account la mot lock item.
    - READ lock: nhieu transaction duoc doc cung luc neu khong co WRITE lock.
    - WRITE lock: chi mot transaction duoc giu lock.
    - Neu chua cap duoc lock, request se nam trong queue va thread phai cho.
    """

    def __init__(self, logger: Optional[Callable[[str], None]] = None):
        self._states: dict[str, LockState] = defaultdict(LockState)
        #  ↑ Key = account_id, Value = LockState
        #  defaultdict: tự tạo LockState mới khi truy cập account_id chưa có

        self._condition = threading.Condition(threading.RLock())
        #  ↑ Condition Variable kết hợp với RLock
        #  - RLock (Reentrant Lock): cho phép cùng 1 thread acquire nhiều lần
        #  - Condition: cho phép thread CHỜ (wait) và ĐÁNH THỨC (notify) các thread khác
        #  *** Đây là cơ chế đồng bộ giữa nhiều thread ***

        self._logger = logger

    def acquire(self, transaction_id: str, account_id: str, lock_type: str, timeout: float = 10.0) -> float:
        """Xin lock va tra ve tong thoi gian da cho."""
        if lock_type not in (READ, WRITE):
            raise ValueError("lock_type must be READ or WRITE")

        # Bước 1: Tạo LockRequest và đưa vào queue
        request = LockRequest(transaction_id=transaction_id, account_id=account_id, lock_type=lock_type)
        deadline = request.requested_at + timeout   # Thời điểm hết hạn chờ
        waiting_logged = False

        with self._condition:       # Vào critical section (acquire RLock)
            state = self._states[account_id]
            state.queue.append(request)     # ← Đưa request vào CUỐI hàng đợi (FIFO)
            self._log(
                f"{transaction_id} REQUEST {lock_type} {account_id} "
                f"queue_position={len(state.queue)}"
            )

            while True:     # Vòng lặp chờ lock
                # Bước 2: Kiểm tra có cấp được lock không
                if self._can_grant(state, request):
                    state.queue.remove(request)     # Xóa khỏi queue
                    if lock_type == READ:
                        state.readers.add(transaction_id)       # Thêm vào tập readers
                    else:
                        state.writer = transaction_id       # Ghi nhận writer

                    wait_time = time.perf_counter() - request.requested_at
                    self._log(f"{transaction_id} GRANTED {lock_type} {account_id} wait={wait_time:.4f}s")
                    self._condition.notify_all()        # ← ĐÁNH THỨC tất cả thread đang chờ
                    return wait_time        # ← Trả về thời gian đã chờ

                # Bước 3: Kiểm tra timeout
                remaining_time = deadline - time.perf_counter()
                if remaining_time <= 0:
                    if request in state.queue:
                        state.queue.remove(request)     # Xóa request khỏi queue
                    self._log(f"{transaction_id} TIMEOUT {lock_type} {account_id}")
                    self._condition.notify_all()
                    raise LockTimeoutError(     # ← Transaction sẽ ABORT
                        f"{transaction_id} timeout while waiting for {lock_type} lock on {account_id}"
                    )

                if not waiting_logged:
                    position = list(state.queue).index(request) + 1
                    self._log(
                        f"{transaction_id} WAITING {lock_type} {account_id} "
                        f"queue_position={position} reason={self._blocking_reason(state, request)}"
                    )
                    waiting_logged = True

                # Bước 4: Chờ (nhả RLock tạm thời, cho thread khác vào)
                self._condition.wait(timeout=min(0.05, remaining_time))
                #  ↑ wait(0.05) nghĩa là:
                #  1. NHẢ RLock (để thread khác có thể release lock)
                #  2. CHỜ tối đa 0.05 giây hoặc đến khi bị notify
                #  3. KHI tỉnh dậy → acquire lại RLock → quay lại đầu while loop

    def release(self, transaction_id: str, account_id: str) -> None:
        """Release lock ma transaction dang giu tren mot account."""
        with self._condition:
            state = self._states[account_id]

            if transaction_id in state.readers:
                state.readers.remove(transaction_id)        # Xóa khỏi tập readers
                self._log(f"{transaction_id} RELEASE READ {account_id}")

            if state.writer == transaction_id:
                state.writer = None     # Xóa writer
                self._log(f"{transaction_id} RELEASE WRITE {account_id}")

            self._condition.notify_all()
            # ↑ QUAN TRỌNG: Đánh thức TẤT CẢ thread đang chờ

    def release_all(self, transaction_id: str, held_locks: list[tuple[str, str]]) -> None:
        """Release tat ca lock sau khi transaction da hoan tat."""
        for account_id, _lock_type in reversed(held_locks):
            self.release(transaction_id, account_id)

    def get_status(self) -> dict[str, Any]:
        """
        Tra ve trang thai hien tai cua tat ca lock dang hoat dong.

        Returns a dict mapping account_id -> {
            "readers": list of transaction_ids holding READ lock,
            "writer":  transaction_id holding WRITE lock or null,
            "waiters": list of {transaction_id, lock_type} dicts
        }
        Chi tra ve nhung account dang co lock hoat dong (holder hoac waiter).
        """
        with self._condition:
            result: dict[str, Any] = {}
            for account_id, state in self._states.items():
                has_readers = bool(state.readers)
                has_writer = state.writer is not None
                has_waiters = bool(state.queue)
                if not (has_readers or has_writer or has_waiters):
                    continue
                result[account_id] = {
                    "readers": sorted(state.readers),
                    "writer": state.writer,
                    "waiters": [
                        {"transaction_id": req.transaction_id, "lock_type": req.lock_type}
                        for req in state.queue
                    ],
                }
            return result

    def _can_grant(self, state: LockState, request: LockRequest) -> bool:
        """
        Kiem tra request co the duoc cap lock khong.

        Queue duoc xu ly cong bang:
        - WRITE request phai dung dau queue.
        - READ request co the duoc cap cung luc voi cac READ request dung truoc no.
        - READ request khong vuot qua WRITE request dang doi.
        """

        # Thu thập các request ĐỨNG TRƯỚC request hiện tại trong queue
        prior_requests = []
        for queued_request in state.queue:
            if queued_request is request:
                break       # Chỉ lấy các request đứng TRƯỚC
            prior_requests.append(queued_request)

        # ===== CASE 1: Xin WRITE lock =====
        if request.lock_type == WRITE:
            if prior_requests:
                return False        # ← Có request khác đứng trước → PHẢI CHỜ (công bằng FIFO)
            
            # Kiểm tra không có reader khác (cho phép upgrade từ READ → WRITE)
            no_other_reader = not state.readers or state.readers == {request.transaction_id}
            # Kiểm tra không có writer khác
            no_other_writer = state.writer is None or state.writer == request.transaction_id
            return no_other_reader and no_other_writer
            # ↑ WRITE chỉ được cấp khi: đầu queue + không reader khác + không writer khác


        # ===== CASE 2: Xin READ lock =====
        # Kiểm tra có WRITE request nào đợi trước không
        has_prior_write = any(item.lock_type == WRITE for item in prior_requests)
        no_writer = state.writer is None or state.writer == request.transaction_id
        return (not has_prior_write) and no_writer
        # ↑ READ được cấp khi: không có WRITE đợi trước + không có writer đang giữ

    def _blocking_reason(self, state: LockState, request: LockRequest) -> str:
        reasons = []
        if state.writer is not None and state.writer != request.transaction_id:
            reasons.append(f"writer={state.writer}")
        if request.lock_type == WRITE and state.readers:
            reasons.append(f"readers={sorted(state.readers)}")

        prior_count = 0
        for queued_request in state.queue:
            if queued_request is request:
                break
            prior_count += 1
        if prior_count:
            reasons.append(f"prior_requests={prior_count}")

        return ", ".join(reasons) if reasons else "waiting for turn"

    def _log(self, message: str) -> None:
        if self._logger:
            self._logger(message)
