# Centralized 2-Phase Locking for Distributed Digital Banking Sites

**Project #21 — Centralized 2PL (C2PL) — Category 3: Distributed Concurrency Control**

| | |
|---|---|
| **Môn học** | Cơ sở dữ liệu phân tán (Distributed Database) |
| **Team** | Central Lockers |
| **Thành viên** | Nguyễn Trần Ngọc Duyên — N23DCCN016 |
| **Ngôn ngữ** | Python 3 |

---

## Tổng quan

Project mô phỏng hệ thống **Digital Banking phân tán** với nhiều chi nhánh ngân hàng. Dữ liệu tài khoản được **phân mảnh ngang (horizontal fragmentation)** theo `BranchID` và lưu trên **10 SQLite site** riêng biệt (`B01.db` … `B10.db`).

Điểm cốt lõi của đề bài: triển khai một **Global Lock Manager (GLM)** trung tâm chạy như **process/server riêng**. Mọi transaction — bất kể phát sinh từ branch nào — **bắt buộc xin Read/Write lock từ GLM** trước khi truy cập dữ liệu. SQLite chỉ đóng vai trò **storage engine**; concurrency control chính **không** dựa vào SQLite internal locking.

Hệ thống benchmark với **10, 50, 100 concurrent transactions** để đo **bottleneck effect** tại GLM, đồng thời ghi log đầy đủ **lock request queue** và **Wait Time** từng transaction — đúng deliverable Project #21.

Theo lý thuyết *Principles of Distributed Database Systems* (Özsu & Valduriez), Centralized 2PL đảm bảo serializability với thiết kế đơn giản, nhưng GLM trở thành **single point of contention** và **single point of failure**.

---

## Ánh xạ yêu cầu đề bài

| Yêu cầu đề bài | Thực hiện trong repo |
|----------------|----------------------|
| CSV 1.000 accounts (`ID`, `Balance`, `BranchID`) | `data/accounts.csv` — sinh bởi `src/generate_dataset.py` |
| Global Lock Manager process duy nhất | `src/glm_server.py` — HTTP server `http://127.0.0.1:8765` |
| Mọi transaction xin Read/Write lock từ GLM | `src/glm_client.py` + `src/transaction.py` |
| Benchmark 10 → 100 concurrent transactions | `src/simulator.py` — scenarios 10, 50, 100 |
| Log lock queue + Wait Time per transaction | `output/simulation.log` |
| Bottleneck analysis | `output/results.csv` + `src/analysis.py` → charts |
| Failure cases ("kill Node B") | `src/failure_demo.py` → `output/failure_demo.log` |
| README hướng dẫn rõ ràng | File này |
| Báo cáo lý thuyết Özsu & Valduriez | [`docs/analysis_report.md`](docs/analysis_report.md) |
| Design document 2 trang | [`docs/design_document.md`](docs/design_document.md) |
| Project proposal | [`docs/proposal.md`](docs/proposal.md) |
| Kịch bản quay video 3–5 phút | [`docs/demo_script.md`](docs/demo_script.md) |

---

## Kiến trúc hệ thống

```text
Transaction Generator / Simulator
        |
        v
Branch Transaction Workers (B01 .. B10)   [Python threads]
        |
        +------------------+
        v                  v
GlobalLockManagerClient   DistributedBankDatabase
        |                  (route to SQLite sites)
        v                  |
GLM Server Process         +---> data/sites/B01.db
(localhost:8765)           +---> data/sites/B02.db
        |                  +---> ...
        v                  +---> data/sites/B10.db
GlobalLockManager
(Centralized 2PL Algorithm)
```

```mermaid
flowchart TD
    C[Transaction Generator]
    W[Branch Workers B01..B10]
    GC[GlobalLockManagerClient]
    GS[GLM Server localhost:8765]
    GLM[GlobalLockManager]
    DB[DistributedBankDatabase]
    S1[(B01.db)]
    S2[(B02.db)]
    S10[(B10.db)]

    C --> W
    W --> GC
    GC --> GS
    GS --> GLM
    W --> DB
    DB --> S1
    DB --> S2
    DB --> S10
```

**Luồng xử lý một transaction:**

1. Branch worker khởi tạo `BankingTransaction` với `origin_branch`.
2. **Growing phase:** xin tất cả lock cần thiết từ GLM (qua HTTP).
3. **Execute phase:** đọc/ghi SQLite site tương ứng (có mô phỏng local/remote latency).
4. **Shrinking phase (Strict 2PL):** `release_all` lock chỉ sau `COMMIT` hoặc `ABORT`.

---

## Dataset và phân mảnh ngang

### Schema

