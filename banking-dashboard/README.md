# Banking Dashboard

Dashboard Next.js cho project **Distributed C2PL Banking Simulation**. Dashboard đọc benchmark output từ backend Python và có API gọi simulator để chạy scenario trực tiếp từ giao diện.

## Chức Năng

- System overview cho C2PL banking simulation.
- KPI cards cho throughput, wait time, total transactions và abort rate.
- Charts cho throughput và wait time.
- Network topology của GLM và 10 branch database sites.
- Control panel để chạy simulation/custom transaction.
- Live log stream từ `distributed-c2pl-banking/output/simulation.log` và `failure_demo.log`.

## Cài Đặt

Từ thư mục dashboard:

```powershell
cd banking-dashboard
npm install
```

## Chạy Development Server

```powershell
npm run dev
```

Mở:

```text
http://localhost:3000
```

## Build Và Lint

```powershell
npm run build
npm run lint
```

## Kết Nối Backend

Dashboard giả định cấu trúc repository như sau:

```text
finalProject/
|-- banking-dashboard/
`-- distributed-c2pl-banking/
```

API routes sẽ đọc hoặc chạy file trong `../distributed-c2pl-banking`. Khi bấm chạy simulation trên UI, dashboard gọi:

```text
python ../distributed-c2pl-banking/src/simulator.py
```

Nếu có virtual environment tại `../venv/Scripts/python.exe`, dashboard sẽ ưu tiên dùng Python trong venv đó.

Trước khi dùng dashboard, nên chạy backend ít nhất một lần:

```powershell
cd ..\distributed-c2pl-banking
python -m pip install -r requirements.txt
python src/generate_dataset.py
python src/fragment_dataset.py
python src/simulator.py
```

