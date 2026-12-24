// VERSION: v6.0.0 — 2026-12-24 — 유닛 체력과 교전, 중력, 위치 고정, 강화 장치, 끌어서 배치
const test = require('node:test'), assert = require('node:assert'), CD = require('./load.js');
const IDLE = { cur: { on: false } }, DT = 1 / 60;
const quiet = o => { const s = new CD.Sim({ seed: 5, ...o }); s.pend = []; s.enemies = []; s.restT = 1e9; s.p.inv = 0; s.heroes = []; s.recalc(); return s; };
const run = (s, sec, inp) => { for (let i = 0; i < sec * 60; i++) s.step(DT, inp || IDLE); };

// 전장에 멈춘 영웅을 놓는다
const put = (s, id, x, y, star) => { const h = s.addHero(id, star || 1); Object.assign(h, { x, y, dock: y > CD.Sim.DZ, pin: y <= CD.Sim.DZ }); s.recalc(); return h; };
const bare = s => { const b = s.board; for (const k of ['circles', 'pegs', 'bumps', 'targets', 'pads', 'slings', 'rotors', 'spins', 'holes', 'portals', 'boosts', 'gates']) b[k] = []; b.gateT = 1e9; return s; };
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
  for (const d of [...Object.values(CD.ENEMIES), ...Object.values(CD.MIDS), ...Object.values(CD.BOSSES)]) for (const a of d.shots || []) { const s = quiet(); s.p.hp = 99; put(s, 'gunner', 180, 500); const e = s.spawn('slime', { x: 180, y: 300 }), n = () => s.bullets.length + s.waves.length + s.beams.length + s.marks.length + s.timers.length + s.enemies.length + (e.dash > 0) * 9 + (s.board.jam > 0), b = n(); s.attack(e, a); assert.ok(n() > b, a + ' 효과 없음'); run(s, 2); }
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
test('핀볼 피버는 끝나고, 재충전 시간 동안 표적이 켜지지 않는다', () => { const s = quiet(); s.startFever(); run(s, CD.Sim.FEVER_TIME + 1); assert.equal(s.pin, 0); assert.equal(s.balls.length, 0); s.hitTarget(s.board.targets[0]); assert.ok(!s.board.targets[0].on); run(s, 26); s.hitTarget(s.board.targets[0]); assert.ok(s.board.targets[0].on); });
test('필살기 3종이 충전 후에만 발동한다', () => { for (const c of ['hana', 'dol', 'gusul']) { const s = bare(quiet({ char: c })); put(s, 'gunner', 180, 420); assert.equal(s.skill(), false); const e = dummy(s, 180, 250); s.towers = () => {}; s.charge = 100; assert.ok(s.skill()); run(s, 3); assert.ok(c === 'gusul' ? s.pin > 0 : e.hp < 1e9, c); assert.ok(s.charge < 100); } });
test('몬스터는 화면 맨 위에서 나와 내려온다', () => { const s = quiet(), e = s.spawn('rifle'); assert.ok(e.y <= 0); e.cd = 99; run(s, 4); assert.ok(e.y > 40); });
test('강화 구간은 일정 시간마다 무작위로 이동한다', () => {
  const s = quiet(), k = () => s.board.gates.map(g => g.id + ':' + g.key).join(); const a = k(); run(s, s.board.gateT - .2); assert.equal(k(), a); run(s, .4); assert.notEqual(k(), a);
});
test('목숨이 0이 되면 게임 오버, 불사조는 한 번만 부활', () => {
  let over = 0; const s = quiet({ hooks: { over: () => over++ } }); s.takeRelic('phoenix'); const hit = () => { s.p.inv = 0; s.hurt('시험'); }; while (!s.used.phoenix) hit(); assert.equal(s.p.hp, 8); for (let i = 0; i < 8; i++) hit(); assert.ok(s.over); assert.equal(over, 1);
});
test('저장 후 불러오면 영웅, 골드, 성장, 난수가 이어진다. 이전 버전의 판은 거부한다', () => {
  let ck; const s = new CD.Sim({ seed: 11, hooks: { checkpoint: x => { ck = JSON.stringify(x); } } }); s.apply({ id: 'dmg', grade: 3, g: 0 }); put(s, 'pyro', 100, 300, 3); s.gold = 77; s.takeRelic('glass'); s.takeRoute('rich'); assert.ok(CD.Sim.validSave(JSON.parse(ck))); const r = new CD.Sim({ seed: 11, save: JSON.parse(ck) }); assert.equal(r.stage, 2); assert.equal(r.route, 'rich'); assert.equal(r.gold, 77); assert.deepEqual(r.heroes.map(h => h.id + h.star), s.heroes.map(h => h.id + h.star)); assert.equal(r.p.s.dmg, s.p.s.dmg); assert.deepEqual(r.pool, s.pool); assert.equal(CD.Sim.validSave({ v: 1, seed: 1, char: 'hana', stage: 2 }), false); assert.equal(CD.Sim.validSave(null), false);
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
test('장치: 범퍼는 튕기고, 사출구는 잡았다가 적에게 쏘고, 포털과 가속판과 스피너가 작동한다', () => {
  const go = (key, dev, sec) => { const s = bare(quiet()); s.board[key] = dev; if (key === 'bumps') s.board.circles = dev; const h = put(s, 'gunner', 180, 420); s.flick(h, -Math.PI / 2, .5); const seen = []; s.hooks.fx = t => seen.push(t); let hold = 0; for (let i = 0; i < sec * 60; i++) { s.step(DT, IDLE); hold = Math.max(hold, h.hold); } return { s, h, seen, hold }; };
  const bump = go('bumps', [{ x: 180, y: 300, r: 17, e: .9, kick: 190, bump: 1, hit: 0 }], .5); assert.ok(bump.h.ki > 0 && bump.h.vy > 0, '되튕김');
  const hole = go('holes', [{ x: 180, y: 300, r: 16 }], 1.2); assert.ok(hole.hold > 0 && hole.seen.includes('eject'));
  assert.ok(go('portals', [{ x: 180, y: 300, r: 15 }, { x: 60, y: 120, r: 15 }], .4).h.x < 90); assert.ok(go('boosts', [{ x: 180, y: 330, r: 17 }], .3).seen.includes('boost')); assert.ok(go('spins', [{ x: 180, y: 300, w: 58, v: 0, a: 0 }], .5).seen.includes('spin'));
});
test('봉은 듬성듬성하다: 모든 배치에서 고체 장치가 12개 이하, 봉은 2개 이하', () => { for (let n = 1; n <= 5; n++) { const b = new CD.Board(new CD.RNG(n), {}, n); assert.ok(b.pegs.length <= 2 && b.circles.length + b.slings.length + b.rotors.length <= 12, 'stage ' + n); } });
test('소환: 편성한 영웅 중 고른 영웅이 디펜스 구역에 나온다. 골드와 정원이 부족하면 막힌다', () => {
  const deck = ['miner', 'bard', 'herb', 'frost', 'sniper', 'berserk'], s = quiet({ deck }); assert.deepEqual(s.pool, deck); s.gold = 1000; assert.equal(s.summon('gunner'), null, '편성에 없는 영웅'); let last = 0; for (let i = 0; s.canSummon(); i++) { assert.ok(s.cost > last); last = s.cost; const h = s.summon(deck[i % 6]); assert.equal(h.id, deck[i % 6]); assert.ok(h.dock && h.y > CD.Sim.DZ); }
  assert.equal(s.total, s.p.s.cap); const P = s.heroes; for (const a of P) for (const b of P) if (a !== b) assert.ok(Math.hypot(a.x - b.x, a.y - b.y) > 20, '겹치지 않는다'); s.heroes.length = 1; s.gold = 0; assert.equal(s.summon('miner'), null); assert.equal(s.sell(s.heroes[0]), 0);
});
test('편성 검사: 6명, 중복 없음, 존재하는 영웅만', () => { const v = CD.Sim.validDeck; assert.ok(v(CD.DECK0)); assert.ok(!v(CD.DECK0.slice(1)) && !v([...CD.DECK0.slice(1), CD.DECK0[1]]) && !v([...CD.DECK0.slice(1), 'x']) && !v(null)); });
test('777 표적을 모두 맞히면 멀티볼: 조작 없이 구슬이 디펜스 구역 위에서만 튄다', () => {
  const s = quiet(); s.board.targets.forEach(t => s.hitTarget(t)); assert.ok(s.pin > 0); const e = dummy(s, 180, 250); let hit = 0; s.towers = () => {}; for (let i = 0; i < 60 * 8; i++) { s.step(DT, IDLE); for (const b of s.balls) assert.ok(b.y <= CD.Sim.DZ && b.x > 0 && b.x < CD.W); } assert.ok(e.hp < 1e9 && s.balls.length === 8);
});
test('전리품: 일정 마리마다 반드시 1개, 확률로도 1개씩만 나온다', () => {
  const s = quiet(), every = s.diff.dropEvery, e = { d: {}, x: 100, y: 300, h: 20, id: 'slime' }; s.lrng.chance = () => false; for (let r = 1; r <= 3; r++) { for (let i = 0; i < every - 1; i++) s.rollLoot(e); assert.equal(s.items.length, r - 1); s.rollLoot(e); assert.equal(s.items.length, r); } s.lrng.chance = () => true; s.rollLoot(e); assert.equal(s.items.length, 4);
});
test('전리품: 누르면 그것만 획득하고, 건드리지 않으면 사라진다', () => {
  const s = bare(quiet()), a = item(s, { x: 80, y: 430 }), b = item(s, { id: 'rate', x: 280, y: 430 }); assert.equal(s.tapPick(180, 200), false); assert.ok(s.tapPick(a.x, a.y)); assert.deepEqual(s.items, [b]); assert.equal(s.p.picks.dmg, 1); run(s, CD.Sim.ITEM_TTL - .5); assert.equal(s.items.length, 1); run(s, 1); assert.equal(s.items.length, 0); assert.ok(!s.p.picks.rate);
});
test('전리품: 알로 맞히면 등급이 오르고 튕겨 오르며 남은 시간이 초기화된다', () => { const s = bare(quiet()), h = put(s, 'gunner', 180, 420), c = item(s, { y: 340, t: 1 }); s.flick(h, -Math.PI / 2, .8); run(s, .3); assert.equal(c.grade, 2); assert.ok(c.y < 340 && c.t > 6); });
test('강화 구간: 통과하면 등급이 오르고 최대 4등급, 같은 구간은 한 번만', () => {
  const s = bare(quiet()); s.board.gates = [{ id: 1, x: 180, y: 292, w: 60, type: 'up1', hit: 0 }, { id: 2, x: 180, y: 332, w: 60, type: 'up2', hit: 0 }]; const c = item(s, { y: 285 }); run(s, .6); assert.equal(c.grade, 2); c.y = 287; run(s, .2); assert.equal(c.grade, 2); run(s, 1); assert.equal(c.grade, 4);
});
test('조작 장치: 자석과 기울임이 전리품 경로를 바꾸고 에너지를 쓴다', () => { const go = (dev, on) => { const s = bare(quiet()), c = item(s, { x: 114, y: 200 }); s.p.device = dev; s.p.energy = 10; s.board.device = dev; s.board.energy = 10; run(s, .8, { cur: { x: 220, y: 270, on } }); return [c.x, s.board.energy]; }; assert.ok(go('magnet', true)[0] > 130 && go('tilt', true)[0] > 130); assert.deepEqual(go('magnet', false), [114, 10]); assert.ok(go('tilt', true)[1] < 10); });
test('물량: 한 웨이브에 60마리 이상, 후반에는 150마리 이상 몰려온다', () => { for (const [st, n] of [[1, 60], [5, 150]]) { const s = quiet(); s.startStage(st); s.stepI = 2; s.pend = []; s.genWave(); assert.ok(s.pend.reduce((a, p) => a + p.n, 0) >= n, 'stage ' + st); } });
test('사거리 안에 들어온 적은 디펜스 구역이든 고정 상태든 날아가는 중이든 공격한다', () => {
  for (const y of [500, 300]) { const s = bare(quiet()); put(s, 'gunner', 180, y); const e = dummy(s, 180, y - 120, { atk: 0 }), far = dummy(s, 20, 40, { atk: 0 }); run(s, 1); assert.ok(e.hp < 1e9, 'y=' + y); if (y === 500) assert.equal(far.hp, 1e9); }
  const s = bare(quiet()), h = put(s, 'gunner', 60, 500), e = dummy(s, 200, 250, { atk: 0 }); s.flick(h, -Math.PI / 2, .9); run(s, .8); assert.ok(h.fly && e.hp < 1e9);
});
test('적은 유닛을 공격해 쓰러뜨린 뒤에야 방어선을 넘는다. 쓰러진 유닛은 부활한다', () => {
  const s = bare(quiet()), h = put(s, 'archer', 180, 520); s.towers = () => {}; const hp = s.p.hp; for (let i = 0; i < 6; i++) { const e = s.spawn('grunt', { x: 100 + i * 30, y: 440 }); e.hp = e.maxHp = 1e9; } let down = 0, leak = 0; for (let i = 0; i < 60 * 40; i++) { s.step(DT, IDLE); if (!down && s.downs) down = i; if (!leak && s.p.hp < hp) leak = i; if (leak) break; }
  assert.ok(h.gone && down > 0, '쓰러짐'); assert.ok(leak > down, `쓰러짐 ${down} → 돌파 ${leak}`); assert.equal(s.total, 1, '정원에는 계속 포함'); s.enemies = []; run(s, 20); assert.equal(s.heroes.length, 1); assert.equal(s.fallen.length, 0);
});
test('중력: 알은 떨어져 디펜스 구역에 착지하고, 어떤 배치에서도 갇히지 않는다', () => {
  for (let seed = 1; seed <= 60; seed++) { const s = quiet({ seed }); s.board = new CD.Board(s.rng, {}, 1 + seed % 5); const h = put(s, 'gunner', 180, 520); s.flick(h, -2.6 + seed * .035, 1); run(s, 16); assert.ok(!h.fly && h.dock && h.hold <= 0, `seed ${seed} y=${h.y}`); assert.ok(h.x >= h.r && h.x <= CD.W - h.r && h.y > CD.Sim.DZ && h.y < CD.Sim.LINE); }
});
test('고정: 디펜스 구역 밖에서 누르면 멈추고, 풀면 떨어진다. 디펜스 구역에서는 고정되지 않는다', () => {
  const s = bare(quiet()), h = put(s, 'gunner', 180, 520); assert.equal(s.pinHero(h), false); s.flick(h, -Math.PI / 2, 1); run(s, .6); assert.ok(h.y < CD.Sim.DZ && s.pinHero(h)); const y = h.y; run(s, 3); assert.equal(h.y, y); assert.ok(s.unpin(h)); run(s, 6); assert.ok(h.dock);
});
test('돌격: 근거리 영웅은 디펜스 구역 밖에서 적에게 달려가고, 디펜스 구역에서는 자리를 지킨다', () => {
  const s = bare(quiet()), h = put(s, 'boxer', 180, 520), e = dummy(s, 60, 150, { atk: 0 }); s.flick(h, -Math.PI / 2 + .3, .8); run(s, 5); assert.ok(h.rush && Math.hypot(h.x - e.x, h.y - e.y) < 60); assert.ok(e.hp < 1e9); s.enemies = []; run(s, 5); assert.ok(h.dock, '적이 없으면 떨어진다');
  const t = bare(quiet()), k = put(t, 'boxer', 180, 520); dummy(t, 60, 150, { atk: 0 }); run(t, 3); assert.deepEqual([k.x, k.y, k.rush], [180, 520, false]);
});
test('튕기기의 대가: 부딪히면 자신도 다치고, 8초 동안 다시 튕길 수 없다', () => {
  const s = bare(quiet()), h = put(s, 'gunner', 180, 520); s.towers = () => {}; dummy(s, 180, 300, { atk: 0, m: 5 }); const hp = h.hp; assert.ok(s.flick(h, -Math.PI / 2, 1)); run(s, .6); assert.ok(h.hp < hp); s.pinHero(h); run(s, 5); assert.equal(s.canFlick(h), false); run(s, 3); assert.ok(s.canFlick(h));
});
test('디펜스 구역은 알까기 영향을 받지 않는다: 영웅도 적도 밀리지 않는다', () => {
  const s = bare(quiet()), a = put(s, 'pyro', 180, 500), h = put(s, 'knight', 180, 570), e = dummy(s, 180, 530, { atk: 0 }); s.towers = () => {}; s.flick(h, -Math.PI / 2, 1); run(s, .15); assert.deepEqual([a.x, a.y, a.fly], [180, 500, false]); assert.equal(e.hp, 1e9); assert.equal(e.ky, 0);
});
test('강화 장치: 효과가 적용되고 훈련 단계가 영구히 쌓인다', () => {
  for (const type of Object.keys(CD.PADS)) { const s = bare(quiet()), h = put(s, 'gunner', 180, 520), e = dummy(s, 200, 290, { atk: 0 }); s.towers = () => {}; h.hp = 40; const g = s.gold, m = s.maxHpOf(h); s.board.pads = [{ x: 180, y: 300, r: 19, type, cd: 0, hit: 0 }]; s.flick(h, -Math.PI / 2, .75); let ok = 0; for (let i = 0; i < 45; i++) { s.step(DT, IDLE); ok = ok || { heal: h.hp > 80, rate: h.bR > 0, atk: h.bA > 0, shield: h.sh > 0, giant: h.r > 18, coin: s.gold > g + 4, bomb: e.hp < 1e9 }[type]; } assert.ok(ok, type); assert.ok(h.lv >= 1 && s.maxHpOf(h) > m, type); assert.ok(s.board.pads[0].cd > 0); }
});
test('강화 장치는 한 판에 같은 종류가 겹치지 않고, 쓰면 다른 종류로 바뀐다', () => { for (let i = 1; i <= 20; i++) { const b = new CD.Board(new CD.RNG(i), {}, 1 + i % 5), k = () => new Set(b.pads.map(p => p.type)).size; assert.equal(k(), 4); b.pads[0].cd = .01; b.step(DT); assert.equal(k(), 4); } });
test('끌어서 배치: 지정한 자리에 놓이고, 같은 영웅 위에 놓으면 합체한다', () => {
  const s = quiet({ deck: CD.DECK0 }); s.lrng.chance = () => false; s.gold = 100; const a = s.summon('gunner', 77, 555); assert.deepEqual([a.x, a.y], [77, 555]); const b = s.summon('pyro', 300, 10); assert.ok(b.y > CD.Sim.DZ, '디펜스 구역 안으로 맞춘다'); const c = s.summon('gunner', 80, 550); assert.equal(c, a); assert.equal(a.star, 2); assert.equal(s.total, 2);
});
test('적의 원거리 공격: 멈춘 영웅은 체력을 잃고, 날아가는 알은 탄을 쳐낸다', () => { const s = bare(quiet()), h = put(s, 'gunner', 180, 400), e = dummy(s, 180, 200); s.towers = () => {}; const hp = h.hp; s.bullet(e, Math.PI / 2, 200, 'ball', { hard: 1 }); run(s, 1.05); assert.ok(h.hp < hp && h.stun > 0); h.stun = h.rest = 0; const now = h.hp; s.bullets = [{ x: 180, y: 350, vx: 0, vy: 0, r: 4, t: 5, by: 'x', hard: 1 }]; s.flick(h, -Math.PI / 2, .6); run(s, .1); assert.equal(s.bullets.length, 0); assert.equal(h.hp, now); });
test('적이 방어선을 넘으면 목숨을 잃고, 방벽이 먼저 막는다', () => { const s = quiet(), hp = s.p.hp; s.p.armor = 1; s.spawn('slime', { x: 40, y: 610 }); run(s, .1); assert.equal(s.p.hp, hp); assert.equal(s.p.armor, 0); s.spawn('slime', { x: 40, y: 610 }); run(s, .1); assert.equal(s.p.hp, hp - 1); assert.equal(s.enemies.length, 0); });
test('재생 정예: 맞는 동안에는 회복하지 않고, 2초간 맞지 않으면 회복한다', () => { const s = bare(quiet()), e = dummy(s, 180, 100, { affix: 'regen', atk: 0 }); e.maxHp = 1000; e.hp = 500; for (let i = 0; i < 180; i++) { s.damage(e, .1, { raw: 1 }); s.step(DT, IDLE); } assert.ok(e.hp < 500); run(s, 4); assert.ok(e.hp > 500); });
