# Distributed C2PL Banking Backend

Đây là backend Python cho project **Distributed C2PL Banking Simulation**. Xem README ở thư mục gốc repository để có hướng dẫn đầy đủ cho cả backend và dashboard.

## Chức Năng

- Sinh dataset 1,000 tài khoản ngân hàng.
- Phân mảnh ngang dữ liệu theo `BranchID` vào 10 SQLite site `B01.db` đến `B10.db`.
- Chạy Global Lock Manager (GLM) như HTTP server riêng trên `127.0.0.1:8765`.
- Mô phỏng transaction dùng Centralized 2PL với `READ` và `WRITE` lock.
- Benchmark concurrency `10`, `50`, `100`.
- Ghi log lock queue, wait time, commit/abort.
- Sinh chart phân tích bottleneck.
- Demo site failure và lock timeout.

## Cài Đặt

```powershell
cd distributed-c2pl-banking
python -m pip install -r requirements.txt
```

## Chạy Nhanh

```powershell
python src/generate_dataset.py
python src/fragment_dataset.py
python src/simulator.py
python src/analysis.py
python src/failure_demo.py
python src/self_check.py
```

## Chạy GLM Riêng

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

## Lệnh Thường Dùng

```powershell
# Chạy một mức concurrency
python src/simulator.py --concurrency 50

# Demo mode để log dễ quan sát hơn
python src/simulator.py --concurrency 10 --delay 0.1

# Custom transfer
python src/simulator.py --type custom --tx-type transfer --from-account A0001 --to-account A0050 --amount 50000

# Custom update
python src/simulator.py --type custom --tx-type update --account-id A0001 --delta 1000

# Site failure demo
python src/failure_demo.py --scenario site

# Lock timeout demo
python src/failure_demo.py --scenario timeout
```

## Output

- `output/results.csv`: benchmark metrics.
- `output/simulation.log`: GLM request, waiting queue, granted lock, release, commit/abort.
- `output/failure_demo.log`: site failure và timeout demo.
- `output/wait_time_chart.png`: concurrency vs average lock wait time.
- `output/throughput_chart.png`: concurrency vs throughput.
- `output/throughput_latency_chart.png`: throughput vs latency.
- `output/abort_rate_chart.png`: concurrency vs abort rate.

