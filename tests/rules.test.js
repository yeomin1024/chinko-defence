// VERSION: v1.0.0 — 2026-12-22 — 규칙 검증: node --test tests/
const test = require('node:test'), assert = require('node:assert'), CD = require('./load.js');
const IDLE = { left: 0, right: 0, up: 0, down: 0, jump: 0, jumpHeld: 0, cur: { on: false } }, DT = 1 / 60;
const quiet = o => { const s = new CD.Sim({ seed: 5, ...o }); s.pend = []; s.enemies = []; s.restT = 1e9; s.p.inv = 0; return s; };
const run = (s, sec, inp) => { for (let i = 0; i < sec * 60; i++) s.step(DT, inp || IDLE); };

test('데이터: 몬스터/보스/시너지 참조가 모두 유효하다', () => {
  for (const st of CD.STAGES) { assert.ok(CD.MIDS[st.mid]); assert.ok(CD.BOSSES[st.boss]); }
  for (const i of CD.ITEMS) for (let g = 1; g <= 4; g++) { assert.ok(i.v[g] > 0); assert.ok(i.desc(i.v[g], { weapon: 'mg' })); if (g > 1) assert.ok(i.v[g] >= i.v[g - 1], i.id); }
});
test('모든 공격 패턴이 구현되어 있고 오류 없이 실행된다', () => {
  for (const d of [...Object.values(CD.ENEMIES), ...Object.values(CD.MIDS), ...Object.values(CD.BOSSES)]) for (const a of d.shots) {
    const s = quiet(); s.p.hp = 99; s.p.s.maxHp = 99; const e = s.spawn('slime', { x: 340 }); const n = () => s.bullets.length + s.waves.length + s.beams.length + s.marks.length + s.timers.length + s.enemies.length + (e.dash > 0) + (s.board.jam > 0); const b = n(); s.attack(e, a); assert.ok(n() > b, a + ' 효과 없음'); run(s, 2);
  }
});
test('전리품 묶음은 1~3개이고 중복이 없다', () => {
  const s = quiet(); for (let i = 0; i < 400; i++) { s.flying = []; s.waiting = []; s.rollLoot({ d: { cost: 1 }, affix: 'swift', x: 400, y: 300, h: 20, id: 'slime' }); assert.ok(s.flying.length >= 1 && s.flying.length <= 3); assert.equal(new Set(s.flying.map(f => f.item.id)).size, s.flying.length); }
});
test('전리품은 날아가서 보드를 통과해 플레이어 쪽으로 떨어진다', () => {
  for (let seed = 1; seed <= 40; seed++) { const s = quiet({ seed }); s.p.x = 430; s.rollLoot({ d: {}, boss: 'mid', x: 500, y: 300, h: 20, id: 'golem' }); let seenBoard = 0, max = 0, landed = 0; for (let i = 0; i < 60 * 25 && landed < 3; i++) { s.step(DT, IDLE); max = Math.max(max, s.board.caps.length); if (s.board.caps.length) seenBoard = 1; landed = Math.max(landed, s.drops.length); for (const c of s.board.caps) assert.ok(Number.isFinite(c.x + c.y) && c.x >= 20 && c.x <= 208); if (s.board.caps.length + s.drops.length + s.flying.length + s.waiting.length === 0) break; } assert.ok(seenBoard && max <= 3, 'seed ' + seed); assert.ok(landed >= 1, 'seed ' + seed + ' 낙하 없음'); }
});
test('하나를 먹으면 같은 묶음의 나머지가 사라지고, 욕심쟁이 장갑이면 2개까지 먹는다', () => {
  for (const [relic, expect] of [[null, 1], ['greed', 2]]) { const s = quiet(); if (relic) s.takeRelic(relic); s.groups[9] = { left: relic ? 2 : 1 }; const it = ['dmg', 'rate', 'crit'].map(id => ({ id, grade: 1, g: 9 })); it.forEach((item, i) => s.drops.push({ item, x: 60 + i * 60, y: 315, vx: 0, vy: 0, t: 9 })); s.p.x = 60; run(s, .1); if (relic) assert.equal(s.drops.length, 2); s.p.x = 120; run(s, .1); assert.equal(s.drops.length, 0); assert.equal(Object.values(s.p.picks).reduce((a, b) => a + b, 0), expect); }
});
test('강화 구간: 통과하면 등급이 오르고 최대 4등급, 같은 구간은 한 번만', () => {
  const s = quiet(), b = s.board; b.pegs = []; b.gates = [{ id: 1, x: 114, y: 100, w: 60, type: 'up1', hit: 0 }, { id: 2, x: 114, y: 140, w: 60, type: 'up2', hit: 0 }]; b.gateT = 99; const item = { id: 'dmg', grade: 1, g: 1 }; b.caps = [{ item, x: 114, y: 92, vx: 0, vy: 0, a: 0, still: 0, age: 0, passed: [] }]; for (let i = 0; i < 60 && item.grade === 1; i++) b.step(DT); assert.equal(item.grade, 2); b.caps[0].y = 95; for (let i = 0; i < 20; i++) b.step(DT); assert.equal(item.grade, 2); for (let i = 0; i < 60 && b.caps.length; i++) b.step(DT); assert.equal(item.grade, 4);
});
test('강화 구간은 일정 시간마다 무작위로 이동한다', () => {
  const s = quiet(), k = () => s.board.gates.map(g => g.id + ':' + g.key).join(); const a = k(); run(s, s.board.gateT - .2); assert.equal(k(), a); run(s, .4); assert.notEqual(k(), a);
});
test('조작 장치: 자석/기울임/튕김판이 실제로 캡슐 경로를 바꾸고 에너지를 쓴다', () => {
  const sim = (dev, on) => { const s = quiet(), b = s.board; b.pegs = []; b.gates = []; b.gateT = 99; b.device = dev; b.energy = 10; b.caps = [{ item: { id: 'dmg', grade: 1 }, x: 114, y: 60, vx: 0, vy: 0, a: 0, still: 0, age: 0, passed: [] }]; Object.assign(b.cur, { x: dev === 'paddle' ? 114 : 180, y: 130, on }); for (let i = 0; i < 55 && b.caps.length; i++) b.step(DT); return { x: b.caps[0] ? b.caps[0].x : 0, y: b.caps[0] ? b.caps[0].y : 999, e: b.energy }; };
  assert.ok(sim('magnet', true).x > 130); assert.ok(sim('tilt', true).x > 130); assert.ok(sim('paddle', true).y < sim('paddle', false).y - 20); assert.equal(sim('magnet', false).e, 10); assert.ok(sim('magnet', true).e < 10);
});
test('목숨이 0이 되면 게임 오버, 불사조는 한 번만 부활', () => {
  let over = 0; const s = quiet({ hooks: { over: () => over++ } }); s.takeRelic('phoenix'); const hit = () => { s.p.inv = 0; s.hurt('시험'); }; while (!s.used.phoenix) hit(); assert.equal(s.p.hp, 3); for (let i = 0; i < 3; i++) hit(); assert.ok(s.over); assert.equal(over, 1);
});
test('숙이면 높은 광선을, 점프하면 낮은 광선을 피한다', () => {
  for (const [id, inp, dodge] of [['beamHigh', { ...IDLE, down: 1 }, 1], ['beamHigh', IDLE, 0], ['beamLow', IDLE, 0]]) { const s = quiet(); const e = s.spawn('slime', { x: 500 }); e.d = { ...e.d, spd: 0, range: 0 }; e.hp = 1e9; e.cd = 99; s.attack(e, id); const hp = s.p.hp; run(s, 1.4, inp); assert.equal(s.p.hp, dodge ? hp : hp - 1, id); }
  const s = quiet(); const e = s.spawn('slime', { x: 500 }); e.hp = 1e9; e.cd = 99; s.attack(e, 'beamLow'); const hp = s.p.hp; run(s, .72); s.step(DT, { ...IDLE, jump: 1, jumpHeld: 1 }); run(s, .7, { ...IDLE, jumpHeld: 1 }); assert.equal(s.p.hp, hp);
});
test('공격은 입력 없이 계속된다', () => { const s = quiet(); let n = 0; s.hooks.fx = t => { if (t === 'fire') n++; }; run(s, 3); assert.ok(n >= 13 && n <= 17, '발사 ' + n); });
test('저장 후 불러오면 성장 상태와 난수가 이어진다', () => {
  let ck; const s = new CD.Sim({ seed: 11, hooks: { checkpoint: x => { ck = JSON.stringify(x); } } }); s.apply({ id: 'dmg', grade: 3, g: 0 }); s.apply({ id: 'laser', grade: 2, g: 0 }); s.takeRelic('glass'); s.takeRoute('rich'); assert.ok(CD.Sim.validSave(JSON.parse(ck))); const r = new CD.Sim({ seed: 11, save: JSON.parse(ck) }); assert.equal(r.stage, 2); assert.equal(r.route, 'rich'); assert.equal(r.p.weapon, 'laser'); assert.equal(r.p.s.dmg, s.p.s.dmg); assert.equal(r.p.hp, s.p.hp); assert.equal(CD.Sim.validSave({ v: 1 }), false); assert.equal(CD.Sim.validSave(null), false);
});
test('난이도: 스테이지가 오를수록 체력/탄속/물량이 증가하고 무한 모드도 계속 증가', () => { for (let n = 1; n < 12; n++) { const a = CD.difficulty(n), b = CD.difficulty(n + 1); assert.ok(b.hp > a.hp && b.midHp > a.midHp && b.bossHp > a.bossHp && b.budget > a.budget && b.bullet >= a.bullet && b.cd <= a.cd); } });
test('같은 시드의 봇 플레이는 결과가 같다', () => { const a = CD.playBot(3), b = CD.playBot(3); assert.equal(a.score, b.score); assert.equal(a.time, b.time); });
test('변신 구간을 지나도 같은 묶음 안에 같은 전리품이 생기지 않는다', () => {
  const s = quiet(); for (let i = 0; i < 300; i++) { s.flying = []; s.rollLoot({ d: {}, boss: 'mid', x: 500, y: 300, h: 20, id: 'golem' }); const it = s.flying.map(f => Object.assign(f.item, { g: f.g })); for (const item of it) s.onGate({ item, x: 1, y: 1 }, { type: 'swap' }); assert.equal(new Set(it.map(x => x.id)).size, 3); }
});