| Cột | Kiểu | Mô tả |
|-----|------|-------|
| `AccountID` | TEXT | `A0001` … `A1000` |
| `Balance` | INTEGER | Số dư tài khoản |
| `BranchID` | TEXT | `B01` … `B10` |

### Sinh dataset và phân mảnh

```powershell
python src/generate_dataset.py
python src/fragment_dataset.py
```

- `generate_dataset.py`: tạo **1.000 accounts**, `seed=21`.
- `fragment_dataset.py`: phân mảnh ngang theo `BranchID` → `data/sites/B01.db` … `data/sites/B10.db`.

Schema mỗi SQLite site:

```sql
CREATE TABLE accounts (
    account_id TEXT PRIMARY KEY,
    balance INTEGER NOT NULL,
    branch_id TEXT NOT NULL
);
```

---

## Thiết kế Centralized 2PL

| Cơ chế | Mô tả |
|--------|-------|
| **READ lock** | Shared — nhiều transaction đọc cùng account nếu không có writer |
| **WRITE lock** | Exclusive — chỉ một transaction được ghi |
| **Strict 2PL** | Release lock chỉ sau commit/abort (`release_all` trong `finally`) |
| **Lock ordering** | Sort `AccountID` trước khi acquire → tránh deadlock |
| **Timeout** | Lock request quá hạn → `TIMEOUT` → `ABORT` |
| **Fairness** | Queue per account; READ mới không nhảy trước WRITE đang chờ |

**Lock plan theo operation:**

- **Transfer:** WRITE trên `from_account` + `to_account`
- **Update:** WRITE trên `account_id` + READ trên `check_account` (nếu có)

---

## Cấu trúc project

```text
distributed-c2pl-banking/
├── data/
│   ├── accounts.csv              # Dataset gốc 1.000 accounts
│   ├── site_status.json          # Trạng thái up/down của từng site
│   └── sites/
│       └── B01.db … B10.db       # Horizontal fragments
├── docs/
│   ├── proposal.md               # Project proposal
│   ├── design_document.md        # Design document (~2 trang)
│   ├── analysis_report.md        # Báo cáo phân tích (Özsu & Valduriez)
│   └── demo_script.md            # Kịch bản quay video demo
├── output/
│   ├── simulation.log            # Log benchmark + lock queue
│   ├── failure_demo.log          # Log failure scenarios
│   ├── results.csv               # Metrics benchmark
│   └── *.png                     # Biểu đồ phân tích
├── src/
│   ├── generate_dataset.py       # Sinh accounts.csv
│   ├── fragment_dataset.py       # Phân mảnh → SQLite sites
│   ├── site_database.py          # Route operation tới đúng site
│   ├── lock_manager.py           # Thuật toán GlobalLockManager
│   ├── glm_server.py             # GLM HTTP server process
│   ├── glm_client.py             # HTTP client cho branch workers
│   ├── transaction.py            # BankingTransaction (Strict 2PL)
│   ├── simulator.py              # Benchmark 10/50/100 concurrent
│   ├── analysis.py               # Vẽ charts từ results.csv
│   ├── failure_demo.py           # Site failure + lock timeout
│   └── self_check.py             # Kiểm tra tích hợp end-to-end
├── requirements.txt
└── README.md
```

---

## Cài đặt

**Yêu cầu:** Python 3.10+ (khuyến nghị), Windows / Linux / macOS.

```powershell
cd distributed-c2pl-banking
pip install -r requirements.txt
```

`requirements.txt` chỉ cần `matplotlib>=3.8.0`. Các module còn lại dùng Python standard library (`sqlite3`, `threading`, `http.server`, `csv`, `json`, …).

> Chạy mọi lệnh từ **thư mục gốc** của repository.

---

## Quick Start

Chạy tuần tự:

```powershell
python src/generate_dataset.py
python src/fragment_dataset.py
python src/simulator.py
python src/analysis.py
python src/failure_demo.py
python src/self_check.py
```

| Lệnh | Kết quả |
|------|---------|
| `generate_dataset.py` | `data/accounts.csv` (1.000 rows) |
| `fragment_dataset.py` | `data/sites/B01.db` … `B10.db` |
| `simulator.py` | `output/simulation.log`, `output/results.csv` |
| `analysis.py` | 4 file PNG trong `output/` |
| `failure_demo.py` | `output/failure_demo.log` |
| `self_check.py` | Kiểm tra dataset, GLM, transaction |

---

## Chạy GLM thủ công (2 terminal)

Để chứng minh GLM là **process riêng**, không nằm trong simulator:

```powershell
# Terminal 1 — GLM server
python src/glm_server.py
```

```powershell
# Terminal 2 — Benchmark
python src/simulator.py
```

**Hành vi:**

