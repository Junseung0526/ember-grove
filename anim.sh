#!/bin/zsh
# usage: anim.sh out base frames "desc" — sprite strip generated from raw/<base>.png as reference so frames match the base design
out=$1; base=$2; n=$3; desc=$4
cd ${0:A:h}
[[ -s raw/$out.png ]] && exit 0
[[ -s raw/$base.png ]] || { echo "SKIP $out (no raw/$base.png)"; exit 0; }
agy --mode accept-edits --print-timeout 500s -p="Use your image generation tool with raw/$base.png as the reference image. Create exactly ONE image and save it to raw/$out.png. It must be a horizontal sprite sheet: $desc. Exactly $n frames in a single row, left to right, each frame the same size, evenly spaced with clear empty magenta gaps between frames, frames never touching or overlapping. Keep the character design, colors, outline, pixel style and scale IDENTICAL to the reference in every frame; only the pose changes. Background: perfectly flat solid pure magenta #FF00FF everywhere, no ground, no text, no frame numbers. Wide image. Reply only with the saved path." >/dev/null 2>&1
[[ -s raw/$out.png ]] && echo "ok $out" || echo "FAIL $out"
