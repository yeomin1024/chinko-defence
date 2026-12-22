#!/usr/bin/env bash
# VERSION: v3.0.0 — 2026-12-22 — 봉만 세운 전장, 몬스터는 맨 위에서, 카드 삭제
cd "$(dirname "$0")/.." || exit 1
printf '%s\n' "hana 1" "dol 1" "gusul 1" "hana 0.3" | xargs -P "$(nproc)" -I{} sh -c 'set -- {}; node tests/balance.js '"${1:-40}"' $1 $2 | tr -d "\n" | sed "s/  */ /g"; echo'
