#!/bin/zsh
# Resume everything: missing base sprites first, then animation strips, then downscale into assets/. Safe to re-run.
cd ${0:A:h}
( while IFS=$'\t' read -r n s; do print -r -- "$n"; print -r -- "$s"; done < prompts.tsv ) | tr '\n' '\0' | xargs -0 -n2 -P2 ./gen.sh
./gen.sh ground "a seamless tileable top-down forest floor ground texture: dark mossy grass with tiny pebbles and leaves, viewed straight from above" "Fill the entire square image edge to edge with the texture, perfectly seamless tileable on all sides, no objects, no magenta, no border. Square 1:1."
./gen.sh titlebg "a wide atmospheric night forest clearing scene with fireflies, distant glowing lanterns and a mysterious full moon, game title screen background" "Full scene illustration filling the whole image, no text, no magenta, wide 16:9 landscape."
( while IFS=$'\t' read -r o b n d; do print -r -- "$o"; print -r -- "$b"; print -r -- "$n"; print -r -- "$d"; done < anims.tsv ) | tr '\n' '\0' | xargs -0 -n4 -P2 ./anim.sh
for f in raw/*.png; do n=$(basename $f); case $n in ground.png|titlebg.png) s=512;; *_*) s=1024;; *) s=256;; esac
  [[ $n == up_*.png ]] && s=256; [[ -s assets/$n ]] || sips -Z $s $f --out assets/$n >/dev/null; done
echo "raw: $(ls raw | wc -l) / $(( $(wc -l < prompts.tsv) + 2 + $(wc -l < anims.tsv) ))"
