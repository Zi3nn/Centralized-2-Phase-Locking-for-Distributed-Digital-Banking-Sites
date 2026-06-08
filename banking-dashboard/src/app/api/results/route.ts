import { NextResponse } from "next/server";
import fs from "fs";
import path from "path";
import { parse } from "csv-parse/sync";

const RESULTS_CSV = path.join(
  process.cwd(),
  "..",
  "distributed-c2pl-banking",
  "output",
  "results.csv"
);

export async function GET() {
  try {
    if (!fs.existsSync(RESULTS_CSV)) {
      // Return mock data if file not found
      return NextResponse.json([
        {
          Concurrency: 10,
          TotalTransactions: 10,
          TotalExecutionTime: 0.2351,
          AverageWaitTime: 0.0448,
          MaxWaitTime: 0.1682,
          Throughput: 42.5359,
          Success: 10,
          Failed: 0,
          AbortRate: 0.0,
          CrossSiteTransactions: 10,
        },
        {
          Concurrency: 50,
          TotalTransactions: 50,
          TotalExecutionTime: 1.186,
          AverageWaitTime: 0.4502,
          MaxWaitTime: 1.0161,
          Throughput: 42.1573,
          Success: 50,
          Failed: 0,
          AbortRate: 0.0,
          CrossSiteTransactions: 50,
        },
        {
          Concurrency: 100,
          TotalTransactions: 100,
          TotalExecutionTime: 2.7382,
          AverageWaitTime: 0.9336,
          MaxWaitTime: 2.3552,
          Throughput: 36.5209,
          Success: 100,
          Failed: 0,
          AbortRate: 0.0,
          CrossSiteTransactions: 100,
        },
      ]);
    }

    const content = fs.readFileSync(RESULTS_CSV, "utf-8");
    const records = parse(content, {
      columns: true,
      skip_empty_lines: true,
      cast: true,
    });
    return NextResponse.json(records);
  } catch {
    return NextResponse.json({ error: "Failed to read results" }, { status: 500 });
  }
}
