import { NextResponse } from "next/server";

const GLM_LOCKS_URL = "http://127.0.0.1:8765/locks";

export async function GET() {
  try {
    const res = await fetch(GLM_LOCKS_URL, {
      cache: "no-store",
      signal: AbortSignal.timeout(800),
    });

    if (!res.ok) {
      return NextResponse.json({ status: "inactive", locks: {} });
    }

    const data = await res.json();
    return NextResponse.json(data);
  } catch {
    // GLM server is offline or unreachable — return gracefully
    return NextResponse.json({ status: "inactive", locks: {} });
  }
}
