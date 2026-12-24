// VERSION: v7.0.0 — 2026-12-24 — 칸 배치와 발사대, 레벨과 경험치, 봉 강화, 전원 원거리, 비행 중 무적
// 자동 플레이 봇: 타이틀 시연과 난이도 측정용. skill이 낮을수록 행동이 뜸하고 조준이 흔들린다. lazy='tower'는 튕기지 않는 비교용.
(function (CD) {
  'use strict';
  CD.bot = function (sim, mem) {
    const sk = mem.skill === undefined ? 1 : mem.skill, S = CD.Sim, inp = {}; mem.t = mem.t === undefined ? 1 : mem.t - 1 / 60;
    if (mem.t > 0) return inp; mem.t = (1.5 - .8 * sk) * (.7 + Math.random() * .6);
    const it = sim.items.find(c => c.t0 <= 0 && (c.grade >= 3 || c.t < 3.5 || c.y > S.DZ - 30)); if (it && Math.random() < .55 + .4 * sk) { sim.pick(it); return inp; }
    const own = sim.heroes.filter(h => !h.ghost);
    // 유닛과 봉 강화에 번갈아 투자한다
    const want = !mem.lazy && sim.total >= 4 && sim.upgrades < (sim.total - 3) * 3 + sim.stage * 2;
    if (want && sim.board.slots.some(q => q.type === 'peg' || q.lv < CD.PART_MAX)) { const Q = sim.board.slots, i = Math.floor(Math.random() * Q.length), K = Object.keys(CD.PARTS).slice(1), ty = Q[i].type === 'peg' ? K[Math.floor(Math.random() * K.length)] : Q[i].type; if (sim.upgradePart(i, ty)) return inp; }
    if (sim.canSummon() && (!want || sim.gold > sim.cost + 14)) { const one = own.filter(h => h.star === 1).map(h => h.id), id = sim.pool.find(p => one.includes(p)) || sim.pool[Math.floor(Math.random() * sim.pool.length)]; sim.summon(id); return inp; }
    if (sim.charge >= S.SKILL_NEED && sim.enemies.length > 25) { sim.skill(); return inp; }
    const err = (Math.random() - .5) * (.5 - .36 * sk);
    if (!mem.lazy) for (const h of own) if (h.fly && h.vy > 0 && h.y < S.DZ - 70 && h.y > 200 && h.air > 3 && own.filter(o => o.pin).length < 2 && Math.random() < .2 * sk) { sim.pinHero(h); return inp; } else if (h.pin && h.rest <= 0) { sim.unpin(h); return inp; }
    for (const h of own) if (h.dock && !h.fly) { const m = own.find(o => o !== h && o.dock && !o.fly && o.id === h.id && o.star === h.star && o.star < CD.STAR_MAX); if (m) { const c = S.CELLS[m.cell]; m.load = false; sim.moveHero(h, c.x, c.y); return inp; } }
    if (mem.lazy) return inp;
    if (sim.total >= sim.p.s.cap && sim.gold > sim.cost + 10) { const w = own.filter(h => !h.fly).sort((a, b) => a.star - b.star)[0]; if (w && w.star === 1) { sim.sell(w); return inp; } }
    const L = sim.loaded; if (!L) { const c = own.filter(h => h.dock && !h.fly && h.rest <= 0 && h.stun <= 0).sort((a, b) => CD.HEROES[b.id].hit * b.star - CD.HEROES[a.id].hit * a.star || a.lv - b.lv)[0]; if (c && own.filter(o => o.dock && !o.fly).length > own.length * .4) sim.loadHero(c); return inp; }
    const foes = sim.enemies.filter(e => e.y > 20 && e.y < S.DZ); if (!foes.length || !sim.canFlick(L)) return inp; let best = foes[0], bn = -1; for (let i = 0; i < 14; i++) { const e = foes[Math.floor(Math.random() * foes.length)]; let n = e.y / 60 + (e.boss ? 6 : 0); for (const o of foes) if (CD.dist2(o.x, o.y, e.x, e.y) < 3600) n++; if (n > bn) { bn = n; best = e; } }
    sim.launch(L, Math.atan2(best.y - best.h / 2 - L.y, best.x - L.x) + err, 1);
    return inp;
  };
})(globalThis.CD = globalThis.CD || {});
