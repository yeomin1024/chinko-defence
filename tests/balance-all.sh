#!/usr/bin/env bash
# VERSION: v4.0.0 — 2026-12-24 — 알까기 타워 디펜스로 개편
cd "$(dirname "$0")/.." || exit 1
printf '%s\n' "hana 1" "dol 1" "gusul 1" "hana 0.3" | xargs -P "$(nproc)" -I{} sh -c 'set -- {}; node tests/balance.js '"${1:-40}"' $1 $2 | tr -d "\n" | sed "s/  */ /g"; echo'