- Nếu GLM **chưa chạy**: `simulator.py` tự spawn GLM bằng `subprocess.Popen`, chờ `/health`, chạy benchmark, rồi terminate server.
- Nếu GLM **đã chạy sẵn** trên port `8765`: simulator dùng server đó, log `GLM_SERVER already_running pid=...`, **không** terminate process bên ngoài.

---

## GLM HTTP API

Base URL: `http://127.0.0.1:8765`

| Method | Endpoint | Mô tả |
|--------|----------|-------|
| `GET` | `/health` | Kiểm tra server; trả `{"status":"ok","pid":...}` |
| `GET` | `/locks` | Trạng thái lock hiện tại |
| `POST` | `/acquire` | Xin lock; trả `wait_time` (giây) |
| `POST` | `/release` | Release một lock |
| `POST` | `/release_all` | Release toàn bộ lock của transaction |

**Ví dụ `POST /acquire`:**

```json
{
  "transaction_id": "TX-10-001",
  "account_id": "A0007",
  "lock_type": "WRITE",
  "timeout": 3.0
}
```

**Response thành công (200):**

```json
{
  "status": "granted",
  "wait_time": 0.0005
}
```

**Timeout (408):** client raise `LockTimeoutError`.

Lock types: `READ` (shared), `WRITE` (exclusive).

---

## Benchmark và phân tích bottleneck

`simulator.py` chạy 3 scenario với concurrency **10, 50, 100**:

- `RANDOM_SEED = 21`, 10 branches `B01`–`B10`
- ~75% transfer, ~25% update
- **Hot accounts** (25 account đầu, probability ~78%) để tạo contention tại GLM
- Mỗi transaction có `origin_branch` ngẫu nhiên

### CLI mở rộng

```powershell
# Chạy full benchmark (10, 50, 100)
python src/simulator.py

# Chỉ một mức concurrency
python src/simulator.py --concurrency 50

# Demo mode — tăng work delay để log dễ đọc khi quay video
python src/simulator.py --concurrency 10 --delay 0.1

# Custom transfer
python src/simulator.py --type custom --tx-type transfer --from-account A0001 --to-account A0050 --amount 50000

# Custom update
python src/simulator.py --type custom --tx-type update --account-id A0001 --delta 1000
```

### Metrics (`output/results.csv`)

| Cột | Ý nghĩa |
|-----|---------|
| `Concurrency` | Số transaction đồng thời |
| `AverageWaitTime` | Thời gian chờ lock trung bình tại GLM (giây) |
| `MaxWaitTime` | Thời gian chờ lock tối đa |
| `AverageQueueWait` | Tương đương average wait tại queue GLM |
| `Throughput` | Transaction commit thành công / giây |
| `Success` / `Failed` / `AbortRate` | Kết quả commit vs abort |
| `InitialTotalBalance` / `FinalTotalBalance` | Kiểm tra consistency tổng số dư |
| `CrossSiteTransactions` | Giao dịch chạm nhiều branch / remote site |

**Kết quả mẫu (tham khảo, tùy máy):**

| Concurrency | AvgWaitTime (s) | Throughput (tx/s) | AbortRate |
|-------------|-----------------|-------------------|-----------|
| 10 | ~0.03 | ~56 | 0% |
| 50 | ~0.25 | ~52 | 0% |
| 100 | ~0.86 | ~39 | 0% |

**Nhận xét bottleneck:** Khi scale từ 10 → 100 concurrent transactions, `AverageWaitTime` tăng mạnh và `Throughput` giảm — GLM xử lý lock tuần tự theo từng account, trở thành điểm nghẽn trung tâm.

### Biểu đồ

```powershell
python src/analysis.py
```

Tạo ra:

- `output/wait_time_chart.png` — Concurrency vs Average Wait Time
- `output/throughput_chart.png` — Concurrency vs Throughput
- `output/throughput_latency_chart.png` — Throughput vs Latency trade-off
- `output/abort_rate_chart.png` — Concurrency vs Abort Rate

---

## Log và deliverable chứng minh

### `output/simulation.log`

Log ghi đầy đủ vòng đời lock và transaction. Các event quan trọng:

| Event | Ví dụ | Ý nghĩa |
|-------|-------|---------|
| GLM start | `GLM_SERVER started pid=40480 url=http://127.0.0.1:8765` | GLM là process riêng |
| Request | `TX-10-001 REQUEST WRITE A0007 queue_position=1` | Yêu cầu lock + vị trí queue |
| Waiting | `TX-10-009 WAITING WRITE A0007 reason=writer=TX-10-001` | Transaction phải chờ |
| Granted | `TX-10-001 GRANTED WRITE A0007 wait=0.0005s` | **Wait Time** cho lock này |
| Timeout | `FAIL-TIMEOUT-002 TIMEOUT WRITE A0001` | Hết thời gian chờ |
| Release | `TX-10-001 RELEASE WRITE A0007` | Strict 2PL — release sau commit/abort |
| Commit | `TX-10-001 COMMIT wait_total=0.0103s run_time=0.0490s` | **Tổng Wait Time** của transaction |
| Scenario | `===== END SCENARIO concurrency=100 avg_wait=0.8581s =====` | Tổng kết benchmark |

