from __future__ import annotations

import json
from typing import Any
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen

from lock_manager import LockTimeoutError


DEFAULT_GLM_HOST = "127.0.0.1"
DEFAULT_GLM_PORT = 8765
DEFAULT_GLM_URL = f"http://{DEFAULT_GLM_HOST}:{DEFAULT_GLM_PORT}"


class GlobalLockManagerClient:
    """HTTP client with the same public interface used by transactions."""

    def __init__(self, base_url: str = DEFAULT_GLM_URL):
        self.base_url = base_url.rstrip("/")

    def acquire(self, transaction_id: str, account_id: str, lock_type: str, timeout: float = 10.0) -> float:
        payload = {
            "transaction_id": transaction_id,
            "account_id": account_id,
            "lock_type": lock_type,
            "timeout": timeout,
        }
        response = self._post("/acquire", payload, request_timeout=timeout + 5.0)
        #  ↑ request_timeout = timeout + 5.0 để cho HTTP request có thêm thời gian
        #    ngoài thời gian chờ lock (server cần thời gian xử lý + trả response)
        return float(response["wait_time"])

    def release(self, transaction_id: str, account_id: str) -> None:
        self._post("/release", {"transaction_id": transaction_id, "account_id": account_id})

    def release_all(self, transaction_id: str, held_locks: list[tuple[str, str]]) -> None:
        self._post("/release_all", {"transaction_id": transaction_id, "held_locks": held_locks})

    def health(self) -> dict[str, Any]:
        try:
            with urlopen(f"{self.base_url}/health", timeout=1.0) as response:
                return json.loads(response.read().decode("utf-8"))
        except (OSError, json.JSONDecodeError) as exc:
            raise ConnectionError(f"GLM server is not healthy at {self.base_url}") from exc

    def get_locks(self) -> dict[str, Any]:
        """Lay trang thai cac lock hien tai tu GLM server."""
        try:
            with urlopen(f"{self.base_url}/locks", timeout=1.0) as response:
                return json.loads(response.read().decode("utf-8"))
        except (OSError, json.JSONDecodeError) as exc:
            raise ConnectionError(f"GLM server is not reachable at {self.base_url}") from exc

    def _post(self, path: str, payload: dict[str, Any], request_timeout: float = 5.0) -> dict[str, Any]:
        # ... gửi HTTP POST request ...
        data = json.dumps(payload).encode("utf-8")
        request = Request(
            f"{self.base_url}{path}",
            data=data,
            headers={"Content-Type": "application/json"},
            method="POST",
        )
        try:
            with urlopen(request, timeout=request_timeout) as response:
                return json.loads(response.read().decode("utf-8"))
        except HTTPError as exc:
            error_payload = self._read_error(exc)
            message = str(error_payload.get("error", exc))
            if exc.code == 408 or error_payload.get("error_type") == "LockTimeoutError":
                raise LockTimeoutError(message) from exc
                # ↑ Chuyển HTTP error thành LockTimeoutError
                #   → Transaction code xử lý giống như gọi trực tiếp GLM
            raise RuntimeError(f"GLM request failed: HTTP {exc.code}: {message}") from exc
        except (URLError, TimeoutError, OSError) as exc:
            raise ConnectionError(f"Cannot reach GLM server at {self.base_url}") from exc
        except json.JSONDecodeError as exc:
            raise RuntimeError("GLM server returned invalid JSON") from exc

    def _read_error(self, exc: HTTPError) -> dict[str, Any]:
        try:
            return json.loads(exc.read().decode("utf-8"))
        except (OSError, json.JSONDecodeError):
            return {"error": str(exc)}
