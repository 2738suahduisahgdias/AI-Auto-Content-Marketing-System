#!/usr/bin/env bash
# 从官方 gallery-media release 下载 214 条样片到 media/<styleKey>/preview.mp4。
set -euo pipefail
cd "$(dirname "$0")/.."

keys="$(node -e "const fs=require('fs');for(const i of JSON.parse(fs.readFileSync('catalog/catalog.json','utf8')))console.log(i.shotcraft.styleKey)")"
mkdir -p media
cd media
echo "$keys" | xargs -P 8 -I{} sh -c 'mkdir -p "{}" && [ -s "{}/preview.mp4" ] || curl -fsSL --retry 3 -o "{}/preview.mp4" "https://github.com/Vincentwei1021/video-shotcraft/releases/download/gallery-media/{}.mp4"'
echo "done: $(find . -name preview.mp4 | wc -l | tr -d ' ') clips in media/"
