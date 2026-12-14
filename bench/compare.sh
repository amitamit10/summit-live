#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
original=$(mktemp -d)
trap 'rm -rf -- "$original"' EXIT
git archive baseline-v2 summit@local | tar -x -C "$original"
for version in before after; do
    dir=summit@local
    if [ "$version" = before ]; then dir="$original/summit@local"; fi
    for scene in day rain night covered; do
        SUMMIT_SCENE="$scene" bench/run.sh "$dir"
    done | tee "bench/$version.jsonl"
done
