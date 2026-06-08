from __future__ import annotations

from pathlib import Path
import csv
import os


PROJECT_ROOT = Path(__file__).resolve().parents[1]
OUTPUT_DIR = PROJECT_ROOT / "output"
RESULTS_FILE = OUTPUT_DIR / "results.csv"
WAIT_TIME_CHART = OUTPUT_DIR / "wait_time_chart.png"
THROUGHPUT_CHART = OUTPUT_DIR / "throughput_chart.png"
THROUGHPUT_LATENCY_CHART = OUTPUT_DIR / "throughput_latency_chart.png"
ABORT_RATE_CHART = OUTPUT_DIR / "abort_rate_chart.png"
MPL_CACHE_DIR = OUTPUT_DIR / "matplotlib_cache"

MPL_CACHE_DIR.mkdir(parents=True, exist_ok=True)
os.environ.setdefault("MPLCONFIGDIR", str(MPL_CACHE_DIR))
for stale_lock_file in MPL_CACHE_DIR.glob("*.matplotlib-lock"):
    try:
        stale_lock_file.unlink()
    except OSError:
        pass

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt


def load_results() -> list[dict[str, float]]:
    if not RESULTS_FILE.exists():
        raise FileNotFoundError(
            f"Cannot find {RESULTS_FILE}. Please run simulator first: python src/simulator.py"
        )

    rows: list[dict[str, float]] = []
    with RESULTS_FILE.open("r", newline="", encoding="utf-8") as file:
        reader = csv.DictReader(file)
        for row in reader:
            rows.append(
                {
                    "Concurrency": float(row["Concurrency"]),
                    "AverageWaitTime": float(row["AverageWaitTime"]),
                    "Throughput": float(row["Throughput"]),
                    "AbortRate": float(row.get("AbortRate", 0.0)),
                }
            )
    return rows


def draw_line_chart(
    x_values: list[float],
    y_values: list[float],
    title: str,
    y_label: str,
    output_file: Path,
    color: str,
) -> None:
    plt.figure(figsize=(8, 5))
    plt.plot(x_values, y_values, marker="o", linewidth=2, color=color)
    plt.title(title)
    plt.xlabel("Concurrency level")
    plt.ylabel(y_label)
    plt.grid(True, linestyle="--", alpha=0.5)
    plt.xticks(x_values)
    plt.tight_layout()
    plt.savefig(output_file, dpi=150)
    plt.close()


def draw_throughput_latency_chart(rows: list[dict[str, float]], output_file: Path) -> None:
    throughput = [row["Throughput"] for row in rows]
    latency = [row["AverageWaitTime"] for row in rows]
    concurrency = [int(row["Concurrency"]) for row in rows]

    plt.figure(figsize=(8, 5))
    plt.plot(
        throughput,
        latency,
        marker="o",
        linewidth=2,
        color="#7c3aed",
        markersize=8,
    )
    for tx_per_sec, wait_seconds, level in zip(throughput, latency, concurrency):
        plt.annotate(
            f"C={level}",
            (tx_per_sec, wait_seconds),
            textcoords="offset points",
            xytext=(8, 6),
            fontsize=9,
            color="#4c1d95",
        )

    plt.title("Centralized 2PL: Throughput vs Latency Trade-off")
    plt.xlabel("Throughput (successful transactions / second)")
    plt.ylabel("Average lock wait time (seconds)")
    plt.grid(True, linestyle="--", alpha=0.5)
    plt.tight_layout()
    plt.savefig(output_file, dpi=150)
    plt.close()


def main() -> None:
    try:
        rows = load_results()
    except FileNotFoundError as exc:
        print(exc)
        return

    concurrency = [row["Concurrency"] for row in rows]
    OUTPUT_DIR.mkdir(parents=True, exist_ok=True)

    draw_line_chart(
        concurrency,
        [row["AverageWaitTime"] for row in rows],
        "Centralized 2PL: Concurrency vs Average Lock Wait Time",
        "Average wait time (seconds)",
        WAIT_TIME_CHART,
        "#2563eb",
    )
    draw_line_chart(
        concurrency,
        [row["Throughput"] for row in rows],
        "Centralized 2PL: Concurrency vs Throughput",
        "Throughput (successful transactions / second)",
        THROUGHPUT_CHART,
        "#16a34a",
    )
    draw_line_chart(
        concurrency,
        [row["AbortRate"] for row in rows],
        "Centralized 2PL: Concurrency vs Abort Rate",
        "Abort rate",
        ABORT_RATE_CHART,
        "#dc2626",
    )
    draw_throughput_latency_chart(rows, THROUGHPUT_LATENCY_CHART)

    print("Analysis finished.")
    print(f"Wait time chart: {WAIT_TIME_CHART}")
    print(f"Throughput chart: {THROUGHPUT_CHART}")
    print(f"Throughput vs latency chart: {THROUGHPUT_LATENCY_CHART}")
    print(f"Abort rate chart: {ABORT_RATE_CHART}")


if __name__ == "__main__":
    main()
