import { NextResponse } from "next/server";
import { execFile } from "child_process";
import { promisify } from "util";
import path from "path";
import fs from "fs";

const execFilePromise = promisify(execFile);

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function parseJsonFromStdout(stdout: string): any {
  const lines = stdout.trim().split(/\r?\n/);
  for (let i = lines.length - 1; i >= 0; i--) {
    const line = lines[i].trim();
    if (line.startsWith("{") && line.endsWith("}")) {
      try {
        return JSON.parse(line);
      } catch {
        // ignore
      }
    }
  }
  throw new Error("No JSON object found in stdout");
}

export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => ({}));
    const { concurrency, type } = body as { concurrency?: number; type?: string };

    // Resolve python executable path
    // Under windows workspace, we might have python in the virtual environment
    const venvPython = path.join(process.cwd(), "..", "venv", "Scripts", "python.exe");
    const pythonExecutable = fs.existsSync(venvPython) ? venvPython : "python";
    const backendDir = path.join(process.cwd(), "..", "distributed-c2pl-banking");

    if (type === "custom") {
      const { txType, fromAccount, toAccount, amount, accountId, delta } = body as {
        txType?: string;
        fromAccount?: string;
        toAccount?: string;
        amount?: string;
        accountId?: string;
        delta?: string;
      };

      const args = ["src/simulator.py", "--type", "custom", "--tx-type", txType || ""];
      if (txType === "transfer") {
        args.push("--from-account", fromAccount || "", "--to-account", toAccount || "", "--amount", amount || "");
      } else {
        args.push("--account-id", accountId || "", "--delta", delta || "");
      }

      const { stdout } = await execFilePromise(pythonExecutable, args, { cwd: backendDir });
      try {
        const result = parseJsonFromStdout(stdout);
        return NextResponse.json(result);
      } catch {
        return NextResponse.json({
          status: "error",
          message: "Failed to parse transaction output",
          stdout: stdout,
        });
      }
    }

    const level = concurrency ?? 10;
    const args = ["src/simulator.py", "--concurrency", level.toString()];
    const { stdout } = await execFilePromise(pythonExecutable, args, { cwd: backendDir });

    try {
      const result = parseJsonFromStdout(stdout);
      return NextResponse.json(result);
    } catch {
      return NextResponse.json({
        status: "error",
        message: "Failed to parse simulation output",
        stdout: stdout,
      });
    }
  } catch (error: unknown) {
    const err = error as Error & { stderr?: string };
    return NextResponse.json({
      status: "error",
      message: err.message || "An error occurred during simulation execution",
      stderr: err.stderr || "",
    }, { status: 500 });
  }
}
