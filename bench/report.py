"""Summarize the raw 1080p GNOME process samples."""

import json
from pathlib import Path
from statistics import median


def load(version):
    rows = [
        json.loads(line)
        for line in Path(__file__)
        .with_name(version + ".jsonl")
        .read_text()
        .splitlines()
    ]
    assert len(rows) == 12
    result = {}
    for scene in ["day", "rain", "night", "covered"]:
        group = [row for row in rows if row["scene"] == scene]
        assert len(group) == 3
        result[scene] = [median(v[k] for v in group) for k in ("cpu", "rss", "pss")]
    return result


a, b = load("before"), load("after")
print(
    "| Scene | CPU before | CPU after | CPU decrease | RSS before → after | PSS before → after |"
)
print("|---|---:|---:|---:|---:|---:|")
for scene in a:
    x, m, p = a[scene]
    y, n, q = b[scene]
    print(
        f"| {scene.title()} | {x:.2f}% | {y:.2f}% | {100*(1-y/x):.1f}% | {m:.1f} → {n:.1f} | {p:.1f} → {q:.1f} |"
    )
