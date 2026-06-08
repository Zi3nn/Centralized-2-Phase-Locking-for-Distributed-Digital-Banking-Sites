from __future__ import annotations

import argparse
from concurrent.futures import ThreadPoolExecutor, as_completed
from datetime import datetime
import json
from pathlib import Path
import csv
import os
import random
import subprocess
import sys
import threading
import time
from typing import Any

from fragment_dataset import SITES_DIR, fragment_accounts
from generate_dataset import generate_accounts
from glm_client import DEFAULT_GLM_URL, GlobalLockManagerClient
from site_database import DistributedBankDatabase
from transaction import BankingTransaction, TransactionResult


PROJECT_ROOT = Path(__file__).resolve().parents[1]
DATA_FILE = PROJECT_ROOT / "data" / "accounts.csv"
OUTPUT_DIR = PROJECT_ROOT / "output"
RESULTS_FILE = OUTPUT_DIR / "results.csv"
LOG_FILE = OUTPUT_DIR / "simulation.log"

CONCURRENCY_LEVELS = [10, 50, 100]      # 3 mức đồng thời để benchmark
RANDOM_SEED = 21
BRANCHES = [f"B{index:02d}" for index in range(1, 11)]


class EventLogger:
    def __init__(self, log_file: Path, echo: bool = True):
        self.log_file = log_file
        self.echo = echo
        self._lock = threading.Lock()
        self.log_file.parent.mkdir(parents=True, exist_ok=True)
        self.log_file.write_text("", encoding="utf-8")

    def __call__(self, message: str) -> None:
        timestamp = datetime.now().strftime("%Y-%m-%d %H:%M:%S.%f")[:-3]
        line = f"[{timestamp}] {message}"
        with self._lock:
            if self.echo:
                print(line)
            with self.log_file.open("a", encoding="utf-8") as file:
                file.write(line + "\n")


def ensure_storage() -> None:
    if not DATA_FILE.exists():
        print("accounts.csv not found. Generating dataset first...")
        generate_accounts()
    if not SITES_DIR.exists() or not any(SITES_DIR.glob("*.db")):
        print("SQLite site databases not found. Fragmenting dataset first...")
        fragment_accounts()


def pick_account(all_accounts: list[str], hot_accounts: list[str], hot_probability: float = 0.78) -> str:
    if random.random() < hot_probability:
        return random.choice(hot_accounts)      # 78% chọn từ 25 hot accounts
    return random.choice(all_accounts)      # 22% chọn từ toàn bộ 1,000


def create_operation(all_accounts: list[str], hot_accounts: list[str]) -> dict[str, Any]:
    operation_type = random.choices(["transfer", "update"], weights=[75, 25], k=1)[0]
    if operation_type == "transfer":
        from_account = pick_account(all_accounts, hot_accounts)
        to_account = pick_account(all_accounts, hot_accounts)
        while to_account == from_account:
            to_account = pick_account(all_accounts, hot_accounts)
        return {
            "type": "transfer",
            "from_account": from_account,
            "to_account": to_account,
            "amount": random.randint(10_000, 250_000),
        }

    account_id = pick_account(all_accounts, hot_accounts)
    check_account = pick_account(all_accounts, hot_accounts)
    while check_account == account_id:
        check_account = pick_account(all_accounts, hot_accounts)
    return {
        "type": "update",
        "account_id": account_id,
        "delta": random.randint(-80_000, 150_000),
        "check_account": check_account,
    }


def run_one_transaction(
    transaction_id: str,
    origin_branch: str,
    operation: dict[str, Any],
    database: DistributedBankDatabase,
    lock_manager: GlobalLockManagerClient,
    logger: EventLogger,
    start_event: threading.Event,
    work_delay: float = 0.0,
) -> TransactionResult:
    start_event.wait()
    min_delay = work_delay if work_delay > 0 else 0.005
    max_delay = work_delay * 1.5 if work_delay > 0 else 0.02
    transaction = BankingTransaction(
        transaction_id=transaction_id,
        origin_branch=origin_branch,
        operation=operation,
        database=database,
        lock_manager=lock_manager,
        logger=logger,
        lock_timeout=max(3.0, work_delay * 10),
        min_work_delay=min_delay,
        max_work_delay=max_delay,
    )
    return transaction.run()


