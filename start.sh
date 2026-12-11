#!/usr/bin/env bash
set -euo pipefail

if [[ ! -x target/release/pixelflow ]]; then
  echo "Building PixelFlow in release mode..."
  cargo build --release
fi

exec ./target/release/pixelflow
