// VERSION: v6.0.0 — 2026-12-24 — 유닛 체력과 교전, 중력, 위치 고정, 강화 장치, 끌어서 배치
// 자동 플레이 봇: 타이틀 시연과 난이도 측정용. skill이 낮을수록 행동이 뜸하고 조준이 흔들린다. lazy='tower'는 튕기지 않는 비교용.
(function (CD) {
  'use strict';
  CD.bot = function (sim, mem) {
    const sk = mem.skill === undefined ? 1 : mem.skill, S = CD.Sim, inp = {}; mem.t = mem.t === undefined ? 1 : mem.t - 1 / 60;
    if (mem.t > 0) return inp; mem.t = (1.5 - .8 * sk) * (.7 + Math.random() * .6);
    const it = sim.items.find(c => c.t0 <= 0 && (c.grade >= 3 || c.t < 3.5 || c.y > S.DZ - 30)); if (it && Math.random() < .55 + .4 * sk) { sim.pick(it); return inp; }
    const own = sim.heroes.filter(h => !h.ghost), twin = h => own.find(o => o !== h && !o.fly && o.id === h.id && o.star === h.star && o.star < CD.STAR_MAX);
    if (sim.canSummon()) { const one = own.filter(h => h.star === 1).map(h => h.id), id = sim.pool.find(p => one.includes(p)) || sim.pool[Math.floor(Math.random() * sim.pool.length)]; sim.summon(id); return inp; }
    if (sim.charge >= S.SKILL_NEED && sim.enemies.length > 25) { sim.skill(); return inp; }
    const err = (Math.random() - .5) * (.5 - .36 * sk), go = (h, x, y, p) => sim.flick(h, Math.atan2(y - h.y, x - h.x) + err, p), can = own.filter(h => sim.canFlick(h) && h.hp > sim.maxHpOf(h) * (.25 + .25 * sk));
    if (!mem.lazy) for (const h of own) { const q = h.hp / sim.maxHpOf(h); if (h.pin && q < .4) { sim.unpin(h); return inp; } if (h.fly && h.vy > 0 && h.y < S.DZ - 70 && h.y > 200 && CD.HEROES[h.id].atk !== 'melee' && q > .6 && Math.random() < .35 + .3 * sk) { sim.pinHero(h); return inp; } }
    for (const h of can) { const m = twin(h); if (m) { go(h, m.x, m.y, m.dock && h.dock ? .4 : .8); return inp; } } if (mem.lazy) return inp;
    if (sim.total >= sim.p.s.cap && sim.gold > sim.cost + 10) { const w = own.filter(h => !h.fly).sort((a, b) => a.star - b.star)[0]; if (w && w.star === 1) { sim.sell(w); return inp; } }
    const foes = sim.enemies.filter(e => e.y > 20 && e.y < S.DZ); if (!foes.length || !can.length) return inp; let best = foes[0], bn = -1; for (let i = 0; i < 14; i++) { const e = foes[Math.floor(Math.random() * foes.length)]; let n = e.y / 60 + (e.boss ? 6 : 0); for (const o of foes) if (CD.dist2(o.x, o.y, e.x, e.y) < 3600) n++; if (n > bn) { bn = n; best = e; } }
    const h = can.sort((a, b) => (a.dock ? 1 : 0) - (b.dock ? 1 : 0) || CD.HEROES[b.id].hit - CD.HEROES[a.id].hit)[0]; if (own.filter(o => o.dock && !o.fly).length > own.length * .4) go(h, best.x, best.y - best.h / 2, 1);
    return inp;
  };
})(globalThis.CD = globalThis.CD || {});