def start_glm_server(logger: EventLogger) -> tuple[GlobalLockManagerClient, subprocess.Popen[bytes] | None]:
    client = GlobalLockManagerClient(DEFAULT_GLM_URL)
    try:
        health = client.health()        # Kiểm tra server đã chạy chưa
        logger(f"GLM_SERVER already_running pid={health.get('pid')} url={DEFAULT_GLM_URL}")
        return client, None     # Nếu đã chạy → dùng server đó
    except ConnectionError:
        pass        # Chưa chạy → start server mới

    env = os.environ.copy()
    env["GLM_LOG_FILE"] = str(LOG_FILE)
    env["GLM_ECHO"] = "0"

    # Start GLM server như subprocess riêng biệt
    process = subprocess.Popen(
        [sys.executable, str(PROJECT_ROOT / "src" / "glm_server.py")],
        cwd=PROJECT_ROOT,
        env=env,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.STDOUT,
    )
    # Đợi server sẵn sàng (polling /health endpoint)
    deadline = time.perf_counter() + 5.0
    while time.perf_counter() < deadline:
        if process.poll() is not None:
            raise RuntimeError(f"GLM server exited early with code {process.returncode}")
        try:
            health = client.health()        # Thử kết nối
            logger(f"GLM_SERVER started pid={health.get('pid')} url={DEFAULT_GLM_URL}")
            return client, process      # Server sẵn sàng!
        except ConnectionError:
            time.sleep(0.05)        # Chờ 50ms rồi thử lại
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


def run_scenario(concurrency: int, logger: EventLogger, lock_manager: GlobalLockManagerClient, work_delay: float = 0.0) -> dict[str, Any]:
    # Bước 1: Reset database (phân mảnh lại từ CSV)
    fragment_accounts(DATA_FILE, SITES_DIR)
    database = DistributedBankDatabase(DATA_FILE, SITES_DIR, logger=logger)
    all_accounts = database.account_ids()
    hot_accounts = all_accounts[:25]
    initial_total_balance = database.total_balance()

    # Bước 2: Tạo N operations ngẫu nhiên
    operations = [create_operation(all_accounts, hot_accounts) for _ in range(concurrency)]
    origins = [random.choice(BRANCHES) for _ in range(concurrency)]
    # Bước 3: Chạy N transaction ĐỒNG THỜI bằng ThreadPoolExecutor
    start_event = threading.Event()     # ← Đảm bảo tất cả thread start CÙNG LÚC
    results: list[TransactionResult] = []

    logger(f"===== START SCENARIO concurrency={concurrency} =====")
    scenario_start = time.perf_counter()

    with ThreadPoolExecutor(max_workers=concurrency) as executor:
        futures = [
            executor.submit(
                run_one_transaction,
                f"TX-{concurrency}-{index:03d}",
                origins[index - 1],
                operation,
                database,
                lock_manager,
                logger,
                start_event,
                work_delay,
            )
            for index, operation in enumerate(operations, start=1)
        ]
        start_event.set()       # ← Signal cho tất cả thread bắt đầu CÙNG LÚC
        for future in as_completed(futures):
            results.append(future.result())

    total_execution_time = time.perf_counter() - scenario_start
    success_count = sum(1 for result in results if result.success)
    failed_count = concurrency - success_count
    wait_times = [result.wait_time for result in results]
    average_wait_time = sum(wait_times) / len(wait_times) if wait_times else 0.0
    max_wait_time = max(wait_times) if wait_times else 0.0
    #  Bước 4: Tính metrics
    throughput = success_count / total_execution_time if total_execution_time > 0 else 0.0
    final_total_balance = database.total_balance()
    # ↑ So sánh balance trước/sau → kiểm chứng tính nhất quán
    cross_site = sum(1 for result in results if result.cross_site)
    abort_rate = failed_count / concurrency if concurrency else 0.0

    logger(
        f"===== END SCENARIO concurrency={concurrency} success={success_count} "
        f"failed={failed_count} avg_wait={average_wait_time:.4f}s "
        f"throughput={throughput:.2f} tx/s cross_site={cross_site} "
        f"balance_before={initial_total_balance} balance_after={final_total_balance} ====="
    )

    return {
        "Concurrency": concurrency,
        "TotalTransactions": concurrency,
        "TotalExecutionTime": round(total_execution_time, 4),
        "AverageWaitTime": round(average_wait_time, 4),
        "MaxWaitTime": round(max_wait_time, 4),
        "Throughput": round(throughput, 4),
        "Success": success_count,
        "Failed": failed_count,
        "AbortRate": round(abort_rate, 4),
        "InitialTotalBalance": initial_total_balance,
        "FinalTotalBalance": final_total_balance,
        "CrossSiteTransactions": cross_site,
        "AverageQueueWait": round(average_wait_time, 4),
    }


