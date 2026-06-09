# Distributed C2PL Banking Simulation

Repository này là final deliverable cho môn Cơ sở dữ liệu phân tán. Project mô phỏng hệ thống ngân hàng số phân tán dùng **Centralized Two-Phase Locking (C2PL)** để điều phối truy cập đồng thời trên dữ liệu tài khoản được phân mảnh ngang theo chi nhánh.

## Thông Tin Project

| Mục | Nội dung |
| --- | --- |
| Đề tài | Centralized 2-Phase Locking for Distributed Digital Banking Sites |
| Lĩnh vực | Distributed concurrency control |
| Dataset | 1,000 bank accounts, 10 branch sites |
| Backend simulation | Python 3, SQLite, HTTP Global Lock Manager |
| Dashboard | Next.js, React, TypeScript |
| Thành viên | Nguyễn Trần Ngọc Duyên - N23DCCN016 |

## Mục Tiêu

Project chứng minh cách Centralized 2PL đảm bảo serializability trong môi trường có nhiều transaction đồng thời, đồng thời thể hiện trade-off của thiết kế này: **Global Lock Manager (GLM)** đơn giản và dễ kiểm soát nhưng trở thành bottleneck và single point of failure khi tải tăng.

Hệ thống bao gồm:

- 10 SQLite database site tương ứng `B01` đến `B10`.
- Dataset `accounts.csv` gồm 1,000 tài khoản với `AccountID`, `Balance`, `BranchID`.
- Phân mảnh ngang theo `BranchID`.
- GLM chạy như một HTTP server/process riêng trên `127.0.0.1:8765`.
- Mỗi transaction phải xin `READ` hoặc `WRITE` lock từ GLM trước khi đọc/ghi dữ liệu.
- Benchmark các mức concurrency `10`, `50`, `100`.
- Log lock request, queue, wait time, commit/abort.
- Dashboard trực quan để xem metrics, topology, logs và chạy simulation.

## Cấu Trúc Thư Mục

```text
finalProject/
|-- distributed-c2pl-banking/
|   |-- data/
|   |   |-- accounts.csv
|   |   |-- site_status.json
|   |   `-- sites/
|   |       |-- B01.db
|   |       |-- ...
|   |       `-- B10.db
|   |-- docs/
|   |   |-- proposal.md
|   |   |-- distributed_document_proposal.md
|   |   |-- design_document.md
|   |   `-- analysis_report.md
|   |-- output/
|   |   |-- results.csv
|   |   |-- simulation.log
|   |   |-- failure_demo.log
|   |   `-- *.png
|   |-- src/
|   |   |-- generate_dataset.py
|   |   |-- fragment_dataset.py
|   |   |-- lock_manager.py
|   |   |-- glm_server.py
|   |   |-- glm_client.py
|   |   |-- site_database.py
|   |   |-- transaction.py
|   |   |-- simulator.py
|   |   |-- analysis.py
|   |   |-- failure_demo.py
|   |   `-- self_check.py
|   |-- requirements.txt
|   `-- README.md
|-- banking-dashboard/
|   |-- src/app/
|   |-- src/components/
|   |-- package.json
|   `-- README.md
`-- README.md
```

## Yêu Cầu Cài Đặt

Cần có sẵn:

- Python 3.10 trở lên.
- Node.js 20 trở lên, khuyến nghị dùng bản LTS mới.
- npm.
- Git.

Python dependencies:

```powershell
cd distributed-c2pl-banking
python -m pip install -r requirements.txt
```

Dashboard dependencies:

```powershell
cd banking-dashboard
npm install
```

## Chạy Backend Simulation

Đi vào thư mục backend:

```powershell
cd distributed-c2pl-banking
```

Sinh dataset 1,000 tài khoản:

```powershell
python src/generate_dataset.py
```

Phân mảnh dataset thành 10 SQLite site:

```powershell
python src/fragment_dataset.py
```

Chạy benchmark đầy đủ với concurrency `10`, `50`, `100`:

```powershell
python src/simulator.py
```

Vẽ biểu đồ phân tích từ `output/results.csv`:

```powershell
python src/analysis.py
```

Chạy demo lỗi site và lock timeout:

```powershell
python src/failure_demo.py
```

Chạy kiểm tra end-to-end:

```powershell
python src/self_check.py
```

Sau khi chạy, các file quan trọng nằm trong `distributed-c2pl-banking/output/`:

- `results.csv`: metrics benchmark.
- `simulation.log`: log GLM, lock queue, wait time, commit/abort.
- `failure_demo.log`: demo site failure và lock timeout.
- `wait_time_chart.png`: concurrency vs average lock wait time.
- `throughput_chart.png`: concurrency vs throughput.
- `throughput_latency_chart.png`: throughput vs latency.
- `abort_rate_chart.png`: concurrency vs abort rate.

