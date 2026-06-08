import { NextResponse } from "next/server";
import fs from "fs";
import path from "path";

const SITE_STATUS_FILE = path.join(
  process.cwd(),
  "..",
  "distributed-c2pl-banking",
  "data",
  "site_status.json"
);

const BRANCH_IDS = Array.from({ length: 10 }, (_, i) => `B${String(i + 1).padStart(2, "0")}`);

function defaultStatus(): Record<string, boolean> {
  return Object.fromEntries(BRANCH_IDS.map((id) => [id, true]));
}

function readStatus(): Record<string, boolean> {
  const status = defaultStatus();
  if (!fs.existsSync(SITE_STATUS_FILE)) {
    fs.mkdirSync(path.dirname(SITE_STATUS_FILE), { recursive: true });
    fs.writeFileSync(SITE_STATUS_FILE, JSON.stringify(status, null, 2) + "\n", "utf-8");
    return status;
  }

  try {
    const stored = JSON.parse(fs.readFileSync(SITE_STATUS_FILE, "utf-8")) as Record<string, boolean>;
    for (const id of BRANCH_IDS) {
      if (typeof stored[id] === "boolean") {
        status[id] = stored[id];
      }
    }
  } catch {
    // keep defaults
  }
  return status;
}

function writeStatus(status: Record<string, boolean>): void {
  fs.mkdirSync(path.dirname(SITE_STATUS_FILE), { recursive: true });
  const payload = Object.fromEntries(BRANCH_IDS.map((id) => [id, status[id] ?? true]));
  fs.writeFileSync(SITE_STATUS_FILE, JSON.stringify(payload, null, 2) + "\n", "utf-8");
}

function toApiStatus(status: Record<string, boolean>): Record<string, "up" | "down"> {
  return Object.fromEntries(
    BRANCH_IDS.map((id) => [id, status[id] ? "up" : "down"])
  ) as Record<string, "up" | "down">;
}

export async function GET() {
  try {
    const status = readStatus();
    return NextResponse.json({ branches: toApiStatus(status) });
  } catch (error: unknown) {
    const err = error as Error;
    return NextResponse.json({ error: err.message || "Failed to read fault status" }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const { branchId, status: requestedStatus } = body as {
      branchId?: string;
      status?: "up" | "down";
    };

    if (!branchId || !BRANCH_IDS.includes(branchId)) {
      return NextResponse.json({ error: "Invalid branchId. Use B01–B10." }, { status: 400 });
    }
    if (requestedStatus !== "up" && requestedStatus !== "down") {
      return NextResponse.json({ error: 'Invalid status. Use "up" or "down".' }, { status: 400 });
    }

    const status = readStatus();
    status[branchId] = requestedStatus === "up";
    writeStatus(status);

    return NextResponse.json({
      ok: true,
      branchId,
      status: requestedStatus,
      branches: toApiStatus(status),
    });
  } catch (error: unknown) {
    const err = error as Error;
    return NextResponse.json({ error: err.message || "Failed to update fault status" }, { status: 500 });
  }
}
