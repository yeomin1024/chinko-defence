// VERSION: v4.0.0 — 2026-12-24 — 알까기 타워 디펜스로 개편
const test = require('node:test'), assert = require('node:assert'), CD = require('./load.js');
const IDLE = { cur: { on: false }, flip: [0, 0] }, DT = 1 / 60;
const quiet = o => { const s = new CD.Sim({ seed: 5, ...o }); s.pend = []; s.enemies = []; s.restT = 1e9; s.p.inv = 0; s.heroes = []; s.recalc(); return s; };
const run = (s, sec, inp) => { for (let i = 0; i < sec * 60; i++) s.step(DT, inp || IDLE); };

// 전장에 멈춘 영웅을 놓는다
const put = (s, id, x, y, star) => { const h = s.addHero(id, star || 1); Object.assign(h, { x, y, field: true }); s.recalc(); return h; };
const bare = s => { const b = s.board; b.pegs = []; b.targets = []; b.gates = []; b.portals = []; b.boosts = []; b.gateT = 1e9; return s; };
const dummy = (s, x, y, o) => { const e = s.spawn('slime', { x, y }); e.d = { ...e.d, spd: 0, ai: 'walk' }; e.hp = e.maxHp = 1e9; return Object.assign(e, o); };

test('데이터: 몬스터, 영웅, 시너지, 원소 반응 참조가 모두 유효하다', () => {
  for (const st of CD.STAGES) { assert.ok(CD.MIDS[st.mid]); assert.ok(CD.BOSSES[st.boss]); }
  for (const h of Object.values(CD.HEROES)) assert.ok(CD.TRAITS[h.el] && CD.TRAITS[h.cl] && h.rate > 0);
  for (const t of Object.keys(CD.TRAITS)) assert.equal(Object.values(CD.HEROES).filter(h => h.el === t || h.cl === t).length, 3, t);
  for (const a of CD.ELEMENTS) for (const b of CD.ELEMENTS) if (a !== b) assert.ok(CD.REACT[CD.reactKey(a, b)], a + b);
  for (const i of CD.ITEMS) for (let g = 1; g <= 4; g++) { assert.ok(CD.CATS[i.cat] && i.v[g] > 0 && i.desc(i.v[g]) && i.big(i.v[g]).length <= 5, i.id); if (g > 1) assert.ok(i.v[g] >= i.v[g - 1], i.id); }
});
test('모든 공격 패턴이 구현되어 있고 오류 없이 실행된다', () => {
  for (const d of [...Object.values(CD.ENEMIES), ...Object.values(CD.MIDS), ...Object.values(CD.BOSSES)]) for (const a of d.shots || []) { const s = quiet(); s.p.hp = 99; put(s, 'gunner', 180, 420); const e = s.spawn('slime', { x: 180, y: 300 }), n = () => s.bullets.length + s.waves.length + s.beams.length + s.marks.length + s.timers.length + s.enemies.length + (e.dash > 0) * 9 + (s.board.jam > 0), b = n(); s.attack(e, a); assert.ok(n() > b, a + ' 효과 없음'); run(s, 2); }
});
test('발사: 새 영웅은 발사대에서 전장으로 나가고, 멈추면 타워가 된다', () => {
  for (let seed = 1; seed <= 30; seed++) { const s = quiet({ seed }), h = s.addHero('gunner', 1); assert.ok(s.flick(h, -Math.PI / 2 + (seed - 15) * .07, .3 + seed / 45)); assert.equal(s.flick(h, 0, 1), false, '나는 중에는 다시 쏠 수 없다'); run(s, 7); assert.ok(h.field && !h.fly, 'seed ' + seed); assert.ok(h.y <= CD.Sim.FLOOR_Y && h.x >= h.r && h.x <= CD.W - h.r); }
});
test('알까기: 맞은 적은 밀려나고, 판 밖으로 나가면 장외 KO', () => {
  const s = bare(quiet()), h = put(s, 'knight', 180, 400); const e = dummy(s, 180, 300); s.flick(h, -Math.PI / 2, 1); run(s, .5); assert.ok(e.y < 280, '밀린 위치 ' + e.y);
  const t = bare(quiet()), k = put(t, 'boxer', 200, 292), v = dummy(t, 60, 300, { m: 1 }); t.flick(k, Math.PI, 1); run(t, 1.5); assert.equal(t.kos, 1); assert.ok(v.dead);
  const b = bare(quiet()); const boss = b.spawn('king', { boss: 'boss', x: 60, y: 300 }); for (let i = 0; i < 40; i++) { b.knock(boss, -1, 0, 900); run(b, .1); } assert.equal(b.kos, 0, '보스는 장외가 없다');
});
test('무거운 적일수록 덜 밀린다', () => { const d = m => { const s = bare(quiet()), h = put(s, 'gunner', 180, 420), e = dummy(s, 180, 300, { m }); s.flick(h, -Math.PI / 2, 1); run(s, .4); return 300 - e.y; }; assert.ok(d(1) > d(4) && d(4) > d(12)); });
test('합체: 같은 영웅, 같은 별만 합쳐지고 별이 오른다', () => {
  const go = (a, b, sa, sb) => { const s = bare(quiet()); const h = put(s, a, 180, 420, sa), o = put(s, b, 180, 300, sb); s.flick(h, -Math.PI / 2, .7); run(s, 1.2); return [s, o]; };
  const [s, o] = go('gunner', 'gunner', 1, 1); assert.equal(s.total, 1); assert.equal(o.star, 2); assert.equal(s.merges, 1);
  assert.equal(go('gunner', 'gunner', 1, 2)[0].total, 2); assert.equal(go('gunner', 'pyro', 1, 1)[0].total, 2); assert.equal(go('gunner', 'gunner', 4, 4)[0].total, 2);
});
test('원소 반응: 다른 원소끼리 부딪히면 주변 적이 피해를 입고, 같은 원소는 반응하지 않는다', () => {
  for (const [a, b, n] of [['gunner', 'knight', 1], ['pyro', 'storm', 1], ['gunner', 'pyro', 0]]) { const s = bare(quiet()); let r = 0; s.hooks.fx = t => { if (t === 'react') r++; }; const h = put(s, a, 180, 420); put(s, b, 180, 300); const e = dummy(s, 220, 300); s.towers = () => {}; s.flick(h, -Math.PI / 2, .7); run(s, .5); assert.equal(r, n, a + b); assert.equal(e.hp < 1e9, !!n); }
});
test('시너지: 서로 다른 영웅만 세고 2명, 3명에서 켜진다', () => {
  const s = quiet(); put(s, 'gunner', 60, 300); put(s, 'gunner', 100, 300); assert.ok(!s.p.s.on.includes('fire2')); const d = s.p.s.dmg; put(s, 'pyro', 140, 300); assert.ok(s.p.s.on.includes('fire2')); assert.ok(Math.abs(s.p.s.dmg / d - 1.2) < 1e-9); put(s, 'berserk', 180, 300); assert.ok(s.p.s.on.includes('fire3')); assert.equal(s.p.s.burn, 1);
});
test('기세: 튕기면 쌓이고 멈춰 있으면 식는다', () => { const s = quiet(), h = put(s, 'gunner', 180, 460); s.flick(h, -Math.PI / 2 + .3, 1); run(s, 6.5); assert.ok(h.b > 3 && h.ki > 3); const k = h.ki; assert.ok(s.kiMul(h) > 1); run(s, 5); assert.ok(h.ki < k); });
test('무거운 부하: 알이 끼어도 튕김 수가 폭주하지 않는다', () => { let max = 0; for (let seed = 1; seed <= 40; seed++) { const s = quiet({ seed }), h = put(s, 'gunner', 180, 480); s.flick(h, -2.6 + seed * .05, 1); run(s, 7); max = Math.max(max, h.b); } assert.ok(max < 90, '최대 튕김 ' + max); });
test('소환: 골드를 쓰고, 정원과 골드가 부족하면 막힌다. 마지막 영웅은 팔 수 없다', () => {
  const s = quiet(); s.gold = 1000; let last = 0; while (s.canSummon()) { assert.ok(s.cost > last); last = s.cost; const h = s.summon(); h.field = true; Object.assign(h, { x: 30 + s.total * 30, y: 480 }); } assert.equal(s.total, s.p.s.cap); s.heroes.length = 1; s.gold = 0; assert.equal(s.summon(), null); assert.equal(s.sell(s.heroes[0]), 0);
});
test('777 표적을 모두 맞히면 핀볼 피버, 플리퍼가 구슬을 쳐 올린다', () => {
  const s = quiet(); s.board.targets.forEach(t => s.hitTarget(t)); assert.ok(s.pin > 0); run(s, .05); s.timers = []; s.board.pegs = []; s.board.targets = []; const up = f => { s.balls = [{ x: 125, y: 470, vx: 0, vy: 100, r: 8, hits: 0, hitT: {} }]; s.flip = [0, 0]; s.pin = 9; let min = 999; for (let i = 0; i < 60; i++) { s.step(DT, { flip: [f && i > 6 ? 1 : 0, 0] }); if (s.balls[0]) min = Math.min(min, s.balls[0].y); } return min; }; assert.ok(up(1) < 380); assert.ok(up(0) > 440);
});
test('핀볼 피버는 끝나고, 재충전 시간 동안 표적이 켜지지 않는다', () => { const s = quiet(); s.startFever(); run(s, CD.Sim.FEVER_TIME + 1); assert.equal(s.pin, 0); assert.equal(s.balls.length, 0); s.hitTarget(s.board.targets[0]); assert.ok(!s.board.targets[0].on); run(s, 26); s.hitTarget(s.board.targets[0]); assert.ok(s.board.targets[0].on); });
test('필살기 3종이 충전 후에만 발동한다', () => { for (const c of ['hana', 'dol', 'gusul']) { const s = bare(quiet({ char: c })); put(s, 'gunner', 180, 420); assert.equal(s.skill(), false); const e = dummy(s, 180, 250); s.towers = () => {}; s.charge = 100; assert.ok(s.skill()); run(s, 3); assert.ok(c === 'gusul' ? s.pin > 0 : e.hp < 1e9, c); assert.ok(s.charge < 100); } });
test('적이 방어선을 넘으면 목숨을 잃고, 방벽이 먼저 막는다', () => { const s = quiet(), hp = s.p.hp; s.p.armor = 1; s.spawn('slime', { x: 40, y: 530 }); run(s, .1); assert.equal(s.p.hp, hp); assert.equal(s.p.armor, 0); s.spawn('slime', { x: 40, y: 530 }); run(s, .1); assert.equal(s.p.hp, hp - 1); assert.equal(s.enemies.length, 0); });
test('적의 공격: 멈춘 영웅은 기절하고, 날아가는 알은 탄을 쳐낸다', () => { const s = bare(quiet()), h = put(s, 'gunner', 180, 400), e = dummy(s, 180, 200); s.towers = () => {}; s.bullet(e, Math.PI / 2, 200, 'ball', { hard: 1 }); run(s, 1.2); assert.ok(h.stun > 0); assert.equal(s.canFlick(h), false); h.stun = 0; h.rest = 0; s.bullets = [{ x: 180, y: 330, vx: 0, vy: 0, r: 4, t: 5, by: 'x', hard: 1 }]; s.flick(h, -Math.PI / 2, .6); run(s, .3); assert.equal(s.bullets.length, 0); assert.equal(h.stun, 0); });
test('몬스터는 화면 맨 위에서 나와 내려온다', () => { const s = quiet(), e = s.spawn('rifle'); assert.ok(e.y <= 0); e.cd = 99; run(s, 4); assert.ok(e.y > 40); });
test('전리품 묶음은 항상 서로 다른 3개다', () => {
  const s = quiet(); for (let i = 0; i < 400; i++) { s.flying = []; s.waiting = []; s.rollLoot({ d: { cost: 1 }, affix: 'swift', x: 100, y: 300, h: 20, id: 'slime' }); assert.equal(s.flying.length, 3); assert.equal(new Set(s.flying.map(f => f.item.id)).size, 3); }
});
test('묶음 3개는 봉을 지나 떨어지고, 하나를 고르면 나머지는 사라진다', () => {
  for (let seed = 1; seed <= 30; seed++) { const s = quiet({ seed }); s.rollLoot({ d: {}, boss: 'mid', x: 180, y: 120, h: 20, id: 'golem' }); for (let i = 0; i < 60 * 40 && !(s.drops.length === 3 && s.drops.every(d => d.t < 8)); i++) s.step(DT, IDLE); assert.equal(s.drops.length, 3, 'seed ' + seed); const xs = s.drops.map(d => d.x).sort((a, b) => a - b); assert.ok(Math.min(xs[1] - xs[0], xs[2] - xs[1]) > 60); const d = s.drops[1]; assert.equal(s.tapPick(d.x, d.y - 120), false); assert.ok(s.tapPick(d.x, d.y)); assert.equal(s.drops.length, 0); assert.equal(Object.values(s.p.picks).reduce((a, b) => a + b, 0), 1); }
});
test('알로 전리품을 맞히면 등급이 한 번만 오른다', () => { const s = bare(quiet()), h = put(s, 'gunner', 180, 420); const d = { item: { id: 'dmg', grade: 1, g: 1 }, x: 180, y: 340, vx: 0, vy: 0, t: 9 }; s.drops = [d]; s.flick(h, -Math.PI / 2, .8); run(s, .4); assert.equal(d.item.grade, 2); });
test('강화 구간: 통과하면 등급이 오르고 최대 4등급, 같은 구간은 한 번만', () => {
  const s = quiet(), b = s.board; b.pegs = []; b.gates = [{ id: 1, x: 114, y: 292, w: 60, type: 'up1', hit: 0 }, { id: 2, x: 114, y: 332, w: 60, type: 'up2', hit: 0 }]; b.gateT = 99; const item = { id: 'dmg', grade: 1, g: 1 }; b.caps = [{ item, x: 114, y: 284, vx: 0, vy: 0, a: 0, still: 0, age: 0, passed: [] }]; for (let i = 0; i < 60 && item.grade === 1; i++) b.step(DT); assert.equal(item.grade, 2); b.caps[0].y = 287; for (let i = 0; i < 20; i++) b.step(DT); assert.equal(item.grade, 2); for (let i = 0; i < 60 && b.caps.length; i++) b.step(DT); assert.equal(item.grade, 4);
});
test('강화 구간은 일정 시간마다 무작위로 이동한다', () => {
  const s = quiet(), k = () => s.board.gates.map(g => g.id + ':' + g.key).join(); const a = k(); run(s, s.board.gateT - .2); assert.equal(k(), a); run(s, .4); assert.notEqual(k(), a);
});
test('조작 장치: 자석/기울임/튕김판이 실제로 캡슐 경로를 바꾸고 에너지를 쓴다', () => {
  const sim = (dev, on) => { const s = quiet(), b = s.board; b.pegs = []; b.gates = []; b.gateT = 99; b.device = dev; b.energy = 10; b.caps = [{ item: { id: 'dmg', grade: 1 }, x: 114, y: 252, vx: 0, vy: 0, a: 0, still: 0, age: 0, passed: [] }]; Object.assign(b.cur, { x: dev === 'paddle' ? 114 : 220, y: 322, on }); for (let i = 0; i < 50 && b.caps.length; i++) b.step(DT); return { x: b.caps[0] ? b.caps[0].x : 0, y: b.caps[0] ? b.caps[0].y : 999, e: b.energy }; };
  assert.ok(sim('magnet', true).x > 130); assert.ok(sim('tilt', true).x > 130); assert.ok(sim('paddle', true).y < sim('paddle', false).y - 20); assert.equal(sim('magnet', false).e, 10); assert.ok(sim('magnet', true).e < 10);
});
test('목숨이 0이 되면 게임 오버, 불사조는 한 번만 부활', () => {
  let over = 0; const s = quiet({ hooks: { over: () => over++ } }); s.takeRelic('phoenix'); const hit = () => { s.p.inv = 0; s.hurt('시험'); }; while (!s.used.phoenix) hit(); assert.equal(s.p.hp, 3); for (let i = 0; i < 3; i++) hit(); assert.ok(s.over); assert.equal(over, 1);
});
test('저장 후 불러오면 영웅, 골드, 성장, 난수가 이어진다. 이전 버전의 판은 거부한다', () => {
  let ck; const s = new CD.Sim({ seed: 11, hooks: { checkpoint: x => { ck = JSON.stringify(x); } } }); s.apply({ id: 'dmg', grade: 3, g: 0 }); put(s, 'pyro', 100, 300, 3); s.gold = 77; s.takeRelic('glass'); s.takeRoute('rich'); assert.ok(CD.Sim.validSave(JSON.parse(ck))); const r = new CD.Sim({ seed: 11, save: JSON.parse(ck) }); assert.equal(r.stage, 2); assert.equal(r.route, 'rich'); assert.equal(r.gold, 77); assert.deepEqual(r.heroes.map(h => h.id + h.star), s.heroes.map(h => h.id + h.star)); assert.equal(r.p.s.dmg, s.p.s.dmg); assert.deepEqual(r.pool, s.pool); assert.equal(CD.Sim.validSave({ v: 1, seed: 1, char: 'hana', stage: 2 }), false); assert.equal(CD.Sim.validSave(null), false);
});
test('난이도: 스테이지가 오를수록 증가하고 무한 모드도 계속 증가', () => { for (let n = 1; n < 12; n++) { const a = CD.difficulty(n), b = CD.difficulty(n + 1); assert.ok(b.hp > a.hp && b.midHp > a.midHp && b.bossHp > a.bossHp && b.budget > a.budget && b.speed >= a.speed && b.cd <= a.cd); } });
test('같은 시드의 봇 플레이는 결과가 같다', () => { const a = CD.playBot(3), b = CD.playBot(3); assert.equal(a.score, b.score); assert.equal(a.time, b.time); });
test('변신 구간을 지나도 같은 묶음 안에 같은 전리품이 생기지 않는다', () => {
  const s = quiet(); for (let i = 0; i < 300; i++) { s.flying = []; s.rollLoot({ d: {}, boss: 'mid', x: 500, y: 300, h: 20, id: 'golem' }); const it = s.flying.map(f => Object.assign(f.item, { g: f.g })); for (const item of it) s.onGate({ item, x: 1, y: 1 }, { type: 'swap' }); assert.equal(new Set(it.map(x => x.id)).size, 3); }
});
