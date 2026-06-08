from __future__ import annotations

import argparse
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime
from pathlib import Path
import os
import subprocess
import sys
import threading
import time

from fragment_dataset import SITES_DIR, fragment_accounts
from generate_dataset import generate_accounts
from glm_client import DEFAULT_GLM_URL, GlobalLockManagerClient
from lock_manager import WRITE
from site_database import DistributedBankDatabase
from transaction import BankingTransaction


PROJECT_ROOT = Path(__file__).resolve().parents[1]
DATA_FILE = PROJECT_ROOT / "data" / "accounts.csv"
OUTPUT_DIR = PROJECT_ROOT / "output"
LOG_FILE = OUTPUT_DIR / "failure_demo.log"


class EventLogger:
    def __init__(self, log_file: Path):
        self.log_file = log_file
        self._lock = threading.Lock()
        self.log_file.parent.mkdir(parents=True, exist_ok=True)
        self.log_file.write_text("", encoding="utf-8")

    def __call__(self, message: str) -> None:
        timestamp = datetime.now().strftime("%Y-%m-%d %H:%M:%S.%f")[:-3]
        line = f"[{timestamp}] {message}"
        with self._lock:
            print(line)
            with self.log_file.open("a", encoding="utf-8") as file:
                file.write(line + "\n")


def ensure_storage() -> None:
    if not DATA_FILE.exists():
        generate_accounts()
    fragment_accounts(DATA_FILE, SITES_DIR)


def first_account_in_branch(database: DistributedBankDatabase, branch_id: str) -> str:
    for account_id in database.account_ids():
        if database.get_account_site(account_id) == branch_id:
            return account_id
    raise RuntimeError(f"No account found in branch {branch_id}")


def start_glm_server(logger: EventLogger) -> tuple[GlobalLockManagerClient, subprocess.Popen[bytes] | None]:
    client = GlobalLockManagerClient(DEFAULT_GLM_URL)
    try:
        health = client.health()
        logger(f"GLM_SERVER already_running pid={health.get('pid')} url={DEFAULT_GLM_URL}")
        return client, None
    except ConnectionError:
        pass

    env = os.environ.copy()
    env["GLM_LOG_FILE"] = str(LOG_FILE)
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
            health = client.health()
            logger(f"GLM_SERVER started pid={health.get('pid')} url={DEFAULT_GLM_URL}")
            return client, process
        except ConnectionError:
            time.sleep(0.05)
    process.terminate()
    raise TimeoutError("Timed out waiting for GLM server /health")


def stop_glm_server(process: subprocess.Popen[bytes] | None, logger: EventLogger) -> None:
    if process is None:
        return
    logger(f"GLM_SERVER terminating pid={process.pid}")
    process.terminate()
    try:
        process.wait(timeout=5.0)
    except subprocess.TimeoutExpired:
        logger(f"GLM_SERVER killing pid={process.pid}")
        process.kill()
        process.wait(timeout=5.0)


def scenario_site_failure(logger: EventLogger, lock_manager: GlobalLockManagerClient) -> None:
    logger("===== FAILURE SCENARIO 1: SITE FAILURE =====")
    database = DistributedBankDatabase(DATA_FILE, SITES_DIR, logger=logger)
    account = first_account_in_branch(database, "B03")
    database.set_site_status("B03", False)      # ← Đánh dấu site B03 DOWN

    tx = BankingTransaction(
        "FAIL-SITE-001",
        "B01",
        {"type": "update", "account_id": account, "delta": 1000},
        database,
        lock_manager,
        logger=logger,
        lock_timeout=1.0,
    )
    tx.run()
    # Luồng xử lý:
    # 1. TX xin WRITE lock từ GLM → GRANTED (GLM không biết site down)
    # 2. TX thực hiện update → gọi database.update_balance()
    # 3. database._ensure_site_up("B03") → raise SiteUnavailableError
    # 4. TX catch exception → ABORT
    # 5. finally block → release_all() → nhả hết lock
    database.set_site_status("B03", True)       # ← Khôi phục site


def scenario_lock_timeout(logger: EventLogger, lock_manager: GlobalLockManagerClient) -> None:
    logger("===== FAILURE SCENARIO 2: LOCK TIMEOUT =====")
    database = DistributedBankDatabase(DATA_FILE, SITES_DIR, logger=logger)
    hot_account = database.account_ids()[0]     # Account "nóng"

    def holder() -> None:
        # Thread 1: Giữ WRITE lock trong 1.2 giây
        lock_manager.acquire("FAIL-HOLDER-001", hot_account, WRITE, timeout=1.0)
        try:
            logger(f"FAIL-HOLDER-001 HOLDING WRITE {hot_account} for 1.2s")
            time.sleep(1.2)     # Giữ lock lâu
        finally:
            lock_manager.release("FAIL-HOLDER-001", hot_account)

    def waiter() -> None:
        time.sleep(0.05)        # Đợi holder lấy lock trước
        # Thread 2: Xin WRITE lock với timeout chỉ 0.2 giây
        tx = BankingTransaction(
            "FAIL-TIMEOUT-002",
            "B02",
            {"type": "update", "account_id": hot_account, "delta": 500},
            database,
            lock_manager,
            logger=logger,
            lock_timeout=0.2,   # ← Chỉ chờ 0.2s, nhưng holder giữ 1.2s
        )
        tx.run()
        # → 0.2s < 1.2s → TIMEOUT → LockTimeoutError → ABORT

    with ThreadPoolExecutor(max_workers=2) as executor:
        futures = [executor.submit(holder), executor.submit(waiter)]
        for future in futures:
            future.result()


def main() -> None:
    parser = argparse.ArgumentParser(description="Run C2PL failure tolerance demos.")
    parser.add_argument(
        "--scenario",
        choices=["all", "site", "timeout"],
        default="all",
        help="Which failure scenario to run.",
    )
    parser.add_argument(
        "--log-file",
        default=str(LOG_FILE),
        help="Path to the demo log file.",
    )
    args = parser.parse_args()

    ensure_storage()
    log_path = Path(args.log_file)
    logger = EventLogger(log_path)
    lock_manager, glm_process = start_glm_server(logger)
    try:
        if args.scenario in {"all", "site"}:
            scenario_site_failure(logger, lock_manager)
        if args.scenario in {"all", "timeout"}:
            scenario_lock_timeout(logger, lock_manager)
    finally:
        stop_glm_server(glm_process, logger)
    print(f"\nFailure demo finished. Log file: {log_path}")


if __name__ == "__main__":
    main()
