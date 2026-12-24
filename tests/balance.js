// VERSION: v4.0.0 — 2026-12-24 — 봇 난이도 측정: node tests/balance.js [판수] [대장] [실력0~1]
const CD = require('./load.js'), N = +process.argv[2] || 20, char = process.argv[3] || 'hana', skill = process.argv[4] === undefined ? 1 : +process.argv[4];
const reach = {}, by = {}, sum = {}, st = [[], [], [], [], []]; let win = 0, fr = 0; const T0 = process.hrtime.bigint(), add = (k, v) => { sum[k] = (sum[k] || 0) + v / N; };
for (let s = 1; s <= N; s++) {
  const r = CD.playBot(s, { char, skill, lazy: !!process.env.LAZY }), k = r.win ? '클리어' : r.sim.over ? r.stage + '.' + (r.sim.stepI + 1) : '시간초과' + r.stage + '.' + (r.sim.stepI + 1); win += r.win; reach[k] = (reach[k] || 0) + 1; if (r.sim.killer) by[r.sim.killer] = (by[r.sim.killer] || 0) + 1; fr += r.frames; r.stageT.forEach((x, i) => st[i].push(x));
  add('분', r.time / 60); add('전리품', r.drops); add('획득', r.picks); add('합체', r.sim.merges); add('벽충돌', r.sim.walls); add('처치', r.sim.kills); add('반응', r.reacts); add('피버', r.fevers); add('발사', r.launches); add('소환', r.sim.summons); add('최고튕김', r.sim.bestBounce);
}
const ms = Number(process.hrtime.bigint() - T0) / 1e6, avg = a => a.length ? Math.round(a.reduce((x, y) => x + y) / a.length) : null;
console.log({ N, char, skill, winRate: +(win / N).toFixed(2), reach, by, avg: Object.fromEntries(Object.entries(sum).map(([k, v]) => [k, +v.toFixed(1)])), stageSec: st.map(avg), msPerFrame: +(ms / fr).toFixed(4) });
