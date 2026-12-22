// VERSION: v3.0.0 — 2026-12-22 — 봉만 세운 전장, 몬스터는 맨 위에서, 카드 삭제
const test = require('node:test'), assert = require('node:assert'), CD = require('./load.js');
const IDLE = { left: 0, right: 0, up: 0, down: 0, dx: 0, dy: 0, cur: { on: false } }, DT = 1 / 60;
const quiet = o => { const s = new CD.Sim({ seed: 5, ...o }); s.pend = []; s.enemies = []; s.restT = 1e9; s.p.inv = 0; return s; };
const run = (s, sec, inp) => { for (let i = 0; i < sec * 60; i++) s.step(DT, inp || IDLE); };

test('데이터: 몬스터/보스/시너지 참조가 모두 유효하다', () => {
  for (const st of CD.STAGES) { assert.ok(CD.MIDS[st.mid]); assert.ok(CD.BOSSES[st.boss]); }
  for (const i of CD.ITEMS) for (let g = 1; g <= 4; g++) { assert.ok(i.v[g] > 0); assert.ok(i.desc(i.v[g], { weapon: 'mg' })); if (g > 1) assert.ok(i.v[g] >= i.v[g - 1], i.id); }
});
test('모든 공격 패턴이 구현되어 있고 오류 없이 실행된다', () => {
  for (const d of [...Object.values(CD.ENEMIES), ...Object.values(CD.MIDS), ...Object.values(CD.BOSSES)]) for (const a of d.shots) {
    const s = quiet(); s.p.hp = 99; s.p.s.maxHp = 99; const e = s.spawn('slime', { x: 180, y: 300 }); const n = () => s.bullets.length + s.waves.length + s.beams.length + s.marks.length + s.timers.length + s.enemies.length + (e.dash > 0) * 9 + (s.board.jam > 0); const b = n(); s.attack(e, a); assert.ok(n() > b, a + ' 효과 없음'); run(s, 2);
  }
});
test('전리품 묶음은 항상 서로 다른 3개다', () => {
  const s = quiet(); for (let i = 0; i < 400; i++) { s.flying = []; s.waiting = []; s.rollLoot({ d: { cost: 1 }, affix: 'swift', x: 100, y: 300, h: 20, id: 'slime' }); assert.equal(s.flying.length, 3); assert.equal(new Set(s.flying.map(f => f.item.id)).size, 3); }
});
test('묶음 3개는 봉을 지나 그대로 떨어지고, 서로 벌어진다', () => {
  for (let seed = 1; seed <= 40; seed++) {
    const s = quiet({ seed }); s.player = () => {}; s.p.y = 0; s.rollLoot({ d: {}, boss: 'mid', x: 180, y: 120, h: 20, id: 'golem' }); let max = 0, gap = 0;
    for (let i = 0; i < 60 * 40; i++) { s.step(DT, IDLE); for (const c of s.board.caps) assert.ok(c.x >= CD.Board.X0 && c.x <= CD.Board.X1 && c.y >= CD.Board.Y0); max = Math.max(max, s.drops.length); if (s.drops.length === 3 && s.drops.every(d => d.y === CD.Sim.FLOOR && d.t < 3)) { const xs = s.drops.map(d => d.x).sort((a, b) => a - b); gap = Math.min(xs[1] - xs[0], xs[2] - xs[1]); break; } }
    assert.equal(max, 3, 'seed ' + seed); assert.ok(gap === 0 || gap > 60, 'seed ' + seed + ' 간격 ' + gap);
  }
});
test('하나를 먹으면 떨어지는 중인 나머지와 보드 안의 캡슐까지 사라진다', () => {
  const s = quiet(); s.groups[9] = { items: [] }; const item = id => ({ id, grade: 1, g: 9 });
  s.drops = [{ item: item('dmg'), x: s.p.x, y: s.p.y - 15, vx: 0, vy: 0, t: 5 }, { item: item('rate'), x: 40, y: 500, vx: 0, vy: 0, t: 5 }];
  s.board.caps = [{ item: item('crit'), x: 100, y: 240, vx: 0, vy: 0, a: 0, still: 0, age: 0, passed: [] }];
  s.step(DT, IDLE); assert.equal(s.drops.length, 0); assert.equal(s.board.caps.length, 0); assert.deepEqual(s.p.picks, { dmg: 1 });
});
test('몬스터는 화면 맨 위에서 나온다', () => { const s = quiet(); const e = s.spawn('rifle'); assert.ok(e.y <= 0); const b = s.spawn('king', { boss: 'boss' }); assert.ok(b.y <= 0); e.cd = b.cd = 99; run(s, 4); assert.ok(e.y > 100 && b.y > 100); });
test('앞 묶음을 고르기 전에는 다음 묶음이 보드에 나오지 않는다', () => {
  const s = quiet(); for (let i = 0; i < 2; i++) s.rollLoot({ d: {}, boss: 'mid', x: 180, y: 300, h: 20, id: 'golem' }); for (let i = 0; i < 60 * 60; i++) { s.step(DT, IDLE); const g = new Set([...s.board.caps, ...s.drops].map(o => o.item.g)); assert.ok(g.size <= 1); } assert.equal(s.waiting.length + s.flying.length + s.board.caps.length + s.drops.length, 0);
});
test('모든 전리품에 분류와 카드 표시가 있다', () => { for (const i of CD.ITEMS) for (let g = 1; g <= 4; g++) { assert.ok(CD.CATS[i.cat] && i.s); const p = { weapon: 'mg', lv: 3 }; assert.ok(i.what(i.v[g], p).length <= 6 && i.big(i.v[g], p).length <= 5, i.id); } });
test('드래그와 WASD로 움직이고 구역을 벗어나지 않는다', () => {
  const s = quiet(), x = s.p.x; s.step(DT, { ...IDLE, dx: -60 }); run(s, .3); assert.ok(Math.abs(s.p.x - (x - 60)) < 1); run(s, .3, { ...IDLE, right: 1 }); assert.ok(s.p.x > x - 60 + 50); run(s, .2, { ...IDLE, dx: 900, dy: -900 }); run(s, 1); assert.equal(s.p.x, CD.Sim.ZONE.x1); assert.equal(s.p.y, CD.Sim.ZONE.y0);
});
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
test('예고된 공격은 피할 수 있다: 광선 밖, 화염 벽의 틈, 폭격의 빈칸', () => {
  const mk = () => { const s = quiet(), e = s.spawn('slime', { x: 180, y: 260 }); e.d = { ...e.d, spd: 0 }; e.hp = 1e9; e.cd = 99; return [s, e]; };
  for (const [dx, hit] of [[0, 1], [90, 0]]) { const [s, e] = mk(), hp = s.p.hp; s.attack(e, 'beam1'); s.step(DT, { ...IDLE, dx }); run(s, 1.6); assert.equal(s.p.hp, hp - hit); }
  for (const dodge of [0, 1]) { const [s, e] = mk(), hp = s.p.hp; s.attack(e, 'wave'); if (dodge) s.step(DT, { ...IDLE, dx: s.waves[0].gx - s.p.x }); run(s, 4); assert.equal(s.p.hp, dodge ? hp : hp - 1); }
  for (let i = 0; i < 20; i++) { const [s, e] = mk(); s.p.y = s.p.ty = 580; s.attack(e, 'rain'); run(s, .65); const xs = s.bullets.map(b => b.tx).sort((a, b) => a - b), pts = [-20, ...xs, 380]; let gap = 0; for (let k = 1; k < pts.length; k++) gap = Math.max(gap, pts[k] - pts[k - 1]); assert.ok(gap > 26 * 2 + 20, '틈 ' + gap); }
});
test('화면 아래로 빠진 몬스터는 위에서 다시 나온다', () => { const s = quiet(), hp = s.p.hp; const e = s.spawn('slime', { x: 20, y: 700 }); e.hp = 1e9; s.p.x = s.p.tx = 340; run(s, .2); assert.ok(e.y < 300); assert.equal(s.p.hp, hp); });
test('공격은 입력 없이 계속된다', () => { const s = quiet(); let n = 0; s.hooks.fx = t => { if (t === 'fire') n++; }; run(s, 3); assert.ok(n >= 13 && n <= 17, '발사 ' + n); });
test('저장 후 불러오면 성장 상태와 난수가 이어진다', () => {
  let ck; const s = new CD.Sim({ seed: 11, hooks: { checkpoint: x => { ck = JSON.stringify(x); } } }); s.apply({ id: 'dmg', grade: 3, g: 0 }); s.apply({ id: 'laser', grade: 2, g: 0 }); s.takeRelic('glass'); s.takeRoute('rich'); assert.ok(CD.Sim.validSave(JSON.parse(ck))); const r = new CD.Sim({ seed: 11, save: JSON.parse(ck) }); assert.equal(r.stage, 2); assert.equal(r.route, 'rich'); assert.equal(r.p.weapon, 'laser'); assert.equal(r.p.s.dmg, s.p.s.dmg); assert.equal(r.p.hp, s.p.hp); assert.equal(CD.Sim.validSave({ v: 1 }), false); assert.equal(CD.Sim.validSave(null), false);
});
test('난이도: 스테이지가 오를수록 체력/탄속/물량이 증가하고 무한 모드도 계속 증가', () => { for (let n = 1; n < 12; n++) { const a = CD.difficulty(n), b = CD.difficulty(n + 1); assert.ok(b.hp > a.hp && b.midHp > a.midHp && b.bossHp > a.bossHp && b.budget > a.budget && b.bullet >= a.bullet && b.cd <= a.cd); } });
test('같은 시드의 봇 플레이는 결과가 같다', () => { const a = CD.playBot(3), b = CD.playBot(3); assert.equal(a.score, b.score); assert.equal(a.time, b.time); });
test('변신 구간을 지나도 같은 묶음 안에 같은 전리품이 생기지 않는다', () => {
  const s = quiet(); for (let i = 0; i < 300; i++) { s.flying = []; s.rollLoot({ d: {}, boss: 'mid', x: 500, y: 300, h: 20, id: 'golem' }); const it = s.flying.map(f => Object.assign(f.item, { g: f.g })); for (const item of it) s.onGate({ item, x: 1, y: 1 }, { type: 'swap' }); assert.equal(new Set(it.map(x => x.id)).size, 3); }
});
