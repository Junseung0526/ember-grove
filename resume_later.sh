#!/bin/zsh
# Waits for the weekly Gemini image quota reset, then retries every 40 min until all assets exist (max ~24h).
cd ${0:A:h}
target=$(date -j -f "%Y-%m-%d %H:%M" "2026-12-13 23:30" +%s)
while (( $(date +%s) < target )); do sleep 600; done  # short sleeps so Mac sleep/wake doesn't skew timing
want=$(( $(wc -l < prompts.tsv) + 2 + $(wc -l < anims.tsv) ))
for i in {1..36}; do ./run_all.sh >> run_all.log 2>&1; [[ $(ls raw | wc -l) -ge $want ]] && break; sleep 2400; done
