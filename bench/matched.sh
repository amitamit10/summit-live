#!/usr/bin/env bash
# Control for the lower default frame rates in a second set of paired sessions.
set -euo pipefail
cd "$(dirname "$0")/.."
tmp=$(mktemp -d)
trap 'rm -rf -- "$tmp"' EXIT
git archive v3.0.0 summit@local | tar -x -C "$tmp"
mkdir "$tmp/current"
git archive v4.0.0 summit@local | tar -x --strip-components=1 -C "$tmp/current"
out=${1:-bench/results}
mkdir -p "$out"
export SUMMIT_SAMPLES=4
for round in 1 2 3; do
    export SUMMIT_ROUND="$round"
    for scene in day rain night; do
        order=(v3 matched)
        if [ "$round" = 2 ]; then order=(matched v3); fi
        for profile in "${order[@]}"; do
            dir="$tmp/current"
            if [ "$profile" = v3 ]; then dir="$tmp/summit@local"; fi
            echo "Round $round · $scene · $profile" >&2
            SUMMIT_PROFILE="$profile" SUMMIT_SCENE="$scene" bench/run.sh "$dir" |
                tee -a "$tmp/$profile.jsonl"
        done
    done
done
cp "$tmp/v3.jsonl" "$out/matched-v3.jsonl"
cp "$tmp/matched.jsonl" "$out/matched-v4.jsonl"
python3 bench/report.py --matched "$out"
