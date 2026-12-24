// VERSION: v4.0.0 — 2026-12-24 — 알까기 타워 디펜스로 개편
// 게임 규칙 전체. 영웅은 "알"이다: 튕겨서 적을 밀치고(알까기), 봉에 튕기며 기세를 쌓고(핀볼), 멈추면 타워로 공격한다.
// 화면/소리는 hooks.fx 이벤트로만 알린다.
(function (CD) {
  'use strict';
  const { W, H, clamp, dist2, Log, Board } = CD, TAU = Math.PI * 2;
  const LINE = 524, PAD = { x: 180, y: 568 }, FLOOR_Y = LINE - 8, CEIL = 34;             // 방어선, 발사대, 알이 움직이는 범위
  const R0 = 13, VLAUNCH = 980, VMAX = 1050, DRAG = .55, DECEL = 190, FLY_MAX = 6, REFLICK = 2.4;
  const KI_MAX = 20, KI_GAIN = .05, KI_DECAY = 1.6, CAP = 8, BENCH_MAX = 4;               // 기세: 1당 피해 +5%, 1.6초마다 1 감소
  const BUNDLE = 3, FLOOR = 470, DROP_TTL = 9, DROP_GAP = 74, QUEUE_MAX = 2, PITY = 16, BASE_DROP = .07;
  const FEVER_TIME = 12, FEVER_CD = 25, COMBO_TIME = 2.5, SKILL_NEED = 100, KO_SPEED = 60, HIT = 1.5, TOWER = .2;   // HIT/TOWER: 알까기와 타워 피해의 비중
  const SUMMON0 = 10, SUMMON_UP = 2;
  // 플리퍼: 축과 끝점(내린 상태/올린 상태)
  const FLIP = [{ x: 92, y: 494, dx: 62, dn: 20, up: -26 }, { x: 268, y: 494, dx: -62, dn: 20, up: -26 }];

  class Sim {
    constructor(o) {
      o = o || {}; this.hooks = o.hooks || {}; this.meta = o.meta || {}; this.seed = o.seed >>> 0; this.charId = CD.CHARS[o.char] ? o.char : 'hana';
      this.rng = new CD.RNG(this.seed); this.lrng = new CD.RNG(this.seed ^ 0x51ED27); this.brng = new CD.RNG(this.seed ^ 0xA7C15); this.frng = new CD.RNG(this.seed ^ 0x33D1);
      Object.assign(this, { t: 0, score: 0, coins: 0, kills: 0, kos: 0, merges: 0, bestBounce: 0, stage: 0, relics: [], route: 'safe', combo: 0, comboT: 0, bestCombo: 0, pity: 0, used: {}, uid: 0, over: false, mode: 'wave', summons: 0, gold: 24 + 8 * (this.meta.energy | 0), charge: 0, splits: 0, heroes: [] });
      const c = CD.CHARS[this.charId];
      this.p = { hp: 0, armor: 0, inv: 0, energy: c.energy, device: 'magnet', picks: {}, m: { dmg: 0, rate: 0, crit: 0, range: 0, expl: 0, chain: 0, impact: 0, push: 0, ki: 0, maxHp: 0 } };
      // 이번 판에 나올 영웅 6종. 종류를 줄여야 합체가 자주 일어난다.
      this.pool = [c.start, ...this.lrng.sample(Object.keys(CD.HEROES).filter(h => h !== c.start), 5)];
      if (o.save) this.load(o.save); else { this.addHero(c.start, 1); if (this.meta.arms) this.addHero(this.lrng.pick(this.pool), 1); }
      this.recalc(); if (!o.save) this.p.hp = this.p.s.maxHp;
      Log.info('RUN', { version: CD.VERSION, seed: this.seed, char: this.charId, pool: this.pool.join(','), hp: this.p.hp, gold: this.gold, resumed: !!o.save });
      this.startStage(o.save ? o.save.stage : 1, true);
    }
    fx(type, x, y, d) { if (this.hooks.fx) this.hooks.fx(type, x, y, d || {}); }
    has(id) { return this.relics.includes(id); }

    // ── 저장: 스테이지 시작 시점 ──
    save() {
      const { hp, armor, energy, device, picks, m } = this.p, o = { v: 2, seed: this.seed, char: this.charId, rng: [this.rng.s, this.lrng.s, this.brng.s, this.frng.s], p: { hp, armor, energy, device, picks, m }, heroes: this.heroes.filter(h => !h.ghost).map(h => ({ id: h.id, star: h.star, x: Math.round(h.x), y: Math.round(h.y), field: h.field })) };
      for (const k of Sim.KEEP) o[k] = this[k]; return o;
    }
    static validSave(s) {
      return !!(s && s.v === 2 && Number.isFinite(s.seed) && CD.CHARS[s.char] && s.stage >= 1 && s.p && s.p.hp > 0 && CD.ROUTES[s.route] && Array.isArray(s.relics) && s.relics.every(r => CD.RELIC[r])
        && Array.isArray(s.rng) && s.rng.length === 4 && Array.isArray(s.pool) && s.pool.every(h => CD.HEROES[h]) && Array.isArray(s.heroes) && s.heroes.every(h => CD.HEROES[h.id] && h.star >= 1 && h.star <= CD.STAR_MAX));
    }
    load(s) {
      s = JSON.parse(JSON.stringify(s)); for (const k of Sim.KEEP) if (k !== 'stage') this[k] = s[k];
      Object.assign(this.p, s.p, { m: Object.assign(this.p.m, s.p.m) }); [this.rng.s, this.lrng.s, this.brng.s, this.frng.s] = s.rng; this.heroes = [];
      for (const h of s.heroes) { const n = this.addHero(h.id, h.star, true); if (h.field) Object.assign(n, { field: true, x: clamp(h.x, R0, W - R0), y: clamp(h.y, CEIL + R0, FLOOR_Y - R0) }); }
    }

    // ── 능력치와 시너지 ──
    traits() { const seen = new Set(), n = {}; for (const h of this.heroes) if (h.field && !h.ghost && !seen.has(h.id)) { seen.add(h.id); const D = CD.HEROES[h.id]; n[D.el] = (n[D.el] || 0) + 1; n[D.cl] = (n[D.cl] || 0) + 1; } return n; }
    recalc() {
      const p = this.p, m = p.m, mt = this.meta, was = p.s ? p.s.on : null, c = CD.CHARS[this.charId], up = 1 + .06 * (mt.dmg | 0);
      const s = { dmg: (1 + m.dmg) * up * (this.has('glass') ? .85 : 1), rate: (1 + m.rate) * (1 + .05 * (mt.rate | 0)), crit: Math.min(.8, .05 + m.crit), range: 1 + Math.min(1, m.range), expl: Math.min(1.2, m.expl), chain: Math.min(.7, m.chain),
        impact: (1 + m.impact) * up * (this.has('glass') ? 2 : 1), push: 1 + Math.min(1.5, m.push), ki: 1, kiMax: KI_MAX + m.ki, area: 1, poison: 1, pow: 1, gold: this.has('piggy') ? 1.4 : 1, luck: (1 + .08 * (mt.luck | 0)) * (this.has('clover') ? 1.4 : 1),
        slow: 0, burn: 0, freeze: 0, spread: 0, multi: 0, keep: 0, maxHp: c.hp + (mt.hp | 0) + m.maxHp, cap: CAP + (this.has('crowd') ? 2 : 0), on: [] };
      this.count = this.traits(); const add = new Set(['slow', 'burn', 'freeze', 'spread', 'multi', 'keep', 'chain']);
      for (const [id, n] of Object.entries(this.count)) for (const k of [2, 3]) if (n >= k) { s.on.push(id + k); for (const [a, v] of Object.entries(CD.TRAITS[id]['n' + k])) s[a] = add.has(a) ? s[a] + v : s[a] * v; }
      s.pow = Math.pow(s.dmg, .6) * Math.pow(s.rate, .6);   // 알까기, 반응, 핀볼도 타워 강화의 일부를 함께 받는다
      p.s = s; p.hp = Math.min(p.hp, s.maxHp);
      if (was) for (const o of s.on) if (!was.includes(o)) { const T = CD.TRAITS[o.slice(0, -1)], k = o.slice(-1); Log.info('SYNERGY', { id: o, effect: T['t' + k], dmg: s.dmg, rate: s.rate, impact: s.impact }); this.fx('synergy', W / 2, 300, { name: `${T.name} ${k}`, need: T['t' + k] }); }
      if (this.board) this.tuneBoard();
    }
    tuneBoard() { const b = this.board, n = 3 + CD.CHARS[this.charId].gates + (this.has('goldpin') ? 1 : 0), w = Board.GATE_W * (1 + .08 * (this.meta.wide | 0)) * (this.has('wide') ? 1.45 : 1); if (b.gateN !== n || b.gateW !== w) { b.gateN = n; b.gateW = w; b.shuffleGates(); } }

    // ── 영웅 ──
    get total() { let n = 0; for (const h of this.heroes) if (!h.ghost) n++; return n; }
    get bench() { return this.heroes.filter(h => !h.field && !h.ghost); }
    get cost() { return SUMMON0 + SUMMON_UP * this.summons; }
    addHero(id, star, quiet) { const h = { uid: ++this.uid, id, star, x: PAD.x, y: PAD.y, vx: 0, vy: 0, r: R0 + star - 1, field: false, fly: false, ki: 0, cd: 0, rest: 0, stun: 0, decay: 0, b: 0, air: 0, gates: [], mine: 0, swing: 0, portal: 0 }; this.heroes.push(h); if (!quiet) Log.debug('HERO', { event: 'join', id, star, total: this.total }); return h; }
    canSummon() { return this.gold >= this.cost && this.total < this.p.s.cap && this.bench.length < BENCH_MAX && !this.over; }
    summon() {
      if (!this.canSummon()) return null; const c = this.cost; this.gold -= c; this.summons++;
      const h = this.addHero(this.lrng.pick(this.pool), this.lrng.chance(.06) ? 2 : 1); this.fx('summon', PAD.x, PAD.y, { h }); Log.info('HERO', { event: 'summon', id: h.id, star: h.star, cost: c, gold_left: Math.floor(this.gold), total: this.total }); return h;
    }
    sell(h) { if (!this.heroes.includes(h) || h.ghost || h.fly || this.total <= 1) return 0; const g = Math.round(6 * Math.pow(2, h.star - 1)); this.heroes = this.heroes.filter(x => x !== h); this.gold += g; this.fx('fizzle', h.x, h.y); Log.info('HERO', { event: 'sell', id: h.id, star: h.star, gold: g }); this.recalc(); return g; }
    canFlick(h) { return !this.over && this.mode !== 'choose' && !h.ghost && !h.fly && h.rest <= 0 && h.stun <= 0 && (h.field || this.bench[0] === h); }
    // power: 0~1
    flick(h, ang, power) {
      if (!this.canFlick(h) || !Number.isFinite(ang + power)) return false;
      const fresh = !h.field, v = VLAUNCH * clamp(power, .15, 1); if (fresh) { h.x = PAD.x; h.y = PAD.y; h.field = true; }
      Object.assign(h, { vx: Math.cos(ang) * v, vy: Math.sin(ang) * v, fly: true, b: 0, air: 0, gates: [], enter: fresh, portal: 0 });
      let n = fresh && this.has('twin') ? 1 : 0; if (this.splits > 0) { this.splits--; n += 2; } this.ghosts(h, n);
      this.fx('launch', h.x, h.y, { h }); Log.debug('FLICK', { id: h.id, star: h.star, power, angle: ang, fresh }); this.recalc(); return true;
    }
    ghosts(h, n) { for (let i = 0; i < n && this.heroes.length < 26; i++) { const a = Math.atan2(h.vy, h.vx) + (i % 2 ? -1 : 1) * (.16 + .1 * (i >> 1)), v = Math.hypot(h.vx, h.vy); this.heroes.push({ ...h, uid: ++this.uid, ghost: true, life: 3.2, gates: h.gates.slice(), vx: Math.cos(a) * v, vy: Math.sin(a) * v, fly: true, field: true }); } }
    kiMul(h) { return 1 + KI_GAIN * h.ki * (h.id === 'berserk' ? 2 : 1); }
    gainKi(h, n) { h.ki = Math.min(this.p.s.kiMax, h.ki + n * this.p.s.ki); }
    starMul(h) { return Math.pow(CD.STAR_MUL, h.star - 1) * (h.ghost ? .6 : 1); }

    // ── 스테이지 진행 ──
    startStage(n, first) {
      this.stage = n; this.def = CD.STAGES[(n - 1) % CD.STAGES.length]; this.diff = CD.difficulty(n); this.rt = CD.ROUTES[this.route]; const p = this.p;
      if (!first) { const b = p.hp; if (this.rt.heal) p.hp = Math.min(p.s.maxHp, p.hp + this.rt.heal); Log.info('STAGE', { event: 'enter', stage: n, route: this.route, hp_before: b, hp_after: p.hp }); }
      this.heroes = this.heroes.filter(h => !h.ghost); for (const h of this.heroes) Object.assign(h, { fly: false, vx: 0, vy: 0, stun: 0, rest: 0 });
      Object.assign(this, { enemies: [], shots: [], bullets: [], beams: [], waves: [], marks: [], flying: [], waiting: [], drops: [], groups: {}, timers: [], balls: [], pin: 0, pinCd: 0, flip: [0, 0], react: {} });
      this.board = new Board(this.brng, { gate: (c, g) => this.onGate(c, g), exit: c => this.onExit(c), peg: (g, c) => this.fx('peg', c.x, c.y, { bump: g.bump }) }, n);
      this.board.energy = p.energy; this.board.device = p.device; this.tuneBoard(); for (const h of this.heroes) if (h.field) this.unstick(h);
      Object.assign(this, { steps: ['wave', 'wave', 'wave', 'mid', 'wave', 'wave', 'boss'], stepI: -1, pend: [], spawnT: 0, restT: 2.2, mode: 'wave', boss: null, stageT: 0, warn: 0 }); p.inv = 0;
      Log.info('STAGE', { event: 'start', stage: n, name: this.def.name, route: this.route, hp_mul: this.diff.hp * this.rt.hp, boss_hp_mul: this.diff.bossHp * this.rt.hp, heroes: this.heroes.map(h => h.id + h.star).join(',') });
      this.fx('stage', W / 2, 330, { n, name: this.def.name }); if (this.hooks.checkpoint) this.hooks.checkpoint(this.save());
    }
    unstick(h) { for (let k = 0; k < 8; k++) for (const q of this.board.pegs) { const dx = h.x - q.x, dy = h.y - q.y, d = Math.hypot(dx, dy) || 1, o = h.r + q.r - d; if (o > 0) { h.x += dx / d * o; h.y += dy / d * o; } } h.x = clamp(h.x, h.r, W - h.r); h.y = clamp(h.y, CEIL + h.r, FLOOR_Y - h.r); }
    nextStep() {
      this.stepI++; const kind = this.steps[this.stepI];
      if (!kind) { this.mode = 'loot'; this.lootT = 0; this.bullets.length = this.beams.length = this.waves.length = 0; this.fx('clear', W / 2, 330); return; }
      if (kind === 'wave') this.genWave(); else { this.restT = 0; this.warn = 2.2; this.pend = [{ boss: kind }]; this.spawnT = 2.2; const d = kind === 'mid' ? CD.MIDS[this.def.mid] : CD.BOSSES[this.def.boss]; this.fx('warning', W / 2, 330, { name: d.name, mid: kind === 'mid' }); }
    }
    genWave() {
      const pool = Object.entries(CD.ENEMIES).filter(([, d]) => d.from <= this.stage), list = [], cnt = {}; let budget = this.diff.budget + this.stepI * 1.5;
      while (budget > 0) { const [id, d] = this.rng.weighted(pool.filter(([, d]) => d.cost <= Math.max(1, budget)), ([, d]) => 1 + (d.from === this.stage ? 1.2 : 0) + (d.cost === 1 ? .8 : 0)); list.push({ id, elite: this.rng.chance(this.diff.elite * this.rt.elite) }); budget -= d.cost; cnt[id] = (cnt[id] || 0) + 1; }
      this.pend = list; this.spawnT = .2; Log.info('WAVE', { stage: this.stage, step: this.stepI + 1, of: this.steps.length, count: list.length, elites: list.filter(e => e.elite).length, mix: Object.entries(cnt).map(([k, v]) => k + ':' + v).join(',') });
    }
    spawn(id, o) {
      o = o || {}; const d = o.boss === 'mid' ? CD.MIDS[id] : o.boss ? CD.BOSSES[id] : CD.ENEMIES[id], mul = o.boss === 'mid' ? this.diff.midHp : o.boss ? this.diff.bossHp : this.diff.hp, r = this.rng;
      const e = { uid: ++this.uid, id, d, boss: o.boss || null, x: o.x || (o.boss ? W / 2 : r.range(30, W - 30)), y: o.y === undefined ? -2 : o.y, z: 0, w: d.w, h: d.h, m: d.m, kx: 0, ky: 0, t: r.range(0, 6), flash: 0, wind: 0, cd: r.range(1.5, 3), spdMul: 1, shield: (d.shield || 0) * mul, dead: false, small: !!o.small, shotI: 0, hitT: {}, slow: 0, freeze: 0, burn: 0, burnD: 0, poison: 0, poisonD: 0, vul: 0, dash: 0 };
      e.maxHp = d.hp * mul * this.rt.hp * (o.small ? .4 : 1); if (o.small) { e.w *= .65; e.h *= .65; e.m *= .6; }
      if (o.elite) { e.affix = r.pick(Object.keys(CD.AFFIXES)); const a = CD.AFFIXES[e.affix]; e.maxHp *= a.hp; e.spdMul = a.spd; if (a.m) e.m *= a.m; if (a.size) { e.w *= a.size; e.h *= a.size; e.scale = a.size; } }
      e.hp = e.maxHp; e.maxShield = e.shield; if (o.boss) { this.boss = e; Log.info('WAVE', { event: o.boss, name: d.name, hp: e.maxHp }); } this.enemies.push(e); return e;
    }
    director(dt) {
      if (this.warn > 0) this.warn -= dt;
      if (this.pend.length) { this.spawnT -= dt; if (this.spawnT <= 0 && this.enemies.length < this.diff.alive) { const n = this.pend.shift(); if (n.boss) this.spawn(n.boss === 'mid' ? this.def.mid : this.def.boss, { boss: n.boss }); else this.spawn(n.id, { elite: n.elite }); this.spawnT = this.diff.interval * this.rng.range(.6, 1.4); } }
      else if (this.restT > 0) { this.restT -= dt; if (this.restT <= 0) this.nextStep(); }
      else { const next = this.steps[this.stepI + 1], cur = this.steps[this.stepI]; if (this.enemies.length <= (next === 'wave' && cur === 'wave' ? 3 : 0)) this.restT = cur === 'boss' ? .8 : 1.4; }
    }

    // ── 메인 스텝(고정 dt=1/60) ──
    step(dt, inp) {
      if (this.over || this.mode === 'choose') return; inp = inp || {}; const p = this.p;
      this.t += dt; this.stageT += dt; if (this.comboT > 0 && (this.comboT -= dt) <= 0) this.combo = 0; p.inv = Math.max(0, p.inv - dt);
      for (let i = this.timers.length - 1; i >= 0; i--) { const t = this.timers[i]; if ((t.t -= dt) <= 0) { this.timers.splice(i, 1); t.fn(); } }
      if (this.mode === 'wave') this.director(dt);
      if (inp.cur) Object.assign(this.board.cur, inp.cur); this.board.step(dt); p.energy = this.board.energy;
      this.marbles(dt); this.fever(dt, inp.flip); this.loot(dt); this.updEnemies(dt); this.towers(dt); this.updShots(dt); this.updBullets(dt);
      this.enemies = this.enemies.filter(e => !e.dead);
      if (this.mode === 'loot') { this.lootT += dt; if ((!(this.flying.length + this.waiting.length + this.board.caps.length + this.drops.length) && this.lootT > 1.2) || this.lootT > 45) this.stageClear(); }
    }

    // ── 알 물리: 발사 → 봉/범퍼/적/다른 알에 튕김 → 멈추면 타워 ──
    marbles(dt) {
      const s = this.p.s;
      for (const h of this.heroes.slice()) {
        if (!h.field) continue; h.rest = Math.max(0, h.rest - dt); h.stun = Math.max(0, h.stun - dt); h.swing = Math.max(0, h.swing - dt); h.portal = Math.max(0, h.portal - dt);
        if (h.ghost && (h.life -= dt) <= 0) { h.gone = true; this.fx('fizzle', h.x, h.y); continue; }
        if (!h.fly) { if (h.ki > 0 && (h.decay += dt * (1 - s.keep)) > KI_DECAY) { h.decay = 0; h.ki = Math.max(0, h.ki - 1); } continue; }
        h.air += dt; const n = Math.max(1, Math.ceil(Math.hypot(h.vx, h.vy) * dt / 6)); for (let i = 0; i < n && h.fly && !h.gone; i++) this.moveMarble(h, dt / n);
        const v = Math.hypot(h.vx, h.vy), k = Math.max(0, v - DECEL * dt) / (v || 1) * (1 - DRAG * dt); h.vx *= k; h.vy *= k;
        if (this.has('homing') && v > 120) { let t = null, bd = 150 * 150; for (const e of this.enemies) { const d = dist2(e.x, e.y - e.h / 2, h.x, h.y); if (!e.dead && d < bd && !(h.last === e.uid)) { bd = d; t = e; } } if (t) { const a = Math.atan2(t.y - t.h / 2 - h.y, t.x - h.x); h.vx += Math.cos(a) * 520 * dt; h.vy += Math.sin(a) * 520 * dt; } }
        if ((v < 26 || h.air > FLY_MAX) && !h.gone) this.settle(h);
      }
      if (this.heroes.some(h => h.gone)) { this.heroes = this.heroes.filter(h => !h.gone); }
    }
    settle(h) {
      if (h.y > FLOOR_Y - h.r) h.y = FLOOR_Y - h.r; h.fly = false; h.enter = false; h.vx = h.vy = 0; h.rest = REFLICK; h.decay = 0; this.unstick(h);
      if (h.ghost) { h.gone = true; this.fx('fizzle', h.x, h.y); return; }
      if (this.has('quake')) this.boom(h.x, h.y, 62, CD.HEROES[h.id].hit * 1.2 * this.starMul(h) * this.p.s.impact, 60);
      this.fx('land', h.x, h.y, { ki: h.ki }); Log.debug('FLICK', { event: 'settle', id: h.id, bounces: h.b, ki: h.ki });
    }
    bounce(h, x, y, n) {
      // 좁은 틈에 끼어 떨리는 튕김은 세지 않는다
      if (h.bt && this.t - h.bt < .045 && dist2(h.x, h.y, h.bx, h.by) < 60) { h.vx *= .9; h.vy *= .9; return; } h.bt = this.t; h.bx = h.x; h.by = h.y;
      h.b++; this.gainKi(h, n); if (this.has('snow')) h.r = Math.min(R0 + h.star + 9, h.r + .7); if (!h.ghost) this.bestBounce = Math.max(this.bestBounce, h.b);
      if (!h.ghost && h.b % 10 === 0) { this.gain(4 + h.b / 5); this.fx('combo', h.x, h.y - 20, { n: h.b }); }
    }
    moveMarble(h, dt) {
      const b = this.board, py = h.y; h.x += h.vx * dt; h.y += h.vy * dt; if (this.has('snow') === false) h.r = R0 + h.star - 1;
      if (h.x < h.r) { h.x = h.r; h.vx = Math.abs(h.vx) * .92; this.bounce(h, h.x, h.y, 1); this.fx('peg', h.x, h.y); } else if (h.x > W - h.r) { h.x = W - h.r; h.vx = -Math.abs(h.vx) * .92; this.bounce(h, h.x, h.y, 1); this.fx('peg', h.x, h.y); }
      if (h.y < CEIL + h.r) { h.y = CEIL + h.r; h.vy = Math.abs(h.vy) * .92; this.bounce(h, h.x, h.y, 1); this.fx('peg', h.x, h.y); }
      if (h.enter) { if (h.y < FLOOR_Y - h.r) h.enter = false; else if (h.vy > -30) h.vy = -160; } else if (h.y > FLOOR_Y - h.r) { h.y = FLOOR_Y - h.r; h.vy = -Math.abs(h.vy) * .8; this.bounce(h, h.x, h.y, 1); this.fx('peg', h.x, h.y); }
      const hitC = (q, e, add) => { const dx = h.x - q.x, dy = h.y - q.y, rr = h.r + q.r, d2 = dx * dx + dy * dy; if (d2 >= rr * rr) return false; const d = Math.sqrt(d2) || .01, nx = dx / d, ny = dy / d, vn = h.vx * nx + h.vy * ny; h.x = q.x + nx * rr; h.y = q.y + ny * rr; if (vn >= 0) return false; h.vx -= (1 + e) * vn * nx; h.vy -= (1 + e) * vn * ny; if (add) { h.vx += nx * add; h.vy += ny * add; } const v = Math.hypot(h.vx, h.vy); if (v > VMAX) { h.vx *= VMAX / v; h.vy *= VMAX / v; } q.hit = 1; return -vn > 18; };
      for (const q of b.pegs) if (hitC(q, q.bump ? 1 : .84, q.bump ? 170 : 0)) { this.bounce(h, q.x, q.y, q.bump ? 2 : 1); if (q.bump) this.gain(.5); this.fx('peg', q.x, q.y, { bump: q.bump }); }
      for (const q of b.targets) if (hitC(q, .9, 40)) { this.bounce(h, q.x, q.y, 1); this.hitTarget(q); }
      for (const q of b.boosts) if (dist2(h.x, h.y, q.x, q.y) < 500 && h.boost !== q) { h.boost = q; const v = Math.hypot(h.vx, h.vy) || 1, k = Math.min(VMAX, v * 1.35 + 260) / v; h.vx *= k; h.vy *= k; this.gainKi(h, 2); this.fx('boost', q.x, q.y); } else if (h.boost === q && dist2(h.x, h.y, q.x, q.y) > 900) h.boost = null;
      if (b.portals.length && h.portal <= 0) for (let i = 0; i < 2; i++) if (dist2(h.x, h.y, b.portals[i].x, b.portals[i].y) < 260) { const o = b.portals[1 - i]; this.fx('portal', h.x, h.y); h.x = o.x; h.y = o.y; h.portal = .7; this.gainKi(h, 3); this.fx('portal', h.x, h.y); break; }
      if (b.jam <= 0) for (const g of b.gates) if ((py - g.y) * (h.y - g.y) <= 0 && py !== h.y && Math.abs(h.x - g.x) <= g.w / 2 && !h.gates.includes(g.id)) { h.gates.push(g.id); g.hit = 1; const n = g.type === 'up2' ? 8 : 4; this.gainKi(h, n); if (g.type === 'swap' && !h.ghost) this.ghosts(h, 2); this.fx('mgate', h.x, h.y, { n, split: g.type === 'swap' && !h.ghost }); }
      // 다른 알: 합체, 원소 반응, 밀어내기
      for (const o of this.heroes) {
        if (o === h || !o.field || o.gone || h.gone || o.enter || h.enter) continue; const dx = h.x - o.x, dy = h.y - o.y, rr = h.r + o.r, d2 = dx * dx + dy * dy; if (d2 >= rr * rr) continue;
        if (h.ghost && o.ghost) continue;
        if (!h.ghost && !o.ghost && h.id === o.id && h.star === o.star && h.star < CD.STAR_MAX) { this.merge(h, o); return; }
        const d = Math.sqrt(d2) || .01, nx = dx / d, ny = dy / d, ov = rr - d, rv = (h.vx - o.vx) * nx + (h.vy - o.vy) * ny; h.x += nx * ov; h.y += ny * ov; if (rv >= 0) continue;
        const mh = CD.HEROES[h.id].m, mo = CD.HEROES[o.id].m, j = -1.9 * rv / (1 / mh + 1 / mo); h.vx += nx * j / mh; h.vy += ny * j / mh; o.vx -= nx * j / mo; o.vy -= ny * j / mo;
        if (!o.fly && Math.hypot(o.vx, o.vy) > 40) Object.assign(o, { fly: true, air: 0, b: 0, gates: [] }); this.gainKi(h, 2); this.gainKi(o, 2); h.b++; this.fx('clack', (h.x + o.x) / 2, (h.y + o.y) / 2);
        this.reaction(h, o);
      }
      for (const e of this.enemies) if (!e.dead && e.y > 4) this.strike(h, e);
      for (const c of [...b.caps, ...this.drops]) { const dx = c.x - h.x, dy = c.y - h.y, d = Math.hypot(dx, dy); if (d < h.r + 12 && d > 0) { c.vx += dx / d * 150; c.vy += dy / d * 90 - 30; if (!c.boosted && !h.enter) { c.boosted = 1; const g = c.item.grade; c.item.grade = Math.min(4, g + 1); if (c.item.grade > g) { Log.info('GATE', { event: 'marble_hit', id: c.item.id, group: c.item.g, grade_before: g, grade_after: c.item.grade }); this.fx('gate', c.x, c.y, { grade: c.item.grade, up: true, type: 'up1' }); } } } }
    }
    merge(h, o) {
      o.star++; o.ki = Math.min(this.p.s.kiMax, Math.max(h.ki, o.ki) + 6); o.r = R0 + o.star - 1; o.stun = 0; o.rest = .4; h.gone = true; this.merges++; if (o.fly) { o.vx *= .3; o.vy *= .3; }
      const dmg = CD.HEROES[o.id].hit * 1.6 * this.starMul(o) * this.p.s.impact * this.p.s.pow; this.boom(o.x, o.y, 84, dmg, 210); this.fx('merge', o.x, o.y, { h: o }); this.score += 100 * o.star;
      Log.info('HERO', { event: 'merge', id: o.id, star: `${o.star - 1}→${o.star}`, blast: dmg }); this.timers.push({ t: .001, fn: () => this.recalc() });
    }
    reaction(a, b) {
      const A = CD.HEROES[a.id].el, B = CD.HEROES[b.id].el; if (A === B) return; const k = CD.reactKey(A, B), R = CD.REACT[k]; if ((this.react[k] || 0) > this.t) return; this.react[k] = this.t + 1.2;
      const x = (a.x + b.x) / 2, y = (a.y + b.y) / 2, dmg = R.dmg * 22 * Math.max(this.starMul(a), this.starMul(b)) * this.p.s.pow, r = R.r * this.p.s.area; let n = 0;
      for (const e of this.enemies) if (!e.dead && dist2(e.x, e.y - e.h / 2, x, y) < (r + e.w / 2) * (r + e.w / 2)) { n++; if (R.knock) this.knock(e, e.x - x, e.y - e.h / 2 - y, R.knock); if (R.vul) e.vul = R.vul; if (R.slow) e.slow = R.slow; if (R.freeze) e.freeze = Math.max(e.freeze, R.freeze * (e.boss ? .3 : 1)); if (R.burn) this.ignite(e, dmg * .4, R.burn); if (R.poison) this.envenom(e, dmg * .3, R.poison); if (R.chain) this.fx('chain', x, y, { x2: e.x, y2: e.y - e.h / 2 }); this.damage(e, dmg, { raw: 1 }); }
      this.fx('react', x, y, { name: R.name, r, col: R.col }); Log.info('SYNERGY', { event: 'reaction', id: k, dmg, targets: n });
    }
    // 알까기 타격
    strike(h, e) {
      const cy = e.y - e.h / 2, hw = e.w / 2, hh = e.h / 2, nxp = clamp(h.x, e.x - hw * .8, e.x + hw * .8), nyp = clamp(h.y, cy - hh * .8, cy + hh * .8), dx = h.x - nxp, dy = h.y - nyp, d = Math.hypot(dx, dy); if (d >= h.r) return;
      const nx = d ? dx / d : 0, ny = d ? dy / d : 1, v = Math.hypot(h.vx, h.vy), vn = h.vx * nx + h.vy * ny; h.x = nxp + nx * h.r; h.y = nyp + ny * h.r; if (vn >= 0) return;
      const D = CD.HEROES[h.id], S = this.p.s; if (e.hitT[h.uid] > this.t) { h.vx -= 1.6 * vn * nx; h.vy -= 1.6 * vn * ny; return; } e.hitT[h.uid] = this.t + .12; h.last = e.uid;
      const dmg = D.hit * HIT * this.starMul(h) * clamp(v / 480, .35, 1.7) * this.kiMul(h) * S.impact * S.pow; this.knock(e, -nx, -ny, -vn * 1.15 * D.m * S.push, D.m);
      if (e.m > 1.2 || e.hp > dmg) { const k = Math.min(1, e.m / (D.m + e.m) + .35); h.vx -= (1 + k * .75) * vn * nx; h.vy -= (1 + k * .75) * vn * ny; } else { h.vx *= .88; h.vy *= .88; }   // 가벼운 적은 뚫고 지나간다
      this.bounce(h, h.x, h.y, 1); this.addCharge(1.2); this.element(e, D, dmg); this.fx('strike', nxp, nyp, { v, amt: dmg, big: v > 520 }); this.damage(e, dmg, { x: nxp, y: nyp, imp: 1 });
    }
    knock(e, dx, dy, f, m) { const d = Math.hypot(dx, dy) || 1, k = f / (1 + e.m) * (e.boss ? .5 : 2.7); e.kx += dx / d * k; e.ky += dy / d * k; const v = Math.hypot(e.kx, e.ky); if (v > 760) { e.kx *= 760 / v; e.ky *= 760 / v; } }
    ignite(e, d, t) { e.burn = Math.max(e.burn, t); e.burnD = Math.max(e.burnD, d); }
    envenom(e, d, t) { e.poison = Math.max(e.poison, t); e.poisonD = Math.max(e.poisonD, d * this.p.s.poison); }
    element(e, D, dmg) { const s = this.p.s; if (D.poison) this.envenom(e, dmg * .35, 3); if (s.burn) this.ignite(e, dmg * .18, 2.5); if (s.slow || D.el === 'ice') e.slow = Math.max(e.slow, 1.4); if (s.freeze && this.frng.chance(s.freeze)) e.freeze = Math.max(e.freeze, e.boss ? .25 : 1.2); }

    // ── 777 표적 → 핀볼 피버 ──
    feverNeed() { return this.has('fever') ? 2 : 3; }
    hitTarget(q) {
      q.hit = 1; if (q.on || this.pin > 0 || this.pinCd > 0) return; q.on = true; const n = this.board.targets.filter(t => t.on).length; this.gain(2); this.fx('target', q.x, q.y, { n, need: this.feverNeed() }); Log.info('FEVER', { event: 'target', lit: n, need: this.feverNeed() }); if (n >= this.feverNeed()) this.startFever();
    }
    startFever() { this.pin = FEVER_TIME; this.balls = []; for (const t of this.board.targets) t.on = false; for (let i = 0; i < 6; i++) this.timers.push({ t: i * .45, fn: () => { if (this.pin > 0) this.balls.push({ x: 60 + this.frng.range(0, 240), y: 60, vx: this.frng.range(-90, 90), vy: 60, r: 8, hits: 0, hitT: {} }); } }); this.fx('fever', W / 2, 300); Log.info('FEVER', { event: 'start', sec: FEVER_TIME, balls: 6 }); }
    fever(dt, flip) {
      const f = flip || [0, 0]; for (const i of [0, 1]) this.flip[i] = clamp(this.flip[i] + (f[i] ? dt / .06 : -dt / .12), 0, 1); if (this.pin <= 0) { this.pinCd = Math.max(0, this.pinCd - dt); return; }
      this.pin -= dt; const b = this.board, seg = (B, x0, y0, x1, y1, kick) => { const ax = x1 - x0, ay = y1 - y0, L2 = ax * ax + ay * ay, t = clamp(((B.x - x0) * ax + (B.y - y0) * ay) / L2, 0, 1), dx = B.x - x0 - ax * t, dy = B.y - y0 - ay * t, d = Math.hypot(dx, dy); if (d >= B.r + 4) return; let nx = dx / (d || 1), ny = dy / (d || 1); if (ny > 0) { nx = -nx; ny = -ny; } B.x = x0 + ax * t + nx * (B.r + 4); B.y = y0 + ay * t + ny * (B.r + 4); const vn = B.vx * nx + B.vy * ny; if (vn < 0) { B.vx -= 1.35 * vn * nx; B.vy -= 1.35 * vn * ny; } if (kick) { B.vy = -640 - t * 160; B.vx += (180 - B.x) * 1.2 + (t - .5) * ax * 2.4; this.fx('flip', B.x, B.y); } };
      for (const B of this.balls) for (let k = 0; k < 3; k++) {
        const h = dt / 3; B.vy += 430 * h; B.x += B.vx * h; B.y += B.vy * h; if (B.x < B.r) { B.x = B.r; B.vx = Math.abs(B.vx) * .85; } if (B.x > W - B.r) { B.x = W - B.r; B.vx = -Math.abs(B.vx) * .85; } if (B.y < CEIL + B.r) { B.y = CEIL + B.r; B.vy = Math.abs(B.vy) * .8; }
        for (const q of [...b.pegs, ...b.targets]) { const dx = B.x - q.x, dy = B.y - q.y, rr = B.r + q.r, d2 = dx * dx + dy * dy; if (d2 >= rr * rr) continue; const d = Math.sqrt(d2) || .01, nx = dx / d, ny = dy / d, vn = B.vx * nx + B.vy * ny; B.x = q.x + nx * rr; B.y = q.y + ny * rr; if (vn < 0) { const e = q.bump ? 1 : .6; B.vx -= (1 + e) * vn * nx; B.vy -= (1 + e) * vn * ny; if (q.bump) { B.vx += nx * 190; B.vy += ny * 190; this.gain(.5); } B.vx += this.frng.range(-8, 8); q.hit = 1; this.fx('peg', q.x, q.y, { bump: q.bump }); } }
        for (const e of this.enemies) { if (e.dead || e.y < 6) continue; const cy = e.y - e.h / 2, dx = B.x - e.x, dy = B.y - cy, rx = e.w / 2 + B.r, ry = e.h / 2 + B.r, q = (dx / rx) ** 2 + (dy / ry) ** 2; if (q >= 1) continue; const l = Math.hypot(dx, dy) || 1, nx = dx / l, ny = dy / l, vn = B.vx * nx + B.vy * ny; if (vn < 0) { B.vx -= 1.8 * vn * nx; B.vy -= 1.8 * vn * ny; } if (e.hitT['b' + B.r] > this.t) continue; e.hitT['b' + B.r] = this.t + .1; const dmg = 20 * this.diff.hp * this.p.s.impact ** .5; this.knock(e, -nx, -ny, 260); this.fx('strike', B.x, B.y, { v: 300, amt: dmg }); this.damage(e, dmg, { raw: 1, x: B.x, y: B.y }); }
        seg(B, 0, 448, FLIP[0].x, FLIP[0].y); seg(B, W, 448, FLIP[1].x, FLIP[1].y);
        FLIP.forEach((F, i) => { const u = this.flip[i], y = F.y + F.dn + (F.up - F.dn) * u; seg(B, F.x, F.y, F.x + F.dx, y, f[i] && u < 1); });
        const v = Math.hypot(B.vx, B.vy); if (v > 820) { B.vx *= 820 / v; B.vy *= 820 / v; }
      }
      const n = this.balls.length; this.balls = this.balls.filter(B => B.y < LINE + 14); if (this.balls.length < n) this.fx('drain', 180, LINE);
      if (this.pin <= 0 || (this.pin < FEVER_TIME - 3.2 && !this.balls.length)) { this.pin = 0; this.pinCd = FEVER_CD; for (const B of this.balls) this.fx('fizzle', B.x, B.y); this.balls = []; this.fx('feverEnd', 0, 0); Log.info('FEVER', { event: 'end' }); }
    }

    // ── 대장 필살기 ──
    addCharge(n) { this.charge = Math.min(SKILL_NEED, this.charge + n); }
    skill() {
      if (this.charge < SKILL_NEED || this.over || this.mode === 'choose') return false; this.charge = 0; const id = this.charId; Log.info('SKILL', { char: id, name: CD.CHARS[id].skill, enemies: this.enemies.length }); this.fx('skill', W / 2, 300, { name: CD.CHARS[id].skill });
      if (id === 'hana') { this.heroes.filter(h => h.field && !h.ghost && !h.fly).forEach((h, i) => { let t = null, bd = 1e9; for (const e of this.enemies) { const d = dist2(e.x, e.y, h.x, h.y) + e.uid % 7 * 900; if (d < bd && e.y > 20) { bd = d; t = e; } } h.rest = h.stun = 0; this.gainKi(h, 6); this.timers.push({ t: i * .07, fn: () => { if (h.field && !h.fly) this.flick(h, t ? Math.atan2(t.y - t.h / 2 - h.y, t.x - h.x) : -Math.PI / 2, 1); } }); }); }
      else if (id === 'dol') { for (let i = 0; i < 26; i++) this.timers.push({ t: i * .07, fn: () => { const y = LINE - i * 20; if (!i) this.fx('bowl', 180, y, { r: 46 }); for (const e of this.enemies) if (!e.dead && Math.abs(e.x - 180) < 74 + e.w / 2 && Math.abs(e.y - e.h / 2 - y) < 50 && !e.bowled) { e.bowled = 1; this.timers.push({ t: 1.5, fn: () => { e.bowled = 0; } }); this.knock(e, e.x - 180 || 1, -60, 1500); this.damage(e, 60 * this.diff.hp * this.p.s.impact ** .5, { raw: 1 }); } } }); }
      else this.startFever(); return true;
    }

    // ── 타워 공격 ──
    towers(dt) {
      const s = this.p.s, field = this.heroes.filter(h => h.field && !h.fly && !h.ghost && h.stun <= 0), auras = field.filter(h => CD.HEROES[h.id].aura);
      for (const h of field) {
        const D = CD.HEROES[h.id]; let ad = 1, ar = 1; for (const a of auras) if (a !== h && dist2(a.x, a.y, h.x, h.y) < 95 * 95) { const A = CD.HEROES[a.id].aura, k = 1 + .25 * (a.star - 1); if (A.dmg) ad += A.dmg * k; if (A.rate) ar += A.rate * k; } h.buff = ad > 1 || ar > 1;
        if (D.gold && (h.mine += dt) > D.gold) { h.mine = 0; this.gain(3 * h.star); this.fx('coin', h.x, h.y - 16, { n: 3 * h.star }); }
        h.cd -= dt; if (h.cd > 0) continue; const R = D.range * s.range, near = []; for (const e of this.enemies) if (!e.dead && e.y > 12) { const d = Math.hypot(e.x - h.x, e.y - e.h / 2 - h.y) - e.w / 2; if (d < R) near.push([e, d]); } if (!near.length) { h.cd = .08; continue; }
        near.sort((a, b) => b[0].y - a[0].y); const e = near[0][0], cy = e.y - e.h / 2, dmg = D.dmg * TOWER * this.starMul(h) * this.kiMul(h) * s.dmg * ad; h.cd = 1 / (D.rate * s.rate * ar); h.ang = Math.atan2(cy - h.y, e.x - h.x); h.swing = .14;
        const shot = (a, o) => this.shots.push(Object.assign({ x: h.x + Math.cos(a) * h.r, y: h.y + Math.sin(a) * h.r, vx: Math.cos(a) * 460, vy: Math.sin(a) * 460, dmg, D, life: R / 460 + .5, kind: D.el, pierce: 0, area: 0, t: e, hit: [], r: 4 }, o));
        switch (D.atk) {
          case 'shot': for (let i = 0; i <= (D.cl === 'ranger' ? s.multi : 0); i++) shot(h.ang + i * .18); break;
          case 'pierce': for (let i = 0; i <= s.multi; i++) { const a = h.ang + i * .1; shot(a, { vx: Math.cos(a) * 760, vy: Math.sin(a) * 760, life: 1, pierce: 99, t: null, kind: 'laser' }); } break;
          case 'blast': shot(h.ang, { vx: Math.cos(h.ang) * 300, vy: Math.sin(h.ang) * 300, life: 2, area: D.area * s.area, kind: 'rocket' }); break;
          case 'melee': for (const [q] of near.slice(0, 3)) { this.element(q, D, dmg); if (D.knock) this.knock(q, q.x - h.x, q.y - q.h / 2 - h.y, D.knock * s.push); this.damage(q, dmg); } this.fx('slash', h.x, h.y, { a: h.ang, r: Math.min(R, 60), col: CD.TRAITS[D.el].lit }); break;
          case 'nova': for (const [q] of near) { q.slow = Math.max(q.slow, 2); this.element(q, D, dmg); this.damage(q, dmg); } this.fx('nova', h.x, h.y, { r: R }); break;
          case 'chain': { let x = h.x, y = h.y; near.slice(0, 3 + s.multi).forEach(([q], i) => { this.fx('chain', x, y, { x2: q.x, y2: q.y - q.h / 2 }); x = q.x; y = q.y - q.h / 2; this.element(q, D, dmg); this.damage(q, dmg * Math.pow(.8, i)); }); break; }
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
          q.hit.push(e.uid); this.element(e, q.D, q.dmg); this.damage(e, q.dmg, { x: q.x, y: q.y }); if (s.expl) this.boom(q.x, q.y, 26 * s.area, q.dmg * s.expl, 0, null, 1); if (q.pierce-- <= 0) { gone = true; break; }
        }
        if (!gone) a[n++] = q;
      } a.length = n;
    }
    boom(x, y, r, dmg, knock, D, small) { this.fx('boom', x, y, { r, small }); for (const e of this.enemies) if (!e.dead && e.y > 0) { const dx = Math.max(0, Math.abs(e.x - x) - e.w / 2), dy = Math.max(0, Math.abs(e.y - e.h / 2 - y) - e.h / 2); if (dx * dx + dy * dy < r * r) { if (knock) this.knock(e, e.x - x, e.y - e.h / 2 - y, knock); if (D) this.element(e, D, dmg); this.damage(e, dmg, { raw: 1 }); } } }
    damage(e, amt, o) {
      o = o || {}; if (e.dead || !(amt > 0)) return; const s = this.p.s; let crit = false; if (e.vul > 0) amt *= 1.4; if (!o.dot && !o.raw && this.frng.chance(s.crit)) { crit = true; amt *= 2; }
      if (e.shield > 0 && !o.dot) { e.shield -= amt * (o.imp ? 2 : 1); this.fx('clank', e.x, e.y - 4); if (e.shield > 0) return; e.shield = 0; this.fx('break', e.x, e.y - e.h / 2); return; }   // 방패는 알까기에 약하다
      e.hp -= amt; if (!o.dot) { e.flash = .07; this.fx('hit', o.x || e.x, o.y || e.y - e.h / 2, { amt, crit, imp: o.imp }); } if (!e.boss && this.has('reaper') && e.hp < e.maxHp * .15) e.hp = 0;
      if (e.hp <= 0) this.kill(e); else if (!o.raw && !o.dot && s.chain && this.frng.chance(s.chain)) { let t = null, bd = 130 * 130; for (const x of this.enemies) if (x !== e && !x.dead) { const d = dist2(x.x, x.y, e.x, e.y); if (d < bd) { bd = d; t = x; } } if (t) { this.fx('chain', e.x, e.y - e.h / 2, { x2: t.x, y2: t.y - t.h / 2 }); this.damage(t, amt * .6, { raw: 1 }); } }
    }
    gain(n) { this.gold += n * this.p.s.gold; }
    heal(n) { const p = this.p, b = p.hp; p.hp = Math.min(p.s.maxHp, p.hp + n); if (p.hp > b) this.fx('heal', PAD.x, PAD.y - 30); }
    kill(e, ko) {
      if (e.dead) return; e.dead = true; this.kills++; this.combo++; this.comboT = COMBO_TIME; this.bestCombo = Math.max(this.bestCombo, this.combo); const s = this.p.s;
      this.score += Math.round(e.d.pts * (e.affix ? 3 : 1) * (ko ? 2 : 1) * (1 + Math.min(2, this.combo * .03))); this.gain(e.d.gold * (e.small ? .4 : 1) * (e.affix ? 2.5 : 1) * (ko ? 2 : 1)); this.addCharge(e.boss ? 30 : 2.2);
      this.coins += (e.boss === 'boss' ? 40 + this.stage * 10 : e.boss ? 18 : e.affix ? 5 : 1) * this.rt.coin; this.fx(ko ? 'ko' : 'kill', clamp(e.x, 14, W - 14), e.y - e.h / 2, { e }); if (ko) { this.kos++; Log.debug('KO', { id: e.id, x: e.x, y: e.y }); }
      if (e.id === 'split' && !e.small && !ko) for (const o of [-12, 12]) this.timers.push({ t: .01, fn: () => { if (this.mode === 'wave') this.spawn('split', { small: 1, x: clamp(e.x + o, 12, W - 12), y: e.y }); } });
      if (e.affix === 'blast' || this.has('firework')) { const x = e.x, y = e.y - e.h / 2; this.timers.push({ t: .05, fn: () => this.boom(x, y, 46, e.maxHp * .35, 150, null, 1) }); }
      if (s.spread && e.poison > 0) for (const o of this.enemies) if (!o.dead && dist2(o.x, o.y, e.x, e.y) < 90 * 90) this.envenom(o, e.poisonD / s.poison, 3);
      if (e.boss) { this.boss = null; this.bullets.length = this.beams.length = this.waves.length = 0; if (e.boss === 'boss') for (const o of this.enemies) if (!o.dead) { o.dead = true; this.fx('kill', o.x, o.y - o.h / 2, { e: o }); } }
      this.rollLoot(e);
    }

    // ── 몬스터 ──
    updEnemies(dt) {
      const list = this.enemies, blocks = this.heroes.filter(h => h.field && !h.fly && !h.ghost);
      for (const e of list) {
        if (e.dead) continue; const d = e.d; e.t += dt; for (const k of ['flash', 'slow', 'freeze', 'vul']) if (e[k] > 0) e[k] = Math.max(0, e[k] - dt);
        if (e.burn > 0) { e.burn -= dt; this.damage(e, e.burnD * dt, { dot: 1 }); } else e.burnD = 0; if (e.poison > 0) { e.poison -= dt; this.damage(e, e.poisonD * dt, { dot: 1 }); } else e.poisonD = 0; if (e.dead) continue;
        if (e.affix === 'regen' && e.hp < e.maxHp) e.hp = Math.min(e.maxHp, e.hp + e.maxHp * .03 * dt); if (e.boss && !e.raged && e.hp < e.maxHp * .5) { e.raged = 1; this.fx('rage', e.x, e.y - e.h); }
        let sp = d.spd * e.spdMul * this.diff.speed * this.rt.speed * (e.y < e.h ? 1.8 : 1) * (e.slow > 0 ? .55 : 1) * (this.pin > 0 ? .5 : 1), vx = 0;
        if (e.freeze > 0) sp = 0; if (d.ai === 'hop') e.z = e.freeze > 0 ? 0 : Math.abs(Math.sin(e.t * 4)) * (e.boss ? 14 : 8); if (d.ai === 'fly') vx = Math.sin(e.t * 1.3 + e.uid) * 26; if (e.boss) vx = Math.sin(e.t * .5) * 34;
        // 멈춘 영웅 알과 몸싸움: 느려지고 옆으로 비켜 간다. 전사는 더 강하게 막는다.
        if (d.ai !== 'fly') for (const h of blocks) { const dx = e.x - h.x, dy = e.y - 8 - h.y; if (Math.abs(dx) < e.w / 2 + h.r && Math.abs(dy) < 16) { const w = CD.HEROES[h.id].cl === 'warrior'; sp *= h.id === 'knight' ? .1 : w ? .25 : .45; vx += (dx >= 0 ? 1 : -1) * 14; if (!w && (h.press = (h.press || 0) + dt) > .8) { h.press = 0; h.ki = Math.max(0, h.ki - 1); } } }
        if (e.dash > 0) { e.dash -= dt; sp = e.freeze > 0 ? 0 : 170; }
        else if (e.wind > 0) { e.wind -= dt; sp *= .2; if (e.wind <= 0) { this.attack(e, e.next); e.cd = d.cd * this.diff.cd * (e.raged ? .7 : 1) * this.rng.range(.85, 1.25); } }
        else if (d.shots && e.freeze <= 0 && e.y > e.h && (this.mode === 'wave')) { e.cd -= dt; if (e.cd <= 0) { e.next = e.boss ? d.shots[e.shotI++ % d.shots.length] : this.rng.pick(d.shots); e.wind = e.next === 'snipe' ? 1 : .55; if (e.next === 'snipe') { e.aim = this.aimAt(e); this.marks.push({ type: 'line', e, a: e.aim, t: e.wind }); } this.fx('tell', e.x, e.y - e.h - 6, { boss: !!e.boss }); } }
        const kv = Math.hypot(e.kx, e.ky); e.x += (vx + e.kx) * dt; e.y += (sp + e.ky) * dt; const k = Math.exp(-2.5 * dt); e.kx *= k; e.ky *= k; if (e.boss && e.y < e.h && e.ky < 0) e.ky = 0;
        // 장외 KO: 세게 밀려 판 옆으로 나가면 즉시 처치
        if (!e.boss && e.ky < -KO_SPEED && e.y < 4) { this.kill(e, true); continue; }
        const m = e.w * .3; if (e.x < m || e.x > W - m) { if (!e.boss && Math.abs(e.kx) > KO_SPEED && e.y > 10) { this.kill(e, true); continue; } e.x = clamp(e.x, m, W - m); e.kx *= -.4; }
        // 당구: 밀려난 적이 다른 적을 친다
        if (kv > 110) for (const o of list) if (o !== e && !o.dead && Math.abs(o.x - e.x) < (o.w + e.w) * .42 && Math.abs(o.y - o.h / 2 - e.y + e.h / 2) < (o.h + e.h) * .42 && !(o.hitT['e' + e.uid] > this.t)) { o.hitT['e' + e.uid] = e.hitT['e' + o.uid] = this.t + .5; const dx = o.x - e.x, dy = o.y - e.y; this.knock(o, dx, dy, kv * .8 * (1 + Math.min(e.m, 4))); e.kx *= .5; e.ky *= .5; this.fx('clack', (e.x + o.x) / 2, (e.y + o.y) / 2 - 8); this.damage(o, kv * .06 * this.diff.hp * this.p.s.impact ** .5, { raw: 1 }); }
        for (const o of list) if (o.uid < e.uid && !o.dead && !o.boss && !e.boss && Math.abs(o.x - e.x) < (o.w + e.w) * .4 && Math.abs(o.y - e.y) < 14) e.x += (o.x > e.x ? -20 : 20) * dt;
        if (e.y >= LINE && !e.dead) this.breach(e);
      }
      for (let i = this.marks.length - 1; i >= 0; i--) { const m = this.marks[i]; if ((m.t -= dt) <= 0 || (m.e && m.e.dead)) this.marks.splice(i, 1); }
    }
    breach(e) { this.fx('breach', e.x, LINE); this.hurt(e.d.name, e.boss ? 3 : 1, true); if (this.has('thorn')) this.boom(e.x, LINE - 30, 130, 60 * this.diff.hp, 420); if (e.boss) { e.y = 170; e.ky = 0; } else e.dead = true; }
    hurt(src, n, force) {
      const p = this.p; if (this.over || (p.inv > 0 && !force)) return false; if (p.armor > 0) { p.armor--; p.inv = .6; this.fx('block', PAD.x, LINE); Log.info('DAMAGE', { src, blocked: true, armor_left: p.armor }); return false; }
      p.hp -= n || 1; p.inv = 1.2; this.combo = 0; this.fx('hurt', PAD.x, LINE); Log.info('DAMAGE', { src, amount: n || 1, hp: p.hp, max: p.s.maxHp, stage: this.stage, step: this.stepI + 1 });
      if (p.hp <= 0) { if (this.has('phoenix') && !this.used.phoenix) { this.used.phoenix = 1; p.hp = Math.min(3, p.s.maxHp); this.bullets.length = 0; for (const e of this.enemies) if (!e.boss) this.knock(e, 0, -1, 900); this.fx('revive', PAD.x, LINE - 20); Log.info('DAMAGE', { event: 'revive', hp: p.hp }); } else { p.hp = 0; this.over = true; this.killer = src; this.fx('death', PAD.x, LINE); Log.info('RUN', { event: 'game_over', killer: src, stage: this.stage, score: this.score, kills: this.kills, kos: this.kos, merges: this.merges, time: this.t }); if (this.hooks.over) this.hooks.over(); } } return true;
    }
    // 적의 공격은 가장 가까운 영웅 알을 노린다. 전장에 영웅이 없으면 방어선을 노린다.
    aimAt(e) { let t = PAD, bd = 1e9; for (const h of this.heroes) if (h.field && !h.ghost && !h.fly) { const d = dist2(h.x, h.y, e.x, e.y); if (d < bd) { bd = d; t = h; } } return Math.atan2(t.y - e.y + e.h * .4, t.x - e.x); }
    pickHero() { const f = this.heroes.filter(h => h.field && !h.ghost && !h.fly); return f.length ? this.rng.pick(f) : { x: this.rng.range(50, 310), y: this.rng.range(360, 480) }; }
    bullet(e, a, v, kind, o) { if (this.bullets.length < 200) this.bullets.push(Object.assign({ x: e.x, y: e.y - e.h * .4, vx: Math.cos(a) * v, vy: Math.sin(a) * v, kind: kind || 'ball', r: 4, t: 7, by: e.d.name }, o)); }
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
        case 'heal': { let n = 0; for (const o of this.enemies) if (!o.dead && o !== e && !o.boss && dist2(o.x, o.y, e.x, e.y) < 120 * 120 && o.hp < o.maxHp) { o.hp = Math.min(o.maxHp, o.hp + o.maxHp * .3); n++; this.fx('eheal', o.x, o.y - o.h); } if (!n) this.bullet(e, a, 120, 'orb'); break; }
        case 'summonBat': case 'summonSlime': if (this.enemies.length < 14) for (const o of [-36, 36]) this.spawn(id === 'summonBat' ? 'bat' : 'slime', { x: clamp(e.x + o, 20, W - 20), y: e.y + 2 }); break;
      }
    }
    // 멈춘 영웅이 맞으면 기세를 잃고, 기세가 없으면 기절한다
    hitHero(h, hard) { if (h.stun > 0) return; if (h.ki >= 1 && !hard) { h.ki = Math.max(0, h.ki - 3); this.fx('chip', h.x, h.y); } else { h.ki = Math.max(0, h.ki - 5); h.stun = hard ? 2.4 : 1.8; this.fx('stun', h.x, h.y - h.r); Log.debug('HERO', { event: 'stun', id: h.id, sec: h.stun }); } }
    updBullets(dt) {
      const keep = [], F = this.heroes.filter(h => h.field);
      for (const s of this.bullets) {
        if ((s.t -= dt) <= 0) continue; if (s.boom) { s.k += dt / s.T; s.x = s.x0 + (s.tx - s.x0) * s.k; s.y = s.y0 + (s.ty - s.y0) * s.k; if (s.k < 1) { keep.push(s); continue; } this.fx('eboom', s.tx, s.ty, { r: s.boom }); for (const h of F) if (!h.fly && !h.ghost && dist2(h.x, h.y, s.tx, s.ty) < (s.boom + 6) ** 2) this.hitHero(h, true); continue; }
        s.x += s.vx * dt; s.y += s.vy * dt; if (s.x < -20 || s.x > W + 20 || s.y < -20) continue; let gone = false;
        for (const h of F) if (dist2(h.x, h.y, s.x, s.y) < (h.r + s.r) ** 2) { if (h.fly) { this.gainKi(h, 1); this.fx('parry', s.x, s.y); } else this.hitHero(h, s.hard); gone = true; break; }   // 날아가는 알은 탄을 쳐낸다
        if (!gone && s.y > LINE) { this.hurt(s.by); gone = true; } if (!gone) keep.push(s);
      }
      this.bullets = this.over ? [] : keep;
      for (const w of this.waves) { w.y += w.v * dt; for (const h of F) if (!h.fly && !h.ghost && !w.hit.includes(h.uid) && Math.abs(h.y - w.y) < 10 && Math.abs(h.x - w.gx) > w.gw / 2 - 4) { w.hit.push(h.uid); this.hitHero(h); } } this.waves = this.waves.filter(w => w.y < LINE);
      for (const m of this.beams) { if (m.tele > 0) { m.tele -= dt; if (m.tele <= 0) this.fx('beam', m.x, m.e.y); } else { m.dur -= dt; for (const h of F) if (!h.fly && !h.ghost && !m.hit.includes(h.uid) && Math.abs(h.x - m.x) < m.w / 2 + 6 && h.y > m.e.y) { m.hit.push(h.uid); this.hitHero(h, true); } } } this.beams = this.beams.filter(m => m.dur > 0 && !m.e.dead);
    }

    // ── 전리품: 처치 → 봉에 튕기며 강화 → 셋 중 하나를 눌러 획득 ──
    rollLoot(e) {
      const sure = e.boss || e.affix, chance = BASE_DROP * this.p.s.luck * this.rt.drop * (e.small ? .4 : 1) * (.7 + .15 * (e.d.cost || 2)); this.pity++; if (!sure && this.pity < PITY && !this.lrng.chance(chance)) return;
      if (new Set([...this.flying, ...this.waiting].map(f => f.g)).size >= QUEUE_MAX && !e.boss) { this.gain(3); return; } this.pity = 0;
      const g = ++this.uid, items = this.makeBundle(BUNDLE, this.rt.grade + (e.boss === 'boss' ? 1 : 0) + (e.affix ? 1 : 0)), sx = clamp(e.x, 14, W - 14), sy = e.y - e.h / 2; this.groups[g] = { items };
      items.forEach((item, i) => this.flying.push({ g, i, n: BUNDLE, item, x: sx, y: sy, sx, sy, ex: W / 2 + (i - 1) * 70, t: -i * .12, dur: .95 })); this.fx('loot', sx, sy, { n: BUNDLE }); Log.info('LOOT', { group: g, from: e.id, chance, items: items.map(x => x.id + '@' + x.grade).join(',') });
    }
    makeBundle(n, bonus, not) {
      const p = this.p, out = []; not = not || []; const full = this.total >= p.s.cap;
      while (out.length < n) { const d = this.lrng.weighted(CD.ITEMS.filter(i => !not.includes(i.id) && !out.some(o => o.id === i.id) && out.filter(o => CD.ITEM[o.id].cat === i.cat).length < (i.cat === 'power' ? 2 : 1)), i => i.id === 'heal' ? (p.hp >= p.s.maxHp ? 1 : p.hp <= 2 ? 14 : i.w) : i.id === 'ticket' && full ? .5 : i.w), r = this.lrng.next(); out.push({ id: d.id, grade: clamp((r < .82 ? 1 : r < .97 ? 2 : 3) + bonus, 1, 4) }); } return out;
    }
    loot(dt) {
      for (let i = this.flying.length - 1; i >= 0; i--) { const f = this.flying[i]; f.t += dt; const k = clamp(f.t / f.dur, 0, 1), top = Math.min(f.sy, Board.Y0) - 70; f.x = f.sx + (f.ex - f.sx) * k; f.y = (1 - k) * (1 - k) * f.sy + 2 * k * (1 - k) * top + k * k * Board.Y0; if (k >= 1) { this.flying.splice(i, 1); this.waiting.push(f); this.fx('hopper', f.x, Board.Y0); } }
      if (this.waiting.length && !this.board.busy && !this.drops.length) { const g = this.waiting[0].g; if (!this.flying.some(f => f.g === g)) this.waiting = this.waiting.filter(f => { if (f.g !== g) return true; f.item.g = g; this.board.drop(f.item, f.i, f.n); return false; }); }
      const D = this.drops; for (const d of D) { d.vy = Math.min(105, d.vy + 210 * dt); d.x = clamp(d.x + d.vx * dt, 30, W - 30); d.y += d.vy * dt; d.vx *= 1 - 1.6 * dt; if (d.y >= FLOOR) { d.y = FLOOR; d.vy = d.vy > 50 ? -d.vy * .3 : 0; d.vx *= .9; if (!this.board.busy) d.t -= dt; } }
      for (let i = 0; i < D.length; i++) for (let j = i + 1; j < D.length; j++) { const a = D[i], b = D[j], dx = b.x - a.x, over = DROP_GAP - Math.abs(dx); if (over <= 0 || Math.abs(a.y - b.y) > 44) continue; const push = Math.min(over / 2, 130 * dt) * (dx >= 0 ? 1 : -1); a.x = clamp(a.x - push, 30, W - 30); b.x = clamp(b.x + push, 30, W - 30); }
      for (let i = D.length - 1; i >= 0; i--) { const d = D[i]; if (d.t <= 0) { D.splice(i, 1); this.gain(3); this.fx('fizzle', d.x, d.y); Log.info('PICK', { event: 'expired', id: d.item.id, grade: d.item.grade, group: d.item.g }); } }
    }
    onGate(c, g) { const i = c.item, b = i.grade, was = i.id; if (g.type === 'swap') { i.id = this.makeBundle(1, 0, (this.groups[i.g] ? this.groups[i.g].items : []).map(x => x.id))[0].id; i.grade = Math.min(4, b + 1); } else i.grade = Math.min(4, b + (g.type === 'up2' ? 2 : 1)); Log.info('GATE', { event: 'pass', type: g.type, group: i.g, id: was === i.id ? was : was + '→' + i.id, grade_before: b, grade_after: i.grade }); this.fx('gate', c.x, c.y, { grade: i.grade, up: i.grade > b, type: g.type }); }
    onExit(c) { this.drops.push({ item: c.item, x: c.x, y: c.y, vx: c.vx * .5, vy: 40, t: DROP_TTL, boosted: c.boosted }); }
    tapPick(x, y) { let t = null, bd = 34 * 34; for (const d of this.drops) { const q = dist2(d.x, d.y + 8, x, y); if (q < bd) { bd = q; t = d; } } if (!t) return false; this.pick(t); return true; }
    pick(d) {
      const g = d.item.g, rest = [...this.drops.filter(o => o !== d && o.item.g === g), ...this.board.caps.filter(o => o.item.g === g)]; this.drops = this.drops.filter(o => o.item.g !== g); this.board.caps = this.board.caps.filter(o => o.item.g !== g); delete this.groups[g];
      this.apply(d.item); this.fx('pick', d.x, d.y, { item: d.item }); for (const o of rest) this.fx('fizzle', o.x, o.y); Log.info('PICK', { event: 'choose_one', group: g, taken: d.item.id, discarded: rest.map(o => o.item.id).join(',') || 'none' });
    }
    apply(item) {
      const p = this.p, d = CD.ITEM[item.id], v = d.v[item.grade], b = { dmg: p.s.dmg, imp: p.s.impact, hp: p.hp, gold: this.gold }; let note = '';
      if (d.type === 'stat') p.m[d.id] += v; else if (d.type === 'device') this.board.addEnergy(d.id, v); p.picks[d.id] = (p.picks[d.id] || 0) + 1; p.device = this.board.device; this.recalc();
      switch (d.id) {
        case 'maxHp': case 'heal': this.heal(v); break; case 'shield': p.armor = Math.min(6, p.armor + v); break; case 'gold': this.gold += v; break; case 'split': this.splits += v; break;
        case 'ticket': if (this.total < p.s.cap) note = this.addHero(this.lrng.pick(this.pool), v).id; else { this.gold += 12 * v; note = 'full_gold'; } break;
        case 'star': { const c = this.heroes.filter(h => !h.ghost && h.star <= v && h.star < CD.STAR_MAX).sort((a, z) => z.star - a.star)[0]; if (c) { c.star++; c.r = R0 + c.star - 1; note = c.id + c.star; this.fx('merge', c.x, c.y, { h: c }); } else { this.gold += 20 * v; note = 'none_gold'; } break; }
        case 'bomb': this.bullets.length = 0; this.fx('nuke', W / 2, H / 2); for (const e of this.enemies.slice()) if (e.y > 0) this.damage(e, v * this.diff.hp * p.s.dmg ** .5, { raw: 1 }); break;
      }
      this.score += 25 * item.grade; Log.info('PICK', { id: d.id, grade: item.grade, value: v, note: note || '-', dmg: `${b.dmg.toFixed(2)}→${p.s.dmg.toFixed(2)}`, impact: `${b.imp.toFixed(2)}→${p.s.impact.toFixed(2)}`, hp: `${b.hp}→${p.hp}`, gold: `${b.gold | 0}→${this.gold | 0}` });
    }

    // ── 스테이지 클리어 → 유물 → 갈림길 ──
    stageClear() { this.mode = 'choose'; this.score += 500 * this.stage; this.relicPick = this.lrng.sample(CD.RELICS.filter(r => !this.has(r.id)), 3).map(r => r.id); this.routePick = ['safe', ...this.lrng.sample(['rich', 'elite', 'rush'], 2)]; Log.info('STAGE', { event: 'clear', stage: this.stage, time: this.stageT, hp: this.p.hp, score: this.score, heroes: this.heroes.filter(h => !h.ghost).map(h => h.id + h.star).join(','), relic_choices: this.relicPick.join(',') || '없음' }); if (this.hooks.clear) this.hooks.clear(); }
    takeRelic(id) { if (!CD.RELIC[id] || this.has(id)) { Log.warn('RELIC', { id, reason: '유효하지_않은_선택' }); return; } const b = this.p.s; this.relics.push(id); this.recalc(); Log.info('RELIC', { id, name: CD.RELIC[id].name, dmg: `${b.dmg.toFixed(2)}→${this.p.s.dmg.toFixed(2)}`, impact: `${b.impact.toFixed(2)}→${this.p.s.impact.toFixed(2)}` }); }
    takeRoute(id) { this.route = CD.ROUTES[id] ? id : 'safe'; this.startStage(this.stage + 1); }

    // 조준 미리보기: 봉과 벽만 계산한 경로
    preview(h, ang, power) {
      const v = VLAUNCH * clamp(power, .15, 1), q = { x: h.field ? h.x : PAD.x, y: h.field ? h.y : PAD.y, vx: Math.cos(ang) * v, vy: Math.sin(ang) * v }, out = [], obs = [...this.board.pegs, ...this.board.targets]; let len = 0, last = 0, enter = !h.field;
      while (len < 330) { const s = Math.hypot(q.vx, q.vy), dt = 5 / (s || 1); q.x += q.vx * dt; q.y += q.vy * dt; len += 5; if (q.x < h.r || q.x > W - h.r) { q.vx *= -1; q.x = clamp(q.x, h.r, W - h.r); } if (q.y < CEIL + h.r) q.vy = Math.abs(q.vy); if (enter) { if (q.y < FLOOR_Y - h.r) enter = false; } else if (q.y > FLOOR_Y - h.r) q.vy = -Math.abs(q.vy);
        for (const o of obs) { const dx = q.x - o.x, dy = q.y - o.y, d = Math.hypot(dx, dy); if (d < h.r + o.r) { const nx = dx / d, ny = dy / d, vn = q.vx * nx + q.vy * ny; if (vn < 0) { q.vx -= 2 * vn * nx; q.vy -= 2 * vn * ny; } } } if (len - last > 14) { last = len; out.push([q.x, q.y]); } } return out;
    }
  }
  Sim.KEEP = ['stage', 'route', 'relics', 'score', 'coins', 'kills', 'kos', 'merges', 'bestBounce', 'bestCombo', 'used', 'summons', 'gold', 'charge', 'splits', 'pool'];
  Object.assign(Sim, { LINE, PAD, FLOOR, FLIP, CEIL, FLOOR_Y, BENCH_MAX, SKILL_NEED, REFLICK, DROP_TTL, FEVER_TIME });
  CD.Sim = Sim;
})(globalThis.CD = globalThis.CD || {});
