from __future__ import annotations

from datetime import datetime
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import argparse
import json
import os
import threading
from typing import Any

from glm_client import DEFAULT_GLM_HOST, DEFAULT_GLM_PORT
from lock_manager import GlobalLockManager, LockTimeoutError


class EventLogger:
    def __init__(self, log_file: Path | None = None, echo: bool = True):
        self.log_file = log_file
        self.echo = echo
        self._lock = threading.Lock()
        if self.log_file:
            self.log_file.parent.mkdir(parents=True, exist_ok=True)

    def __call__(self, message: str) -> None:
        timestamp = datetime.now().strftime("%Y-%m-%d %H:%M:%S.%f")[:-3]
        line = f"[{timestamp}] GLM_SERVER pid={os.getpid()} {message}"
        with self._lock:
            if self.echo:
                print(line, flush=True)
            if self.log_file:
                with self.log_file.open("a", encoding="utf-8") as file:
                    file.write(line + "\n")


class GLMRequestHandler(BaseHTTPRequestHandler):
    server_version = "GLMHTTP/1.0"

    def do_GET(self) -> None:
        if self.path == "/health":
            self._send_json(200, {"status": "ok", "pid": os.getpid()})
            return
        if self.path == "/locks":
            status = self.glm.get_status()
            self._send_json(200, {"status": "active", "locks": status})
            return
        self._send_json(404, {"error": "not found"})

    def do_POST(self) -> None:
        try:
            payload = self._read_json()
            if self.path == "/acquire":
                self._handle_acquire(payload)
            elif self.path == "/release":
                self._handle_release(payload)
            elif self.path == "/release_all":
                self._handle_release_all(payload)
            else:
                self._send_json(404, {"error": "not found"})
        except LockTimeoutError as exc:
            self._send_json(408, {"error_type": "LockTimeoutError", "error": str(exc)})
            #  ↑ HTTP 408 = Request Timeout
            #  Client nhận 408 → biết lock timeout → transaction ABORT
        except (KeyError, TypeError, ValueError, json.JSONDecodeError) as exc:
            self._send_json(400, {"error": str(exc)})
        except Exception as exc:
            self._send_json(500, {"error": str(exc)})

    def log_message(self, _format: str, *_args: Any) -> None:
        return

    @property
    def glm(self) -> GlobalLockManager:
        return self.server.glm  # type: ignore[attr-defined]

    def _handle_acquire(self, payload: dict[str, Any]) -> None:
        wait_time = self.glm.acquire(
            str(payload["transaction_id"]),
            str(payload["account_id"]),
            str(payload["lock_type"]),
            timeout=float(payload.get("timeout", 10.0)),
        )
        self._send_json(200, {"status": "granted", "wait_time": wait_time})

    def _handle_release(self, payload: dict[str, Any]) -> None:
        self.glm.release(str(payload["transaction_id"]), str(payload["account_id"]))
        self._send_json(200, {"status": "released"})

    def _handle_release_all(self, payload: dict[str, Any]) -> None:
        held_locks = [(str(account_id), str(lock_type)) for account_id, lock_type in payload.get("held_locks", [])]
        self.glm.release_all(str(payload["transaction_id"]), held_locks)
        self._send_json(200, {"status": "released"})

    def _read_json(self) -> dict[str, Any]:
        content_length = int(self.headers.get("Content-Length", "0"))
        raw_body = self.rfile.read(content_length)
        payload = json.loads(raw_body.decode("utf-8") if raw_body else "{}")
        if not isinstance(payload, dict):
            raise ValueError("JSON body must be an object")
        return payload

    def _send_json(self, status_code: int, payload: dict[str, Any]) -> None:
        body = json.dumps(payload).encode("utf-8")
        self.send_response(status_code)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)


class GLMHTTPServer(ThreadingHTTPServer):
    daemon_threads = True       # Thread tự dọn dẹp khi server tắt

    def __init__(self, server_address: tuple[str, int], logger: EventLogger):
        super().__init__(server_address, GLMRequestHandler)
        self.glm = GlobalLockManager(logger=logger)
        # ↑ Mỗi server có DUY NHẤT 1 instance GlobalLockManager
        #   → Tất cả transaction dù ở branch nào đều dùng chung GLM này
        #   → Đây là "Centralized" Lock Manager


def main() -> None:
    parser = argparse.ArgumentParser(description="Run the Global Lock Manager HTTP server.")
    parser.add_argument("--host", default=os.environ.get("GLM_HOST", DEFAULT_GLM_HOST))
    parser.add_argument("--port", type=int, default=int(os.environ.get("GLM_PORT", DEFAULT_GLM_PORT)))
    args = parser.parse_args()

    log_file = os.environ.get("GLM_LOG_FILE")
    echo = os.environ.get("GLM_ECHO", "1") != "0"
    logger = EventLogger(Path(log_file) if log_file else None, echo=echo)
    server = GLMHTTPServer((args.host, args.port), logger)
    logger(f"START host={args.host} port={args.port}")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        logger("STOP")
        server.server_close()


if __name__ == "__main__":
    main()
