// VERSION: v8.0.0 — 2026-12-24 — 제자리 발사, 전 구역 사거리, 장치 설치와 이동, 벽 효과와 튕김판, 유닛별 전리품
const test = require('node:test'), assert = require('node:assert'), CD = require('./load.js');
const IDLE = { cur: { on: false } }, DT = 1 / 60;
const quiet = o => { const s = new CD.Sim({ seed: 5, ...o }); s.pend = []; s.enemies = []; s.restT = 1e9; s.p.inv = 0; s.heroes = []; s.recalc(); return s; };
const run = (s, sec, inp) => { for (let i = 0; i < sec * 60; i++) s.step(DT, inp || IDLE); };

// 전장에 멈춘 영웅을 놓는다
const put = (s, id, x, y, star) => { const h = s.addHero(id, star || 1); Object.assign(h, { x, y, cell: -1, dock: y > CD.Sim.DZ, pin: y <= CD.Sim.DZ }); s.recalc(); return h; };
const bare = s => { const b = s.board; b.slots = []; b.refresh(); b.gates = []; b.gateT = 1e9; return s; };
const dev = (s, type, x, y, lv) => { const q = CD.Board.part(s.board.slots.length, x, y, type, lv || 1); s.board.slots.push(q); s.board.refresh(); return q; };
const item = (s, o) => { const c = { id: 'dmg', grade: 1, uid: ++s.uid, x: 180, y: 300, vx: 0, vy: 0, r: 12, soft: .35, t0: 0, t: CD.Sim.ITEM_TTL, gates: [], hitT: 0, ...o }; s.items.push(c); return c; };
const dummy = (s, x, y, o) => { const e = s.spawn('slime', { x, y }); e.d = { ...e.d, spd: 0, ai: 'walk' }; e.hp = e.maxHp = 1e9; return Object.assign(e, o); };

