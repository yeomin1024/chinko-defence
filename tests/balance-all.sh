#!/usr/bin/env bash
# VERSION: v5.0.0 — 2026-12-24 — 디펜스/알까기 구역 분리, 대규모 물량, 핀볼 장치
cd "$(dirname "$0")/.." || exit 1
printf '%s\n' "hana 1" "dol 1" "gusul 1" "hana 0.3" | xargs -P "$(nproc)" -I{} sh -c 'set -- {}; node tests/balance.js '"${1:-40}"' $1 $2 | tr -d "\n" | sed "s/  */ /g"; echo'
