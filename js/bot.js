// VERSION: v1.0.0 — 2026-12-22 — 최초 구현
// 자동 플레이 봇: 타이틀 화면 시연과 난이도 측정(tests/balance.js)에 사용한다.
(function (CD) {
  'use strict';
  CD.bot = function (sim, mem) {
    const p = sim.p, inp = { left: false, right: false, up: false, down: false, jump: false, jumpHeld: true, cur: { on: false } };
    mem.skill = mem.skill === undefined ? 1 : mem.skill;
    let tx = 120, best = null;
    const score = i => i.grade * 10 + (CD.ITEM[i.id].type === 'device' ? -8 : CD.ITEM[i.id].type === 'stat' ? 3 : i.id === 'heal' ? (p.hp < 3 ? 25 : p.hp < p.s.maxHp ? 4 : -9) : 0);
    for (const d of sim.drops) if (!best || score(d.item) > score(best.item)) best = d;
    const more = best && sim.board.caps.some(c => c.item.g === best.item.g && score(c.item) >= score(best.item));
    if (best && (!more || best.t < 2)) tx = best.x;
    else if (best) tx = best.x > 110 ? best.x - 34 : best.x + 34;
    const wp = CD.WEAPONS[p.weapon], reach = wp.speed * wp.life * .72;            // 사거리가 짧은 무기는 직접 다가간다
    if (!best && reach < 240) { let e = null; for (const x of sim.enemies) if (x.x < CD.W && (!e || Math.abs(x.x - p.x) < Math.abs(e.x - p.x))) e = x; if (e && e.x - p.x > reach) tx = e.x - reach; }
    // 위협 평가: 후보 위치별 위험 점수
    const danger = x => {
      let s = 0;
      for (const b of sim.bullets) for (let t = .05; t < .6; t += .09) {
        const bx = b.x + b.vx * t, by = b.y + b.vy * t + (b.g ? .5 * b.g * t * t : 0);
        if (Math.abs(bx - x) < (b.boom ? 24 : 12) && by > p.y - 34 && by < p.y + 6) s += 1.2 - t;
      }
      for (const e of sim.enemies) if (!e.d.alt || e.y > 280) { const d = Math.abs(e.x - x) - e.w / 2; if (d < 26) s += 2; }
      for (const m of sim.marks) if (m.type === 'spot' && Math.abs(m.x - x) < 22) s += 1.5;
      return s;
    };
    let bx = p.x, bs = 1e9;
    for (let o = -60; o <= 60; o += 12) { const x = CD.clamp(p.x + o, 10, 430), s = danger(x) * 40 * mem.skill + Math.abs(x - tx) * .25 + Math.abs(o) * .05; if (s < bs) { bs = s; bx = x; } }
    if (bx < p.x - 3) inp.left = true; else if (bx > p.x + 3) inp.right = true;
    for (const w of sim.waves) if (Math.abs(w.x - p.x) < 46 && (w.x - p.x) * w.v < 0) inp.jump = p.ground;
    for (const m of sim.beams) if (m.tele < .3) { if (m.hi) inp.down = true; else if (m.tele < .12) inp.jump = p.ground; }
    if (danger(p.x) > 1.4 && p.ground && Math.random() < .12 * mem.skill) inp.jump = true;
    let gr = 1e9, fl = 1e9; for (const e of sim.enemies) { const d = Math.abs(e.x - p.x); if (e.y - e.h / 2 < 250) fl = Math.min(fl, d); else gr = Math.min(gr, d); }
    inp.up = fl < 330 && fl < gr + 60 && !inp.down;
    if (sim.board.busy && p.energy > 0 && sim.board.gates.length) {
      const c = sim.board.caps[0], g = sim.board.gates.filter(g => g.y > c.y && !c.passed.includes(g.id)).sort((a, b) => a.y - b.y)[0];
      if (g) inp.cur = { x: g.x, y: g.y + 4, on: sim.board.device !== 'paddle' };
    }
    return inp;
  };
})(globalThis.CD = globalThis.CD || {});
