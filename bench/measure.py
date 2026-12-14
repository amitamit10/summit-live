import json, os, sys, time
from pathlib import Path

proc = Path("/proc") / sys.argv[1]


def sample():
    fields = (proc / "stat").read_text().rsplit(")", 1)[1].split()
    mem = {
        s.split(":")[0]: int(s.split()[1])
        for s in (proc / "smaps_rollup").read_text().splitlines()[1:]
    }
    return (
        time.monotonic(),
        sum(map(int, fields[11:13])) / os.sysconf("SC_CLK_TCK"),
        mem,
    )


start = sample()
for index in range(int(os.getenv("SUMMIT_SAMPLES", "4"))):
    time.sleep(5)
    end = sample()
    print(
        json.dumps(
            dict(
                scene=os.getenv("SUMMIT_SCENE", "day"),
                trial=int(os.getenv("SUMMIT_ROUND", "1")),
                interval=index + 1,
                elapsed=round(end[0] - start[0], 4),
                cpu_seconds=round(end[1] - start[1], 4),
                cpu=round(100 * (end[1] - start[1]) / (end[0] - start[0]), 2),
                rss=round(end[2]["Rss"] / 1024, 2),
                pss=round(end[2]["Pss"] / 1024, 2),
            )
        ),
        flush=True,
    )
    start = end
