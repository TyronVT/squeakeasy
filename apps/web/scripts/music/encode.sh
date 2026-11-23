#!/usr/bin/env bash
# Encode the soundtrack masters into apps/web/public/music (see src/audio/music.ts).
# Each track is gain-matched to -18 LUFS integrated (linear gain, no compression) and written as
# <name>.webm (Opus 96k) plus <name>.m4a (AAC 128k, for browsers without WebM Opus).
# Usage: scripts/music/encode.sh <dir with the masters>   (needs ffmpeg)
set -euo pipefail
SRC=${1:?usage: encode.sh <source dir>}
OUT="$(cd "$(dirname "$0")/../.." && pwd)/public/music"
TARGET=-18
mkdir -p "$OUT"
for f in "$SRC"/*.m4a "$SRC"/*.wav "$SRC"/*.flac; do
  [ -e "$f" ] || continue
  name=$(basename "${f%.*}")
  lufs=$(ffmpeg -hide_banner -nostats -i "$f" -af ebur128 -f null - 2>&1 | awk '/I:/ {v=$2} END {print v}')
  gain=$(awk -v t="$TARGET" -v l="$lufs" 'BEGIN { printf "%.2f", t - l }')
  echo "$name: $lufs LUFS, gain ${gain} dB"
  af="volume=${gain}dB,alimiter=limit=0.94:level=disabled"
  ffmpeg -hide_banner -loglevel error -y -i "$f" -map_metadata -1 -vn -af "$af" -c:a libopus -b:a 96k "$OUT/$name.webm"
  ffmpeg -hide_banner -loglevel error -y -i "$f" -map_metadata -1 -vn -af "$af" -ar 44100 -c:a aac -b:a 128k -movflags +faststart "$OUT/$name.m4a"
done
