// VERSION: v8.0.0 — 2026-12-24 — 제자리 발사, 전 구역 사거리, 장치 설치와 이동, 벽 효과와 튕김판, 유닛별 전리품
// 자동 플레이 봇: 타이틀 시연과 난이도 측정용. skill이 낮을수록 행동이 뜸하고 조준이 흔들린다. lazy='tower'는 튕기지 않는 비교용.
(function (CD) {
  'use strict';
  CD.bot = function (sim, mem) {
    const sk = mem.skill === undefined ? 1 : mem.skill, S = CD.Sim, inp = {}; mem.t = mem.t === undefined ? 1 : mem.t - 1 / 60;
    if (mem.t > 0) return inp; mem.t = (1.5 - .8 * sk) * (.7 + Math.random() * .6);
    const it = sim.items.find(c => c.t0 <= 0 && (c.grade >= 3 || c.t < 3.5 || c.y > S.DZ - 30)); if (it && Math.random() < .55 + .4 * sk) { sim.pick(it); return inp; }
    const own = sim.heroes.filter(h => !h.ghost);
    // 소환, 장치, 유닛 레벨에 번갈아 투자한다. lazy(발사하지 않는 비교용)는 장치를 사지 않는다
    const B = sim.board, rnd = a => a[Math.floor(Math.random() * a.length)];
    if (sim.canSummon() && (sim.total < 5 || Math.random() < .45)) { const one = own.filter(h => h.star === 1).map(h => h.id), id = sim.pool.find(p => one.includes(p)) || rnd(sim.pool); sim.summon(id); return inp; }
    if (sim.total >= 4 && Math.random() < .5) {
      const r = Math.random(); if (mem.lazy || r < .4) { const h = own.filter(h => h.dock).sort((a, b) => b.star - a.star || a.lv - b.lv)[0]; if (h && sim.levelUp(h)) return inp; }
      else if (r < .55 && B.slots.length < 22) { if (sim.addPart()) return inp; }
      else { const ref = r < .65 ? rnd(['L', 'R', 'T', 'N']) : Math.floor(Math.random() * B.slots.length), q = B.get(ref), base = q.type === 'peg' || (q.type === 'wall'), ty = base ? rnd(Object.keys(CD.PARTS).filter(k => k !== q.type && sim.fits(q, k))) : q.type; if (sim.upgradePart(ref, ty)) return inp; }
    }
    if (sim.charge >= S.SKILL_NEED && sim.enemies.length > 25) { sim.skill(); return inp; }
    const err = (Math.random() - .5) * (.5 - .36 * sk);
    if (!mem.lazy) for (const h of own) if (h.fly && h.vy > 0 && h.y < S.DZ - 70 && h.y > 200 && h.air > 3 && own.filter(o => o.pin).length < 2 && Math.random() < .2 * sk) { sim.pinHero(h); return inp; } else if (h.pin && h.rest <= 0) { sim.unpin(h); return inp; }
    for (const h of own) if (h.dock && !h.fly) { const m = own.find(o => o !== h && o.dock && !o.fly && o.id === h.id && o.star === h.star && o.star < CD.STAR_MAX); if (m) { const c = S.CELLS[m.cell]; sim.moveHero(h, c.x, c.y); return inp; } }
    if (mem.lazy) return inp;
    if (sim.total >= sim.p.s.cap && sim.gold > sim.cost + 10) { const w = own.filter(h => !h.fly).sort((a, b) => a.star - b.star)[0]; if (w && w.star === 1) { sim.sell(w); return inp; } }
    const L = own.filter(h => h.dock && sim.canFlick(h)).sort((a, b) => CD.HEROES[b.id].hit * b.star - CD.HEROES[a.id].hit * a.star || a.lv - b.lv)[0]; if (!L || own.filter(o => o.dock && !o.fly).length <= own.length * .4) return inp;
    const foes = sim.enemies.filter(e => e.y > 20 && e.y < S.DZ); if (!foes.length) return inp; let best = foes[0], bn = -1; for (let i = 0; i < 14; i++) { const e = foes[Math.floor(Math.random() * foes.length)]; let n = e.y / 60 + (e.boss ? 6 : 0); for (const o of foes) if (CD.dist2(o.x, o.y, e.x, e.y) < 3600) n++; if (n > bn) { bn = n; best = e; } }
    sim.flick(L, Math.atan2(best.y - best.h / 2 - L.y, best.x - L.x) + err, 1);
    return inp;
  };
})(globalThis.CD = globalThis.CD || {});