test('데이터: 몬스터, 영웅, 시너지, 원소 반응 참조가 모두 유효하다', () => {
  for (const st of CD.STAGES) { assert.ok(CD.MIDS[st.mid]); assert.ok(CD.BOSSES[st.boss]); }
  for (const h of Object.values(CD.HEROES)) assert.ok(CD.TRAITS[h.el] && CD.TRAITS[h.cl] && h.rate > 0);
  for (const t of Object.keys(CD.TRAITS)) assert.equal(Object.values(CD.HEROES).filter(h => h.el === t || h.cl === t).length, 3, t);
  for (const a of CD.ELEMENTS) for (const b of CD.ELEMENTS) if (a !== b) assert.ok(CD.REACT[CD.reactKey(a, b)], a + b);
  for (const i of CD.ITEMS) for (let g = 1; g <= 4; g++) { assert.ok(CD.CATS[i.cat] && i.v[g] > 0 && i.desc(i.v[g]) && i.big(i.v[g]).length <= 5, i.id); if (g > 1) assert.ok(i.v[g] >= i.v[g - 1], i.id); }
});
test('모든 공격 패턴이 구현되어 있고 오류 없이 실행된다', () => {
  for (const d of [...Object.values(CD.ENEMIES), ...Object.values(CD.MIDS), ...Object.values(CD.BOSSES)]) for (const a of d.shots || []) { const s = quiet(); s.p.hp = 99; put(s, 'gunner', 180, 500); const e = s.spawn('slime', { x: 180, y: CD.Sim.DZ }), n = () => s.bullets.length + s.waves.length + s.beams.length + s.marks.length + s.timers.length + s.enemies.length + (e.dash > 0) * 9 + (s.board.jam > 0), b = n(); s.attack(e, a); assert.ok(n() > b, a + ' 효과 없음'); run(s, 2); }
});
test('무거운 적일수록 덜 밀린다', () => { const d = m => { const s = bare(quiet()), h = put(s, 'gunner', 180, 420), e = dummy(s, 180, 300, { m }); s.flick(h, -Math.PI / 2, 1); run(s, .4); return 300 - e.y; }; assert.ok(d(1) > d(4) && d(4) > d(12)); });
test('합체: 같은 영웅, 같은 별만 합쳐지고 별이 오른다', () => {
  const go = (a, b, sa, sb) => { const s = bare(quiet()); const h = put(s, a, 180, 420, sa), o = put(s, b, 180, 300, sb); s.flick(h, -Math.PI / 2, .7); run(s, 1.2); return [s, o]; };
  const [s, o] = go('gunner', 'gunner', 1, 1); assert.equal(s.total, 1); assert.equal(o.star, 2); assert.equal(s.merges, 1);
  assert.equal(go('gunner', 'gunner', 1, 2)[0].total, 2); assert.equal(go('gunner', 'pyro', 1, 1)[0].total, 2); assert.equal(go('gunner', 'gunner', 4, 4)[0].total, 2);
});
test('시너지: 서로 다른 영웅만 세고 2명, 3명에서 켜진다', () => {
  const s = quiet(); put(s, 'gunner', 60, 300); put(s, 'gunner', 100, 300); assert.ok(!s.p.s.on.includes('fire2')); const d = s.p.s.dmg; put(s, 'pyro', 140, 300); assert.ok(s.p.s.on.includes('fire2')); assert.ok(Math.abs(s.p.s.dmg / d - 1.2) < 1e-9); put(s, 'berserk', 180, 300); assert.ok(s.p.s.on.includes('fire3')); assert.equal(s.p.s.burn, 1);
});
test('무거운 부하: 알이 끼어도 튕김 수가 폭주하지 않는다', () => { let max = 0; for (let seed = 1; seed <= 40; seed++) { const s = quiet({ seed }), h = put(s, 'gunner', 180, 480); s.flick(h, -2.6 + seed * .05, 1); run(s, 7); max = Math.max(max, h.b); } assert.ok(max < 90, '최대 튕김 ' + max); });
test('필살기 3종이 충전 후에만 발동한다', () => { for (const c of ['hana', 'dol', 'gusul']) { const s = bare(quiet({ char: c })); put(s, 'gunner', 180, 420); assert.equal(s.skill(), false); const e = dummy(s, 180, 250); s.towers = () => {}; s.charge = 100; assert.ok(s.skill()); run(s, 3); assert.ok(c === 'gusul' ? s.pin > 0 : e.hp < 1e9, c); assert.ok(s.charge < 100); } });
test('몬스터는 화면 맨 위에서 나와 내려온다', () => { const s = quiet(), e = s.spawn('rifle'); assert.ok(e.y <= 0); e.cd = 99; run(s, 4); assert.ok(e.y > 40); });
test('강화 구간은 일정 시간마다 무작위로 이동한다', () => {
  const s = quiet(); s.startStage(2); s.pend = []; s.restT = 1e9; const k = () => s.board.gates.map(g => g.id + ':' + g.key).join(); const a = k(); run(s, s.board.gateT - .2); assert.equal(k(), a); run(s, .4); assert.notEqual(k(), a);
});
test('목숨이 0이 되면 게임 오버, 불사조는 한 번만 부활', () => {
  let over = 0; const s = quiet({ hooks: { over: () => over++ } }); s.takeRelic('phoenix'); const hit = () => { s.p.inv = 0; s.hurt('시험'); }; while (!s.used.phoenix) hit(); assert.equal(s.p.hp, 8); for (let i = 0; i < 8; i++) hit(); assert.ok(s.over); assert.equal(over, 1);
});
test('난이도: 스테이지가 오를수록 증가하고 무한 모드도 계속 증가', () => { for (let n = 1; n < 12; n++) { const a = CD.difficulty(n), b = CD.difficulty(n + 1); assert.ok(b.hp > a.hp && b.midHp > a.midHp && b.bossHp > a.bossHp && b.count > a.count && b.speed >= a.speed && b.cd <= a.cd); } });
test('같은 시드의 봇 플레이는 결과가 같다', () => { const a = CD.playBot(3), b = CD.playBot(3); assert.equal(a.score, b.score); assert.equal(a.time, b.time); });
test('알까기: 맞은 적은 밀려나고, 벽에 부딪히면 추가 피해를 입는다', () => {
  const go = x => { const s = bare(quiet()), k = put(s, 'boxer', x + 60, 295), v = dummy(s, x, 300); let wall = 0; const o = s.wallHit.bind(s); s.wallHit = (e, sp) => { const b = e.hp; o(e, sp); wall += b - e.hp; }; s.flick(k, Math.PI, 1); run(s, .8); return [s, v, wall]; };
  const [s, v, w] = go(50); assert.ok(s.walls >= 1 && w > 0, '벽 피해 ' + w); assert.ok(!v.dead && v.x > 0, '장외로 사라지지 않는다'); const [t, , w2] = go(290); assert.ok(t && w2 === 0 || w2 < w);
});
test('원소 반응: 알까기 구역에서 다른 원소끼리 부딪히면 터지고, 같은 원소는 반응하지 않는다', () => {
  for (const [a, b, n] of [['gunner', 'knight', 1], ['pyro', 'storm', 1], ['gunner', 'pyro', 0]]) { const s = bare(quiet()); let r = 0; s.hooks.fx = t => { if (t === 'react') r++; }; const h = put(s, a, 180, 420); put(s, b, 180, 300); const e = dummy(s, 220, 300); s.towers = () => {}; s.flick(h, -Math.PI / 2, .7); run(s, .5); assert.equal(r, n, a + b); assert.equal(e.hp < 1e9, !!n); }
});
test('기세: 장치에 튕기면 쌓이고 멈춰 있으면 식는다', () => { const s = quiet(), h = put(s, 'gunner', 180, 520); s.flick(h, -Math.PI / 2 + .1, 1); run(s, 6); assert.ok(h.b >= 2 && h.ki > 2, h.b + ' ' + h.ki); const k = h.ki; assert.ok(s.kiMul(h) > 1); run(s, 5); assert.ok(h.ki < k); });
test('편성 검사: 6명, 중복 없음, 존재하는 영웅만', () => { const v = CD.Sim.validDeck; assert.ok(v(CD.DECK0)); assert.ok(!v(CD.DECK0.slice(1)) && !v([...CD.DECK0.slice(1), CD.DECK0[1]]) && !v([...CD.DECK0.slice(1), 'x']) && !v(null)); });
test('전리품: 일정 마리마다 반드시 1개, 확률로도 1개씩만 나온다', () => {
  const s = quiet(), every = s.diff.dropEvery, e = { d: {}, x: 100, y: 300, h: 20, id: 'slime' }; s.lrng.chance = () => false; for (let r = 1; r <= 3; r++) { for (let i = 0; i < every - 1; i++) s.rollLoot(e); assert.equal(s.items.length, r - 1); s.rollLoot(e); assert.equal(s.items.length, r); } s.lrng.chance = () => true; s.rollLoot(e); assert.equal(s.items.length, 4);
});
test('전리품: 누르면 고른 유닛(없으면 가까운 유닛)만 먹고 그 유닛만 강해진다. 건드리지 않으면 사라진다', () => {
  const s = bare(quiet()), h = put(s, 'gunner', 78, 500), o = put(s, 'pyro', 282, 500), a = item(s, { x: 80, y: 430 }), b = item(s, { id: 'rate', x: 280, y: 430 }); s.towers = () => {}; assert.equal(s.tapPick(180, 200), false); assert.ok(s.tapPick(a.x, a.y)); assert.deepEqual(s.items, [b]); assert.ok(h.m.dmg > 0 && o.m.dmg === 0); run(s, CD.Sim.ITEM_TTL - .5); assert.equal(s.items.length, 1); run(s, 1); assert.equal(s.items.length, 0); assert.equal(o.m.rate, 0);
  item(s, { x: 80, y: 430 }); s.tapPick(80, 430, o); assert.ok(o.m.dmg > 0);
});
test('전리품: 날아가는 유닛이 부딪히면 등급이 하나 오른 채로 먹고, 장치에는 튕긴다', () => {
  const s = bare(quiet()), h = put(s, 'gunner', 180, 420), o = put(s, 'pyro', 78, 500), c = item(s, { y: 340, t: 1 }); s.towers = () => {}; s.flick(h, -Math.PI / 2, .8); run(s, .4); assert.equal(s.items.length, 0); assert.equal(h.m.dmg, CD.ITEM.dmg.v[2]); assert.equal(o.m.dmg, 0); assert.equal(c.grade, 2);
  const t = bare(quiet()); dev(t, 'peg', 180, 300); const d = item(t, { x: 176, y: 270 }); let up = 0; for (let i = 0; i < 60; i++) { t.step(DT, IDLE); if (d.vx < -10) up = 1; } assert.ok(up, '봉에 튕김');
});
test('유닛 강화 전리품: 먹은 유닛의 공격과 튕기기만 강해지고, 합체하면 합쳐진다', () => {
  const s = bare(quiet({ deck: CD.DECK0 })), C = CD.Sim.CELLS, a = s.addHero('gunner', 1, false, 0), b = s.addHero('gunner', 1, false, 1); s.pick(item(s), a); s.pick(item(s), b); s.pick(item(s, { id: 'pierce' }), b); assert.equal(s.moveHero(a, C[1].x, C[1].y), 'merge'); assert.ok(Math.abs(b.m.dmg - 2 * CD.ITEM.dmg.v[1]) < 1e-9 && b.m.pierce === 1); assert.equal(b.star, 2);
  const hit = id => { const s = bare(quiet()), h = put(s, 'gunner', 180, 500), e = dummy(s, 180, 150, { atk: 0 }); if (id) s.pick(item(s, { id, grade: 4 }), h); run(s, 5); return 1e9 - e.hp; }; const base = hit(); for (const id of ['dmg', 'rate', 'crit', 'expl']) assert.ok(hit(id) > base * 1.15, id);
});
test('강화 구간: 통과하면 등급이 오르고 최대 4등급, 같은 구간은 한 번만', () => {
  const s = bare(quiet()); s.board.gates = [{ id: 1, x: 180, y: 292, w: 60, type: 'up1', hit: 0 }, { id: 2, x: 180, y: 332, w: 60, type: 'up2', hit: 0 }]; const c = item(s, { y: 285 }); run(s, .6); assert.equal(c.grade, 2); c.y = 287; run(s, .2); assert.equal(c.grade, 2); run(s, 1); assert.equal(c.grade, 4);
});
test('조작 장치: 자석과 기울임이 전리품 경로를 바꾸고 에너지를 쓴다', () => { const go = (dev, on) => { const s = bare(quiet()), c = item(s, { x: 114, y: 200 }); s.p.device = dev; s.p.energy = 10; s.board.device = dev; s.board.energy = 10; run(s, .8, { cur: { x: 220, y: 270, on } }); return [c.x, s.board.energy]; }; assert.ok(go('magnet', true)[0] > 130 && go('tilt', true)[0] > 130); assert.deepEqual(go('magnet', false), [114, 10]); assert.ok(go('tilt', true)[1] < 10); });
test('물량: 한 웨이브에 60마리 이상, 후반에는 150마리 이상 몰려온다', () => { for (const [st, n] of [[1, 60], [5, 150]]) { const s = quiet(); s.startStage(st); s.stepI = 2; s.pend = []; s.genWave(); assert.ok(s.pend.reduce((a, p) => a + p.n, 0) >= n, 'stage ' + st); } });
test('사거리 안에 들어온 적은 디펜스 구역이든 고정 상태든 날아가는 중이든 공격한다', () => {
  for (const y of [500, 300]) { const s = bare(quiet()); put(s, 'gunner', 180, y); const e = dummy(s, 180, y - 120, { atk: 0 }), b = e.hp; run(s, 1); assert.ok(e.hp < b, 'y=' + y); }
  const s = bare(quiet()), h = put(s, 'gunner', 60, 500), e = dummy(s, 200, 250, { atk: 0 }); s.flick(h, -Math.PI / 2, .9); run(s, .8); assert.ok(h.fly && e.hp < 1e9);
});
test('고정: 디펜스 구역 밖에서 누르면 멈추고, 풀면 떨어진다. 디펜스 구역에서는 고정되지 않는다', () => {
  const s = bare(quiet()), h = put(s, 'gunner', 180, 520); assert.equal(s.pinHero(h), false); s.flick(h, -Math.PI / 2, 1); run(s, .6); assert.ok(h.y < CD.Sim.DZ && s.pinHero(h)); const y = h.y; run(s, 3); assert.equal(h.y, y); assert.ok(s.unpin(h)); run(s, 6); assert.ok(h.dock);
});
test('디펜스 구역은 알까기 영향을 받지 않는다: 영웅도 적도 밀리지 않는다', () => {
  const s = bare(quiet()), a = put(s, 'pyro', 180, 500), h = put(s, 'knight', 180, 570), e = dummy(s, 180, 530, { atk: 0 }); s.towers = () => {}; s.flick(h, -Math.PI / 2, 1); run(s, .15); assert.deepEqual([a.x, a.y, a.fly], [180, 500, false]); assert.equal(e.hp, 1e9); assert.equal(e.ky, 0);
});
test('적의 원거리 공격: 멈춘 영웅은 체력을 잃고, 날아가는 알은 탄을 쳐낸다', () => { const s = bare(quiet()), h = put(s, 'gunner', 180, 400), e = dummy(s, 180, 200); s.towers = () => {}; const hp = h.hp; s.bullet(e, Math.PI / 2, 200, 'ball', { hard: 1 }); run(s, 1.05); assert.ok(h.hp < hp && h.stun > 0); h.stun = h.rest = 0; const now = h.hp; s.bullets = [{ x: 180, y: 350, vx: 0, vy: 0, r: 4, t: 5, by: 'x', hard: 1 }]; s.flick(h, -Math.PI / 2, .6); run(s, .1); assert.equal(s.bullets.length, 0); assert.equal(h.hp, now); });
test('방벽이 목숨보다 먼저 막는다. 서 있는 유닛이 있으면 목숨을 잃지 않는다', () => { const s = quiet(), hp = s.p.hp; s.p.armor = 1; const go = () => { s.gateHit = 0; s.p.inv = 0; const e = s.spawn('slime', { x: 40, y: 451 }); e.hp = 1e9; run(s, .1); return e; }; go(); assert.equal(s.p.hp, hp); assert.equal(s.p.armor, 0); go(); assert.equal(s.p.hp, hp - 1); const h = put(s, 'knight', 180, 500); s.towers = () => {}; go(); assert.equal(s.p.hp, hp - 1); assert.ok(h.hp > 0); });
test('재생 정예: 맞는 동안에는 회복하지 않고, 2초간 맞지 않으면 회복한다', () => { const s = bare(quiet()), e = dummy(s, 180, 100, { affix: 'regen', atk: 0 }); e.maxHp = 1000; e.hp = 500; for (let i = 0; i < 180; i++) { s.damage(e, .1, { raw: 1 }); s.step(DT, IDLE); } assert.ok(e.hp < 500); run(s, 4); assert.ok(e.hp > 500); });
test('칸 배치: 유닛은 서로 다른 칸에 놓여 겹치지 않는다. 끌면 이동, 자리 바꿈, 합체된다', () => {
  const C = CD.Sim.CELLS; assert.equal(C.length, 21); for (const a of C) { assert.ok(a.y > CD.Sim.DZ + 16 && a.y < CD.Sim.LINE - 16 && a.x > 20 && a.x < CD.W - 20); for (const b of C) if (a !== b) assert.ok(Math.abs(a.x - b.x) >= 44 || Math.abs(a.y - b.y) >= 46); }
  const s = quiet({ deck: CD.DECK0 }); s.lrng.chance = () => false; s.gold = 1e4; const a = s.summon('gunner', C[3].x + 5, C[3].y - 4); assert.deepEqual([a.cell, a.x, a.y], [3, C[3].x, C[3].y]); const b = s.summon('pyro', C[3].x, C[3].y); assert.notEqual(b.cell, 3, '찬 칸에는 겹쳐 놓이지 않는다');
  const bc = b.cell; assert.equal(s.moveHero(a, C[bc].x, C[bc].y), 'swap'); assert.deepEqual([a.cell, b.cell], [bc, 3]); run(s, 1); assert.deepEqual([a.x, a.y, b.x, b.y], [C[bc].x, C[bc].y, C[3].x, C[3].y]); assert.equal(s.moveHero(a, C[17].x, C[17].y), 'move');
  const c = s.summon('gunner'); assert.equal(s.moveHero(c, C[17].x, C[17].y), 'merge'); assert.equal(a.star, 2); assert.equal(s.total, 2); assert.equal(s.summon('pyro', C[3].x, C[3].y), b); assert.equal(b.star, 2);
  while (s.canSummon()) s.summon('knight'); const cells = s.heroes.map(h => h.cell); assert.equal(new Set(cells).size, cells.length);
});
test('제자리 발사: 칸에서 바로 날아가고, 그 칸은 비워 두었다가 돌아온다', () => {
  const s = bare(quiet({ deck: CD.DECK0 })), C = CD.Sim.CELLS; s.gold = 99; const b = s.summon('pyro'), cell = b.cell; assert.ok(s.flick(b, -Math.PI / 2, 1)); run(s, .5); assert.ok(b.fly && b.y < CD.Sim.DZ); const c = s.summon('storm', C[cell].x, C[cell].y); assert.notEqual(c.cell, cell); run(s, 12); assert.ok(!b.fly && b.dock); assert.deepEqual([b.x, b.y], [C[cell].x, C[cell].y]);
});
test('발사 쿨타임: 발사 후 8초 동안 다시 발사할 수 없다', () => { const s = bare(quiet({ deck: CD.DECK0 })); s.gold = 99; const h = s.summon('gunner'); s.flick(h, -Math.PI / 2, .5); run(s, 7.5); assert.ok(h.dock && !h.fly); assert.equal(s.flick(h, -1.5, 1), false); run(s, 1); assert.ok(s.flick(h, -1.5, 1)); });
test('무적: 날아가는 동안에는 충돌, 탄, 물기, 광선에 다치지 않는다', () => { const s = bare(quiet()), h = put(s, 'gunner', 180, 520); s.towers = () => {}; for (let i = 0; i < 4; i++) dummy(s, 150 + i * 20, 130, { atk: 50, m: 5 }); const hp = h.hp; s.flick(h, -Math.PI / 2, 1); for (let i = 0; i < 30; i++) { s.bullets.push({ x: h.x, y: h.y - 6, vx: 0, vy: 0, r: 4, t: 1, by: 'x', hard: 1 }); s.hurtHero(h, 50, '시험'); s.step(DT, IDLE); } assert.ok(h.fly); assert.equal(h.hp, hp); });
test('시작은 봉뿐이고, 모든 핀볼 장치는 단계에 비례한 경험치를 준다', () => {
  const n = new CD.Sim({ seed: 3 }); assert.ok(n.board.slots.every(q => q.type === 'peg' && q.lv === 1)); assert.equal(n.board.gates.length, 0); assert.ok(n.board.slots.length <= 12);
  for (const [type, P] of Object.entries(CD.PARTS).filter(([, P]) => !P.where)) for (const lv of [1, 3]) { const s = bare(quiet()), h = put(s, 'gunner', 180, 520), e = dummy(s, 200, 290, { atk: 0 }); s.towers = () => {}; h.hp = 40; const g = s.gold; dev(s, type, 180, 300, lv); let ok = 0, first = 0; const seen = new Set(); s.hooks.fx = (t, x, y, d) => { seen.add(t); if (t === 'xp' && !first) first = d.n; }; s.flick(h, -Math.PI / 2, .75);
    for (let i = 0; i < 75; i++) { s.step(DT, IDLE); ok = ok || { peg: h.vy > 0, bump: h.vy > 0, rotor: seen.has('rotor'), target: s.lit > 0, spin: seen.has('spin'), hole: seen.has('eject'), portal: h.y < 90, boost: seen.has('boost'), heal: h.hp > 80, rate: h.bR > 0, atk: h.bA > 0, shield: h.sh > 0, giant: h.r > 18, coin: s.gold > g + 3, bomb: e.hp < 1e9 }[type]; } assert.ok(ok, type + ' 효과'); assert.equal(first, P.xp * lv, type + ' 경험치'); }
});
test('레벨: 경험치가 차면 오르고 공격력, 알까기 피해, 체력이 레벨에 비례한다', () => {
  const s = bare(quiet()), h = put(s, 'gunner', 180, 520), m = s.starMul(h), hp = s.maxHpOf(h); s.gainXp(h, CD.xpNeed(1) - 1); assert.equal(h.lv, 1); s.gainXp(h, 1); assert.equal(h.lv, 2); s.gainXp(h, 1e3); const L = h.lv; assert.ok(L > 8); assert.ok(Math.abs(s.starMul(h) / m - (1 + CD.LV_GAIN * (L - 1))) < 1e-9 && Math.abs(s.maxHpOf(h) / hp - (1 + CD.LV_GAIN * (L - 1))) < 1e-9);
  const hit = lv => { const s = bare(quiet()), h = put(s, 'gunner', 180, 520); h.lv = lv; let first = 0; const e = dummy(s, 180, 300, { atk: 0, m: 5 }); s.towers = () => {}; s.hooks.fx = (t, x, y, d) => { if (t === 'strike' && !first) first = d.amt; }; s.flick(h, -Math.PI / 2, 1); run(s, .5); return first; }; assert.ok(Math.abs(hit(11) / hit(1) - 1.8) < 1e-6); s.gainXp(h, 1e6); assert.ok(h.lv > 200, '상한 없음');
  const t = bare(quiet()), u = put(t, 'gunner', 180, 520), c = CD.lvCost(1); t.gold = c - 1; assert.equal(t.levelUp(u), false); t.gold = c; assert.ok(t.levelUp(u)); assert.deepEqual([u.lv, t.gold], [2, 0]);
});
test('봉 강화: 골드를 내고 바꾸거나 단계를 올리며, 다음 스테이지와 저장에도 유지된다', () => {
  const s = quiet(); s.gold = 10; assert.equal(s.upgradePart(0, 'bump'), false); s.gold = 500; assert.ok(s.upgradePart(0, 'bump')); assert.equal(s.gold, 500 - CD.PARTS.bump.cost); s.gold = 1e6; for (let i = 0; i < 40; i++) assert.ok(s.upgradePart(0, 'bump')); assert.equal(s.board.slots[0].lv, 41, '단계 상한 없음'); assert.equal(s.upgradePart(0, '없는것'), false); s.upgradePart(5, 'heal'); assert.ok(s.upgradePart(5, 'atk')); assert.equal(s.board.slots[5].lv, 1);
  let ck; s.hooks.checkpoint = x => { ck = JSON.parse(JSON.stringify(x)); }; const h = s.addHero('pyro', 3, false, 7); h.lv = 6; h.xp = 5; s.gold = 77; s.takeRelic('glass'); s.takeRoute('rich'); const k = x => x.board.slots.map(q => q.type + q.lv).join() + JSON.stringify(x.board.dump()); assert.ok(k(s).startsWith('bump41')); assert.equal(s.board.gates.length, 2, '강화 구간은 2스테이지부터'); assert.ok(CD.Sim.validSave(ck));
  const r = new CD.Sim({ seed: 5, save: ck }); assert.equal(k(r), k(s)); assert.deepEqual(r.heroes.map(h => [h.id, h.star, h.lv, h.xp, h.cell]), [['pyro', 3, 6, 5, 7]]); assert.equal(r.gold, 77); assert.equal(r.route, 'rich'); assert.equal(r.p.s.dmg, s.p.s.dmg); assert.equal(CD.Sim.validSave({ ...ck, v: 5 }), false); assert.equal(CD.Sim.validSave({ ...ck, parts: [] }), false); assert.equal(CD.Sim.validSave(null), false);
});
test('적은 디펜스 구역 앞에 오기 전에는 공격하지 않는다', () => {
  for (const [T, B] of [[CD.ENEMIES, 0], [CD.MIDS, 'mid'], [CD.BOSSES, 'boss']]) for (const id of Object.keys(T)) { const s = bare(quiet()), h = put(s, 'knight', 180, 300), k = put(s, 'archer', 180, 500), e = s.spawn(id, { x: 180, y: 330, boss: B }); s.towers = () => {}; e.hp = e.maxHp = 1e9; e.cd = .1; e.d = { ...e.d, spd: 0 }; const hp = h.hp + k.hp, L = s.p.hp; for (let i = 0; i < 480; i++) { s.step(DT, IDLE); s.enemies = s.enemies.filter(o => o === e); assert.equal(s.bullets.length + s.beams.length + s.waves.length, 0, id); } assert.equal(h.hp + k.hp, hp, id); assert.equal(s.p.hp, L); if (e.d.shots && e.d.shots[0] !== 'dash') { e.y = CD.Sim.DZ; e.wind = 0; let n = 0; for (let i = 0; i < 1500; i++) { s.step(DT, IDLE); n += s.bullets.length + s.beams.length + s.waves.length; } assert.ok(n > 0, id + ' 도착 후 공격'); } }
});
test('적은 디펜스 구역에 들어오지 못한다. 유닛이 모두 쓰러진 뒤에만 방어선이 뚫리고, 유닛은 레벨을 유지한 채 부활한다', () => {
  const s = bare(quiet()), h = s.addHero('archer', 1, false, 2); h.lv = 4; h.m.dmg = .3; h.hp = s.maxHpOf(h); s.towers = () => {}; const hp = s.p.hp; for (const id of ['grunt', 'rifle', 'bat', 'slime', 'shield', 'grunt']) { const e = s.spawn(id, { x: 60 + s.enemies.length * 45, y: 400 }); e.hp = e.maxHp = 1e9; } const boss = s.spawn('king', { x: 180, y: 380, boss: 'boss' }); if (boss) boss.hp = boss.maxHp = 1e9;
  let down = 0, leak = 0; for (let i = 0; i < 60 * 60; i++) { s.step(DT, IDLE); for (const e of s.enemies) assert.ok(e.y <= CD.Sim.DZ, e.id + ' ' + e.y); if (!down && s.downs) down = i; if (s.p.hp < hp) { leak = i; break; } }
  assert.ok(h.gone && down > 0 && leak >= down, `쓰러짐 ${down} → 돌파 ${leak}`); s.enemies = []; s.boss = null; run(s, 20); assert.deepEqual(s.heroes.map(h => [h.cell, h.lv, h.m.dmg]), [[2, 4, .3]]);
});
test('사거리: 모든 유닛이 맨 아랫줄 칸에서 맨 위의 적을 맞힌다', () => { for (const id of Object.keys(CD.HEROES)) for (const x of [27, 333]) { const s = bare(quiet()); put(s, id, x, 572); const e = dummy(s, 180, 40, { atk: 0 }); run(s, 4); assert.ok(e.hp < 1e9, id); } });
test('중력: 알은 떨어져 자기 칸으로 돌아오고, 어떤 장치 조합에서도 갇히지 않는다', () => {
  const K = Object.keys(CD.PARTS).filter(k => !CD.PARTS[k].where), E = Object.keys(CD.PARTS).filter(k => CD.PARTS[k].wall); for (let seed = 1; seed <= 80; seed++) { const s = quiet({ seed }); s.gold = 1e6; for (let i = 0; i < 12; i++) s.addPart(); for (const w of ['L', 'R', 'T']) s.board.set(w, s.rng.pick(E), seed % 9 + 1); s.board.net.lv = seed % 9 + 1; s.board.slots.forEach((q, i) => s.board.set(i, seed % 4 ? K[s.rng.int(0, K.length - 1)] : 'peg', 1 + (seed + i) % 3)); const h = s.addHero('gunner', 1, false, seed % 21); s.flick(h, -2.6 + seed * .026, 1); run(s, 16); const c = CD.Sim.CELLS[h.cell]; assert.ok(!h.fly && h.dock && h.hold <= 0, `seed ${seed} y=${h.y}`); assert.deepEqual([h.x, h.y], [c.x, c.y]); }
});
test('소환: 편성한 영웅만, 골드와 정원이 있을 때만 나온다', () => { const deck = ['miner', 'bard', 'herb', 'frost', 'sniper', 'berserk'], s = quiet({ deck }); assert.deepEqual(s.pool, deck); s.gold = 1000; assert.equal(s.summon('gunner'), null); let last = 0; for (let i = 0; s.canSummon(); i++) { assert.ok(s.cost > last); last = s.cost; assert.equal(s.summon(deck[i % 6]).id, deck[i % 6]); } assert.equal(s.total, s.p.s.cap); s.heroes.length = 1; s.gold = 0; assert.equal(s.summon('miner'), null); assert.equal(s.sell(s.heroes[0]), 0); });
test('777: 세 번 맞히면 멀티볼, 구슬은 디펜스 구역에 들어오지 않고, 끝나면 재충전된다', () => { const s = bare(quiet()); s.hitTarget({ x: 180, y: 100 }); s.hitTarget({ x: 180, y: 100 }); assert.equal(s.pin, 0); s.hitTarget({ x: 180, y: 100 }); assert.ok(s.pin > 0); const e = dummy(s, 180, 250); s.towers = () => {}; for (let i = 0; i < 60 * 8; i++) { s.step(DT, IDLE); for (const b of s.balls) assert.ok(b.y <= CD.Sim.DZ && b.x > 0 && b.x < CD.W); } assert.ok(e.hp < 1e9 && s.balls.length === 8); run(s, CD.Sim.FEVER_TIME); assert.equal(s.pin, 0); assert.equal(s.balls.length, 0); s.hitTarget({ x: 180, y: 100 }); assert.equal(s.lit, 0); run(s, 26); s.hitTarget({ x: 180, y: 100 }); assert.equal(s.lit, 1); });
test('장치 설치와 이동: 골드로 봉을 더 놓고, 겹치지 않게 옮기며, 저장에도 남는다', () => {
  const s = quiet(), B = CD.Board, n = s.board.slots.length, c = s.pegCost; s.gold = c - 1; assert.equal(s.addPart(100, 150), null); s.gold = c; const q = s.addPart(180, 246); assert.ok(q && s.gold === 0 && s.board.slots.length === n + 1); assert.ok(s.pegCost > c); s.gold = 1e6; while (s.addPart()); const L = s.board.slots; assert.ok(L.length > 24 && L.length <= B.MAX, L.length + '개'); for (const a of L) for (const b of L) if (a !== b) assert.ok(CD.dist2(a.x, a.y, b.x, b.y) >= B.GAP ** 2 - 1);
  const t = quiet(); t.gold = 99; t.upgradePart(3, 'heal'); assert.ok(t.movePart(3, 100, 400)); const m = t.board.slots[3]; assert.ok(Math.abs(m.x - 100) < 45 && Math.abs(m.y - 400) < 45 && m.type === 'heal'); assert.ok(t.movePart(3, t.board.slots[4].x, t.board.slots[4].y)); assert.ok(CD.dist2(m.x, m.y, t.board.slots[4].x, t.board.slots[4].y) >= B.GAP ** 2); assert.equal(t.movePart(3, 180, 600), false);
});
test('바깥벽: 효과를 달면 부딪힐 때 발동한다. 벽에 달 수 없는 장치는 거부한다', () => {
  const s = bare(quiet()); s.gold = 999; assert.equal(s.upgradePart('L', 'portal'), false); assert.equal(s.upgradePart('N', 'heal'), false); assert.equal(s.upgradePart(0, 'wall'), false);
  for (const [w, x, a] of [['L', 60, Math.PI], ['R', 300, 0], ['T', 180, -Math.PI / 2]]) { const s = bare(quiet()), h = put(s, 'gunner', x, 200); s.gold = 999; s.towers = () => {}; assert.ok(s.upgradePart(w, 'atk')); s.flick(h, a, 1); run(s, .8); assert.ok(h.bA > 0, w); assert.ok(h.got > 0); }
});
test('튕김판: 떨어지는 유닛을 정해진 횟수만큼 다시 튕기고, 단계가 오르면 횟수가 는다', () => {
  const go = lv => { const s = bare(quiet()), h = s.addHero('gunner', 1, false, 0); s.board.net.lv = lv; s.towers = () => {}; let n = 0; s.hooks.fx = t => { if (t === 'sling') n++; }; s.flick(h, -Math.PI / 2, .8); run(s, 14); assert.ok(h.dock && !h.fly); return n; }; assert.equal(go(1), 1); assert.equal(go(5), 2); assert.equal(go(9), 3); const s = quiet(); s.gold = 99; assert.ok(s.upgradePart('N', 'net')); assert.equal(s.board.net.lv, 2);
});
