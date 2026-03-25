from __future__ import annotations

import re
import statistics
from typing import Any


def run_python_task(task_text: str) -> dict[str, Any]:
    numbers = [float(n) for n in re.findall(r"-?\d+(?:\.\d+)?", task_text)]

    if not numbers:
        return {
            "type": "analysis",
            "message": "No explicit numbers found. Provide sample financial assumptions for deeper calculations.",
        }

    result: dict[str, Any] = {
        "type": "numeric_summary",
        "count": len(numbers),
        "sum": sum(numbers),
        "mean": statistics.fmean(numbers),
        "min": min(numbers),
        "max": max(numbers),
    }

    if len(numbers) > 1:
        result["stdev"] = statistics.pstdev(numbers)

    return result
