#!/bin/sh
# Every check: types, style, tests and the build for the browser.
set -eu
cd "$(dirname "$0")/.."
blood pkg fetch
blood check
found=$(find scene page -name '*.blood' ! -name package.blood -exec blood lint {} +)
echo "$found"
echo "$found" | grep -q '^ok: 0 lint findings' || exit 1
blood test
sh scripts/build.sh
