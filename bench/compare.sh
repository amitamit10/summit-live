#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
tmp=$(mktemp -d)
trap 'rm -rf -- "$tmp"' EXIT
git archive v3.0.0 summit@local | tar -x -C "$tmp"
# Historical comparison pinned to both published releases.
mkdir "$tmp/current"
git archive v4.0.0 summit@local | tar -x --strip-components=1 -C "$tmp/current"
out=${1:-bench/results}
mkdir -p "$out"
export SUMMIT_SAMPLES=4
profiles=(v3 v4 eco)
for round in 1 2 3; do
    export SUMMIT_ROUND="$round"
    for scene in day rain night covered; do
        for step in 0 1 2; do
            profile=${profiles[$(((round - 1 + step) % 3))]}
            dir="$tmp/current"
            if [ "$profile" = v3 ]; then dir="$tmp/summit@local"; fi
            echo "Round $round · $scene · $profile" >&2
            SUMMIT_PROFILE="$profile" SUMMIT_SCENE="$scene" bench/run.sh "$dir" |
                tee -a "$tmp/$profile.jsonl"
        done
    done
done
for name in "${profiles[@]}"; do
    cp "$tmp/$name.jsonl" "$out/$name.jsonl"
done
python3 bench/report.py "$out"