## Chạy GLM Riêng

Simulator có thể tự khởi động GLM nếu port `8765` chưa có server. Để chứng minh GLM là process riêng, có thể chạy bằng 2 terminal.

Terminal 1:

```powershell
cd distributed-c2pl-banking
python src/glm_server.py
```

Terminal 2:

```powershell
cd distributed-c2pl-banking
python src/simulator.py
```

GLM HTTP API mặc định:

| Method | Endpoint | Mô tả |
| --- | --- | --- |
| GET | `/health` | Kiểm tra GLM server |
| GET | `/locks` | Xem trạng thái lock hiện tại |
| POST | `/acquire` | Xin READ/WRITE lock |
| POST | `/release` | Nhả một lock |
| POST | `/release_all` | Nhả tất cả lock của transaction |

## Chạy Từng Scenario Hoặc Transaction

Chạy riêng benchmark concurrency 50:

```powershell
cd distributed-c2pl-banking
python src/simulator.py --concurrency 50
```

Chạy demo mode với delay lớn hơn để dễ quan sát log:

```powershell
python src/simulator.py --concurrency 10 --delay 0.1
```

Chạy custom transfer:

```powershell
python src/simulator.py --type custom --tx-type transfer --from-account A0001 --to-account A0050 --amount 50000
```

Chạy custom update:

```powershell
python src/simulator.py --type custom --tx-type update --account-id A0001 --delta 1000
```

Chạy riêng demo site failure:

```powershell
python src/failure_demo.py --scenario site
```

Chạy riêng demo lock timeout:

```powershell
python src/failure_demo.py --scenario timeout
```

## Chạy Dashboard

Dashboard đọc dữ liệu từ thư mục `distributed-c2pl-banking/output/` và có API để gọi Python simulator.

Từ thư mục gốc project:

```powershell
cd banking-dashboard
npm install
npm run dev
```

Mở trình duyệt tại:

```text
http://localhost:3000
```

Dashboard hiển thị:

- System overview và KPI benchmark.
- Throughput chart.
- Wait time chart.
- Network topology của GLM và 10 branch database.
- Control panel để chạy simulation.
- Live log stream từ `simulation.log` và `failure_demo.log`.

Lưu ý: dashboard gọi Python bằng lệnh `python` hoặc `../venv/Scripts/python.exe` nếu virtual environment này tồn tại. Nếu máy không nhận lệnh `python`, hãy cài Python và đảm bảo Python có trong `PATH`.

## Kiểm Thử Và Xác Minh

Lệnh kiểm tra nhanh:

```powershell
cd distributed-c2pl-banking
python src/self_check.py
```

Self-check bao gồm:

- Dataset có đúng 1,000 account.
- Dữ liệu được phân mảnh đúng theo branch.
- GLM server và client hoạt động.
- READ lock có thể shared, WRITE lock là exclusive.
- Lock timeout được phát hiện.
- Transfer không làm thay đổi tổng số dư toàn hệ thống.
- Site failure làm transaction abort và lock được release lại.

Kiểm tra dashboard build:

```powershell
cd banking-dashboard
npm run build
```

Kiểm tra lint:

```powershell
cd banking-dashboard
npm run lint
```

## Thiết Kế Chính

### Horizontal Fragmentation

Dữ liệu tài khoản được phân mảnh theo `BranchID`:

```text
B01 -> data/sites/B01.db
B02 -> data/sites/B02.db
...
B10 -> data/sites/B10.db
```

Mỗi site lưu bảng:

```sql
CREATE TABLE accounts (
    account_id TEXT PRIMARY KEY,
    balance INTEGER NOT NULL,
    branch_id TEXT NOT NULL
);
```

### Centralized Two-Phase Locking

Lock manager nằm trong `distributed-c2pl-banking/src/lock_manager.py`.

Cơ chế:

- `READ` lock là shared lock.
- `WRITE` lock là exclusive lock.
- Strict 2PL: transaction chỉ release lock sau `COMMIT` hoặc `ABORT`.
- Lock ordering theo `AccountID` để giảm nguy cơ deadlock.
- Timeout nếu transaction chờ lock quá lâu.
- Queue theo từng account để log và đo wait time.

### Transaction Types

Transfer:

- Xin `WRITE` lock trên source account.
- Xin `WRITE` lock trên destination account.
- Trừ tiền source và cộng tiền destination.
- Kiểm tra tổng balance trước/sau trong benchmark.

Update:

