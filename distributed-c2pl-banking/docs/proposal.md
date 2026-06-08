# Distributed Database Project Proposal

**Due Date:** 09/06/2026  
**Project ID & Category:** #21: Centralized 2PL - Category 3

## 1. Project Identity

- **Team Name:** Central Lockers
- **Team Members:** Nguyễn Trần Ngọc Duyên - N23DCCN016
- **Project Title:** Centralized 2-Phase Locking for Distributed Digital Banking Sites

## 2. Objective & Problem Statement

- **The Why:** Project studies how centralized 2PL prevents lost updates and dirty reads when concurrent banking transactions access accounts stored across multiple branch database sites.
- **Core Logic:** A Global Lock Manager grants READ shared locks and WRITE exclusive locks. All transactions must acquire locks before accessing any branch database and release locks only after commit/abort.

## 3. Dataset Specification

- **Source:** Synthetic dataset generated locally.
- **Size:** 1,000 accounts.
- **Schema:** `AccountID`, `Balance`, `BranchID`.
- **Fragmentation Strategy:** Horizontal fragmentation by `BranchID`. Each branch is stored in a separate SQLite database file.

## 4. System Architecture

- **Nodes:** 10 branch database sites plus 1 centralized GLM.
- **Communication Layer:** Python threads simulate distributed branch clients. `SiteDatabaseManager` routes database operations to site-specific SQLite files and can add simulated latency.
- **Storage:** SQLite database instance per branch site.

## 5. Tech Stack & Implementation Plan

- Python 3
- `sqlite3`
- `threading` / `ThreadPoolExecutor`
- `csv`
- `matplotlib`

## 6. Success Metrics & Analysis

- `AverageWaitTime`
- `MaxWaitTime`
- `Throughput`
- `Success`
- `Failed`
- `AbortRate`
- `CrossSiteTransactions`
- Bottleneck effect at GLM

## 7. Failure Scenario

- Site B03 failure.
- Lock timeout under contention.

## 8. Milestones

- **Week 5:** Dataset generation and fragmentation.
- **Week 8:** GLM and strict 2PL transactions.
- **Week 12:** Failure handling, benchmark, charts, report.
