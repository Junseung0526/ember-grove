#!/bin/zsh
# usage: gen.sh name "subject" [bg]  — one image per agy call, shared style prefix keeps the set consistent
name=$1; subj=$2; bg=${3:-magenta}
STYLE="16-bit SNES-era pixel art game sprite, cozy dark-fantasy forest theme, crisp clean pixels, thick 1px black outline, warm limited palette (teal, forest green, ember orange, deep purple shadows), soft top-left lighting, cute chibi proportions, no text unless asked, no frame, no drop shadow"
if [[ $bg == magenta ]]; then
  BGTXT="The subject is centered and isolated on a perfectly flat solid pure magenta #FF00FF background filling the whole image (no gradient, no ground, no other objects). Square 1:1 image."
else
  BGTXT="$bg"
fi
cd ${0:A:h}
[[ -s raw/$name.png ]] && exit 0
agy --mode accept-edits --print-timeout 400s -p="Use your image generation tool to create exactly ONE image and save it to raw/$name.png in the current directory (overwrite if it exists). Style: $STYLE. Subject: $subj. $BGTXT Reply only with the saved path." >/dev/null 2>&1
[[ -s raw/$name.png ]] && echo "ok $name" || echo "FAIL $name"
