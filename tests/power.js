// VERSION: v1.0.0 — 2026-12-22 — 스테이지별 중간보스/보스 처치 시간과 성장치 측정(무적 봇): node tests/power.js [판수]
const CD = require('./load.js'); const N = +process.argv[2] || 8, S0 = +process.argv[3] || 1, rows = {};
for (let s = S0; s < S0 + N; s++) {
  let cur = null, t0 = 0, last = 0;
  CD.playBot(s, { maxStage: 5, each(sim) {
    sim.p.hp = Math.max(sim.p.hp, 3); if (sim.t > 1500) sim.over = true; const b = sim.boss;
    if (b && b.x < 600 && b !== cur) { cur = b; t0 = sim.t; }
    if (!b && cur) { const k = sim.stage + cur.boss, r = rows[k] = rows[k] || { ttk: [], dmg: [], rate: [], lv: [], hits: [] }; r.ttk.push(sim.t - t0); r.dmg.push(sim.p.s.dmg); r.rate.push(sim.p.s.rate); r.lv.push(sim.p.lv); cur = null; }
  } });
}
const med = a => +a.sort((x, y) => x - y)[a.length >> 1].toFixed(2);
console.table(Object.fromEntries(Object.entries(rows).map(([k, r]) => [k, { n: r.ttk.length, ttkMedian: med(r.ttk), dmg: med(r.dmg), rate: med(r.rate), lv: med(r.lv) }])));
