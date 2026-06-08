from __future__ import annotations

from pathlib import Path
import csv
import os
import subprocess
import sys
import threading
import time

from fragment_dataset import SITES_DIR, fragment_accounts
from generate_dataset import generate_accounts
from glm_client import DEFAULT_GLM_URL, GlobalLockManagerClient
from lock_manager import LockTimeoutError, READ, WRITE
from site_database import DistributedBankDatabase
from transaction import BankingTransaction


PROJECT_ROOT = Path(__file__).resolve().parents[1]
DATA_FILE = PROJECT_ROOT / "data" / "accounts.csv"


def ensure_storage() -> None:
    if not DATA_FILE.exists():
        generate_accounts()
    fragment_accounts(DATA_FILE, SITES_DIR)


def check_dataset() -> None:
    with DATA_FILE.open("r", newline="", encoding="utf-8") as file:
        rows = list(csv.DictReader(file))
    assert len(rows) == 1000
    assert sorted({row["BranchID"] for row in rows}) == [f"B{i:02d}" for i in range(1, 11)]


def check_fragmentation(database: DistributedBankDatabase) -> None:
    assert len(list(SITES_DIR.glob("B*.db"))) >= 3
    for account_id in database.account_ids()[:30]:
        branch_id = database.get_account_site(account_id)
        assert (SITES_DIR / f"{branch_id}.db").exists()


def start_glm_server() -> tuple[GlobalLockManagerClient, subprocess.Popen[bytes] | None]:
    client = GlobalLockManagerClient(DEFAULT_GLM_URL)
    try:
        client.health()
        return client, None
    except ConnectionError:
        pass

    env = os.environ.copy()
    env["GLM_ECHO"] = "0"
    process = subprocess.Popen(
        [sys.executable, str(PROJECT_ROOT / "src" / "glm_server.py")],
        cwd=PROJECT_ROOT,
        env=env,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.STDOUT,
    )
    deadline = time.perf_counter() + 5.0
    while time.perf_counter() < deadline:
        if process.poll() is not None:
            raise RuntimeError(f"GLM server exited early with code {process.returncode}")
        try:
            client.health()
            return client, process
        except ConnectionError:
            time.sleep(0.05)
    process.terminate()
    raise TimeoutError("Timed out waiting for GLM server /health")


def stop_glm_server(process: subprocess.Popen[bytes] | None) -> None:
    if process is None:
        return
    process.terminate()
    try:
        process.wait(timeout=5.0)
    except subprocess.TimeoutExpired:
        process.kill()
        process.wait(timeout=5.0)


def check_locks(glm: GlobalLockManagerClient) -> None:
    glm.acquire("T1", "A0001", READ, timeout=0.2)
    glm.acquire("T2", "A0001", READ, timeout=0.2)

    timed_out = False

    def writer() -> None:
        nonlocal timed_out
        try:
            glm.acquire("T3", "A0001", WRITE, timeout=0.1)
        except LockTimeoutError:
            timed_out = True

    thread = threading.Thread(target=writer)
    thread.start()
    thread.join()
    assert timed_out
    glm.release("T1", "A0001")
    glm.release("T2", "A0001")


def check_glm_client_server(glm: GlobalLockManagerClient) -> None:
    glm.acquire("CHECK-CLIENT-1", "A0002", WRITE, timeout=0.2)
    try:
        timed_out = False
        try:
            glm.acquire("CHECK-CLIENT-2", "A0002", WRITE, timeout=0.1)
        except LockTimeoutError:
            timed_out = True
        assert timed_out
    finally:
        glm.release("CHECK-CLIENT-1", "A0002")

    wait_time = glm.acquire("CHECK-CLIENT-2", "A0002", WRITE, timeout=0.2)
    assert wait_time >= 0.0
    glm.release("CHECK-CLIENT-2", "A0002")


def check_transfer_balance(database: DistributedBankDatabase, glm: GlobalLockManagerClient) -> None:
    accounts = database.account_ids()
    before = database.total_balance()
    tx = BankingTransaction(
        "CHECK-TRANSFER",
        "B01",
        {"type": "transfer", "from_account": accounts[0], "to_account": accounts[1], "amount": 1000},
        database,
        glm,
        lock_timeout=1.0,
    )
    result = tx.run()
    assert result.success
    assert database.total_balance() == before


def check_site_failure(database: DistributedBankDatabase, glm: GlobalLockManagerClient) -> None:
    account = next(account_id for account_id in database.account_ids() if database.get_account_site(account_id) == "B03")
    database.set_site_status("B03", False)
    tx = BankingTransaction(
        "CHECK-SITE-DOWN",
        "B01",
        {"type": "update", "account_id": account, "delta": 1},
        database,
        glm,
        lock_timeout=1.0,
    )
    result = tx.run()
    database.set_site_status("B03", True)
    assert not result.success
    glm.acquire("CHECK-RELOCK", account, WRITE, timeout=0.2)
    glm.release("CHECK-RELOCK", account)


def check_timeout(glm: GlobalLockManagerClient) -> None:
    glm.acquire("CHECK-HOLDER", "A0999", WRITE, timeout=0.2)
    try:
        start = time.perf_counter()
        try:
            glm.acquire("CHECK-WAITER", "A0999", WRITE, timeout=0.1)
            raise AssertionError("Expected timeout")
        except LockTimeoutError:
            assert time.perf_counter() - start >= 0.09
    finally:
        glm.release("CHECK-HOLDER", "A0999")


def main() -> None:
    ensure_storage()
    database = DistributedBankDatabase(DATA_FILE, SITES_DIR)
    glm, glm_process = start_glm_server()
    try:
        check_dataset()
        check_fragmentation(database)
        check_locks(glm)
        check_glm_client_server(glm)
        check_transfer_balance(database, glm)
        check_site_failure(database, glm)
        check_timeout(glm)
    finally:
        stop_glm_server(glm_process)
    print("Self-check passed: dataset, sites, GLM client/server, balance, timeout, and site failure.")


if __name__ == "__main__":
    main()
