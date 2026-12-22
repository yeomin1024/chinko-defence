#!/usr/bin/env bash
# VERSION: v2.0.0 — 2026-12-22 — 세로 모바일 화면, 드래그 이동, 3택 1 카드
cd "$(dirname "$0")/.." || exit 1
printf '%s\n' "hana 1" "dol 1" "gusul 1" "hana 0.3" | xargs -P "$(nproc)" -I{} sh -c 'set -- {}; node tests/balance.js '"${1:-40}"' $1 $2 | tr -d "\n" | sed "s/  */ /g"; echo'
