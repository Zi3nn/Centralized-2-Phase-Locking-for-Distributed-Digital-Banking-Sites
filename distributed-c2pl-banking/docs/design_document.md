# Design Document

Project: **Centralized 2-Phase Locking for Distributed Digital Banking Sites**

## Architecture

```mermaid
flowchart TD
    C[Client / Transaction Generator]
    W[Branch Transaction Workers: B01..B10]
    GC[GlobalLockManagerClient]
    GS[GLM Server Process localhost:8765]
    GLM[GlobalLockManager - Centralized 2PL Algorithm]
    SM[SiteDatabaseManager]
    B01[(B01.db)]
    B02[(B02.db)]
    B03[(B03.db)]
    B10[(B10.db)]

    C --> W
    W --> GC
    GC --> GS
    GS --> GLM
    W --> SM
    SM --> B01
    SM --> B02
    SM --> B03
    SM --> B10
```

## Horizontal Fragmentation

`data/accounts.csv` is the canonical dataset with `AccountID`, `Balance`, and `BranchID`. `fragment_dataset.py` partitions the dataset horizontally by `BranchID`. All rows for `B01` go to `data/sites/B01.db`, all rows for `B02` go to `data/sites/B02.db`, and so on.

Each SQLite site contains:

```sql
CREATE TABLE accounts (
    account_id TEXT PRIMARY KEY,
    balance INTEGER NOT NULL,
    branch_id TEXT NOT NULL
);
```

## SQLite File Per Site

Each branch is a physically separate database file. `SiteDatabaseManager` keeps metadata mapping `AccountID -> BranchID -> DB path`, then routes reads and writes to the correct SQLite file. It also simulates local and remote network latency.

## Centralized GLM

`GlobalLockManager` is the only lock authority, but it no longer lives inside the simulator process. `src/glm_server.py` starts a localhost HTTP server process. Branch worker threads call `GlobalLockManagerClient` in `src/glm_client.py`, and the client sends lock requests to the server.

The GLM server API is:

- `GET /health`
- `POST /acquire` with `transaction_id`, `account_id`, `lock_type`, `timeout`
- `POST /release` with `transaction_id`, `account_id`
- `POST /release_all` with `transaction_id`, `held_locks`

Every branch worker must request locks from the GLM server before touching any SQLite site. SQLite's internal file locks are not used as the main concurrency-control mechanism.

## READ Shared / WRITE Exclusive

- `READ`: shared lock. Multiple transactions can read the same account if no writer is active and no earlier writer is waiting.
- `WRITE`: exclusive lock. Only one transaction can write an account, and it waits for earlier queued requests plus current readers/writer.

The GLM stores one queue per account. Its fairness rule prevents new READ requests from jumping ahead of a waiting WRITE request.

## Strict 2PL

Transactions follow three phases:

1. **Growing phase:** build a lock plan and acquire all required locks.
2. **Execute phase:** read/update SQLite branch sites.
3. **Shrinking phase:** release all locks only after `COMMIT` or `ABORT`.

Strict 2PL prevents dirty reads because uncommitted writes remain locked until transaction completion.

## Deadlock Prevention

Transfers may need two WRITE locks. To avoid circular wait, every transaction sorts required accounts by `AccountID` before acquiring locks. This lock ordering removes the classic deadlock case where T1 locks A then waits for B while T2 locks B then waits for A.

## Timeout

Each lock request has a timeout. If a request cannot be granted before its deadline, the GLM server logs `TIMEOUT`, removes the request from the queue, and returns a timeout response. `GlobalLockManagerClient` converts that response back into `LockTimeoutError`, so transaction code still aborts through the same exception path.

## Site Failure

`SiteDatabaseManager.set_site_status(branch_id, False)` marks a branch site down. A transaction can still acquire locks, but when it tries to access the failed site, `SiteUnavailableError` is raised. The transaction logs `ABORT` and releases all held locks.

## Why This Is a Distributed Database Simulation

- Data is physically separated by branch site through multiple SQLite files.
- Transactions can access accounts from one or more sites.
- Branch workers simulate clients from different origins.
- Concurrency control is centralized in a separate GLM server process, matching Centralized 2PL.
- Communication cost is simulated through local/remote latency in the site manager.
