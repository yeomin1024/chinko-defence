// VERSION: v2.0.0 — 2026-12-22 — 세로 화면용으로 재작성
// 자동 플레이 봇: 타이틀 화면 시연과 난이도 측정(tests/balance.js)에 사용한다.
(function (CD) {
  'use strict';
  CD.bot = function (sim, mem) {
    const p = sim.p, sk = mem.skill === undefined ? 1 : mem.skill, S = CD.Sim, inp = { dx: 0, dy: 0, cur: { on: false } };
    const score = i => { const D = CD.ITEM[i.id]; return i.grade * 10 + (D.type === 'device' ? -8 : D.type === 'stat' ? 3 : i.id === 'heal' ? (p.hp < 3 ? 25 : p.hp < p.s.maxHp ? 4 : -9) : 0); };
    let tx = p.x, best = null;
    for (const d of sim.drops) if (!best || score(d.item) > score(best.item)) best = d;
    if (best && sim.cardY > 330) tx = CD.clamp(p.x, best.lane * S.LANE_W + 12, (best.lane + 1) * S.LANE_W - 12);
    else { let e = null, q = -1e9; for (const x of sim.enemies) { const v = x.y - Math.abs(x.x - p.x) * .7 + (x.boss ? 60 : 0); if (x.y > CD.FRONT + 10 && x.y < p.y - 30 && v > q) { q = v; e = x; } } if (e) tx = e.x; }
    const py = p.y - 14, danger = x => {
      let s = 0;
      for (const b of sim.bullets) { if (b.boom) { if (Math.hypot(b.tx - x, b.ty - py) < b.boom + 10) s += 1.3; continue; } for (let t = .04; t < .6; t += .08) if (Math.abs(b.x + b.vx * t - x) < 13 && Math.abs(b.y + b.vy * t - py) < 17) s += 1.2 - t; }
      for (const e of sim.enemies) if (Math.abs(e.x - x) < e.w * .4 + 12 && e.y > p.y - 110 && e.y < p.y + 20) s += 2;
      for (const w of sim.waves) if (w.y < p.y && w.y > p.y - 260 && Math.abs(x - w.gx) > w.gw / 2 - 8) s += 1 + Math.abs(x - w.gx) / 90;
      for (const m of sim.beams) if (Math.abs(x - m.x) < m.w / 2 + 8) s += 2;
      return s;
    };
    let bx = p.x, bs = 1e9;
    for (let o = -132; o <= 132; o += 12) { const x = CD.clamp(p.x + o, S.ZONE.x0, S.ZONE.x1), s = danger(x) * 60 * sk + Math.abs(x - tx) * .3 + Math.abs(o) * .06; if (s < bs) { bs = s; bx = x; } }
    inp.dx = CD.clamp(bx - p.x, -4.5, 4.5) - (p.tx - p.x);
    const b = sim.board; if (b.busy && p.energy > 0 && b.device !== 'paddle') { const c = b.caps[0], g = b.gates.filter(g => g.y > c.y && !c.passed.includes(g.id)).sort((a, z) => a.y - z.y)[0]; if (g) inp.cur = { x: g.x, y: g.y + 4, on: true }; }
    return inp;
  };
})(globalThis.CD = globalThis.CD || {});
