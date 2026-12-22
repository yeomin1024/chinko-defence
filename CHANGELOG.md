# CHANGELOG

## v1.0.0 — 2026-12-22

최초 구현.

- `js/sim.js`: 플레이어, 몬스터, 전리품, 스테이지 진행, 유물, 갈림길, 이어하기
- `js/pachinko.js`: 핀 물리, 9초마다 이동하는 강화 구간, 자석/튕김판/기울임 장치
- `js/data.js`: 무기 7종, 전리품 23종, 유물 15종, 시너지 6종, 일반 몬스터 10종, 중간보스 3종, 보스 5종
- `js/sprites.js`, `js/render.js`, `js/audio.js`, `js/main.js`: 픽셀 아트, 연출, 합성 음향, UI
- 난이도 조정(출시 전, 봇 측정 기준)
  - `CD.difficulty`: 초반 완화, 후반 체력 강화. 중간보스 체력 곡선 분리
  - `lvMul`, `MULTI_GAIN`, `MULTI_CAP`, `EXPL_CAP` (`js/sim.js`): 곱연산 성장에 체감과 상한 적용. 후반 보스가 2~3초에 죽던 문제 해결