def write_results(rows: list[dict[str, Any]]) -> None:
    OUTPUT_DIR.mkdir(parents=True, exist_ok=True)
    fieldnames = [
        "Concurrency",
        "TotalTransactions",
        "TotalExecutionTime",
        "AverageWaitTime",
        "MaxWaitTime",
        "Throughput",
        "Success",
        "Failed",
        "AbortRate",
        "InitialTotalBalance",
        "FinalTotalBalance",
        "CrossSiteTransactions",
        "AverageQueueWait",
    ]
    with RESULTS_FILE.open("w", newline="", encoding="utf-8") as file:
        writer = csv.DictWriter(file, fieldnames=fieldnames)
        writer.writeheader()
        writer.writerows(rows)


def main() -> None:
    parser = argparse.ArgumentParser(description="Run C2PL Banking Simulator")
    parser.add_argument("--concurrency", type=int, help="Concurrency level to run (e.g., 10, 50, 100)")
    parser.add_argument("--type", choices=["benchmark", "custom"], default="benchmark", help="Run benchmark or custom transaction")
    parser.add_argument("--tx-type", choices=["transfer", "update"], help="Custom transaction type")
    parser.add_argument("--from-account", help="Source account for transfer")
    parser.add_argument("--to-account", help="Destination account for transfer")
    parser.add_argument("--amount", type=int, help="Amount for transfer")
    parser.add_argument("--account-id", help="Account ID for update")
    parser.add_argument("--delta", type=int, help="Delta amount for update")
    parser.add_argument("--delay", type=float, default=0.0, help="Work delay per transaction in seconds (Demo Mode: e.g. 0.1 for 100ms)")
    args = parser.parse_args()

    random.seed(RANDOM_SEED)
    OUTPUT_DIR.mkdir(parents=True, exist_ok=True)
    ensure_storage()
    logger = EventLogger(LOG_FILE)

    if args.type == "benchmark":
        lock_manager, glm_process = start_glm_server(logger)
        try:
            if args.concurrency is not None:
                # Run single scenario and update results
                row = run_scenario(args.concurrency, logger, lock_manager, work_delay=args.delay)
                update_results(row)
                print(json.dumps({
                    "status": "success",
                    "concurrency": args.concurrency,
                    "throughput": row["Throughput"],
                    "avg_wait_time": row["AverageWaitTime"],
                    "abort_rate": row["AbortRate"],
                    "success": row["Success"],
                    "failed": row["Failed"],
                    "message": f"Scenario concurrency={args.concurrency} finished successfully"
                }))
            else:
                # Run all scenarios
                rows = [run_scenario(concurrency, logger, lock_manager, work_delay=args.delay) for concurrency in CONCURRENCY_LEVELS]
                write_results(rows)
                print("\nBenchmark finished.")
                print(f"Results file: {RESULTS_FILE}")
                print(f"Log file: {LOG_FILE}")
        finally:
            stop_glm_server(glm_process, logger)

    elif args.type == "custom":
        if not args.tx_type:
            print(json.dumps({"status": "error", "message": "tx-type is required for custom transaction"}))
            sys.exit(1)
        
        database = DistributedBankDatabase(DATA_FILE, SITES_DIR, logger=logger)
        
        if args.tx_type == "transfer":
            if not args.from_account or not args.to_account or args.amount is None:
                print(json.dumps({"status": "error", "message": "from-account, to-account, and amount are required for transfer"}))
                sys.exit(1)
            operation = {
                "type": "transfer",
                "from_account": args.from_account,
                "to_account": args.to_account,
                "amount": args.amount,
            }
            origin_branch = database.get_account_site(args.from_account)
        elif args.tx_type == "update":
            if not args.account_id or args.delta is None:
                print(json.dumps({"status": "error", "message": "account-id and delta are required for update"}))
                sys.exit(1)
            
            all_accounts = database.account_ids()
            check_account = random.choice(all_accounts)
            while check_account == args.account_id:
                check_account = random.choice(all_accounts)

            operation = {
                "type": "update",
                "account_id": args.account_id,
                "delta": args.delta,
                "check_account": check_account,
            }
            origin_branch = database.get_account_site(args.account_id)
        else:
            print(json.dumps({"status": "error", "message": f"Unknown tx-type: {args.tx_type}"}))
            sys.exit(1)

        lock_manager, glm_process = start_glm_server(logger)
        try:
            logger(f"===== START CUSTOM TRANSACTION =====")
            transaction = BankingTransaction(
                transaction_id=f"TX-CUSTOM-{int(time.time())}",
                origin_branch=origin_branch,
                operation=operation,
                database=database,
                lock_manager=lock_manager,
                logger=logger,
                lock_timeout=3.0,
            )
            result = transaction.run()
            logger(f"===== END CUSTOM TRANSACTION success={result.success} =====")
            
            print(json.dumps({
                "status": "success" if result.success else "error",
                "transaction_id": result.transaction_id,
                "success": result.success,
                "error": result.error,
                "wait_time": result.wait_time,
                "run_time": result.run_time,
                "cross_site": result.cross_site,
                "message": "Custom transaction committed successfully" if result.success else f"Transaction aborted: {result.error}"
            }))
        finally:
            stop_glm_server(glm_process, logger)


