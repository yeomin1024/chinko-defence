// VERSION: v8.0.0 — 2026-12-24 — 제자리 발사, 전 구역 사거리, 장치 설치와 이동, 벽 효과와 튕김판, 유닛별 전리품
// 게임 규칙 전체. 영웅은 사거리 안의 적을 언제나 공격하고, 튕기면 알이 되어 적을 밀치며 중력에 따라 떨어진다.
// 상태: dock=디펜스 구역의 칸, fly=날아가는 중(무적), pin=알까기 구역에 고정, fallen=쓰러져 부활 대기
// 화면/소리는 hooks.fx 이벤트로만 알린다.
(function (CD) {
  'use strict';
  const { W, H, clamp, dist2, Log, Board } = CD, TAU = Math.PI * 2;
  // 구역: DZ 위쪽=알까기 구역(충돌, 장치, 밀치기), 아래쪽=디펜스 구역(알까기 영향 없음, 자동 공격)
  const LINE = 604, DZ = Board.DZ, PAD = { x: 180, y: LINE - 12 }, CEIL = 30;
  const R0 = 13, VLAUNCH = 740, VMAX = 820, DRAG = .2, DECEL = 170, GRAV = 460, FLY_SOFT = 6, FLY_MAX = 11, REFLICK = 8;
  const KI_MAX = 20, KI_GAIN = .05, KI_DECAY = 1.6, CAP = 10;                               // 기세: 1당 피해 +5%, 1.6초마다 1 감소
  const ITEM_TTL = 7, ITEM_MAX = 6, ITEM_R = 12, DROP_CHANCE = .004;                        // 전리품: 영향을 받지 않으면 7초 뒤 사라짐
  const FEVER_TIME = 10, FEVER_CD = 25, COMBO_TIME = 1.6, SKILL_NEED = 100, WALL_SPEED = 80;
  const HIT = 1.5, TOWER = .38, WALL = .8, BOOM = .45;                                       // 알까기, 일반 공격, 벽 충돌, 폭발 피해의 비중
  const REVIVE = 14, REVIVE_STAR = 4, REGEN = .05;
  // 디펜스 구역 칸: 7칸씩 3줄(21칸). 한 칸에 유닛 하나
  const CELLS = [], COLS = 7; for (const y of [476, 524, 572]) for (const x of [180, 129, 231, 78, 282, 27, 333]) CELLS.push({ x, y });
  const SUPPORT = ['heal', 'summonBat', 'summonSlime'], GATE_HIT = .8;   // 유닛이 모두 쓰러지면 앞에 있는 적이 GATE_HIT초마다 하나씩 방어선을 뚫는다
  const stats = () => ({ dmg: 0, rate: 0, crit: 0, pierce: 0, expl: 0, chain: 0, impact: 0, push: 0, ki: 0 });   // 유닛이 먹은 전리품
  const SUMMON0 = 10, SUMMON_UP = 2;

  class Sim {
    constructor(o) {
      o = o || {}; this.hooks = o.hooks || {}; this.meta = o.meta || {}; this.seed = o.seed >>> 0; this.charId = CD.CHARS[o.char] ? o.char : 'hana';
      this.rng = new CD.RNG(this.seed); this.lrng = new CD.RNG(this.seed ^ 0x51ED27); this.brng = new CD.RNG(this.seed ^ 0xA7C15); this.frng = new CD.RNG(this.seed ^ 0x33D1);
      Object.assign(this, { t: 0, score: 0, coins: 0, kills: 0, walls: 0, merges: 0, downs: 0, bestBounce: 0, stage: 0, relics: [], route: 'safe', combo: 0, comboT: 0, bestCombo: 0, dropN: 0, used: {}, uid: 0, over: false, mode: 'wave', summons: 0, gold: 24 + 8 * (this.meta.energy | 0), charge: 0, gateHit: 0, heroes: [], fallen: [], seenSyn: {}, parts: null, lit: 0, upgrades: 0 });
      const c = CD.CHARS[this.charId];
      this.p = { hp: 0, armor: 0, inv: 0, energy: c.energy, device: 'magnet', picks: {}, m: { dmg: 0, rate: 0, crit: 0, maxHp: 0 } };
      // 편성한 영웅 6종. 골라서 소환한다(편성이 없으면 시드로 정한다: 오늘의 도전).
      this.pool = Sim.validDeck(o.deck) ? o.deck.slice() : this.lrng.sample(Object.keys(CD.HEROES), CD.DECK);
      if (o.save) this.load(o.save); else { this.addHero(this.pool[0], 1); if (this.meta.arms) this.addHero(this.pool[1], 1); }
      this.recalc(); if (!o.save) this.p.hp = this.p.s.maxHp;
      Log.info('RUN', { version: CD.VERSION, seed: this.seed, char: this.charId, pool: this.pool.join(','), hp: this.p.hp, gold: this.gold, resumed: !!o.save });
      this.startStage(o.save ? o.save.stage : 1, true);
    }
    fx(type, x, y, d) { if (this.hooks.fx) this.hooks.fx(type, x, y, d || {}); }
    has(id) { return this.relics.includes(id); }

    // ── 저장: 스테이지 시작 시점 ──
    save() {
      const { hp, armor, energy, device, picks, m } = this.p, o = { v: 6, seed: this.seed, char: this.charId, rng: [this.rng.s, this.lrng.s, this.brng.s, this.frng.s], p: { hp, armor, energy, device, picks, m }, heroes: this.heroes.filter(h => !h.ghost).map(h => ({ id: h.id, star: h.star, lv: h.lv, xp: h.xp, cell: h.cell, m: { ...h.m }, split: h.split })), parts: this.board.dump() };
      for (const k of Sim.KEEP) o[k] = this[k]; return o;
    }
    static validDeck(d) { return Array.isArray(d) && d.length === CD.DECK && new Set(d).size === CD.DECK && d.every(h => CD.HEROES[h]); }
    static validSave(s) {
      return !!(s && s.v === 6 && Number.isFinite(s.seed) && CD.CHARS[s.char] && s.stage >= 1 && s.p && s.p.hp > 0 && CD.ROUTES[s.route] && Array.isArray(s.relics) && s.relics.every(r => CD.RELIC[r])
        && Array.isArray(s.rng) && s.rng.length === 4 && Sim.validDeck(s.pool) && Array.isArray(s.heroes) && s.heroes.every(h => CD.HEROES[h.id] && h.star >= 1 && h.star <= CD.STAR_MAX) && Sim.validParts(s.parts));
    }
    static validParts(p) { const ok = (t, l, w) => CD.PARTS[t] && Number.isFinite(l) && l >= 1 && (w ? t === 'wall' || CD.PARTS[t].wall : !CD.PARTS[t].where); return !!(p && Array.isArray(p.slots) && p.slots.length >= 1 && p.slots.length <= Board.MAX && p.slots.every(q => ok(q[0], q[1]) && Number.isFinite(q[2] + q[3])) && Array.isArray(p.walls) && p.walls.length === 3 && p.walls.every(q => ok(q[0], q[1], 1)) && p.net >= 1); }
    load(s) {
      s = JSON.parse(JSON.stringify(s)); for (const k of Sim.KEEP) if (k !== 'stage') this[k] = s[k];
      Object.assign(this.p, s.p, { m: Object.assign(this.p.m, s.p.m) }); [this.rng.s, this.lrng.s, this.brng.s, this.frng.s] = s.rng; this.heroes = []; this.parts = s.parts;
      for (const h of s.heroes) { const n = this.addHero(h.id, h.star, true, h.cell); Object.assign(n, { lv: Math.max(1, h.lv | 0), xp: Math.max(0, +h.xp || 0), m: { ...stats(), ...h.m }, split: h.split | 0 }); n.hp = this.maxHpOf(n); }
    }

    // ── 능력치와 시너지 ──
    traits() { const seen = new Set(), n = {}; for (const h of [...this.heroes, ...this.fallen]) if (!h.ghost && !seen.has(h.id)) { seen.add(h.id); const D = CD.HEROES[h.id]; n[D.el] = (n[D.el] || 0) + 1; n[D.cl] = (n[D.cl] || 0) + 1; } return n; }
    recalc() {
      const p = this.p, m = p.m, mt = this.meta, was = p.s ? p.s.on : null, c = CD.CHARS[this.charId], up = 1 + .06 * (mt.dmg | 0);
      const s = { dmg: up * (this.has('glass') ? .85 : 1), rate: 1 + .05 * (mt.rate | 0), crit: .05, pierce: 0, chain: 0,
        impact: up * (this.has('glass') ? 2 : 1), push: 1, ki: 1, kiMax: KI_MAX, area: 1, poison: 1, pow: 1, gold: this.has('piggy') ? 1.4 : 1, luck: (1 + .08 * (mt.luck | 0)) * (this.has('clover') ? 1.4 : 1),
        slow: 0, burn: 0, freeze: 0, spread: 0, multi: 0, keep: 0, maxHp: c.hp + 2 * (mt.hp | 0) + m.maxHp, cap: CAP + (this.has('crowd') ? 2 : 0), on: [] };
      this.count = this.traits(); const add = new Set(['slow', 'burn', 'freeze', 'spread', 'multi', 'keep', 'chain', 'pierce']);
      for (const [id, n] of Object.entries(this.count)) for (const k of [2, 3]) if (n >= k) { s.on.push(id + k); for (const [a, v] of Object.entries(CD.TRAITS[id]['n' + k])) s[a] = add.has(a) ? s[a] + v : s[a] * v; }
      s.pow = Math.pow(s.dmg, .6) * Math.pow(s.rate, .6);   // 알까기, 반응, 핀볼도 타워 강화의 일부를 함께 받는다
      p.s = s; p.hp = Math.min(p.hp, s.maxHp);
      if (was) for (const o of s.on) if (!was.includes(o)) { const T = CD.TRAITS[o.slice(0, -1)], k = o.slice(-1); Log.info('SYNERGY', { id: o, effect: T['t' + k], dmg: s.dmg, rate: s.rate, impact: s.impact }); if (!this.seenSyn[o]) this.fx('synergy', W / 2, 300, { name: `${T.name} ${k}`, need: T['t' + k] }); this.seenSyn[o] = 1; }
      if (this.board) this.tuneBoard();
    }
    tuneBoard() { const b = this.board, n = this.stage < 2 ? 0 : 2 + CD.CHARS[this.charId].gates + (this.has('goldpin') ? 1 : 0), w = Board.GATE_W * (1 + .08 * (this.meta.wide | 0)) * (this.has('wide') ? 1.45 : 1); if (b.gateN !== n || b.gateW !== w) { b.gateN = n; b.gateW = w; b.shuffleGates(); } }

    // ── 영웅 ──
    get total() { let n = this.fallen.length; for (const h of this.heroes) if (!h.ghost) n++; return n; }
    get cost() { return SUMMON0 + SUMMON_UP * this.summons; }
    // ── 칸 배치 ── 쓰러지거나 날아간 유닛의 칸도 비워 두었다가 돌아오게 한다
    owner(cell, not) { return this.heroes.find(h => h !== not && !h.ghost && !h.gone && h.cell === cell) || this.fallen.find(f => f.cell === cell) || null; }
    // 빈칸: 튼튼한 전사는 앞줄부터, 나머지는 뒷줄부터
    freeCell(id, not) { const rows = CD.HEROES[id].cl === 'warrior' ? [0, 1, 2] : [2, 1, 0]; for (const r of rows) for (let i = 0; i < COLS; i++) if (!this.owner(r * COLS + i, not)) return r * COLS + i; return -1; }
    cellAt(x, y) { let t = 0, bd = 1e9; CELLS.forEach((c, i) => { const d = dist2(c.x, c.y, x, y); if (d < bd) { bd = d; t = i; } }); return t; }
    // 디펜스 구역 안에서 끌어 옮긴다: 같은 영웅=합체, 다른 유닛=자리 맞바꿈, 빈칸=이동
    moveHero(h, x, y) {
      if (!this.heroes.includes(h) || h.ghost || h.fly || !h.dock) return null;
      const c = this.cellAt(x, y), o = this.owner(c, h); if (c === h.cell) return 'stay';
      if (o && this.heroes.includes(o) && !o.fly && o.id === h.id && o.star === h.star && h.star < CD.STAR_MAX) { this.merge(h, o); this.heroes = this.heroes.filter(q => !q.gone); return 'merge'; }
      if (o) o.cell = h.cell; h.cell = c; Log.debug('HERO', { event: o ? 'swap' : 'move', id: h.id, cell: c }); return o ? 'swap' : 'move';
    }
    // 골드로 한 레벨 올린다(상한 없음)
    levelUp(h) {
      const c = CD.lvCost(h.lv); if (!this.heroes.includes(h) || h.ghost || this.over || this.mode === 'choose' || !(this.gold >= c)) return false; const m = this.maxHpOf(h), b = this.lvMul(h); this.gold -= c; h.lv++; h.hp += this.maxHpOf(h) - m;
      this.fx('level', h.x, h.y, { h }); Log.info('XP', { event: 'buy_level', id: h.id, lv: `${h.lv - 1}→${h.lv}`, power: `${b.toFixed(2)}→${this.lvMul(h).toFixed(2)}`, cost: c, gold_left: Math.floor(this.gold) }); return true;
    }
    addHero(id, star, quiet, cell) { const h = { uid: ++this.uid, id, star, cell: cell >= 0 && cell < CELLS.length && !this.owner(cell) ? cell : this.freeCell(id), m: stats(), split: 0, nets: 0, vx: 0, vy: 0, r: R0 + star - 1, field: true, dock: true, fly: false, ki: 0, cd: 0, rest: 0, stun: 0, decay: 0, b: 0, air: 0, gates: [], mine: 0, swing: 0, portal: 0, hold: 0, sp: 0, pin: false, lv: 1, xp: 0, got: 0, hp: 1, sh: 0, calm: 9, hurtT: 0, bR: 0, bA: 0, big: 0, soft: 1, still: 0 }; this.toCell(h); h.hp = this.maxHpOf(h); this.heroes.push(h); if (!quiet) Log.debug('HERO', { event: 'join', id, star, cell: h.cell, total: this.total }); return h; }
    toCell(h) { const c = CELLS[h.cell] || CELLS[7]; h.x = c.x; h.y = c.y; }
    // ── 레벨 ── 핀볼 장치와 부딪힐 때마다 경험치를 얻는다. 공격력, 알까기 피해, 체력이 레벨에 비례해 오른다
    lvMul(h) { return 1 + CD.LV_GAIN * (h.lv - 1); }
    gainXp(h, n) {
      if (h.ghost || !(n > 0)) return; h.xp += n; h.got += n; const was = h.lv; while (h.xp >= CD.xpNeed(h.lv)) { const m = this.maxHpOf(h); h.xp -= CD.xpNeed(h.lv); h.lv++; h.hp += this.maxHpOf(h) - m; }
      if (h.lv > was) { this.fx('level', h.x, h.y, { h }); Log.info('XP', { event: 'level_up', id: h.id, lv: `${was}→${h.lv}`, power: `${(1 + CD.LV_GAIN * (was - 1)).toFixed(2)}→${this.lvMul(h).toFixed(2)}`, next: CD.xpNeed(h.lv) }); }
    }
    maxHpOf(h) { return CD.HERO_HP[CD.HEROES[h.id].cl] * Math.pow(1.9, h.star - 1) * this.lvMul(h); }
    canSummon() { return this.gold >= this.cost && this.total < this.p.s.cap && !this.over; }
    // 편성한 6명 중 고른 영웅을 소환한다. 위치를 주면 그 자리(디펜스 구역 안)에, 같은 영웅 위에 놓으면 바로 합체
    summon(id, x, y) {
      if (!this.canSummon() || !this.pool.includes(id)) return null; const c = this.cost; this.gold -= c; this.summons++;
      const star = this.lrng.chance(.06) ? 2 : 1; let cell = -1; if (Number.isFinite(x + y)) { cell = this.cellAt(x, y); const o = this.owner(cell); if (o && this.heroes.includes(o) && !o.fly && o.id === id && o.star === star && star < CD.STAR_MAX) { const h = this.addHero(id, star); this.merge(h, o); this.heroes = this.heroes.filter(q => !q.gone); Log.info('HERO', { event: 'summon', id, placed: 'merge', cost: c }); return o; } }
      const h = this.addHero(id, star, false, cell);
      this.fx('summon', h.x, h.y, { h }); this.recalc(); Log.info('HERO', { event: 'summon', id, star: h.star, cell: h.cell, cost: c, gold_left: Math.floor(this.gold), total: this.total }); return h;
    }
    sell(h) { if (!this.heroes.includes(h) || h.ghost || h.fly || this.total <= 1) return 0; const g = Math.round(6 * Math.pow(2, h.star - 1)); this.heroes = this.heroes.filter(x => x !== h); this.gold += g; this.fx('fizzle', h.x, h.y); Log.info('HERO', { event: 'sell', id: h.id, star: h.star, gold: g }); this.recalc(); return g; }
    canFlick(h) { return !this.over && this.mode !== 'choose' && !h.ghost && !h.fly && h.rest <= 0 && h.stun <= 0; }
    // power: 0~1. 디펜스 구역의 영웅을 튕기면 알까기용이 되어 나가고, 다시 디펜스 구역에 들어오면 디펜스용이 된다.
    flick(h, ang, power) {
      if (!this.canFlick(h) || !Number.isFinite(ang + power)) return false; const v = VLAUNCH * clamp(power, .15, 1), was = h.dock;
      Object.assign(h, { vx: Math.cos(ang) * v, vy: Math.sin(ang) * v, fly: true, pin: false, still: 0, soft: 1, rest: REFLICK, b: 0, got: 0, nets: 0, air: 0, gates: [], enter: was, dock: false, portal: 0, hold: 0 });
      let n = was && this.has('twin') ? 1 : 0; if (h.split > 0) { h.split--; n += 2; } this.ghosts(h, n);
      this.fx('launch', h.x, h.y, { h }); Log.debug('FLICK', { id: h.id, star: h.star, power, angle: ang, from: was ? 'defense' : 'marble' }); return true;
    }
    // 디펜스 구역 밖의 영웅을 그 자리에 고정한다. 풀면 중력으로 떨어진다.
    pinHero(h) { if (!this.heroes.includes(h) || h.ghost || h.dock || h.enter || h.hold > 0 || h.pin || h.y > DZ - h.r) return false; this.ground(h); h.pin = true; this.fx('pin', h.x, h.y); Log.debug('HERO', { event: 'pin', id: h.id, x: h.x, y: h.y }); return true; }
    unpin(h) { if (!h.pin) return false; Object.assign(h, { pin: false, fly: true, air: 0, still: 0, soft: 1, b: 0, gates: [] }); Log.debug('HERO', { event: 'unpin', id: h.id }); return true; }
    ground(h) { Object.assign(h, { fly: false, vx: 0, vy: 0, big: 0, decay: 0, r: R0 + h.star - 1 }); if (this.has('quake')) this.boom(h.x, h.y, 62, CD.HEROES[h.id].hit * 1.6 * this.starMul(h) * this.p.s.impact * this.p.s.pow, 160); }
    // 영웅이 피해를 입는다. 날아가는 동안은 무적. 쓰러지면 일정 시간 뒤 디펜스 구역에서 부활한다.
    hurtHero(h, amt, src) {
      if (h.ghost || h.gone || h.fly || !(amt > 0) || this.over) return; if (h.id === 'knight') amt *= .6; h.calm = 0; h.hurtT = .15; if (h.sh > 0) { const a = Math.min(h.sh, amt); h.sh -= a; amt -= a; } h.hp -= amt; if (h.hp > 0) return;
      h.gone = true; this.downs++; const t = REVIVE + REVIVE_STAR * (h.star - 1); this.fallen.push({ id: h.id, star: h.star, lv: h.lv, xp: h.xp, cell: h.cell, m: h.m, split: h.split, t, T: t }); this.fx('down', h.x, h.y, { h }); Log.info('HERO', { event: 'down', id: h.id, star: h.star, by: src || '-', revive_sec: t, standing: this.heroes.filter(o => !o.ghost && !o.gone).length });
    }
    revive(f) { const h = this.addHero(f.id, f.star, true, f.cell); h.lv = f.lv; h.xp = f.xp || 0; h.m = f.m; h.split = f.split; h.hp = this.maxHpOf(h) * .7; this.fx('summon', h.x, h.y, { h }); Log.info('HERO', { event: 'revive', id: h.id, star: h.star }); return h; }
    healHero(h, q) { const m = this.maxHpOf(h); h.hp = Math.min(m, h.hp + m * q); }
    // 상시 처리: 부활 대기, 버프 시간, 전투를 벗어난 디펜스 영웅의 회복
    vitals(dt) {
      for (let i = this.fallen.length - 1; i >= 0; i--) { const f = this.fallen[i]; if ((f.t -= dt) <= 0) { this.fallen.splice(i, 1); this.revive(f); } }
      for (const h of this.heroes) { h.calm += dt; h.hurtT = Math.max(0, h.hurtT - dt); h.bR = Math.max(0, h.bR - dt); h.bA = Math.max(0, h.bA - dt); if (h.dock && h.calm > 3 && !h.ghost) this.healHero(h, REGEN * dt); }
      if (this.heroes.some(h => h.gone)) this.heroes = this.heroes.filter(h => !h.gone);
    }
    // ── 핀볼 장치 ──
    partCost(q, type) { const P = CD.PARTS[type]; return !P ? Infinity : type !== q.type ? P.cost : Math.round(P.cost * Math.pow(q.lv, 1.25)); }
    // 이 자리에 달 수 있는 종류인가: 벽에는 wall 효과만, 튕김판은 바꿀 수 없다
    fits(q, type) { const P = CD.PARTS[type]; return !!P && (type === q.type || (q.type === 'net' ? false : this.board.edge[q.i] ? type === 'wall' || !!P.wall : !P.where)); }
    get pegCost() { return 8 + 3 * Math.max(0, this.board.slots.length - Board.SLOTS.length); }
    // 봉을 새로 설치한다. 위치를 주지 않으면 빈자리를 찾는다
    addPart(x, y) {
      const b = this.board, c = this.pegCost; if (this.over || this.mode === 'choose' || b.slots.length >= Board.MAX || !(this.gold >= c)) return null; let q = null; if (Number.isFinite(x + y)) q = b.near(x, y); else for (let i = 0; i < 60 && !q; i++) { const u = this.frng.range(Board.AREA.x0, Board.AREA.x1), v = this.frng.range(Board.AREA.y0, Board.AREA.y1); if (b.free(u, v)) q = { x: u, y: v }; }
      if (!q) return null; this.gold -= c; const n = b.add(q.x, q.y); this.fx('part', n.x, n.y, { type: 'peg', lv: 1 }); Log.info('PART', { event: 'install', slot: n.i, x: n.x, y: n.y, count: b.slots.length, cost: c, gold_left: Math.floor(this.gold) }); return n;
    }
    // 장치 위치를 옮긴다(무료). 놓은 곳에서 가장 가까운 빈자리로 간다
    movePart(i, x, y) { const b = this.board, q = b.slots[i], n = q && b.near(x, y, q); if (!n || this.over) return false; Log.info('PART', { event: 'move', slot: i, type: q.type + q.lv, from: `${q.x | 0},${q.y | 0}`, to: `${n.x | 0},${n.y | 0}` }); q.x = n.x; q.y = n.y; this.fx('load', q.x, q.y); return true; }
    // 봉(장치)을 다른 장치로 바꾸거나, 같은 종류를 고르면 단계를 올린다
    upgradePart(i, type) {
      const q = this.board.get(i), c = q && this.fits(q, type) ? this.partCost(q, type) : Infinity; if (this.over || this.mode === 'choose' || !(this.gold >= c)) return false; const lv = type === q.type ? q.lv + 1 : 1; this.gold -= c; this.upgrades++; this.board.set(i, type, lv);
      this.fx('part', q.x, q.y, { type, lv }); Log.info('PART', { event: 'upgrade', slot: i, from: q.type + q.lv, to: type + lv, xp: `${CD.PARTS[q.type].xp * q.lv}→${CD.PARTS[type].xp * lv}`, cost: c, gold_left: Math.floor(this.gold) }); return true;
    }
    // 알이 장치에 닿았다: 기본은 경험치, 여기에 장치별 효과가 붙는다
    usePart(h, q, x, y) {
      const T = q.type, P = CD.PARTS[T], n = P.xp * q.lv; if (!h.ghost) { this.gainXp(h, n); this.fx('xp', x === undefined ? q.x : x, y === undefined ? q.y : y, { n, pad: P.pad }); }
      if (T === 'peg') this.fx('peg', x, y); else if (T === 'bump') { this.gain(.2 + .2 * q.lv); this.fx('peg', x, y, { bump: 1 }); } else if (T === 'rotor') this.fx('rotor', x, y); else if (T === 'target') this.hitTarget(q);
      if (!P.pad || h.ghost) return; const m = this.maxHpOf(h), k = Math.min(1, .25 + .15 * q.lv); q.cd = 3; q.hit = 1;
      if (T === 'heal') this.healHero(h, k); else if (T === 'rate') { h.bR = 12; h.kR = .5 + .1 * q.lv; } else if (T === 'atk') { h.bA = 12; h.kA = .4 + .1 * q.lv; } else if (T === 'shield') h.sh = Math.max(h.sh, m * k); else if (T === 'giant') h.big = Math.min(2.4, 1.35 + .15 * q.lv); else if (T === 'coin') this.gain(2 + 2 * q.lv); else this.boom(h.x, h.y, Math.min(130, 64 + 8 * q.lv) * this.p.s.area, CD.HEROES[h.id].hit * (1.2 + .4 * q.lv) * this.starMul(h) * this.p.s.pow, 260);
      this.gainKi(h, 2); this.fx('pad', x === undefined ? q.x : x, y === undefined ? q.y : y, { type: T }); Log.debug('PART', { event: 'use', type: T, lv: q.lv, id: h.id, xp: n });
    }
    ghosts(h, n) { for (let i = 0; i < n && this.heroes.length < 26; i++) { const a = Math.atan2(h.vy, h.vx) + (i % 2 ? -1 : 1) * (.16 + .1 * (i >> 1)), v = Math.hypot(h.vx, h.vy); this.heroes.push({ ...h, uid: ++this.uid, ghost: true, pin: false, life: 3.2, gates: h.gates.slice(), vx: Math.cos(a) * v, vy: Math.sin(a) * v, fly: true, field: true }); } }
    kiMul(h) { return 1 + KI_GAIN * h.ki * (h.id === 'berserk' ? 2 : 1); }
    kiCap(h) { return this.p.s.kiMax + h.m.ki; }
    unitPow(h) { return Math.pow((1 + h.m.dmg) * (1 + h.m.rate), .6) * this.p.s.pow; }
    gainKi(h, n) { h.ki = Math.min(this.kiCap(h), h.ki + n * this.p.s.ki); }
    starMul(h) { return Math.pow(CD.STAR_MUL, h.star - 1) * this.lvMul(h) * (h.ghost ? .6 : 1); }

    // ── 스테이지 진행 ──
    startStage(n, first) {
      this.stage = n; this.def = CD.STAGES[(n - 1) % CD.STAGES.length]; this.diff = CD.difficulty(n); this.rt = CD.ROUTES[this.route]; const p = this.p;
      if (!first) { const b = p.hp; if (this.rt.heal) p.hp = Math.min(p.s.maxHp, p.hp + this.rt.heal); Log.info('STAGE', { event: 'enter', stage: n, route: this.route, hp_before: b, hp_after: p.hp }); }
      this.heroes = this.heroes.filter(h => !h.ghost); for (const f of this.fallen.splice(0)) this.revive(f); for (const h of this.heroes) { Object.assign(h, { fly: false, pin: false, big: 0, vx: 0, vy: 0, stun: 0, rest: 0, hold: 0, enter: false, dock: true, hp: this.maxHpOf(h) }); this.toCell(h); }
      Object.assign(this, { enemies: [], shots: [], bullets: [], beams: [], waves: [], marks: [], items: [], timers: [], balls: [], pin: 0, pinCd: 0, react: {}, addT: 4 });
      if (this.board) this.parts = this.board.dump(); this.board = new Board(this.brng, {}, n, this.parts);
      this.board.energy = p.energy; this.board.device = p.device; this.tuneBoard();
      Object.assign(this, { steps: ['wave', 'wave', 'wave', 'mid', 'wave', 'wave', 'boss'], stepI: -1, pend: [], spawnT: 0, restT: 2.2, mode: 'wave', boss: null, stageT: 0, warn: 0 }); p.inv = 0;
      Log.info('STAGE', { event: 'start', stage: n, name: this.def.name, route: this.route, hp_mul: this.diff.hp * this.rt.hp, boss_hp_mul: this.diff.bossHp * this.rt.hp, heroes: this.heroes.map(h => h.id + h.star).join(',') });
      this.fx('stage', W / 2, 330, { n, name: this.def.name }); if (this.hooks.checkpoint) this.hooks.checkpoint(this.save());
    }
    nextStep() {
      this.stepI++; const kind = this.steps[this.stepI];
      if (!kind) { this.mode = 'loot'; this.lootT = 0; this.bullets.length = this.beams.length = this.waves.length = 0; this.fx('clear', W / 2, 330); return; }
      if (kind === 'wave') this.genWave(); else { this.restT = 0; this.warn = 2.2; this.pend = [{ boss: kind }]; this.spawnT = 2.2; const d = kind === 'mid' ? CD.MIDS[this.def.mid] : CD.BOSSES[this.def.boss]; this.fx('warning', W / 2, 330, { name: d.name, mid: kind === 'mid' }); }
    }
    // 물량 웨이브: 졸병 대열이 대부분이고, 사이사이에 특수 부대가 섞인다
    genWave() {
      const all = Object.entries(CD.ENEMIES).filter(([, d]) => d.from <= this.stage), F = all.filter(([, d]) => d.fodder), X = all.filter(([, d]) => !d.fodder), list = [], cnt = {}; let n = this.diff.count * (this.stage === 1 && this.stepI < 2 ? .5 + this.stepI * .25 : 1) + this.stepI * 6, k = 0;
      while (n > 0) { const [id, d] = k++ % 3 === 2 && X.length ? this.rng.weighted(X, ([, d]) => d.from === this.stage ? 2 : 1) : this.rng.pick(F), c = this.rng.int(d.pack[0], d.pack[1]) + (d.fodder ? this.stage : 0); list.push({ id, n: c, elite: this.rng.chance(this.diff.elite * this.rt.elite) }); cnt[id] = (cnt[id] || 0) + c; n -= c * (d.fodder ? 1 : 2); }
      this.pend = list; this.spawnT = .2; Log.info('WAVE', { stage: this.stage, step: this.stepI + 1, of: this.steps.length, count: Object.values(cnt).reduce((a, b) => a + b, 0), packs: list.length, elites: list.filter(e => e.elite).length, mix: Object.entries(cnt).map(([k, v]) => k + ':' + v).join(',') });
    }
    // 대열로 한꺼번에 등장
    spawnPack(p) { const d = CD.ENEMIES[p.id], gap = d.w + 5, cols = Math.min(p.n, Math.max(2, Math.floor(this.rng.range(150, 320) / gap))), w = (cols - 1) * gap, x0 = this.rng.range(16, Math.max(17, W - 16 - w)); for (let i = 0; i < p.n; i++) { const r = Math.floor(i / cols); this.spawn(p.id, { x: clamp(x0 + (i % cols) * gap + (r % 2) * gap * .4 + this.rng.range(-3, 3), 12, W - 12), y: -2 - r * (d.h * .7 + 5) + this.rng.range(-3, 3), elite: p.elite && i === 0 }); } }
    spawn(id, o) {
      o = o || {}; const d = o.boss === 'mid' ? CD.MIDS[id] : o.boss ? CD.BOSSES[id] : CD.ENEMIES[id], mul = o.boss === 'mid' ? this.diff.midHp : o.boss ? this.diff.bossHp : this.diff.hp, r = this.rng;
      const e = { uid: ++this.uid, id, d, boss: o.boss || null, x: o.x || (o.boss ? W / 2 : r.range(30, W - 30)), y: o.y === undefined ? -2 : o.y, z: 0, w: d.w, h: d.h, m: d.m, kx: 0, ky: 0, t: r.range(0, 6), flash: 0, wind: 0, cd: r.range(1.5, 3), spdMul: 1, shield: (d.shield || 0) * mul, dead: false, small: !!o.small, shotI: 0, hitT: {}, slow: 0, freeze: 0, burn: 0, burnD: 0, kd: 0, wallT: 0, poison: 0, poisonD: 0, vul: 0, dash: 0, bite: r.range(.1, .8) }; e.atk = d.atk * this.diff.atk * (o.small ? .5 : 1);
      e.maxHp = d.hp * mul * this.rt.hp * (o.small ? .4 : 1); if (o.small) { e.w *= .65; e.h *= .65; e.m *= .6; }
      if (o.elite) { e.affix = r.pick(Object.keys(CD.AFFIXES)); const a = CD.AFFIXES[e.affix]; e.maxHp *= a.hp; e.spdMul = a.spd; e.atk *= 1.5; if (a.m) e.m *= a.m; if (a.size) { e.w *= a.size; e.h *= a.size; e.scale = a.size; } }
      e.hp = e.maxHp; e.maxShield = e.shield; if (o.boss) { this.boss = e; Log.info('WAVE', { event: o.boss, name: d.name, hp: e.maxHp }); } this.enemies.push(e); return e;
    }
    director(dt) {
      // 보스전에도 졸병이 계속 몰려온다
      if (this.boss && (this.addT -= dt) <= 0) { this.addT = this.rng.range(3.4, 5); if (this.enemies.length < this.diff.alive * .6) { const [id, d] = this.rng.pick(Object.entries(CD.ENEMIES).filter(([, d]) => d.fodder && d.from <= this.stage)); this.spawnPack({ id, n: d.pack[0] + this.stage }); } }
      if (this.warn > 0) this.warn -= dt;
      if (this.pend.length) { this.spawnT -= dt; if (this.spawnT <= 0 && this.enemies.length < this.diff.alive) { const n = this.pend.shift(); if (n.boss) this.spawn(n.boss === 'mid' ? this.def.mid : this.def.boss, { boss: n.boss }); else this.spawnPack(n); this.spawnT = this.diff.interval * this.rng.range(.6, 1.4); } }
      else if (this.restT > 0) { this.restT -= dt; if (this.restT <= 0) this.nextStep(); }
      else { const next = this.steps[this.stepI + 1], cur = this.steps[this.stepI]; if (this.enemies.length <= (next === 'wave' && cur === 'wave' ? 14 + this.stage * 8 : 0)) this.restT = cur === 'boss' ? .8 : 1; }
    }

    // ── 메인 스텝(고정 dt=1/60) ──
    step(dt, inp) {
      if (this.over || this.mode === 'choose') return; inp = inp || {}; const p = this.p;
      this.t += dt; this.stageT += dt; if (this.comboT > 0 && (this.comboT -= dt) <= 0) this.combo = 0; p.inv = Math.max(0, p.inv - dt);
      for (let i = this.timers.length - 1; i >= 0; i--) { const t = this.timers[i]; if ((t.t -= dt) <= 0) { this.timers.splice(i, 1); t.fn(); } }
      if (this.mode === 'wave') this.director(dt);
      if (inp.cur) Object.assign(this.board.cur, inp.cur); this.board.step(dt, this.items.length > 0); p.energy = this.board.energy;
      this.vitals(dt); this.marbles(dt); this.fever(dt); this.loot(dt); this.updEnemies(dt); this.towers(dt); this.updShots(dt); this.updBullets(dt);
      this.enemies = this.enemies.filter(e => !e.dead);
      if (this.mode === 'loot') { this.lootT += dt; if ((!this.items.length && this.lootT > 1.2) || this.lootT > 25) this.stageClear(); }
    }

    // ── 알 물리: 발사 → 중력으로 떨어지며 장치/적/다른 알에 튕김 → 디펜스 구역에 착지 ──
    marbles(dt) {
      const s = this.p.s;
      for (const h of this.heroes.slice()) {
        h.rest = Math.max(0, h.rest - dt); h.stun = Math.max(0, h.stun - dt); h.swing = Math.max(0, h.swing - dt); h.portal = Math.max(0, h.portal - dt); h.sp = Math.max(0, h.sp - dt);
        if (h.ghost && (h.life -= dt) <= 0) { h.gone = true; this.fx('fizzle', h.x, h.y); continue; }
        if (!h.fly && h.dock && h.cell >= 0) { const c = CELLS[h.cell], k = Math.min(1, 12 * dt); h.x += (c.x - h.x) * k; h.y += (c.y - h.y) * k; if (dist2(h.x, h.y, c.x, c.y) < .3) { h.x = c.x; h.y = c.y; } }   // 자기 칸으로 미끄러져 돌아간다
        if (!h.fly) { if (h.ki > 0 && (h.decay += dt * (1 - s.keep)) > KI_DECAY) { h.decay = 0; h.ki = Math.max(0, h.ki - 1); } continue; }
        if (h.hold > 0) { if ((h.hold -= dt) <= 0) this.eject(h); continue; }
        h.air += dt; h.soft = h.air > FLY_SOFT ? .2 : 1; if (h.y < DZ && !h.enter) h.vy += GRAV * dt; const n = Math.max(1, Math.ceil(Math.hypot(h.vx, h.vy) * dt / 6)); for (let i = 0; i < n && h.fly && !h.gone && h.hold <= 0; i++) this.moveMarble(h, dt / n);
        if (h.gone || h.hold > 0) continue; const v = Math.hypot(h.vx, h.vy), k = (h.enter ? Math.max(0, v - DECEL * dt) / (v || 1) : 1) * (1 - DRAG * dt); h.vx *= k; h.vy *= k;
        h.still = !h.dock && v < 40 ? h.still + dt : 0; if (h.still > .4) { h.still = 0; h.vx += this.frng.range(-160, 160); h.vy -= 60; }
        if (this.has('homing') && v > 120 && h.y < DZ) { let t = null, bd = 150 * 150; for (const e of this.enemies) { const d = dist2(e.x, e.y - e.h / 2, h.x, h.y); if (!e.dead && e.y > 10 && d < bd && h.last !== e.uid) { bd = d; t = e; } } if (t) { const a = Math.atan2(t.y - t.h / 2 - h.y, t.x - h.x); h.vx += Math.cos(a) * 520 * dt; h.vy += Math.sin(a) * 520 * dt; } }
        if (h.enter && v < 12) this.settle(h);
      }
      if (this.heroes.some(h => h.gone)) this.heroes = this.heroes.filter(h => !h.gone);
    }
    // 사출구: 잠깐 붙잡았다가 적이 가장 많은 쪽으로 강하게 쏜다
    eject(h) { let best = null, bn = -1; for (const e of this.enemies) if (!e.dead && e.y > 15 && e.y < DZ) { let n = 0; for (const o of this.enemies) if (dist2(o.x, o.y, e.x, e.y) < 2500) n++; if (n > bn) { bn = n; best = e; } } const a = best ? Math.atan2(best.y - best.h / 2 - h.y, best.x - h.x) : this.frng.range(-2.4, -.7); h.hold = 0; h.vx = Math.cos(a) * 680; h.vy = Math.sin(a) * 680; h.portal = 1.2; this.gainKi(h, 5); this.fx('eject', h.x, h.y, { a }); }
    settle(h) {
      if (h.ghost) { h.gone = true; this.fx('fizzle', h.x, h.y); return; } if (!(h.cell >= 0)) h.cell = this.freeCell(h.id, h);
      Object.assign(h, { fly: false, enter: false, vx: 0, vy: 0, decay: 0, big: 0, dock: true, r: R0 + h.star - 1 });
      this.fx('land', h.x, h.y, { ki: h.ki, xp: h.got }); Log.debug('LAUNCH', { event: 'land', id: h.id, bounces: h.b, xp: h.got, lv: h.lv, ki: h.ki }); h.got = 0;
    }
    bounce(h, x, y, n) {
      // 좁은 틈에 끼어 떨리는 튕김은 세지 않는다
      if (h.bt && this.t - h.bt < .045 && dist2(h.x, h.y, h.bx, h.by) < 60) { h.vx *= .9; h.vy *= .9; return false; } h.bt = this.t; h.bx = h.x; h.by = h.y;
      h.b++; this.gainKi(h, n); if (this.has('snow')) h.r = Math.min(R0 + h.star + 9, h.r + .7); if (!h.ghost) this.bestBounce = Math.max(this.bestBounce, h.b);
      if (!h.ghost && h.b % 10 === 0) { this.gain(4 + h.b / 5); this.fx('combo', h.x, h.y - 20, { n: h.b }); } return true;
    }
    moveMarble(h, dt) {
      const b = this.board, py = h.y; h.x += h.vx * dt; h.y += h.vy * dt; if (!this.has('snow') || h.big) h.r = (R0 + h.star - 1) * (h.big || 1);
      // 바깥벽: 벽마다 단 효과가 발동한다
      const wall = k => { this.fx('peg', h.x, h.y); if (h.enter || h.y >= DZ || !this.bounce(h, h.x, h.y, 1)) return; const q = b.edge[k]; q.hit = 1; if (q.type === 'bump') { h.vx *= 1.25; h.vy *= 1.1; } if (h.air < FLY_MAX && !(CD.PARTS[q.type].pad && q.cd > 0)) this.usePart(h, q, h.x, h.y); };
      if (h.x < h.r) { h.x = h.r; h.vx = Math.abs(h.vx) * .92; wall('L'); } else if (h.x > W - h.r) { h.x = W - h.r; h.vx = -Math.abs(h.vx) * .92; wall('R'); }
      if (h.y < CEIL + h.r) { h.y = CEIL + h.r; h.vy = Math.abs(h.vy) * .92; wall('T'); } if (h.y > LINE - 6 - h.r) { h.y = LINE - 6 - h.r; h.vy = -Math.abs(h.vy) * .5; }
      if (h.y < DZ - h.r) h.enter = false; const home = h.y > DZ - 2;
      // 같은 영웅, 같은 별은 어느 구역에서든 합체
      if (!h.ghost && h.star < CD.STAR_MAX) for (const o of this.heroes) if (o !== h && !o.ghost && !o.gone && o.id === h.id && o.star === h.star && dist2(h.x, h.y, o.x, o.y) < (h.r + o.r + 2) ** 2) { this.merge(h, o); return; }
      if (home && !h.enter) {   // 튕김판: 정해진 횟수만큼 다시 튕겨 올린 뒤 착지
        if (h.ghost || h.nets >= CD.netMax(b.net.lv) || h.air > FLY_MAX) { this.settle(h); return; } h.nets++; b.net.hit = 1; h.y = DZ - 3; h.vy = -Math.min(700, 480 + 15 * b.net.lv); h.vx = h.vx * .7 + (W / 2 - h.x) * .8; this.usePart(h, b.net, h.x, DZ - 8); this.fx('sling', h.x, DZ); Log.debug('LAUNCH', { event: 'net', id: h.id, count: h.nets, max: CD.netMax(b.net.lv) });
      } if (h.enter) return;   // 디펜스 구역은 알까기 영향을 받지 않는다
      h.dock = false; const live = h.air < FLY_MAX;   // 너무 오래 튀면 장치를 통과해 떨어진다
      if (live) b.collide(h, (q, v, x, y) => { if (this.bounce(h, x, y, q.type === 'bump' ? 2 : 1)) this.usePart(h, q, x, y); });
      { const v = Math.hypot(h.vx, h.vy); if (v > VMAX) { h.vx *= VMAX / v; h.vy *= VMAX / v; } }
      if (live) for (const q of b.passes) {
        if (q.type === 'spin') { if ((py - q.y) * (h.y - q.y) <= 0 && py !== h.y && Math.abs(h.x - q.x) < q.w / 2 && h.sp <= 0) { const v = Math.abs(h.vy), n = q.lv + Math.round(v / 260); h.sp = .15; q.v = Math.min(60, q.v + v / 14); this.gainKi(h, n); this.gain(n * .3); this.usePart(h, q); this.fx('spin', q.x, q.y, { n }); } continue; }
        if (q.cd > 0 || dist2(h.x, h.y, q.x, q.y) > (h.r * .6 + q.r) ** 2) continue; if (CD.PARTS[q.type].pad) { this.usePart(h, q); continue; }
        if (h.portal > 0) continue; q.cd = .5; q.hit = 1; this.usePart(h, q);
        if (q.type === 'boost') { h.portal = .3; h.vy = -Math.max(600, Math.abs(h.vy)); h.vx *= .5; this.gainKi(h, 2); this.fx('boost', q.x, q.y); }
        else if (q.type === 'portal') { this.fx('portal', q.x, q.y); h.x = this.frng.range(50, W - 50); h.y = CEIL + h.r + 24; h.vx *= .6; h.vy = Math.abs(h.vy) * .4 + 60; h.portal = .7; this.gainKi(h, 3); this.fx('portal', h.x, h.y); }
        else { h.x = q.x; h.y = q.y; h.vx = h.vy = 0; h.hold = .55; this.fx('hole', q.x, q.y); return; }
      }
      if (b.jam <= 0) for (const g of b.gates) if ((py - g.y) * (h.y - g.y) <= 0 && py !== h.y && Math.abs(h.x - g.x) <= g.w / 2 && !h.gates.includes(g.id)) { h.gates.push(g.id); g.hit = 1; const n = g.type === 'up2' ? 8 : 4; this.gainKi(h, n); this.gainXp(h, n * 2); const sp = g.type === 'swap' && !h.ghost; if (sp) this.ghosts(h, 2); this.fx('mgate', h.x, h.y, { n, split: sp }); }
      // 다른 알과 충돌: 원소 반응, 밀어내기 (디펜스 구역의 영웅은 제외)
      for (const o of this.heroes) {
        if (o === h || o.gone || h.gone || o.dock || o.enter || o.hold > 0 || (h.ghost && o.ghost)) continue; const dx = h.x - o.x, dy = h.y - o.y, rr = h.r + o.r, d2 = dx * dx + dy * dy; if (d2 >= rr * rr) continue;
        const d = Math.sqrt(d2) || .01, nx = dx / d, ny = dy / d, ov = rr - d, rv = (h.vx - o.vx) * nx + (h.vy - o.vy) * ny; h.x += nx * ov; h.y += ny * ov; if (rv >= 0) continue;
        const mh = CD.HEROES[h.id].m, mo = CD.HEROES[o.id].m, j = -1.9 * rv / (1 / mh + 1 / mo); if (o.fly) { h.vx += nx * j / mh; h.vy += ny * j / mh; o.vx -= nx * j / mo; o.vy -= ny * j / mo; } else { h.vx -= 1.85 * rv * nx; h.vy -= 1.85 * rv * ny; }   // 고정한 영웅은 밀리지 않는다
        this.gainKi(h, 2); this.gainKi(o, 2); h.b++; this.fx('clack', (h.x + o.x) / 2, (h.y + o.y) / 2); this.reaction(h, o);
      }
      for (const e of this.enemies) if (!e.dead && e.y > 4 && e.y - e.h / 2 < DZ && Math.abs(e.x - h.x) < e.w + h.r && Math.abs(e.y - e.h / 2 - h.y) < e.h + h.r) this.strike(h, e);
      for (const c of this.items.slice()) if (!h.ghost && c.t0 <= 0 && dist2(c.x, c.y, h.x, h.y) < (h.r + ITEM_R) ** 2) this.eat(c, h);
    }
    merge(h, o) {
      o.star++; for (const k in o.m) o.m[k] += h.m[k]; o.split += h.split; o.ki = Math.min(this.kiCap(o), Math.max(h.ki, o.ki) + 6); if (h.lv > o.lv) { o.lv = h.lv; o.xp = h.xp; } o.hp = this.maxHpOf(o); o.r = R0 + o.star - 1; o.stun = 0; o.rest = Math.min(o.rest, 1); h.gone = true; this.merges++; if (o.fly) { o.vx *= .3; o.vy *= .3; }
      const dmg = CD.HEROES[o.id].hit * 1.6 * this.starMul(o) * this.p.s.impact * this.p.s.pow; this.boom(o.x, o.y, 84, dmg, 210); this.fx('merge', o.x, o.y, { h: o }); this.score += 100 * o.star;
      Log.info('HERO', { event: 'merge', id: o.id, star: `${o.star - 1}→${o.star}`, blast: dmg }); this.timers.push({ t: .001, fn: () => this.recalc() });
    }
    reaction(a, b) {
      const A = CD.HEROES[a.id].el, B = CD.HEROES[b.id].el; if (A === B) return; const k = CD.reactKey(A, B), R = CD.REACT[k]; if ((this.react[k] || 0) > this.t) return; this.react[k] = this.t + 1.2;
      const x = (a.x + b.x) / 2, y = (a.y + b.y) / 2, dmg = R.dmg * 22 * Math.max(this.starMul(a), this.starMul(b)) * this.p.s.pow, r = R.r * this.p.s.area; let n = 0;
      for (const e of this.enemies) if (!e.dead && dist2(e.x, e.y - e.h / 2, x, y) < (r + e.w / 2) * (r + e.w / 2)) { n++; if (R.knock) e.kd = dmg * .7, this.knock(e, e.x - x, e.y - e.h / 2 - y, R.knock); if (R.vul) e.vul = R.vul; if (R.slow) e.slow = R.slow; if (R.freeze) e.freeze = Math.max(e.freeze, R.freeze * (e.boss ? .3 : 1)); if (R.burn) this.ignite(e, dmg * .4, R.burn); if (R.poison) this.envenom(e, dmg * .3, R.poison); if (R.chain) this.fx('chain', x, y, { x2: e.x, y2: e.y - e.h / 2 }); this.damage(e, dmg, { raw: 1 }); }
      this.fx('react', x, y, { name: R.name, r, col: R.col }); Log.info('SYNERGY', { event: 'reaction', id: k, dmg, targets: n });
    }
    // 알까기 타격: 약한 적은 뚫고 지나가며 쓸어버리고, 주변까지 함께 밀친다
    strike(h, e) {
      const cy = e.y - e.h / 2, hw = e.w / 2, hh = e.h / 2, nxp = clamp(h.x, e.x - hw * .8, e.x + hw * .8), nyp = clamp(h.y, cy - hh * .8, cy + hh * .8), dx = h.x - nxp, dy = h.y - nyp, d = Math.hypot(dx, dy); if (d >= h.r) return;
      const v = Math.hypot(h.vx, h.vy), D = CD.HEROES[h.id], S = this.p.s, fresh = !(e.hitT[h.uid] > this.t), dmg = D.hit * HIT * (h.big ? 1.4 : 1) * this.starMul(h) * clamp(v / 360, .35, 1.7) * this.kiMul(h) * S.impact * (1 + h.m.impact) * this.unitPow(h), push = S.push * (1 + h.m.push);
      const nx = d ? dx / d : 0, ny = d ? dy / d : 1, vn = h.vx * nx + h.vy * ny, heavy = e.boss || e.m >= 2.2 || e.shield > 0; if (heavy) { h.x = nxp + nx * h.r; h.y = nyp + ny * h.r; if (vn >= 0) return; h.vx -= 1.6 * vn * nx; h.vy -= 1.6 * vn * ny; }
      if (!fresh) return; e.hitT[h.uid] = this.t + .18; h.last = e.uid; if (!heavy) { h.vx *= .975; h.vy *= .975; }
      const ux = h.vx / (v || 1), uy = h.vy / (v || 1); e.kd = dmg; this.knock(e, heavy ? -nx : ux * .8 - nx * .6, heavy ? -ny : uy * .8 - ny * .6, Math.max(120, v * 1.25) * D.m * push);
      if (v > 190 && !(h.sw > this.t)) { h.sw = this.t + .07; const r = 34 * S.area; for (const o of this.enemies) if (o !== e && !o.dead && o.y > 4 && o.y - o.h / 2 < DZ && dist2(o.x, o.y - o.h / 2, h.x, h.y) < r * r) { o.kd = dmg * .5; this.knock(o, o.x - h.x, o.y - o.h / 2 - h.y, v * .65 * D.m * push); this.damage(o, dmg * .5, { raw: 1 }); } this.fx('sweep', h.x, h.y, { r }); }
      this.gainKi(h, .15); this.addCharge(.15); this.element(e, D, dmg); this.fx('strike', nxp, nyp, { v, amt: dmg, big: heavy && v > 380 }); this.damage(e, dmg, { x: nxp, y: nyp, imp: 1 });
    }
    // 밀치기. 디펜스 구역의 적에게는 통하지 않는다(any=타워나 유물의 힘은 예외). 연달아 밀리면 점점 버틴다(res)
    knock(e, dx, dy, f, any) { if (e.y - e.h / 2 > DZ && !any) return; const d = Math.hypot(dx, dy) || 1, k = f / (1 + e.m) * (e.boss ? .5 : 2.2) / (1 + (e.res || 0) * .5); if (f > 100) e.res = Math.min(8, (e.res || 0) + 1); e.kx += dx / d * k; e.ky += dy / d * k; const v = Math.hypot(e.kx, e.ky); if (v > 700) { e.kx *= 700 / v; e.ky *= 700 / v; } }
    // 벽 충돌: 세게 밀려 벽에 부딪히면 추가 피해
    wallHit(e, v) { if (v < WALL_SPEED || e.wallT > this.t) return; e.wallT = this.t + .3; const dmg = (e.kd || 6 * this.diff.env) * WALL * clamp(v / 260, .5, 2) * this.p.s.push; this.walls++; this.fx('wall', clamp(e.x, 6, W - 6), Math.max(10, e.y - e.h / 2), { v }); this.damage(e, dmg, { imp: 1, wall: 1 }); }
    ignite(e, d, t) { e.burn = Math.max(e.burn, t); e.burnD = Math.max(e.burnD, d); }
    envenom(e, d, t) { e.poison = Math.max(e.poison, t); e.poisonD = Math.max(e.poisonD, d * this.p.s.poison); }
    element(e, D, dmg) { const s = this.p.s; if (D.poison) this.envenom(e, dmg * .35, 3); if (s.burn) this.ignite(e, dmg * .18, 2.5); if (s.slow || D.el === 'ice') e.slow = Math.max(e.slow, 1.4); if (s.freeze && this.frng.chance(s.freeze)) e.freeze = Math.max(e.freeze, e.boss ? .25 : 1.2); }

    // ── 777 표적 → 핀볼 피버 ──
    feverNeed() { return this.has('fever') ? 2 : 3; }
    hitTarget(q) {
      if (this.pin > 0 || this.pinCd > 0) return; this.lit++; this.gain(2); this.fx('target', q.x, q.y, { n: this.lit, need: this.feverNeed() }); Log.info('FEVER', { event: 'target', lit: this.lit, need: this.feverNeed() }); if (this.lit >= this.feverNeed()) this.startFever();
    }
        startFever() { this.pin = FEVER_TIME; this.balls = []; this.lit = 0; for (let i = 0; i < 8; i++) this.timers.push({ t: i * .2, fn: () => { if (this.pin > 0) this.balls.push({ uid: ++this.uid, x: 40 + this.frng.range(0, 280), y: DZ - 16, vx: this.frng.range(-260, 260), vy: -this.frng.range(560, 700), r: 9 }); } }); this.fx('fever', W / 2, 300); Log.info('FEVER', { event: 'start', sec: FEVER_TIME, balls: 8 }); }
    // 멀티볼: 쇠구슬이 저절로 튀며 알까기 구역을 쓸어버린다(조작 없음, 바닥 플리퍼 없음)
    fever(dt) {
      if (this.pin <= 0) { this.pinCd = Math.max(0, this.pinCd - dt); return; } this.pin -= dt; const b = this.board, dmg = 14 * this.diff.env * Math.sqrt(this.p.s.impact);
      for (const B of this.balls) for (let k = 0; k < 3; k++) {
        const h = dt / 3; B.vy += 420 * h; B.x += B.vx * h; B.y += B.vy * h; if (B.x < B.r) { B.x = B.r; B.vx = Math.abs(B.vx); } if (B.x > W - B.r) { B.x = W - B.r; B.vx = -Math.abs(B.vx); } if (B.y < CEIL + B.r) { B.y = CEIL + B.r; B.vy = Math.abs(B.vy) * .8; }
        if (B.y > DZ - B.r) { B.y = DZ - B.r; B.vy = -this.frng.range(480, 680); B.vx += this.frng.range(-160, 160); }
        b.collide(B, (q, v, x, y) => { this.fx('peg', x, y, { bump: q.type === 'bump' }); if (q.type === 'bump') this.gain(.2); }); const v = Math.hypot(B.vx, B.vy); if (v > 760) { B.vx *= 760 / v; B.vy *= 760 / v; }
        for (const e of this.enemies) { if (e.dead || e.y < 6 || e.hitT[B.uid] > this.t) continue; const dx = B.x - e.x, dy = B.y - e.y + e.h / 2; if (Math.abs(dx) > e.w / 2 + B.r || Math.abs(dy) > e.h / 2 + B.r) continue; e.hitT[B.uid] = this.t + .25; e.kd = dmg; this.knock(e, -dx, -dy, 380); if (e.boss || e.m > 3) { B.vx = Math.sign(dx || 1) * Math.abs(B.vx); B.vy = Math.sign(dy || 1) * Math.abs(B.vy); } this.fx('strike', B.x, B.y, { v: 300, amt: dmg }); this.damage(e, dmg, { raw: 1, x: B.x, y: B.y }); }
      }
      if (this.pin <= 0) { this.pin = 0; this.pinCd = FEVER_CD; for (const B of this.balls) this.fx('fizzle', B.x, B.y); this.balls = []; this.fx('feverEnd', 0, 0); Log.info('FEVER', { event: 'end' }); }
    }

    // ── 대장 필살기 ──
    addCharge(n) { this.charge = Math.min(SKILL_NEED, this.charge + n); }
    skill() {
      if (this.charge < SKILL_NEED || this.over || this.mode === 'choose') return false; this.charge = 0; const id = this.charId; Log.info('SKILL', { char: id, name: CD.CHARS[id].skill, enemies: this.enemies.length }); this.fx('skill', W / 2, 300, { name: CD.CHARS[id].skill });
      if (id === 'hana') { this.heroes.filter(h => !h.ghost && !h.fly).forEach((h, i) => { let t = null, bd = 1e9; for (const e of this.enemies) { const d = dist2(e.x, e.y, h.x, h.y) + e.uid % 7 * 900; if (d < bd && e.y > 20 && e.y < DZ) { bd = d; t = e; } } h.rest = h.stun = 0; this.gainKi(h, 6); this.timers.push({ t: i * .07, fn: () => { if (!h.fly) this.flick(h, t ? Math.atan2(t.y - t.h / 2 - h.y, t.x - h.x) : -Math.PI / 2, 1); } }); }); }
      else if (id === 'dol') { for (let i = 0; i < 30; i++) this.timers.push({ t: i * .07, fn: () => { const y = LINE - i * 20; if (!i) this.fx('bowl', 180, y, { r: 46 }); for (const e of this.enemies) if (!e.dead && Math.abs(e.x - 180) < 74 + e.w / 2 && Math.abs(e.y - e.h / 2 - y) < 50 && !e.bowled) { e.bowled = 1; this.timers.push({ t: 1.5, fn: () => { e.bowled = 0; } }); e.kd = 40 * this.diff.env; this.knock(e, e.x - 180 || 1, -60, 1500, 1); this.damage(e, 70 * this.diff.env * this.p.s.impact ** .5, { raw: 1 }); } } }); }
      else this.startFever(); return true;
    }

    // ── 일반 공격: 구역과 상관없이 사거리 안에 적이 들어오면 공격 ──
    towers(dt) {
      const s = this.p.s, field = this.heroes.filter(h => !h.ghost && !h.gone && h.stun <= 0 && h.hold <= 0), auras = field.filter(h => CD.HEROES[h.id].aura);
      for (const h of field) {
        const D = CD.HEROES[h.id]; let ad = 1, ar = 1; for (const a of auras) if (a !== h && dist2(a.x, a.y, h.x, h.y) < 95 * 95) { const A = CD.HEROES[a.id].aura, k = 1 + .25 * (a.star - 1); if (A.dmg) ad += A.dmg * k; if (A.rate) ar += A.rate * k; } if (h.bA > 0) ad += h.kA; if (h.bR > 0) ar += h.kR; h.buff = ad > 1 || ar > 1;
        if (D.gold && (h.mine += dt) > D.gold) { h.mine = 0; this.gain(3 * h.star); this.fx('coin', h.x, h.y - 16, { n: 3 * h.star }); }
        h.cd -= dt; if (h.cd > 0) continue; const R = D.range, near = []; for (const e of this.enemies) if (!e.dead && e.y > 12) { const d = Math.hypot(e.x - h.x, e.y - e.h / 2 - h.y) - e.w / 2; if (d < R) near.push([e, d]); } if (!near.length) { h.cd = .08; continue; }
        near.sort(h.dock ? (a, b) => b[0].y - a[0].y : (a, b) => a[1] - b[1]); const e = near[0][0], cy = e.y - e.h / 2, dmg = D.dmg * TOWER * this.starMul(h) * this.kiMul(h) * s.dmg * (1 + h.m.dmg) * ad; h.cd = 1 / (D.rate * s.rate * (1 + h.m.rate) * ar); h.ang = Math.atan2(cy - h.y, e.x - h.x); h.swing = .14;
        const shot = (a, o) => this.shots.push(Object.assign({ x: h.x + Math.cos(a) * h.r, y: h.y + Math.sin(a) * h.r, vx: Math.cos(a) * 620, vy: Math.sin(a) * 620, dmg, D, h, life: 1.6, kind: D.el, look: D.look, pierce: (D.pierce || 0) + s.pierce + h.m.pierce, area: 0, t: e, hit: [], r: D.sz || 4 }, o));
        switch (D.atk) {
          case 'shot': for (let i = 0; i <= (D.cl === 'ranger' ? s.multi : 0); i++) shot(h.ang + i * .18); break;
          case 'pierce': for (let i = 0; i <= s.multi; i++) { const a = h.ang + i * .1; shot(a, { vx: Math.cos(a) * 760, vy: Math.sin(a) * 760, life: 1, pierce: 99, t: null, kind: 'laser' }); } break;
          case 'blast': shot(h.ang, { vx: Math.cos(h.ang) * 420, vy: Math.sin(h.ang) * 420, life: 2, area: D.area * s.area, kind: 'rocket' }); break;
          case 'chain': { let x = h.x, y = h.y; near.slice(0, 5 + s.multi).forEach(([q], i) => { this.fx('chain', x, y, { x2: q.x, y2: q.y - q.h / 2 }); x = q.x; y = q.y - q.h / 2; this.element(q, D, dmg); this.damage(q, dmg * Math.pow(.8, i), { h }); }); break; }
        }
        this.fx('fire', h.x, h.y, { w: D.atk === 'pierce' ? 'laser' : D.atk === 'blast' ? 'rocket' : 'mg' });
      }
    }
    updShots(dt) {
      let n = 0; const a = this.shots, s = this.p.s;
      for (const q of a) {
        if ((q.life -= dt) <= 0) continue; if (q.t && !q.t.dead) { const v = Math.hypot(q.vx, q.vy), c = Math.atan2(q.vy, q.vx), w = Math.atan2(q.t.y - q.t.h / 2 - q.y, q.t.x - q.x), d = Math.atan2(Math.sin(w - c), Math.cos(w - c)), k = c + clamp(d, -9 * dt, 9 * dt); q.vx = Math.cos(k) * v; q.vy = Math.sin(k) * v; }
        q.x += q.vx * dt; q.y += q.vy * dt; let gone = q.x < -10 || q.x > W + 10 || q.y < -10 || q.y > H;
        if (!gone) for (const e of this.enemies) {
          if (e.dead || e.y < 6 || q.hit.includes(e.uid) || Math.abs(q.x - e.x) > e.w / 2 + q.r || q.y < e.y - e.h - q.r || q.y > e.y + q.r) continue;
          if (q.area) { this.boom(q.x, q.y, q.area, q.dmg, 0, q.D); gone = true; break; }
          q.hit.push(e.uid); this.element(e, q.D, q.dmg); if (q.D.knock) this.knock(e, q.vx, q.vy, q.D.knock * s.push * (1 + q.h.m.push), 1); this.damage(e, q.dmg, { x: q.x, y: q.y, h: q.h }); if (q.h.m.expl) this.boom(q.x, q.y, 26 * s.area, q.dmg * q.h.m.expl, 0, null, 1); if (q.pierce-- <= 0) { gone = true; break; }
        }
        if (!gone) a[n++] = q;
      } a.length = n;
    }
    boom(x, y, r, dmg, knock, D, small) { dmg *= BOOM; this.fx('boom', x, y, { r, small }); for (const e of this.enemies) if (!e.dead && e.y > 0) { const dx = Math.max(0, Math.abs(e.x - x) - e.w / 2), dy = Math.max(0, Math.abs(e.y - e.h / 2 - y) - e.h / 2); if (dx * dx + dy * dy < r * r) { if (knock) e.kd = Math.max(e.kd, dmg * .6), this.knock(e, e.x - x, e.y - e.h / 2 - y, knock); if (D) this.element(e, D, dmg); this.damage(e, dmg, { raw: 1 }); } } }
    damage(e, amt, o) {
      o = o || {}; if (e.dead || !(amt > 0)) return; const s = this.p.s, u = o.h ? o.h.m : null, chain = Math.min(.8, s.chain + (u ? u.chain : 0)); let crit = false; if (e.vul > 0) amt *= 1.4; if (!o.dot && !o.raw && this.frng.chance(Math.min(.9, s.crit + (u ? u.crit : 0)))) { crit = true; amt *= 2; }
      if (e.shield > 0 && !o.dot) { e.shield -= amt * (o.imp ? 2 : 1); this.fx('clank', e.x, e.y - 4); if (e.shield > 0) return; e.shield = 0; this.fx('break', e.x, e.y - e.h / 2); return; }   // 방패는 알까기에 약하다
      e.hurtAt = this.t; e.hp -= amt; if (!o.dot) { e.flash = .07; this.fx('hit', o.x || e.x, o.y || e.y - e.h / 2, { amt, crit, imp: o.imp }); } if (!e.boss && this.has('reaper') && e.hp < e.maxHp * .15) e.hp = 0;
      if (e.hp <= 0) this.kill(e); else if (!o.raw && !o.dot && chain && this.frng.chance(chain)) { let t = null, bd = 130 * 130; for (const x of this.enemies) if (x !== e && !x.dead) { const d = dist2(x.x, x.y, e.x, e.y); if (d < bd) { bd = d; t = x; } } if (t) { this.fx('chain', e.x, e.y - e.h / 2, { x2: t.x, y2: t.y - t.h / 2 }); this.damage(t, amt * .6, { raw: 1 }); } }
    }
    gain(n) { this.gold += n * this.p.s.gold; }
    heal(n) { const p = this.p, b = p.hp; p.hp = Math.min(p.s.maxHp, p.hp + n); if (p.hp > b) this.fx('heal', PAD.x, PAD.y - 30); }
    kill(e) {
      if (e.dead) return; e.dead = true; this.kills++; this.combo++; this.comboT = COMBO_TIME; this.bestCombo = Math.max(this.bestCombo, this.combo); const s = this.p.s;
      this.score += Math.round(e.d.pts * (e.affix ? 3 : 1) * (1 + Math.min(3, this.combo * .01))); this.gain(e.d.gold * (e.small ? .4 : 1) * (e.affix ? 4 : 1)); this.addCharge(e.boss ? 25 : .35);
      this.coins += (e.boss === 'boss' ? 40 + this.stage * 10 : e.boss ? 18 : e.affix ? 4 : .2) * this.rt.coin; this.fx('kill', clamp(e.x, 14, W - 14), e.y - e.h / 2, { e }); if (this.combo % 50 === 0) { this.gain(4); this.fx('rampage', W / 2, 250, { n: this.combo }); Log.info('COMBO', { kills: this.combo }); }
      if (e.id === 'split' && !e.small) for (const o of [-12, 12]) this.timers.push({ t: .01, fn: () => { if (this.mode === 'wave') this.spawn('split', { small: 1, x: clamp(e.x + o, 12, W - 12), y: e.y }); } });
      if (e.affix === 'blast' || this.has('firework')) { const x = e.x, y = e.y - e.h / 2; this.timers.push({ t: .05, fn: () => this.boom(x, y, 46, Math.min(e.maxHp, 60 * this.diff.env) * .5, 220, null, 1) }); }
      if (s.spread && e.poison > 0) for (const o of this.enemies) if (!o.dead && dist2(o.x, o.y, e.x, e.y) < 90 * 90) this.envenom(o, e.poisonD / s.poison, 3);
      if (e.boss) { this.boss = null; this.bullets.length = this.beams.length = this.waves.length = 0; if (e.boss === 'boss') for (const o of this.enemies) if (!o.dead) { o.dead = true; this.fx('kill', o.x, o.y - o.h / 2, { e: o }); } }
      this.rollLoot(e);
    }

    // ── 몬스터 ── y로 정렬해 가까운 이웃끼리만 비교한다(100마리 이상에서도 가볍게)
    updEnemies(dt) {
      const standing = this.heroes.some(h => !h.ghost && !h.gone && !h.pin); this.gateHit = Math.max(0, this.gateHit - dt);   // 고정한 유닛은 지키는 것으로 치지 않는다
      const list = this.enemies, blocks = this.heroes.filter(h => h.dock && !h.fly && !h.ghost && !h.gone), base = this.diff.speed * this.rt.speed * (this.pin > 0 ? .7 : 1), fr = Math.exp(-2.6 * dt), sq = Math.sqrt(this.p.s.impact) * this.diff.env, bp = this.board.bumps; list.sort((a, b) => a.y - b.y);
      for (let i = 0; i < list.length; i++) {
        const e = list[i]; if (e.dead) continue; const d = e.d; e.t += dt; if (e.flash > 0) e.flash -= dt; if (e.slow > 0) e.slow -= dt; if (e.freeze > 0) e.freeze -= dt; if (e.vul > 0) e.vul -= dt; if (e.res > 0) e.res = Math.max(0, e.res - dt * .25);
        if (e.burn > 0) { e.burn -= dt; this.damage(e, e.burnD * dt, { dot: 1 }); } else e.burnD = 0; if (e.poison > 0) { e.poison -= dt; this.damage(e, e.poisonD * dt, { dot: 1 }); } else e.poisonD = 0; if (e.dead) continue;
        if (e.affix === 'regen' && e.hp < e.maxHp && !(e.hurtAt > this.t - 2)) e.hp = Math.min(e.maxHp, e.hp + e.maxHp * .03 * dt); if (e.boss && !e.raged && e.hp < e.maxHp * .5) { e.raged = 1; this.fx('rage', e.x, e.y - e.h); }
        let sp = d.spd * e.spdMul * base * (e.y < e.h ? 2.2 : 1) * (e.slow > 0 ? .55 : 1), vx = 0;
        if (e.freeze > 0) sp = 0; if (d.ai === 'hop') e.z = e.freeze > 0 ? 0 : Math.abs(Math.sin(e.t * 4)) * (e.boss ? 14 : 8); if (d.ai === 'fly') vx = Math.sin(e.t * 1.3 + e.uid) * 26; if (e.boss) vx = Math.sin(e.t * .5) * 34;
        // 적은 디펜스 구역에 들어올 수 없다. 구역 앞(stop)에 도착하면 멈춰서 가장 가까운 유닛을 공격한다.
        // 서 있는 유닛이 하나도 없으면 앞에 있는 적이 하나씩 방어선을 뚫어 목숨을 깎는다.
        const stop = DZ - 4 - (e.boss ? 0 : e.uid % 5 * 9), at = e.y >= stop - 1;
        if (at) {
          sp = 0; if (!e.boss) vx = 0;
          if (e.freeze <= 0 && standing && blocks.length && !(d.shots && d.shots[0] !== 'dash') && (e.bite -= dt) <= 0) { let foe = null, bd = 1e9; for (const h of blocks) if (!h.gone) { const q = dist2(h.x, h.y, e.x, e.y); if (q < bd) { bd = q; foe = h; } } e.bite = 1.2; if (foe) { e.lunge = .15; this.hurtHero(foe, e.atk, d.name); this.fx('bite', foe.x, foe.y, { x0: e.x, y0: e.y - e.h / 2 }); } }
          else if (!standing && e.freeze <= 0 && this.gateHit <= 0) { this.gateHit = GATE_HIT; this.breach(e); if (e.dead) continue; }
        } if (e.lunge > 0) e.lunge -= dt;
        if (e.dash > 0) { e.dash -= dt; sp = e.freeze > 0 ? 0 : 170; }
        else if (e.wind > 0) { e.wind -= dt; sp *= .2; if (e.wind <= 0) { if (at || SUPPORT.includes(e.next)) this.attack(e, e.next); e.cd = d.cd * this.diff.cd * (e.raged ? .7 : 1) * this.rng.range(.85, 1.25); } }
        else if (d.shots && e.freeze <= 0 && e.y > e.h && this.mode === 'wave' && (at || d.shots.some(x => SUPPORT.includes(x)))) { e.cd -= dt; if (e.cd <= 0) { const L = at ? d.shots : d.shots.filter(x => SUPPORT.includes(x)); e.next = e.boss ? L[e.shotI++ % L.length] : this.rng.pick(L); e.wind = e.next === 'snipe' ? 1 : .55; if (e.next === 'snipe') { e.aim = this.aimAt(e); this.marks.push({ type: 'line', e, a: e.aim, t: e.wind }); } this.fx('tell', e.x, e.y - e.h - 6, { boss: !!e.boss }); } }
        const kv = Math.abs(e.kx) + Math.abs(e.ky); e.x += (vx + e.kx) * dt; e.y += (sp + e.ky) * dt; if (kv) { e.kx *= fr; e.ky *= fr; if (kv < 4) e.kx = e.ky = 0; }
        const m = e.w * .4; if (e.x < m || e.x > W - m) { e.x = clamp(e.x, m, W - m); if (e.kx) { this.wallHit(e, Math.abs(e.kx)); e.kx *= -.5; } } if (e.ky < 0 && e.y < e.h * .8) { e.y = Math.max(e.y, 2); if (e.y > 4 || e.ky < -WALL_SPEED) this.wallHit(e, -e.ky); e.ky *= -.35; } if (e.dead) continue;
        if (kv > 110) {
          for (const q of bp) { const dx = e.x - q.x, dy = e.y - e.h / 2 - q.y, dd = dx * dx + dy * dy, rr = q.r + e.w * .4; if (dd < rr * rr) { const L = Math.sqrt(dd) || 1; q.hit = 1; this.wallHit(e, kv); e.kx = dx / L * 260; e.ky = dy / L * 260; this.fx('peg', q.x, q.y, { bump: 1 }); } }   // 밀려난 적도 범퍼에 튕긴다
          // 당구: 밀려난 적이 다른 적을 친다
          for (let j = i - 1, k = 0; j >= 0 && e.y - list[j].y < 26 && k < 4; j--) if (this.bump(e, list[j], kv, sq)) k++; for (let j = i + 1, k = 0; j < list.length && list[j].y - e.y < 26 && k < 4; j++) if (this.bump(e, list[j], kv, sq)) k++;
        }
        if (!e.boss) for (let j = i + 1; j < list.length && list[j].y - e.y < 13; j++) { const o = list[j]; if (o.dead || o.boss) continue; const dx = o.x - e.x, gap = (o.w + e.w) * .42; if (Math.abs(dx) < gap) { const push = 24 * dt * (dx >= 0 ? 1 : -1); e.x -= push; o.x += push; } }
        if (e.y > DZ - 3) { e.y = DZ - 3; if (e.ky > 0) e.ky = 0; }
      }
      for (let i = this.marks.length - 1; i >= 0; i--) { const m = this.marks[i]; if ((m.t -= dt) <= 0 || (m.e && m.e.dead)) this.marks.splice(i, 1); }
    }
    bump(e, o, kv, sq) { if (o.dead || Math.abs(o.x - e.x) > (o.w + e.w) * .42 || o.hitT['e' + e.uid] > this.t) return 0; o.hitT['e' + e.uid] = e.hitT['e' + o.uid] = this.t + .5; o.kd = e.kd * .7; this.knock(o, o.x - e.x || .1, o.y - e.y, kv * .5 * (1 + Math.min(e.m, 4))); e.kx *= .7; e.ky *= .7; this.damage(o, Math.max(kv * .02 * sq, e.kd * .3), { raw: 1 }); return 1; }
    breach(e) { this.fx('breach', e.x, DZ + 20); this.hurt(e.d.name, e.d.leak || 1, true); if (this.has('thorn')) this.boom(e.x, DZ - 20, 150, 110 * this.diff.env, 420); if (e.boss) { e.y = 170; e.ky = 0; } else e.dead = true; }
    hurt(src, n, force) {
      const p = this.p; if (this.over || (p.inv > 0 && !force)) return false; if (p.armor > 0) { p.armor--; p.inv = .6; this.fx('block', PAD.x, LINE); Log.info('DAMAGE', { src, blocked: true, armor_left: p.armor }); return false; }
      p.hp -= n || 1; p.inv = .5; this.fx('hurt', PAD.x, LINE); Log.info('DAMAGE', { src, amount: n || 1, hp: p.hp, max: p.s.maxHp, stage: this.stage, step: this.stepI + 1 });
      if (p.hp <= 0) { if (this.has('phoenix') && !this.used.phoenix) { this.used.phoenix = 1; p.hp = Math.min(8, p.s.maxHp); this.bullets.length = 0; for (const e of this.enemies) if (!e.boss) this.knock(e, 0, -1, 900, 1); this.fx('revive', PAD.x, LINE - 20); Log.info('DAMAGE', { event: 'revive', hp: p.hp }); } else { p.hp = 0; this.over = true; this.killer = src; this.fx('death', PAD.x, LINE); Log.info('RUN', { event: 'game_over', killer: src, stage: this.stage, score: this.score, kills: this.kills, walls: this.walls, merges: this.merges, time: this.t }); if (this.hooks.over) this.hooks.over(); } } return true;
    }
    // 적의 공격은 가장 가까운 영웅 알을 노린다. 전장에 영웅이 없으면 방어선을 노린다.
    aimAt(e) { let t = PAD, bd = 1e9; for (const h of this.heroes) if (h.dock && !h.ghost && !h.fly) { const d = dist2(h.x, h.y, e.x, e.y); if (d < bd) { bd = d; t = h; } } return Math.atan2(t.y - e.y + e.h * .4, t.x - e.x); }
    pickHero() { const f = this.heroes.filter(h => h.dock && !h.ghost && !h.fly); return f.length ? this.rng.pick(f) : { x: this.rng.range(50, 310), y: this.rng.range(470, 590) }; }
    bullet(e, a, v, kind, o) { if (this.bullets.length < 90) this.bullets.push(Object.assign({ x: e.x, y: e.y - e.h * .4, vx: Math.cos(a) * v, vy: Math.sin(a) * v, kind: kind || 'ball', r: 4, t: 7, by: e.d.name }, o)); }
    lob(e, x, y, r) { const T = 1.4; this.bullets.push({ x: e.x, y: e.y - e.h * .6, x0: e.x, y0: e.y - e.h * .6, tx: clamp(x, 14, W - 14), ty: clamp(y, 60, LINE - 14), k: 0, T, arc: 60, kind: 'bomb', boom: r, t: 9, by: e.d.name }); this.marks.push({ type: 'spot', x: clamp(x, 14, W - 14), y: clamp(y, 60, LINE - 14), r, t: T, T }); }
    later(e, t, fn) { this.timers.push({ t, fn: () => { if (!e.dead && !this.over && this.mode === 'wave') fn(); } }); }
    attack(e, id) {
      const r = this.rng, a = this.aimAt(e); this.fx('eshot', e.x, e.y - e.h * .6, { id });
      switch (id) {
        case 'shot': this.bullet(e, a, 150); break; case 'orb': this.bullet(e, a, 95, 'homing', { r: 6, hard: 1 }); break; case 'snipe': this.bullet(e, e.aim === undefined ? a : e.aim, 430, 'spike', { hard: 1 }); break;
        case 'fan3': for (let i = -1; i < 2; i++) this.bullet(e, a + i * .25, 145); break; case 'fan5': for (let i = -2; i < 3; i++) this.bullet(e, a + i * .26, 140, 'orb'); break;
        case 'burst': for (let i = 0; i < 5; i++) this.later(e, i * .16, () => this.bullet(e, this.aimAt(e), 200)); break; case 'ring': for (let i = 0; i < 14; i++) this.bullet(e, i / 14 * TAU, 110, 'orb'); break;
        case 'lob': { const h = this.pickHero(); this.lob(e, h.x, h.y, 30); break; } case 'lob3': for (let i = 0; i < 3; i++) { const h = this.pickHero(); this.lob(e, h.x + r.range(-20, 20), h.y + r.range(-20, 20), 34); } break;
        case 'wave': this.waves.push({ y: e.y, v: 170, gx: r.range(60, W - 60), gw: 96, by: e.d.name, hit: [] }); this.fx('stomp', e.x, e.y); break;
        case 'beam': { const h = this.pickHero(); this.beams.push({ x: h.x, w: 70, e, tele: 1, dur: .4, by: e.d.name, hit: [] }); break; }
        case 'dash': e.dash = .8; break; case 'jam': this.board.jam = 6; this.fx('jam', W / 2, 320); break;
        case 'heal': { let n = 0; for (const o of this.enemies) if (!o.dead && o !== e && !o.boss && dist2(o.x, o.y, e.x, e.y) < 120 * 120 && o.hp < o.maxHp) { o.hp = Math.min(o.maxHp, o.hp + o.maxHp * .3); n++; this.fx('eheal', o.x, o.y - o.h); } if (!n && e.y > DZ - 50) this.bullet(e, a, 120, 'orb'); break; }
        case 'summonBat': case 'summonSlime': if (this.enemies.length < this.diff.alive) for (let i = 0; i < 8 + this.stage; i++) this.spawn(id === 'summonBat' ? 'bat' : 'slime', { x: clamp(e.x + (i % 6 - 2.5) * 24, 14, W - 14), y: e.y + 4 + Math.floor(i / 6) * 16 }); break;
      }
    }
    // 원거리 공격에 맞으면 체력을 잃고, 강한 공격에는 잠깐 기절한다
    hitHero(h, hard) { if (h.gone || h.ghost) return; this.hurtHero(h, (hard ? 34 : 15) * this.diff.atk, '원거리 공격'); if (hard) h.stun = Math.max(h.stun, .9); this.fx(hard ? 'stun' : 'chip', h.x, h.y - h.r); }
    updBullets(dt) {
      const keep = [], F = this.heroes;
      for (const s of this.bullets) {
        if ((s.t -= dt) <= 0) continue; if (s.boom) { s.k += dt / s.T; s.x = s.x0 + (s.tx - s.x0) * s.k; s.y = s.y0 + (s.ty - s.y0) * s.k; if (s.k < 1) { keep.push(s); continue; } this.fx('eboom', s.tx, s.ty, { r: s.boom }); for (const h of F) if (!h.fly && !h.ghost && !h.gone && dist2(h.x, h.y, s.tx, s.ty) < (s.boom + 6) ** 2) this.hitHero(h, true); continue; }
        s.x += s.vx * dt; s.y += s.vy * dt; if (s.x < -20 || s.x > W + 20 || s.y < -20) continue; let gone = false;
        for (const h of F) if (dist2(h.x, h.y, s.x, s.y) < (h.r + s.r) ** 2) { if (h.fly) { this.gainKi(h, 1); this.fx('parry', s.x, s.y); } else this.hitHero(h, s.hard); gone = true; break; }   // 날아가는 알은 탄을 쳐낸다
        if (!gone && s.y > LINE) { this.hurt(s.by); gone = true; } if (!gone) keep.push(s);
      }
      this.bullets = this.over ? [] : keep;
      for (const w of this.waves) { w.y += w.v * dt; for (const h of F) if (!h.fly && !h.ghost && !w.hit.includes(h.uid) && Math.abs(h.y - w.y) < 10 && Math.abs(h.x - w.gx) > w.gw / 2 - 4) { w.hit.push(h.uid); this.hitHero(h); } } this.waves = this.waves.filter(w => w.y < LINE);
      for (const m of this.beams) { if (m.tele > 0) { m.tele -= dt; if (m.tele <= 0) this.fx('beam', m.x, m.e.y); } else { m.dur -= dt; for (const h of F) if (!h.fly && !h.ghost && !m.hit.includes(h.uid) && Math.abs(h.x - m.x) < m.w / 2 + 6 && h.y > m.e.y) { m.hit.push(h.uid); this.hitHero(h, true); } } } this.beams = this.beams.filter(m => m.dur > 0 && !m.e.dead);
    }

    // ── 전리품: 1개씩 나와 장치에 튕기며 떨어진다. 누르면 획득, 알로 맞히면 등급 상승, 영향을 받지 않으면 사라진다 ──
    rollLoot(e) {
      const every = Math.round(this.diff.dropEvery / (this.p.s.luck * this.rt.drop)); this.dropN++; let n = 0;
      if (e.boss) n = e.boss === 'boss' ? 3 : 2; else if (this.dropN >= every) { n = 1; this.dropN = 0; } else if (this.lrng.chance((e.affix ? .15 : DROP_CHANCE) * this.p.s.luck * this.rt.drop)) n = 1;
      for (let i = 0; i < n; i++) this.dropItem(e.x, e.y - e.h / 2, this.rt.grade + (e.boss === 'boss' ? 1 : 0) + (e.affix ? 1 : 0), i, e.id);
    }
    dropItem(x, y, bonus, i, from) {
      if (this.items.length >= ITEM_MAX) { this.gain(3); return null; } const it = this.rollItem(bonus || 0, this.items.map(c => c.id)), sx = clamp(x, 14, W - 14);
      const c = { ...it, uid: ++this.uid, x: sx, y, sx, sy: y, ex: this.lrng.range(60, 300), t0: .6 + (i || 0) * .15, vx: this.lrng.range(-40, 40), vy: 10, r: ITEM_R, soft: .35, t: ITEM_TTL, gates: [], hitT: 0 }; this.items.push(c); this.fx('loot', sx, y); Log.info('LOOT', { event: 'drop', id: c.id, grade: c.grade, from: from || '-', on_field: this.items.length }); return c;
    }
    rollItem(bonus, not) { const p = this.p, full = this.total >= p.s.cap, d = this.lrng.weighted(CD.ITEMS.filter(i => !(not || []).includes(i.id)), i => i.id === 'heal' ? (p.hp >= p.s.maxHp ? 1 : p.hp <= p.s.maxHp * .35 ? 14 : i.w) : i.id === 'ticket' && full ? .5 : i.w), r = this.lrng.next(); return { id: d.id, grade: clamp((r < .82 ? 1 : r < .97 ? 2 : 3) + bonus, 1, 4) }; }
    loot(dt) {
      const b = this.board, D = this.items, floor = DZ - 20;
      for (let i = D.length - 1; i >= 0; i--) {
        const c = D[i]; if (c.t0 > 0) { c.t0 -= dt; const k = clamp(1 - c.t0 / .6, 0, 1), top = Math.min(c.sy, 130) - 50; c.x = c.sx + (c.ex - c.sx) * k; c.y = (1 - k) * (1 - k) * c.sy + 2 * k * (1 - k) * top + k * k * 130; if (c.t0 <= 0) this.fx('hopper', c.x, c.y); continue; }
        let ax = 0, ay = 190; if (b.using) { c.t = ITEM_TTL; if (b.device === 'magnet') { const dx = b.cur.x - c.x, dy = b.cur.y - c.y, d = Math.hypot(dx, dy) || 1, f = d < 170 ? 640 * Math.min(1, d / 18) : 0; ax = dx / d * f; ay += dy / d * f; c.vx *= 1 - 2.4 * dt; c.vy *= 1 - 2 * dt; } else ax = clamp((b.cur.x - 180) / 100, -1, 1) * 380; }
        const py = c.y; c.vx = clamp((c.vx + ax * dt) * (1 - .5 * dt), -330, 330); c.vy = clamp(c.vy + ay * dt, -420, 170); c.x += c.vx * dt; c.y += c.vy * dt;
        if (c.x < c.r) { c.x = c.r; c.vx = Math.abs(c.vx) * .7; } if (c.x > W - c.r) { c.x = W - c.r; c.vx = -Math.abs(c.vx) * .7; } if (c.y < 60) { c.y = 60; c.vy = Math.abs(c.vy) * .4; }
        b.collide(c, (q, v, x, y) => { c.t = ITEM_TTL; this.fx('peg', x, y, { bump: q.type === 'bump' }); }); if (c.y >= floor) { c.y = floor; c.vy = c.vy > 50 ? -c.vy * .3 : 0; c.vx *= 1 - 4 * dt; }
        if (b.jam <= 0) for (const g of b.gates) if ((py - g.y) * (c.y - g.y) <= 0 && py !== c.y && Math.abs(c.x - g.x) <= g.w / 2 && !c.gates.includes(g.id)) { c.gates.push(g.id); g.hit = 1; c.t = ITEM_TTL; this.onGate(c, g); }
        for (let j = 0; j < i; j++) { const o = D[j], dx = c.x - o.x, dy = c.y - o.y; if (o.t0 <= 0 && Math.abs(dx) < 46 && Math.abs(dy) < 30) { const q = (dx >= 0 ? 60 : -60) * dt; c.x = clamp(c.x + q, 24, W - 24); o.x = clamp(o.x - q, 24, W - 24); } }
        { const h = this.heroes.find(h => h.pin && !h.gone && dist2(h.x, h.y, c.x, c.y) < (h.r + ITEM_R) ** 2); if (h) { this.eat(c, h); continue; } }
        c.t -= dt; if (c.t <= 0) { D.splice(i, 1); this.fx('fizzle', c.x, c.y); Log.info('LOOT', { event: 'expired', id: c.id, grade: c.grade }); }
      }
    }
    onGate(c, g) { const b = c.grade, was = c.id; if (g.type === 'swap') { c.id = this.rollItem(0, this.items.map(x => x.id)).id; c.grade = Math.min(4, b + 1); } else c.grade = Math.min(4, b + (g.type === 'up2' ? 2 : 1)); Log.info('GATE', { event: 'pass', type: g.type, id: was === c.id ? was : was + '→' + c.id, grade_before: b, grade_after: c.grade }); this.fx('gate', c.x, c.y, { grade: c.grade, up: c.grade > b, type: g.type }); }
    // 유닛이 전리품에 부딪히면 먹는다. 날아가다 먹으면 등급이 하나 오른다. 효과는 먹은 유닛에게만 적용된다
    eat(c, h) { if (!this.items.includes(c)) return; const b = c.grade; if (h.fly) c.grade = Math.min(4, b + 1); if (c.grade > b) Log.info('GATE', { event: 'flying_catch', id: c.id, grade_before: b, grade_after: c.grade }); this.pick(c, h); }
    // 눌러서 획득하면 고른 유닛, 없으면 가장 가까운 유닛이 먹는다
    eater(x, y) { let t = null, bd = 1e9; for (const h of this.heroes) if (!h.ghost && !h.gone && h.dock) { const d = dist2(h.x, h.y, x, y); if (d < bd) { bd = d; t = h; } } return t || this.heroes.find(h => !h.ghost && !h.gone) || null; }
    tapPick(x, y, h) { let t = null, bd = 28 * 28; for (const c of this.items) { const q = dist2(c.x, c.y + 4, x, y); if (q < bd) { bd = q; t = c; } } if (!t) return false; this.pick(t, h); return true; }
    pick(c, h) { if (!this.items.includes(c)) return; this.items = this.items.filter(o => o !== c); h = h && this.heroes.includes(h) && !h.ghost ? h : this.eater(c.x, c.y); this.apply(c, h); this.fx('pick', c.x, c.y, { item: c, h }); }
    apply(item, h) {
      h = h || this.eater(W / 2, DZ);
      const p = this.p, d = CD.ITEM[item.id], v = d.v[item.grade], b = h && { ...h.m }, was = { hp: p.hp, gold: this.gold }; let note = '';
      if (d.id === 'maxHp') p.m.maxHp += v; else if (d.type === 'stat') { if (h) h.m[d.id] += v; else this.gold += 10 * item.grade; } else if (d.type === 'device') this.board.addEnergy(d.id, v); p.picks[d.id] = (p.picks[d.id] || 0) + 1; p.device = this.board.device; this.recalc();
      switch (d.id) {
        case 'maxHp': case 'heal': this.heal(Math.min(99, v)); if (h) h.hp = this.maxHpOf(h); break; case 'shield': p.armor = Math.min(20, p.armor + v); break; case 'gold': this.gold += v; break; case 'split': if (h) h.split += v; break;
        case 'ticket': if (this.total < p.s.cap) note = this.addHero(this.lrng.pick(this.pool), v).id; else { this.gold += 12 * v; note = 'full_gold'; } break;
        case 'star': { const can = q => !q.ghost && q.star <= v && q.star < CD.STAR_MAX, c = h && can(h) ? h : this.heroes.filter(can).sort((a, z) => z.star - a.star)[0]; if (c) { c.star++; c.r = R0 + c.star - 1; note = c.id + c.star; this.fx('merge', c.x, c.y, { h: c }); } else { this.gold += 20 * v; note = 'none_gold'; } break; }
        case 'bomb': this.bullets.length = 0; this.fx('nuke', W / 2, H / 2); for (const e of this.enemies.slice()) if (e.y > 0) this.damage(e, v * this.diff.env * p.s.dmg ** .5, { raw: 1 }); break;
      }
      this.score += 25 * item.grade; Log.info('PICK', { id: d.id, unit: h ? h.id + h.star : '-', grade: item.grade, value: v, note: note || '-', stat: h && d.id in h.m ? `${b[d.id].toFixed(2)}→${h.m[d.id].toFixed(2)}` : '-', hp: `${was.hp}→${p.hp}`, gold: `${was.gold | 0}→${this.gold | 0}` });
    }

    // ── 스테이지 클리어 → 유물 → 갈림길 ──
    stageClear() { this.mode = 'choose'; this.score += 500 * this.stage; this.relicPick = this.lrng.sample(CD.RELICS.filter(r => !this.has(r.id)), 3).map(r => r.id); this.routePick = ['safe', ...this.lrng.sample(['rich', 'elite', 'rush'], 2)]; Log.info('STAGE', { event: 'clear', stage: this.stage, time: this.stageT, hp: this.p.hp, score: this.score, heroes: this.heroes.filter(h => !h.ghost).map(h => h.id + h.star).join(','), relic_choices: this.relicPick.join(',') || '없음' }); if (this.hooks.clear) this.hooks.clear(); }
    takeRelic(id) { if (!CD.RELIC[id] || this.has(id)) { Log.warn('RELIC', { id, reason: '유효하지_않은_선택' }); return; } const b = this.p.s; this.relics.push(id); this.recalc(); Log.info('RELIC', { id, name: CD.RELIC[id].name, dmg: `${b.dmg.toFixed(2)}→${this.p.s.dmg.toFixed(2)}`, impact: `${b.impact.toFixed(2)}→${this.p.s.impact.toFixed(2)}` }); }
    takeRoute(id) { this.route = CD.ROUTES[id] ? id : 'safe'; this.startStage(this.stage + 1); }

    // 조준 미리보기: 벽과 고체 장치만 계산한 경로
    preview(h, ang, power) {
      const v = VLAUNCH * clamp(power, .15, 1), q = { x: h.x, y: h.y, r: h.r, vx: Math.cos(ang) * v, vy: Math.sin(ang) * v }, out = []; let len = 0, last = 0, enter = h.dock;
      while (len < 620) { const s = Math.hypot(q.vx, q.vy), dt = 5 / (s || 1); if (!enter) q.vy += GRAV * dt; q.vx *= 1 - DRAG * dt; q.vy *= 1 - DRAG * dt; q.x += q.vx * dt; q.y += q.vy * dt; len += 5; if (q.x < h.r || q.x > W - h.r) { q.vx *= -1; q.x = clamp(q.x, h.r, W - h.r); } if (q.y < CEIL + h.r) { q.y = CEIL + h.r; q.vy = Math.abs(q.vy); } if (q.y < DZ - h.r) enter = false; if (q.y > DZ && !enter) { out.push([q.x, q.y]); break; } if (q.y > LINE - 6 - h.r) break; if (!enter) this.board.collide(q, null, true); if (len - last > 15) { last = len; out.push([q.x, q.y]); } } return out;
    }
  }
  Sim.KEEP = ['stage', 'route', 'relics', 'score', 'coins', 'kills', 'walls', 'merges', 'downs', 'bestBounce', 'bestCombo', 'used', 'summons', 'gold', 'charge', 'pool', 'dropN', 'lit', 'upgrades'];
  Object.assign(Sim, { LINE, DZ, PAD, CEIL, SKILL_NEED, REFLICK, ITEM_TTL, FEVER_TIME, GRAV, CELLS });
  CD.Sim = Sim;
})(globalThis.CD = globalThis.CD || {});
