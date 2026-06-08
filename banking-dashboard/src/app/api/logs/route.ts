import { NextResponse } from "next/server";
import fs from "fs";
import path from "path";

const OUTPUT_DIR = path.join(process.cwd(), "..", "distributed-c2pl-banking", "output");
const LOG_FILES = [
  path.join(OUTPUT_DIR, "simulation.log"),
  path.join(OUTPUT_DIR, "failure_demo.log"),
];

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const limitParam = searchParams.get("limit");
  const limit = limitParam ? parseInt(limitParam, 10) : 200;

  try {
    let lines: string[] = [];

    const allLines: string[] = [];
    for (const logFile of LOG_FILES) {
      if (fs.existsSync(logFile)) {
        const content = fs.readFileSync(logFile, "utf-8");
        allLines.push(...content.split("\n").filter((l) => l.trim().length > 0));
      }
    }

    if (allLines.length > 0) {
      lines = allLines.slice(-limit);
    } else {
      // Mock log lines
      lines = [
        "[2026-06-05 23:33:49.932] GLM_SERVER pid=27712 START host=127.0.0.1 port=8765",
        "[2026-06-05 23:33:50.179] ===== START SCENARIO concurrency=10 =====",
        "[2026-06-05 23:33:50.183] TX-10-001 BEGIN FROM_BRANCH B09 TRANSFER amount=217784 from=A0021 to=A0007",
        "[2026-06-05 23:33:50.192] GLM_SERVER pid=27712 TX-10-001 REQUEST WRITE A0007 queue_position=1",
        "[2026-06-05 23:33:50.193] GLM_SERVER pid=27712 TX-10-001 GRANTED WRITE A0007 wait=0.0011s",
        "[2026-06-05 23:33:50.206] GLM_SERVER pid=27712 TX-10-010 WAITING READ A0018 queue_position=1 reason=writer=TX-10-007",
        "[2026-06-05 23:33:50.243] TX-10-004 COMMIT wait_total=0.0142s run_time=0.0597s",
        "[2026-06-05 23:33:50.444] ===== END SCENARIO concurrency=10 success=10 failed=0 avg_wait=0.0448s throughput=42.54 tx/s =====",
        "[2026-06-05 23:33:50.531] ===== START SCENARIO concurrency=50 =====",
        "[2026-06-05 23:33:50.545] TX-50-001 BEGIN FROM_BRANCH B02 TRANSFER amount=52544 from=A0022 to=A0008",
        "[2026-06-05 23:33:51.717] ===== END SCENARIO concurrency=50 success=50 failed=0 avg_wait=0.4502s throughput=42.16 tx/s =====",
        "[2026-06-05 23:33:51.800] ===== START SCENARIO concurrency=100 =====",
        "[2026-06-05 23:33:54.538] ===== END SCENARIO concurrency=100 success=100 failed=0 avg_wait=0.9336s throughput=36.52 tx/s =====",
        "[2026-06-05 23:33:54.540] GLM_SERVER pid=27712 STOP",
      ];
    }

    return NextResponse.json({ lines });
  } catch {
    return NextResponse.json({ error: "Failed to read logs" }, { status: 500 });
  }
}
