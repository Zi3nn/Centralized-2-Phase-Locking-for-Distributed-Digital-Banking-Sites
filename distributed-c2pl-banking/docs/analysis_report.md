# Analysis Report

## Theory Link: Özsu & Valduriez

This project implements the **centralized two-phase locking (C2PL)** model described in *Principles of Distributed Database Systems* (Özsu & Valduriez). In a distributed banking workload, transactions may touch accounts stored at different branch sites, but **lock authority is concentrated at one global lock manager (GLM)** rather than negotiated peer-to-peer across sites.

### Centralized lock coordination

Özsu and Valduriez classify concurrency control in distributed databases by **where lock information is stored and who grants locks**. Under centralized 2PL:

- One logical **lock coordinator** maintains the global lock table.
- Every site (branch worker) must request `READ` (shared) or `WRITE` (exclusive) locks from that coordinator before accessing data.
- The coordinator serializes conflicting requests on hot resources, even when the underlying data is horizontally fragmented across SQLite files.

In this codebase, `src/glm_server.py` is that coordinator: branch threads call `GlobalLockManagerClient`, and the server process owns the only authoritative lock queues. This matches the textbook pattern: **data is distributed, but lock management is centralized**.

### Two-phase locking semantics

2PL divides each transaction into:

1. **Growing phase** — acquire all required locks; no releases allowed.
2. **Shrinking phase** — release locks only after the transaction ends.

The project uses **strict 2PL**: locks are held until `COMMIT` or `ABORT`, which guarantees serializability by preventing dirty reads of uncommitted writes. Özsu & Valduriez emphasize that strict 2PL is a conservative but correct choice when simplicity and recoverability matter more than maximum concurrency.

### Trade-offs highlighted by Özsu & Valduriez

| Aspect | Benefit (per textbook) | Cost (per textbook) | How this project demonstrates it |
| --- | --- | --- | --- |
| Correctness | Serializable schedules; straightforward reasoning | — | Strict 2PL + lock ordering; balance preserved on transfers |
| Architecture | Simpler than distributed 2PL or voting | Central site becomes a **bottleneck** | GLM queue grows at concurrency 50–100 |
| Availability | Easier global deadlock/timeout policy | Central site is a **single point of failure** | `failure_demo.py` shows timeout abort when GLM contention persists |
| Scalability | Good when contention is low | Throughput plateaus as coordinator saturates | Throughput drops from ~78 to ~51 tx/s while wait time rises |

### Throughput–latency trade-off (theoretical view)

Özsu & Valduriez note that under centralized locking, **adding concurrent transactions does not always increase useful throughput**. When many workers compete for the same hot accounts, the GLM effectively **serializes** conflicting work. Extra threads then spend time waiting rather than committing, so:

- **Latency** (here measured as average lock wait time at the GLM) increases with contention.
- **Throughput** (successful commits per second) can **peak and then flatten or fall** once the coordinator is saturated.

This is the classic distributed-systems trade-off: higher offered load does not imply higher completed load when a shared resource is contended.

### Comparison with alternatives (brief)

- **Distributed 2PL** — lock managers at each site; fewer messages to a single coordinator but more complex deadlock detection across sites.
- **Primary-copy / data shipping** — moves data instead of centralizing locks; different bottleneck (network + storage).
- **Optimistic / timestamp ordering** — avoids long lock waits but needs validation and rollback under conflict.

We chose C2PL because it directly maps to the course topic, produces measurable queueing behavior, and keeps the correctness story simple enough to demonstrate in a classroom demo.

### Mapping theory to implementation

| Textbook concept | Project artifact |
| --- | --- |
| Central lock coordinator | `GlobalLockManager` in `src/glm_server.py` |
| Remote lock requests | HTTP API: `/acquire`, `/release`, `/release_all` |
| Shared / exclusive locks | `READ` shared, `WRITE` exclusive per account |
| Strict 2PL | Locks released only after commit/abort in `src/transaction.py` |
| Deadlock avoidance | Lock ordering by `AccountID` + timeout abort |
| Distributed data, centralized control | Horizontal fragments in `data/sites/*.db`, single GLM process |

## Results

Run:

```powershell
python src/simulator.py
python src/analysis.py
```

Then inspect `output/results.csv` and `output/simulation.log`. The simulator can start `src/glm_server.py` automatically; the log includes `GLM_SERVER started pid=...`, proving the lock authority ran in a separate process.

Latest run summary:

| Concurrency | AverageWaitTime | MaxWaitTime | Throughput | Success | Failed | AbortRate | CrossSiteTransactions |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 10 | 0.0218s | 0.0637s | 77.5431 tx/s | 10 | 0 | 0.0000 | 10 |
| 50 | 0.4015s | 0.8742s | 50.6568 tx/s | 50 | 0 | 0.0000 | 50 |
| 100 | 0.5742s | 1.7695s | 51.4709 tx/s | 100 | 0 | 0.0000 | 100 |

![Wait Time Chart](../output/wait_time_chart.png)

![Throughput Chart](../output/throughput_chart.png)

![Throughput vs Latency Chart](../output/throughput_latency_chart.png)

![Abort Rate Chart](../output/abort_rate_chart.png)

## Expected Interpretation

When concurrency increases from 10 to 50 to 100, the queue at the GLM becomes longer, especially on hot accounts. `AverageWaitTime` rises sharply (0.02s → 0.40s → 0.57s) because more transactions wait for exclusive `WRITE` locks on the same popular accounts.

`Throughput` follows the Özsu bottleneck pattern: it is highest at low concurrency (~77.5 tx/s at C=10), then **drops** at C=50 (~50.7 tx/s) and only slightly recovers at C=100 (~51.5 tx/s). Additional threads mostly wait in the GLM queue instead of finishing new commits, so the system is **partially serialized** at the central coordinator.

The **throughput vs latency chart** makes this trade-off visible on one plot: moving from C=10 toward C=100 shifts the operating point toward **lower throughput and higher wait time**. That curve is exactly what centralized 2PL literature predicts when a single lock site mediates a contended workload.

`AbortRate` reflects lock timeouts and failure handling. In the normal simulator it should usually remain low unless the timeout is too aggressive or contention is very high. In `failure_demo.py`, aborts are expected and intentional.

## Design Choices

- **SQLite per branch:** gives physically separated storage sites without requiring an external database server.
- **GLM central site:** `src/glm_server.py` exposes the GLM over localhost HTTP, so transaction threads do not share an in-process lock-manager object.
- **Strict 2PL:** locks are released only after commit/abort, preventing dirty reads.
- **Lock ordering:** prevents deadlock by acquiring account locks in deterministic `AccountID` order.
- **Timeout:** prevents indefinite waiting and gives observable abort behavior.
- **Hot accounts:** create contention so bottleneck effects are measurable.

## Balance Note

Transfer transactions preserve total balance. Update transactions can add or subtract money, so `InitialTotalBalance` and `FinalTotalBalance` may differ in mixed workloads. For a pure transfer workload, the total balance should remain unchanged unless a transaction aborts before making any update.
