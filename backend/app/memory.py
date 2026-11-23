"""Process memory reporting for deployment logs."""

import sys
from pathlib import Path


def get_rss_mb() -> float:
    """Return resident set size in megabytes."""
    try:
        status = Path("/proc/self/status").read_text(encoding="utf-8")
    except OSError:
        status = ""

    for line in status.splitlines():
        if line.startswith("VmRSS:"):
            try:
                return int(line.split()[1]) / 1024
            except (IndexError, ValueError):
                break

    try:
        import resource
    except ImportError:
        return 0.0

    divisor = 1024 * 1024 if sys.platform == "darwin" else 1024
    return resource.getrusage(resource.RUSAGE_SELF).ru_maxrss / divisor
