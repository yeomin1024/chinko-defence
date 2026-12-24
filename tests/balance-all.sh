#!/usr/bin/env bash
# VERSION: v6.0.0 — 2026-12-24 — 유닛 체력과 교전, 중력, 위치 고정, 강화 장치, 끌어서 배치
cd "$(dirname "$0")/.." || exit 1
printf '%s\n' "hana 1" "dol 1" "gusul 1" "hana 0.3" | xargs -P "$(nproc)" -I{} sh -c 'set -- {}; node tests/balance.js '"${1:-40}"' $1 $2 | tr -d "\n" | sed "s/  */ /g"; echo'