def update_results(new_row: dict[str, Any]) -> None:
    rows = []
    fieldnames = [
        "Concurrency",
        "TotalTransactions",
        "TotalExecutionTime",
        "AverageWaitTime",
        "MaxWaitTime",
        "Throughput",
        "Success",
        "Failed",
        "AbortRate",
        "InitialTotalBalance",
        "FinalTotalBalance",
        "CrossSiteTransactions",
        "AverageQueueWait",
    ]
    if RESULTS_FILE.exists():
        try:
            with RESULTS_FILE.open("r", encoding="utf-8") as file:
                reader = csv.DictReader(file)
                for r in reader:
                    parsed = {}
                    for field in fieldnames:
                        val = r.get(field)
                        if val is None or val == "":
                            parsed[field] = ""
                        elif field in ["Concurrency", "TotalTransactions", "Success", "Failed", "InitialTotalBalance", "FinalTotalBalance", "CrossSiteTransactions"]:
                            parsed[field] = int(val)
                        else:
                            parsed[field] = float(val)
                    rows.append(parsed)
        except Exception:
            pass

    # Update or append
    updated = False
    for i, r in enumerate(rows):
        if r.get("Concurrency") == new_row["Concurrency"]:
            rows[i] = new_row
            updated = True
            break
    if not updated:
        rows.append(new_row)

    # Sort rows by Concurrency
    rows.sort(key=lambda r: r.get("Concurrency") or 0)

    write_results(rows)


if __name__ == "__main__":
    main()
