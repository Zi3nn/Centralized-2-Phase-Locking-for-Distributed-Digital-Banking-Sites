import { NextResponse } from "next/server";
import fs from "fs";
import path from "path";

const ACCOUNTS_FILE = path.join(
  process.cwd(),
  "..",
  "distributed-c2pl-banking",
  "data",
  "accounts.csv"
);

export async function GET() {
  try {
    if (!fs.existsSync(ACCOUNTS_FILE)) {
      return NextResponse.json({ accounts: {} });
    }

    const content = fs.readFileSync(ACCOUNTS_FILE, "utf-8");
    const lines = content.split("\n").filter((l) => l.trim().length > 0);
    const accounts: Record<string, string> = {};

    for (let i = 1; i < lines.length; i++) {
      const [accountId, , branchId] = lines[i].split(",");
      if (accountId && branchId) {
        accounts[accountId.trim()] = branchId.trim();
      }
    }

    return NextResponse.json({ accounts });
  } catch (error: unknown) {
    const err = error as Error;
    return NextResponse.json({ error: err.message || "Failed to read accounts" }, { status: 500 });
  }
}
