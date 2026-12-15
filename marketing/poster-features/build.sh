#!/bin/bash
# كل البوسترات: منشور 1080×1350 وستوري 1080×1920 بـ out/
set -e
cd "$(dirname "$0")"; mkdir -p out
for f in topups:Topups mobile:Mobile-Shop exchange:Exchange pharma:Pharma-Warehouse; do
  k=${f%%:*}; n=${f#*:}
  node shot.mjs "poster.html?f=$k" "out/Wazn-$n.png" 2
  node shot.mjs "poster.html?f=$k&story" "out/Wazn-$n-Story.png" 2 1920
done
