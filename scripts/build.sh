#!/bin/sh
# Compiles the program into web/globe.wasm; web/ is then the whole site.
set -eu
cd "$(dirname "$0")/.."
blood pkg fetch
blood build page --emit cdylib --target wasm32-unknown-unknown -o web/globe.wasm
