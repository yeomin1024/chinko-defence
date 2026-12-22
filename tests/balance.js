// VERSION: v2.0.0 — 2026-12-22 — 세로 모바일 화면, 드래그 이동, 3택 1 카드: node tests/balance.js [판수] [캐릭터] [실력0~1]
const CD = require('./load.js');
const N = +process.argv[2] || 20, char = process.argv[3] || 'hana', skill = process.argv[4] === undefined ? 1 : +process.argv[4];
const meta = process.argv[5] ? JSON.parse(process.argv[5]) : {};
const reach = {}, by = {}; let win = 0, t = 0, dr = 0, gt = 0, pk = 0, co = 0, fr = 0; const T0 = process.hrtime.bigint(), st = [[], [], [], [], []];
for (let s = 1; s <= N; s++) {
  const r = CD.playBot(s, { char, skill, meta }); win += r.win; reach[r.stage + (r.win ? '클리어' : '.' + (r.sim.stepI + 1))] = (reach[r.stage + (r.win ? '클리어' : '.' + (r.sim.stepI + 1))] || 0) + 1;
  if (r.sim.killer) by[r.sim.killer] = (by[r.sim.killer] || 0) + 1;
  t += r.time; dr += r.drops; gt += r.gate; pk += r.picks; co += r.coins; fr += r.frames; r.stageT.forEach((x, i) => st[i].push(x));
}
const ms = Number(process.hrtime.bigint() - T0) / 1e6;
console.log({ N, char, skill, winRate: win / N, reach, killers: by, avgTimeSec: Math.round(t / N), drops: +(dr / N).toFixed(1), gatePerDrop: +(gt / dr).toFixed(2), picks: +(pk / N).toFixed(1), coins: Math.round(co / N), stageSec: st.map(a => a.length ? Math.round(a.reduce((x, y) => x + y) / a.length) : null), msPerFrame: +(ms / fr).toFixed(4) });
