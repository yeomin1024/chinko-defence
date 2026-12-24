// VERSION: v4.0.0 — 2026-12-24 — 알까기 타워 디펜스용으로 재작성
// 자동 플레이 봇: 타이틀 시연과 난이도 측정용. skill이 낮을수록 행동이 뜸하고 조준이 흔들린다.
(function (CD) {
  'use strict';
  CD.bot = function (sim, mem) {
    const sk = mem.skill === undefined ? 1 : mem.skill, S = CD.Sim, inp = { flip: [0, 0] }; mem.t = mem.t === undefined ? 1 : mem.t - 1 / 60;
    for (const b of sim.balls) if (b.vy > 0 && b.y > 478 && b.y < 512) inp.flip[b.x < 180 ? 0 : 1] = Math.random() < .25 + .5 * sk ? 1 : 0;
    if (mem.t > 0) return inp; mem.t = (1.7 - .9 * sk) * (.7 + Math.random() * .6);
    const score = i => { const D = CD.ITEM[i.id]; return i.grade * 10 + (D.type === 'device' ? -12 : D.cat === 'hero' ? 7 : D.type === 'stat' ? 5 : 0) + (i.id === 'heal' ? (sim.p.hp < 4 ? 25 : -6) : 0); };
    if (sim.drops.length && !sim.board.busy) { sim.pick(sim.drops.slice().sort((a, b) => score(b.item) - score(a.item))[0]); return inp; }
    if (sim.canSummon()) { sim.summon(); return inp; }
    if (sim.charge >= S.SKILL_NEED && sim.enemies.length > 4) { sim.skill(); return inp; }
    const err = (Math.random() - .5) * (.5 - .36 * sk), go = (h, x, y, p) => { const o = h.field ? h : S.PAD; sim.flick(h, Math.atan2(y - o.y, x - o.x) + err, p); }, bench = sim.bench[0];
    const low = sim.enemies.filter(e => e.y > 30).sort((a, b) => b.y - a.y), all = sim.heroes.filter(h => !h.ghost && !h.fly && sim.canFlick(h));
    if (mem.lazy) { if (bench) go(bench, 60 + Math.random() * 240, 300, .5); return inp; }   // 비교용: 배치만 하고 다시 튕기지 않는다
    for (const h of all) { const m = sim.heroes.find(o => o !== h && o.field && !o.fly && !o.ghost && o.id === h.id && o.star === h.star && o.star < CD.STAR_MAX); if (m) { go(h, m.x, m.y, .75); return inp; } }
    if (bench) { const e = low[0]; go(bench, e ? e.x : 90 + Math.random() * 180, e ? e.y - 14 : 260, e ? .85 : .55); return inp; }
    if (sim.total >= sim.p.s.cap && sim.gold > sim.cost + 10) { const w = sim.heroes.filter(h => !h.fly && !h.ghost).sort((a, b) => a.star - b.star)[0]; if (w && w.star === 1) sim.sell(w); return inp; }
    const e = low[0]; if (e) { const c = all.filter(h => h.y > e.y - 60 || h.ki < 4).sort((a, b) => a.ki - b.ki + (Math.hypot(a.x - e.x, a.y - e.y) - Math.hypot(b.x - e.x, b.y - e.y)) / 40)[0]; if (c && (c.ki < 8 || e.y > 380)) go(c, e.x, e.y - e.h / 2, .9); }
    return inp;
  };
})(globalThis.CD = globalThis.CD || {});