**Wait Time per transaction:**

- `wait=` trên từng dòng `GRANTED` — thời gian chờ cho từng lock
- `wait_total=` trên `COMMIT` / `ABORT` — tổng thời gian chờ của toàn transaction

---

## Failure scenarios

Chạy:

```powershell
python src/failure_demo.py
```

Chạy riêng từng scenario:

```powershell
python src/failure_demo.py --scenario site
python src/failure_demo.py --scenario timeout
```

### Scenario 1: Site failure (mô phỏng "kill Node B")

- Đánh dấu **B03 down** qua `set_site_status("B03", False)` (tương đương node unavailable).
- Transaction vẫn **acquire lock từ GLM trước**.
- Khi truy cập SQLite site B03 → `SITE_DOWN B03` → `ABORT` → `RELEASE`.
- Site được phục hồi: `SITE_UP B03`.

```
SITE_DOWN B03
FAIL-SITE-001 REQUEST WRITE A0019 ...
GLM_SERVER ... GRANTED WRITE A0019 wait=0.0006s
FAIL-SITE-001 ABORT ... reason=SITE_DOWN B03
GLM_SERVER ... RELEASE WRITE A0019
SITE_UP B03
```

### Scenario 2: Lock timeout

- Transaction A giữ WRITE lock trên hot account trong **1.2 giây**.
- Transaction B xin WRITE cùng account với `lock_timeout=0.2s`.
- GLM log `WAITING` → `TIMEOUT` → transaction B `ABORT`.

```
FAIL-HOLDER-001 HOLDING WRITE A0001 for 1.2s
FAIL-TIMEOUT-002 WAITING WRITE A0001 reason=writer=FAIL-HOLDER-001
FAIL-TIMEOUT-002 TIMEOUT WRITE A0001
FAIL-TIMEOUT-002 ABORT ... reason=timeout while waiting for WRITE lock
```

---

## Mô phỏng network latency

`DistributedBankDatabase` trong `site_database.py` mô phỏng độ trễ truy cập:

- **Local site** (cùng branch với `origin_branch`): ~1–4 ms
- **Remote site** (branch khác): ~6–15 ms

Đây là mô phỏng trên localhost, không phải cluster thật.

---

## Tài liệu đi kèm

| Tài liệu | Nội dung |
|----------|----------|
| [`docs/proposal.md`](docs/proposal.md) | Project proposal theo template |
| [`docs/design_document.md`](docs/design_document.md) | Kiến trúc, 2PL, fragmentation (~2 trang) |
| [`docs/analysis_report.md`](docs/analysis_report.md) | Phân tích bottleneck, lý thuyết Özsu & Valduriez |
| [`docs/demo_script.md`](docs/demo_script.md) | Kịch bản quay video 3–5 phút từng bước |

---

## Submission checklist

- [ ] Repository có README và hướng dẫn chạy rõ ràng
- [ ] `data/accounts.csv` — 1.000 accounts, schema đúng đề bài
- [ ] GLM chạy như process riêng (`glm_server.py` / log `GLM_SERVER pid=`)
- [ ] `output/simulation.log` — REQUEST, WAITING, GRANTED, RELEASE, `wait_total`
- [ ] `output/results.csv` — benchmark concurrency 10, 50, 100
- [ ] Charts bottleneck trong `output/*.png`
- [ ] `output/failure_demo.log` — site failure + lock timeout
- [ ] [`docs/analysis_report.md`](docs/analysis_report.md) — báo cáo lý thuyết
- [ ] [`docs/design_document.md`](docs/design_document.md) — design document
- [ ] [`docs/proposal.md`](docs/proposal.md) — project proposal
- [ ] Screen recording 3–5 phút theo [`docs/demo_script.md`](docs/demo_script.md)

---

## Trade-off tóm tắt

| Ưu điểm | Hạn chế |
|---------|---------|
| Đảm bảo correctness (Strict 2PL, serializability) | GLM là **bottleneck** khi contention cao |
| Thiết kế đơn giản, dễ chứng minh | GLM là **single point of failure** |
| Log queue và wait time minh bạch | Không scale horizontally như Distributed 2PL |

---

*Project #21 — Centralized 2-Phase Locking — Digital Banking Simulation*
