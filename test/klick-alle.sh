#!/bin/sh
# Alle Breiten und beide Hälften, höchstens drei gleichzeitig.
cd "$(dirname "$0")/.." && for w in 390 600 320; do for t in a b; do echo "$w $t"; done; done | xargs -P 3 -L 1 sh -c 'node test/klick.mjs $0 $1 '"$1"' 2>&1 | cut -c1-300'
