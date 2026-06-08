from pathlib import Path
import csv
import random


PROJECT_ROOT = Path(__file__).resolve().parents[1]
DATA_DIR = PROJECT_ROOT / "data"
ACCOUNTS_FILE = DATA_DIR / "accounts.csv"


def generate_accounts(total_accounts: int = 1000, total_branches: int = 10, seed: int = 21) -> None:
    """Tao dataset Accounts va luu vao file CSV."""
    random.seed(seed) # Seed cố định → chạy lại ra CÙNG dataset → reproducible
    DATA_DIR.mkdir(parents=True, exist_ok=True)

    with ACCOUNTS_FILE.open("w", newline="", encoding="utf-8") as file:
        writer = csv.DictWriter(file, fieldnames=["AccountID", "Balance", "BranchID"])
        writer.writeheader()

        for index in range(1, total_accounts + 1):
            account_id = f"A{index:04d}"    # A0001, A0002, ..., A1000
            balance = random.randint(1_000_000, 100_000_000)    # 1tr - 100tr VND
            branch_id = f"B{random.randint(1, total_branches):02d}"     # B01 - B10 (random)

            writer.writerow(
                {
                    "AccountID": account_id,
                    "Balance": balance,
                    "BranchID": branch_id,
                }
            )

    print(f"Created dataset: {ACCOUNTS_FILE}")
    print(f"Total accounts: {total_accounts}")


if __name__ == "__main__":
    generate_accounts()