- Xin `WRITE` lock trên account cần update.
- Có thể xin thêm `READ` lock trên account dùng để check contention.
- Cập nhật balance bằng delta.

## Benchmark Metrics

`output/results.csv` gồm các cột:

| Cột | Ý nghĩa |
| --- | --- |
| `Concurrency` | Số transaction chạy đồng thời |
| `TotalTransactions` | Tổng số transaction của scenario |
| `TotalExecutionTime` | Tổng thời gian chạy scenario |
| `AverageWaitTime` | Thời gian chờ lock trung bình |
| `MaxWaitTime` | Thời gian chờ lock lớn nhất |
| `Throughput` | Số transaction thành công mỗi giây |
| `Success` | Số transaction commit |
| `Failed` | Số transaction abort/fail |
| `AbortRate` | Tỉ lệ abort |
| `InitialTotalBalance` | Tổng balance trước scenario |
| `FinalTotalBalance` | Tổng balance sau scenario |
| `CrossSiteTransactions` | Số transaction chạm nhiều site |
| `AverageQueueWait` | Thời gian chờ trung bình tại queue GLM |

Kết quả kỳ vọng khi tăng concurrency:

- `AverageWaitTime` tăng vì nhiều transaction cùng tranh lock trên hot accounts.
- `Throughput` có xu hướng giảm hoặc chậm lại khi GLM bị contention.
- Tổng balance trước/sau nên giữ nguyên với các transfer thành công.
- Log thể hiện rõ `REQUEST`, `WAITING`, `GRANTED`, `RELEASE`, `COMMIT`, `ABORT`.

## Failure Demo

`failure_demo.py` có 2 kịch bản:

1. Site failure:
   - Đánh dấu branch `B03` là down trong `site_status.json`.
   - Transaction vẫn xin lock từ GLM.
   - Khi truy cập site B03, transaction abort.
   - Lock được release trong finally block.

2. Lock timeout:
   - Một transaction giữ `WRITE` lock trong 1.2 giây.
   - Transaction khác xin `WRITE` lock cùng account với timeout 0.2 giây.
   - GLM log `WAITING`, sau đó `TIMEOUT`, transaction abort.

## Tài Liệu Kèm Theo

| File | Nội dung |
| --- | --- |
| `distributed-c2pl-banking/docs/proposal.md` | Project proposal |
| `distributed-c2pl-banking/docs/distributed_document_proposal.md` | Proposal/outline bổ sung |
| `distributed-c2pl-banking/docs/design_document.md` | Design document |
| `distributed-c2pl-banking/docs/analysis_report.md` | Báo cáo phân tích bottleneck và C2PL |
| `distributed-c2pl-banking/docs/*.docx` | Bản Word của proposal/design/analysis |

## Submission Checklist

- [x] GitHub/GitLab repository có code đầy đủ.
- [x] README tại thư mục gốc có hướng dẫn cài đặt và chạy project.
- [x] Backend Python simulation có dataset, fragmentation, GLM, transaction, benchmark.
- [x] Dashboard Next.js để quan sát metrics, topology và logs.
- [x] Có output benchmark trong `distributed-c2pl-banking/output/`.
- [x] Có log lock request queue và wait time.
- [x] Có failure demo cho site failure và lock timeout.
- [x] Có tài liệu proposal, design document và analysis report trong `docs/`.

## Troubleshooting

Nếu port `8765` đang bị chiếm:

- Dừng process GLM cũ, hoặc đổi process đang chạy trên port này.
- Simulator sẽ dùng GLM có sẵn nếu `/health` trả về thành công.

Nếu dashboard không chạy được simulation:

- Kiểm tra Python đã có trong `PATH`.
- Chạy thử trực tiếp `python src/simulator.py --concurrency 10` trong `distributed-c2pl-banking`.
- Đảm bảo chạy dashboard từ đúng thư mục `banking-dashboard`.

Nếu `analysis.py` báo thiếu `results.csv`:

```powershell
cd distributed-c2pl-banking
python src/simulator.py
python src/analysis.py
```

Nếu muốn reset dữ liệu site:

```powershell
cd distributed-c2pl-banking
python src/generate_dataset.py
python src/fragment_dataset.py
```

## Cách Chấm Nhanh

Thứ tự để reviewer clone và kiểm tra:

```powershell
git clone <repository-url>
cd finalProject

cd distributed-c2pl-banking
python -m pip install -r requirements.txt
python src/generate_dataset.py
python src/fragment_dataset.py
python src/simulator.py
python src/analysis.py
python src/failure_demo.py
python src/self_check.py

cd ..\banking-dashboard
npm install
npm run dev
```

Sau đó mở `http://localhost:3000` để xem dashboard.

