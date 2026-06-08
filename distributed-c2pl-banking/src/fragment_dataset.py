from __future__ import annotations

from collections import defaultdict
from pathlib import Path
import csv
import sqlite3


PROJECT_ROOT = Path(__file__).resolve().parents[1]
DATA_DIR = PROJECT_ROOT / "data"
ACCOUNTS_FILE = DATA_DIR / "accounts.csv"
SITES_DIR = DATA_DIR / "sites"

# Schema mỗi site database
SCHEMA = """
CREATE TABLE accounts (
    account_id TEXT PRIMARY KEY,
    balance INTEGER NOT NULL,
    branch_id TEXT NOT NULL
);
"""


def fragment_accounts(csv_path: Path = ACCOUNTS_FILE, sites_dir: Path = SITES_DIR) -> dict[str, int]:
    # Bước 1: Đọc CSV và nhóm theo BranchID
    if not csv_path.exists():
        raise FileNotFoundError(f"Cannot find {csv_path}. Run: python src/generate_dataset.py")

    sites_dir.mkdir(parents=True, exist_ok=True)
    fragments: dict[str, list[tuple[str, int, str]]] = defaultdict(list)

    with csv_path.open("r", newline="", encoding="utf-8") as file:
        reader = csv.DictReader(file)
        for row in reader:
            branch_id = row["BranchID"]
            fragments[branch_id].append((row["AccountID"], int(row["Balance"]), branch_id))

    # Bước 2: Mỗi BranchID → 1 SQLite file riêng biệt
    for branch_id, rows in sorted(fragments.items()):
        db_path = sites_dir / f"{branch_id}.db"     # B01.db, B02.db, ...
        with sqlite3.connect(db_path) as connection:
            connection.execute("PRAGMA journal_mode=OFF")       # Tắt journaling → nhanh hơn
            connection.execute("DROP TABLE IF EXISTS accounts")
            connection.executescript(SCHEMA)        # Tạo bảng mới
            connection.executemany(     # Insert tất cả accounts của branch
                "INSERT INTO accounts(account_id, balance, branch_id) VALUES (?, ?, ?)",
                rows,
            )
            connection.commit()

    return {branch_id: len(rows) for branch_id, rows in sorted(fragments.items())}


def main() -> None:
    counts = fragment_accounts()
    print(f"Fragmented {sum(counts.values())} accounts into {len(counts)} SQLite sites.")
    for branch_id, count in counts.items():
        print(f"{branch_id}: {count} accounts -> {SITES_DIR / f'{branch_id}.db'}")


if __name__ == "__main__":
    main()
