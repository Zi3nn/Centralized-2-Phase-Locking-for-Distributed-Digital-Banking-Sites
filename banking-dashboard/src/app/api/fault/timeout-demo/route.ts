import { NextResponse } from "next/server";
import { execFile } from "child_process";
import { promisify } from "util";
import path from "path";
import fs from "fs";

const execFilePromise = promisify(execFile);

export async function POST() {
  try {
    const venvPython = path.join(process.cwd(), "..", "venv", "Scripts", "python.exe");
    const pythonExecutable = fs.existsSync(venvPython) ? venvPython : "python";
    const backendDir = path.join(process.cwd(), "..", "distributed-c2pl-banking");
    const logFile = path.join(backendDir, "output", "simulation.log");

    const args = [
      "src/failure_demo.py",
      "--scenario",
      "timeout",
      "--log-file",
      logFile,
    ];

    const { stdout, stderr } = await execFilePromise(pythonExecutable, args, {
      cwd: backendDir,
      timeout: 30000,
    });

    return NextResponse.json({
      status: "success",
      message: "Lock timeout demo completed",
      stdout: stdout.trim(),
      stderr: stderr?.trim() || "",
    });
  } catch (error: unknown) {
    const err = error as Error & { stderr?: string };
    return NextResponse.json(
      {
        status: "error",
        message: err.message || "Failed to run lock timeout demo",
        stderr: err.stderr || "",
      },
      { status: 500 }
    );
  }
}
