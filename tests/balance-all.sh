#!/usr/bin/env bash
# VERSION: v1.0.0 — 2026-12-22 — 캐릭터/실력별 측정을 CPU 코어 수만큼 병렬 실행
cd "$(dirname "$0")/.." || exit 1
printf '%s\n' "hana 1" "dol 1" "gusul 1" "hana 0.3" | xargs -P "$(nproc)" -I{} sh -c 'set -- {}; node tests/balance.js '"${1:-40}"' $1 $2 | tr -d "\n" | sed "s/  */ /g"; echo'
