// VERSION: v1.0.0 — 2026-12-22 — 최초 구현
// 게임 규칙 전체(플레이어, 몬스터, 탄, 전리품, 스테이지 진행). 화면/소리는 hooks.fx 이벤트로만 알린다.
(function (CD) {
  'use strict';
  const { W, H, GROUND: GY, clamp, dist2, Log, Board } = CD;
  const PLAT = { x0: 262, x1: 348, y: 268 };                    // 전장 가운데 발판
  const JUMP = 268, PGRAV = 690, BASE_SPEED = 118, IFRAME = 1.3;
  const DROP_TTL = 9, QUEUE_MAX = 3, PITY = 8, FEVER_TIME = 9, COMBO_TIME = 2.5;
  const BASE_DROP = .2;
  // 곱연산 폭주 방지: 무기 레벨은 완만하게, 다중탄/작열탄은 상한을 둔다(tests/power.js로 확인)
  const lvMul = lv => 1 + .12 * (lv - 1), MULTI_CAP = 6, MULTI_GAIN = .28, EXPL_CAP = .9;

  class Sim {
    constructor(o) {
      o = o || {};
      this.hooks = o.hooks || {}; this.meta = o.meta || {};
      this.seed = o.seed >>> 0; this.charId = CD.CHARS[o.char] ? o.char : 'hana';
      this.rng = new CD.RNG(this.seed); this.lrng = new CD.RNG(this.seed ^ 0x51ED27); this.brng = new CD.RNG(this.seed ^ 0xA7C15);
      this.t = 0; this.score = 0; this.coins = 0; this.kills = 0; this.stage = 0; this.relics = []; this.route = 'safe';
      this.combo = 0; this.comboT = 0; this.bestCombo = 0; this.pity = 0; this.gauge = 0; this.fever = 0; this.fangN = 0;
      this.used = {}; this.uid = 0; this.over = false; this.mode = 'wave';
      const c = CD.CHARS[this.charId], m = this.meta;
      const p = this.p = {
        x: 110, y: GY, vx: 0, vy: 0, face: 1, ang: 0, ground: true, crouch: false, inv: 0, cool: 0, anim: 0, jumps: 0, through: 0, flash: 0, armor: 0,
        weapon: c.weapon, lv: 1, energy: c.energy + 5 * (m.energy | 0), device: 'magnet', picks: {},
        m: { dmg: 0, rate: 0, crit: 0, speed: 0, pierce: 0, multi: 0, expl: 0, chain: 0, luck: 0, drone: 0, maxHp: 0 },
      };
      if (m.arms) { p.weapon = this.lrng.pick(['mg', 'shotgun', 'rocket', 'laser', 'flame', 'homing']); }
      if (o.save) this.load(o.save);
      this.recalc();
      if (!o.save) p.hp = p.s.maxHp;
      Log.info('RUN', { version: CD.VERSION, seed: this.seed, char: this.charId, weapon: p.weapon, hp: p.hp, resumed: !!o.save });
      this.startStage(o.save ? o.save.stage : 1, true);
    }
    fx(type, x, y, d) { if (this.hooks.fx) this.hooks.fx(type, x, y, d || {}); }
    has(id) { return this.relics.includes(id); }

    // ── 저장: 스테이지 시작 시점의 상태만 저장한다(스테이지 중간 상태는 저장하지 않음) ──
    save() {
      const { hp, armor, weapon, lv, energy, device, picks, m } = this.p;
      return { v: 1, seed: this.seed, char: this.charId, stage: this.stage, route: this.route, relics: this.relics, score: this.score, coins: this.coins,
        kills: this.kills, bestCombo: this.bestCombo, gauge: this.gauge, used: this.used, rng: [this.rng.s, this.lrng.s, this.brng.s], p: { hp, armor, weapon, lv, energy, device, picks, m } };
    }
    static validSave(s) {
      return !!(s && s.v === 1 && Number.isFinite(s.seed) && CD.CHARS[s.char] && s.stage >= 1 && s.p && CD.WEAPONS[s.p.weapon] && s.p.hp > 0
        && CD.ROUTES[s.route] && Array.isArray(s.relics) && s.relics.every(r => CD.RELIC[r]) && Array.isArray(s.rng));
    }
    load(s) {
      s = JSON.parse(JSON.stringify(s));
      for (const k of ['route', 'relics', 'score', 'coins', 'kills', 'bestCombo', 'gauge', 'used']) this[k] = s[k];
      Object.assign(this.p, s.p, { m: Object.assign(this.p.m, s.p.m) });
      [this.rng.s, this.lrng.s, this.brng.s] = s.rng;
    }

    recalc() {
      const p = this.p, m = p.m, c = CD.CHARS[this.charId], mt = this.meta, wasSyn = p.s ? p.s.syn.map(s => s.id) : [];
      const s = {
        dmg: (1 + m.dmg) * (1 + .06 * (mt.dmg | 0)) * (this.has('glass') ? 1.6 : 1),
        rate: (1 + m.rate) * (1 + .05 * (mt.rate | 0)), crit: Math.min(.8, .04 + m.crit), critMul: 2,
        speed: BASE_SPEED * c.speed * Math.min(1.6, 1 + m.speed), pierce: m.pierce, multi: Math.min(MULTI_CAP, m.multi), expl: Math.min(EXPL_CAP, m.expl), chain: Math.min(.9, m.chain),
        luck: (1 + m.luck) * (1 + .08 * (mt.luck | 0)) * (this.has('clover') ? 1.35 : 1),
        drone: m.drone + (this.has('wing') ? 2 : 0), droneMul: 1, radius: 1,
        maxHp: Math.max(1, c.hp + (mt.hp | 0) + m.maxHp - (this.has('glass') ? 1 : 0)),
      };
      s.syn = CD.SYNERGIES.filter(x => x.test({ weapon: p.weapon, m: { ...m, drone: s.drone } }));
      for (const y of s.syn) for (const [k, v] of Object.entries(y.mul)) { if (k === 'drone') s.droneMul *= v; else s[k] *= v; }
      p.s = s; if (p.hp > s.maxHp) p.hp = s.maxHp;
      for (const y of s.syn) if (!wasSyn.includes(y.id)) { Log.info('PICK', { event: 'synergy', id: y.id, dmg: s.dmg, rate: s.rate }); this.fx('synergy', p.x, p.y - 40, { name: y.name, need: y.need }); }
      if (this.board) this.tuneBoard();
    }
    tuneBoard() {
      const b = this.board, c = CD.CHARS[this.charId], n = 2 + c.gates + (this.has('goldpin') ? 1 : 0);
      const w = 42 * (1 + .08 * (this.meta.wide | 0)) * (this.has('wide') ? 1.45 : 1);
      if (b.gateN !== n || b.gateW !== w) { b.gateN = n; b.gateW = w; b.shuffleGates(); }
      b.drain = this.has('battery') ? .5 : 1;
    }

    // ── 스테이지 진행 ─────────────────────────────────────────────
    startStage(n, first) {
      this.stage = n; this.def = CD.STAGES[(n - 1) % CD.STAGES.length]; this.diff = CD.difficulty(n);
      this.rt = CD.ROUTES[this.route];
      const p = this.p;
      if (!first) {
        const before = p.hp;
        if (this.rt.heal) p.hp = Math.min(p.s.maxHp, p.hp + this.rt.heal);
        if (this.has('battery')) p.energy = Math.min(Board.DEVICE_MAX, p.energy + 15);
        Log.info('STAGE', { event: 'enter', stage: n, route: this.route, hp_before: before, hp_after: p.hp });
      }
      Object.assign(p, { x: 110, y: GY, vx: 0, vy: 0, ground: true, inv: 1.5, cool: .3 });
      this.enemies = []; this.shots = []; this.bullets = []; this.beams = []; this.waves = []; this.marks = [];
      this.flying = []; this.waiting = []; this.drops = []; this.groups = {}; this.timers = []; this.drones = [];
      this.board = new Board(this.brng, {
        gate: (c, g) => this.onGate(c, g), exit: c => this.onExit(c), peg: (g, c) => this.fx('peg', c.x, c.y, { bump: g.bump }),
      });
      this.board.energy = p.energy; this.board.device = p.device; this.tuneBoard(); this.board.shuffleGates();
      this.steps = ['wave', 'wave', 'wave', 'mid', 'wave', 'wave', 'boss']; this.stepI = -1; this.pend = []; this.spawnT = 0; this.restT = 1.6;
      this.mode = 'wave'; this.boss = null; this.stageT = 0; this.choices = null;
      Log.info('STAGE', { event: 'start', stage: n, name: this.def.name, route: this.route, hp_mul: this.diff.hp * this.rt.hp, boss_hp_mul: this.diff.bossHp * this.rt.hp, bullet_mul: this.diff.bullet * this.rt.bullet });
      this.fx('stage', W / 2, 120, { n, name: this.def.name });
      if (this.hooks.checkpoint) this.hooks.checkpoint(this.save());
    }
    nextStep() {
      this.stepI++;
      const kind = this.steps[this.stepI];
      if (!kind) { this.mode = 'loot'; this.lootT = 0; this.bullets.length = 0; this.beams.length = 0; this.waves.length = 0; this.fx('clear', W / 2, 120); return; }
      if (kind === 'wave') this.genWave(); else {
        this.restT = 0; this.warn = 2.2; this.pend = [{ boss: kind }]; this.spawnT = 2.2;
        const d = kind === 'mid' ? CD.MIDS[this.def.mid] : CD.BOSSES[this.def.boss];
        this.fx('warning', W / 2, 130, { name: d.name, mid: kind === 'mid' });
      }
    }
    genWave() {
      const pool = Object.entries(CD.ENEMIES).filter(([, d]) => d.from <= this.stage);
      let budget = this.diff.budget + this.stepI * 1.5; const list = [];
      // 최신 등장 몬스터가 더 자주 나오도록 가중치를 준다
      while (budget > 0) {
        const ok = pool.filter(([, d]) => d.cost <= Math.max(1, budget));
        const [id, d] = this.rng.weighted(ok, ([, d]) => 1 + (d.from === this.stage ? 1.2 : 0) + (d.cost === 1 ? .8 : 0));
        list.push({ id, elite: this.rng.chance(this.diff.elite * this.rt.elite) }); budget -= d.cost;
      }
      this.pend = list; this.spawnT = .2;
      const cnt = {}; for (const e of list) cnt[e.id] = (cnt[e.id] || 0) + 1;
      Log.info('WAVE', { stage: this.stage, step: this.stepI + 1, of: this.steps.length, count: list.length, elites: list.filter(e => e.elite).length, mix: Object.entries(cnt).map(([k, v]) => k + ':' + v).join(',') });
    }
    spawn(id, o) {
      o = o || {};
      const d = o.boss === 'mid' ? CD.MIDS[id] : o.boss ? CD.BOSSES[id] : CD.ENEMIES[id];
      const mul = o.boss === 'mid' ? this.diff.midHp : o.boss ? this.diff.bossHp : this.diff.hp;
      const e = { uid: ++this.uid, id, d, boss: o.boss || null, x: o.x || W + d.w, y: o.y || GY, vx: 0, vy: 0, w: d.w, h: d.h, t: this.rng.range(0, 6), face: -1, flash: 0, wind: 0,
        cd: this.rng.range(.6, 1.6) + (o.boss ? .6 : 0), cdMul: 1, spdMul: 1, range: d.range + this.rng.range(-30, 30), shield: (d.shield || 0) * mul, burn: 0, dead: false, small: !!o.small, shotI: 0, contact: 0 };
      if (o.boss) e.range = d.range;
      e.maxHp = d.hp * mul * this.rt.hp * (o.small ? .4 : 1);
      if (o.small) { e.w *= .65; e.h *= .65; }
      if (o.elite) {
        e.affix = this.rng.pick(Object.keys(CD.AFFIXES)); const a = CD.AFFIXES[e.affix];
        e.maxHp *= a.hp; e.spdMul = a.spd; e.cdMul = a.cd; if (a.size) { e.w *= a.size; e.h *= a.size; e.scale = a.size; }
      }
      e.hp = e.maxHp; e.maxShield = e.shield;
      if (d.alt) { e.alt = this.rng.range(d.alt[0], d.alt[1]); e.y = o.y || e.alt; }
      if (o.boss) this.boss = e;
      this.enemies.push(e);
      if (o.boss) Log.info('WAVE', { event: o.boss, name: d.name, hp: e.maxHp });
      return e;
    }
    director(dt) {
      if (this.warn > 0) this.warn -= dt;
      if (this.pend.length) {
        this.spawnT -= dt;
        if (this.spawnT <= 0 && this.enemies.length < this.diff.alive) {
          const n = this.pend.shift();
          if (n.boss) this.spawn(n.boss === 'mid' ? this.def.mid : this.def.boss, { boss: n.boss }); else this.spawn(n.id, { elite: n.elite });
          this.spawnT = this.diff.interval * this.rng.range(.6, 1.4);
        }
      } else if (this.restT > 0) { this.restT -= dt; if (this.restT <= 0) this.nextStep(); }
      else {
        const next = this.steps[this.stepI + 1], cur = this.steps[this.stepI], need = next === 'wave' && cur === 'wave' ? 2 : 0;
        if (this.enemies.length <= need) this.restT = cur === 'boss' ? .8 : 1.2;
      }
    }

    // ── 메인 스텝(고정 dt=1/60) ────────────────────────────────────
    step(dt, inp) {
      if (this.over || this.mode === 'choose') return;
      this.t += dt; this.stageT += dt;
      if (this.comboT > 0 && (this.comboT -= dt) <= 0) this.combo = 0;
      if (this.fever > 0 && (this.fever -= dt) <= 0) { this.board.golden = false; this.fx('feverEnd', 0, 0); }
      for (let i = this.timers.length - 1; i >= 0; i--) { const t = this.timers[i]; if ((t.t -= dt) <= 0) { this.timers.splice(i, 1); t.fn(); } }
      if (this.mode === 'wave') this.director(dt);
      this.player(dt, inp);
      if (inp.cur) Object.assign(this.board.cur, inp.cur);
      this.board.step(dt); this.p.energy = this.board.energy;
      this.loot(dt); this.updEnemies(dt); this.updShots(dt); this.updBullets(dt); this.updDrones(dt);
      this.enemies = this.enemies.filter(e => !e.dead);
      if (this.mode === 'loot') {
        this.lootT += dt;
        const left = this.flying.length + this.waiting.length + this.board.caps.length + this.drops.length;
        if ((!left && this.lootT > 1.2) || this.lootT > 45) this.stageClear();
      }
      if (!Number.isFinite(this.p.x + this.p.y + this.p.hp)) { Log.warn('SANITY', { stage: this.stage, x: this.p.x, y: this.p.y, hp: this.p.hp, next: '플레이어_위치_초기화' }); Object.assign(this.p, { x: 110, y: GY, vx: 0, vy: 0, hp: this.p.hp || 1 }); }
    }

    // ── 플레이어 ───────────────────────────────────────────────
    box() { const p = this.p, h = p.crouch ? 15 : 29; return { x0: p.x - 5, x1: p.x + 5, y0: p.y - h, y1: p.y - 1 }; }
    player(dt, inp) {
      const p = this.p, s = p.s;
      p.crouch = !!inp.down && p.ground;
      const dir = (inp.right ? 1 : 0) - (inp.left ? 1 : 0), top = s.speed * (p.crouch ? .35 : 1);
      p.vx += clamp(dir * top - p.vx, -1400 * dt, 1400 * dt);
      if (inp.jump) {
        if (p.ground && inp.down && p.y < GY - 2) { p.through = .22; p.ground = false; p.vy = 40; }
        else if (p.ground) { p.vy = -JUMP; p.ground = false; p.jumps = 1; this.fx('jump', p.x, p.y); }
        else if (this.has('boots') && p.jumps < 2) { p.vy = -JUMP * .92; p.jumps = 2; this.fx('jump', p.x, p.y); }
      }
      if (!p.ground) p.vy += PGRAV * dt * (inp.down ? 1.7 : inp.jumpHeld || p.vy > 0 ? 1 : 1.5);
      const py = p.y; p.through -= dt;
      p.x = clamp(p.x + p.vx * dt, 9, 440); p.y += p.vy * dt;
      const onPlat = p.x > PLAT.x0 - 4 && p.x < PLAT.x1 + 4;
      const was = p.ground; p.ground = false;
      if (p.y >= GY) { p.y = GY; p.vy = 0; p.ground = true; }
      else if (onPlat && p.through <= 0 && p.vy >= 0 && py <= PLAT.y + .5 && p.y >= PLAT.y - .5) { p.y = PLAT.y; p.vy = 0; p.ground = true; }
      if (p.ground && !was) this.fx('land', p.x, p.y);
      if (p.ground) p.jumps = 0; else if (was && p.jumps === 0) p.jumps = 1;
      p.anim += Math.abs(p.vx) * dt; p.inv = Math.max(0, p.inv - dt); p.flash = Math.max(0, p.flash - dt);
      this.aim(dt, inp); this.fire(dt);
    }
    muzzle() { const p = this.p; return { x: p.x + p.face * 3, y: p.y - (p.crouch ? 10 : 18) }; }
    aim(dt, inp) {
      const p = this.p; let near = null, nd = 1e9;
      for (const e of this.enemies) { const d = Math.abs(e.x - p.x) - e.w / 2; if (e.x < W + 4 && d < nd) { nd = d; near = e; } }
      p.face = near && nd < 130 && Math.abs(near.x - p.x) > 4 ? Math.sign(near.x - p.x) : near ? p.face : 1;
      if (near && nd >= 130) p.face = 1;
      // W=위 대각선, 공중에서 S=아래 대각선. 기준 각도 주변의 가까운 적으로 살짝 보정한다.
      const base = inp.up ? .85 : inp.down && !p.ground ? -.8 : 0, cone = inp.up ? .62 : inp.down && !p.ground ? .5 : .3, m = this.muzzle();
      let best = base, bd = 1e9;
      for (const e of this.enemies) {
        const dx = (e.x - m.x) * p.face, dy = m.y - (e.y - e.h / 2); if (dx < 2 || e.x > W + 10) continue;
        const a = Math.atan2(dy, dx), d = Math.hypot(dx, dy), half = Math.atan2(e.h * .4, d);
        if (Math.abs(a - base) - half > cone) continue;
        if (d < bd) { bd = d; best = Math.abs(a - base) <= half ? base : a; }
      }
      p.ang += clamp(best - p.ang, -9 * dt, 9 * dt);
    }
    fire(dt) {
      const p = this.p, s = p.s, w = CD.WEAPONS[p.weapon]; p.cool -= dt; if (p.cool > 0) return;
      p.cool = Math.max(0, p.cool + 1 / (w.rate * s.rate * (this.fever > 0 ? 1.6 : 1)));
      const extra = s.multi + (p.lv >= 5 ? 1 : 0) + (p.lv >= 10 ? 1 : 0), n = w.count + extra * (w.add || 1);
      const per = w.dmg * lvMul(p.lv) * s.dmg * (1 + MULTI_GAIN * extra) * w.count / n, m = this.muzzle();
      const gx = m.x + Math.cos(p.ang) * 15 * p.face, gy = m.y - Math.sin(p.ang) * 15;
      for (let i = 0; i < n; i++) {
        const off = w.count > 1 ? 0 : (i - (n - 1) / 2) * .085, a = p.ang + off + (Math.random() - .5) * 2 * w.spread, sp = w.speed * (w.count > 1 ? .8 + Math.random() * .4 : 1);
        this.shots.push({ x: gx, y: gy, vx: Math.cos(a) * sp * p.face, vy: -Math.sin(a) * sp, dmg: per, life: w.life * (w.count > 1 ? .8 + Math.random() * .4 : 1), kind: w.kind, pierce: (w.pierce || 0) + s.pierce,
          expl: w.expl ? w.expl * s.radius : 0, homing: w.homing || 0, burn: w.burn || 0, hit: [], lv: p.lv, r: w.kind === 'flame' ? 7 : 3 });
      }
      p.flash = .05; this.fx('fire', gx, gy, { w: p.weapon, ang: p.ang, face: p.face });
    }
    hurt(src) {
      const p = this.p; if (p.inv > 0 || this.over) return false;
      p.inv = IFRAME;
      if (p.armor > 0) { p.armor--; this.fx('block', p.x, p.y - 18); Log.debug('DAMAGE', { src, armor_left: p.armor }); return true; }
      p.hp--; this.combo = 0; this.fx('hurt', p.x, p.y - 18);
      Log.info('DAMAGE', { src, hp: p.hp, max: p.s.maxHp, stage: this.stage, step: this.stepI + 1 });
      if (this.has('thorn')) { this.boom(p.x, p.y - 15, 85, 70 * p.s.dmg); this.bullets = this.bullets.filter(b => dist2(b.x, b.y, p.x, p.y) > 150 * 150); }
      if (p.hp <= 0) {
        if (this.has('phoenix') && !this.used.phoenix) {
          this.used.phoenix = 1; p.hp = Math.min(3, p.s.maxHp); p.inv = 3; this.bullets.length = 0; this.fx('revive', p.x, p.y - 18); Log.info('DAMAGE', { event: 'revive', hp: p.hp });
        } else {
          this.over = true; this.fx('death', p.x, p.y - 18);
          Log.info('RUN', { event: 'game_over', killer: src, stage: this.stage, score: this.score, kills: this.kills, coins: this.coins, time: this.t });
          this.killer = src; if (this.hooks.over) this.hooks.over();
        }
      }
      return true;
    }

    // ── 몬스터 ───────────────────────────────────────────────
    updEnemies(dt) {
      const p = this.p, b = this.box();
      for (const e of this.enemies) {
        if (e.dead) continue;
        const d = e.d; e.t += dt; e.flash = Math.max(0, e.flash - dt); e.contact -= dt;
        if (e.burn > 0) { e.burn -= dt; this.damage(e, 9 * p.s.dmg * dt * lvMul(p.lv), { dot: 1 }); if (e.dead) continue; }
        if (e.affix === 'regen' && e.hp < e.maxHp) e.hp = Math.min(e.maxHp, e.hp + e.maxHp * .03 * dt);
        const rage = e.boss && e.hp < e.maxHp * .5 ? .7 : 1;
        if (rage < 1 && !e.raged) { e.raged = 1; this.fx('rage', e.x, e.y - e.h); }
        e.face = e.x > p.x ? -1 : 1;
        const entering = e.x > W - e.w * .5 - 4;
        if (e.dash > 0) { e.dash -= dt; e.vx = e.dashV; }
        else if (e.wind > 0) { e.wind -= dt; e.vx = 0; if (e.wind <= 0) { this.attack(e, e.next); e.cd = d.cd * this.diff.cd * e.cdMul * rage * this.rng.range(.85, 1.2); } }
        else {
          e.cd -= dt * (entering ? 0 : 1);
          this.moveAI(e, dt, entering);
          if (e.cd <= 0 && (e.boss || this.mode === 'wave')) {
            const list = d.shots; e.next = e.boss ? list[(e.shotI++ + (this.rng.chance(.3) ? 1 : 0)) % list.length] : this.rng.pick(list);
            e.wind = (e.boss ? .6 : .42) * (e.next === 'snipe' ? 2 : e.next === 'dash' ? 1.3 : 1);
            if (e.next === 'snipe') this.marks.push({ type: 'line', e, t: e.wind });
            this.fx('tell', e.x, e.y - e.h - 6, { boss: !!e.boss });
          }
        }
        e.x += e.vx * dt; if (d.alt) e.y += e.vy * dt;
        else { e.vy += 700 * dt; e.y += e.vy * dt; if (e.y >= GY) { if (e.vy > 120 && e.boss) this.fx('stomp', e.x, GY); e.y = GY; e.vy = 0; } }
        e.x = clamp(e.x, 8, W + e.w * 1.2);
        if (e.contact <= 0 && b.x1 > e.x - e.w * .4 && b.x0 < e.x + e.w * .4 && b.y1 > e.y - e.h * .85 && b.y0 < e.y) {
          if (this.hurt(d.name)) { e.contact = 1; if (!e.boss) e.x += e.x >= p.x ? 14 : -14; }
        }
      }
      for (let i = this.marks.length - 1; i >= 0; i--) { const m = this.marks[i]; if ((m.t -= dt) <= 0 || (m.e && m.e.dead)) this.marks.splice(i, 1); }
    }
    moveAI(e, dt, entering) {
      const d = e.d, sp = d.spd * e.spdMul * (entering ? 2.2 : 1), dx = this.p.x - e.x, ad = Math.abs(dx), s = Math.sign(dx) || -1;
      if (d.ai === 'walk' || d.ai === 'charge') {
        const min = e.boss ? 330 : 0;                            // 보스는 전장 오른쪽을 지킨다
        if (e.boss) e.vx = entering ? -sp : (e.x < min + e.w / 2 ? sp : Math.sin(e.t * .6) * sp - (ad > e.range ? sp * .5 : 0));
        else e.vx = ad > e.range || entering ? s * sp : ad < e.range * .45 && d.range > 120 ? -s * sp * .5 : 0;
      } else if (d.ai === 'hop') {
        if (e.y >= GY && Math.sin(e.t * 3.2) > .9 && !entering) { e.vy = e.boss ? -230 : -130; e.hopV = e.boss ? (e.x < 380 ? 1 : ad > e.range ? -1 : (e.t % 2 < 1 ? 1 : -1)) : s; }
        e.vx = entering ? s * sp : e.y < GY - .5 ? (e.hopV || s) * sp * 2 : e.boss ? 0 : s * sp * .5;
      } else {
        const tx = d.ai === 'hover' ? 490 + Math.sin(e.t * .55) * 90 : this.p.x + (e.x > this.p.x ? 1 : -1) * e.range * (.6 + .4 * Math.sin(e.t * .7));
        const ty = e.alt + Math.sin(e.t * 2.1) * 16;
        e.vx = clamp((tx - e.x) * 1.4, -sp * 1.6, sp * 1.6); e.vy = clamp((ty - e.y) * 2, -70, 70);
        if (!e.boss && e.y < 215 && e.x < 252 && e.vx < 0) e.vy = 70;   // 파칭코 보드 뒤로 숨지 않게 아래로 유도
      }
      for (const o of this.enemies) if (o !== e && !o.dead && !e.boss && !o.boss && !!o.d.alt === !!d.alt && Math.abs(o.x - e.x) < 12 && o.uid < e.uid) e.vx += o.x > e.x ? -14 : 14;
    }
    shootAt(e, n, spread, speed, kind, opt) {
      const p = this.p, x = e.x + e.face * e.w * .45, y = e.y - e.h * .6, a = Math.atan2(p.y - 14 - y, p.x - x);
      for (let i = 0; i < n; i++) this.bullet(x, y, a + (i - (n - 1) / 2) * spread, speed, kind || 'ball', e, opt);
    }
    bullet(x, y, a, speed, kind, e, o) {
      const v = speed * this.diff.bullet * this.rt.bullet;
      if (this.bullets.length < 260) this.bullets.push(Object.assign({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, kind, r: 3.5, t: 6, by: e ? e.d.name : '포격' }, o));
    }
    lob(e, tx, extra) {
      const x = e.x, y = e.y - e.h * .8, t = clamp(Math.abs(tx - x) / 170, .85, 1.6), g = 420;
      this.bullets.push({ x, y, vx: (tx - x) / t, vy: (GY - 4 - y - .5 * g * t * t) / t, g, kind: 'bomb', r: 4.5, t: 5, boom: extra || 26, by: e.d.name });
    }
    later(e, t, fn) { this.timers.push({ t, fn: () => { if (!e.dead && !this.over && this.mode !== 'loot') fn(); } }); }
    attack(e, id) {
      const p = this.p, by = e.d.name, r = this.rng;
      this.fx('eshot', e.x, e.y - e.h * .6, { id });
      switch (id) {
        case 'spit': if (Math.abs(p.x - e.x) < 260) this.lob(e, p.x + r.range(-15, 15), 0); break;
        case 'aim1': this.shootAt(e, 1, 0, 150); break;
        case 'aim3': this.shootAt(e, 3, .17, 145); break;
        case 'fan5': this.shootAt(e, 5, .2, 140, 'orb'); if (e.raged) this.later(e, .4, () => this.shootAt(e, 4, .2, 140, 'orb')); break;
        case 'burst': for (let i = 0; i < 5; i++) this.later(e, i * .13, () => this.shootAt(e, 1, 0, 190)); break;
        case 'snipe': this.shootAt(e, 1, 0, 420, 'spike'); break;
        case 'spears': for (let i = 0; i < 4; i++) this.later(e, i * .28, () => this.shootAt(e, 1, 0, 250, 'spike')); break;
        case 'drop': this.bullets.push({ x: e.x, y: e.y, vx: e.vx * .4, vy: 20, g: 260, kind: 'bomb', r: 4.5, t: 5, boom: 22, by }); break;
        case 'lob1': this.lob(e, p.x + p.vx * .5); break;
        case 'lob2': this.lob(e, p.x + 24); this.lob(e, p.x - 24); break;
        case 'lob3': for (const o of [-60, 0, 60]) this.lob(e, clamp(p.x + o, 10, 430)); break;
        case 'orb1': this.shootAt(e, 1, 0, 80, 'homing', { home: 1.5, t: 4.5, r: 5 }); break;
        case 'orb2': this.shootAt(e, 3, .9, 88, 'homing', { home: 1.4, t: 5, r: 5 }); break;
        case 'ring': { const n = 12, o = r.range(0, .5); for (let i = 0; i < n; i++) this.bullet(e.x, e.y - e.h / 2, o + i / n * 6.283, 105, 'orb', e);
          if (e.raged) this.later(e, .5, () => { for (let i = 0; i < n; i++) this.bullet(e.x, e.y - e.h / 2, o + (i + .5) / n * 6.283, 105, 'orb', e); }); break; }
        case 'rain': { const gap = r.int(0, 7);                   // 항상 안전한 틈을 하나 남긴다
          for (let i = 0; i < 9; i++) { if (i === gap || i === gap + 1) continue; const x = 24 + i * 48 + r.range(-8, 8), t = .15 + r.range(0, 1.1);
            this.marks.push({ type: 'spot', x, t: t + .75 }); this.later(e, t, () => this.bullets.push({ x, y: 40, vx: 0, vy: 330, kind: 'shell', r: 4, t: 3, boom: 20, by })); } break; }
        case 'wave': this.waves.push({ x: e.x + e.face * e.w * .5, v: e.face * 165 * this.diff.bullet, h: 15, t: 4, by });
          if (e.raged) this.later(e, .8, () => this.waves.push({ x: e.x + e.face * e.w * .5, v: e.face * 165 * this.diff.bullet, h: 15, t: 4, by })); this.fx('stomp', e.x, GY); break;
        case 'beamHigh': case 'beamLow': { const hi = id === 'beamHigh'; this.beams.push({ y0: GY - (hi ? 60 : 13), y1: GY - (hi ? 17 : 1), e, tele: .85, dur: .4, hi, by }); break; }
        case 'dash': e.dash = .75; e.dashV = e.face * (e.boss ? 330 : 270); if (e.boss) this.later(e, 1, () => { e.dash = .9; e.dashV = 260; }); break;
        case 'summonBat': case 'summonSlime': if (this.enemies.length < 7) for (let i = 0; i < 2; i++) this.spawn(id === 'summonBat' ? 'bat' : 'slime', { x: e.x + (i ? 24 : -24), y: e.y - 10 }); else this.shootAt(e, 3, .2, 140); break;
        case 'jam': this.board.jam = 5; this.fx('jam', 114, 110); this.shootAt(e, 3, .25, 150, 'orb'); break;
      }
    }
    damage(e, amt, o) {
      o = o || {}; if (e.dead || !(amt > 0)) return;
      const s = this.p.s; let crit = false;
      if (!o.dot && !o.raw && Math.random() < s.crit) { crit = true; amt *= s.critMul; }
      if (e.shield > 0 && !o.dot) { e.shield -= amt; this.fx('clank', e.x + e.face * e.w * .5, e.y - e.h * .5); if (e.shield > 0) return; amt = -e.shield; e.shield = 0; this.fx('break', e.x, e.y - e.h / 2); }
      e.hp -= amt; if (!o.dot) { e.flash = .07; this.fx('hit', o.x || e.x, o.y || e.y - e.h / 2, { amt, crit, e }); }
      if (!e.boss && this.has('reaper') && e.hp < e.maxHp * .18) e.hp = 0;
      if (e.hp <= 0) this.kill(e);
      else if (!o.raw && !o.dot && s.chain && Math.random() < s.chain) {
        let t = null, bd = 130 * 130; for (const x of this.enemies) if (x !== e && !x.dead) { const d = dist2(x.x, x.y, e.x, e.y); if (d < bd) { bd = d; t = x; } }
        if (t) { this.fx('chain', e.x, e.y - e.h / 2, { x2: t.x, y2: t.y - t.h / 2 }); this.damage(t, amt * .6 + 4, { raw: 1 }); }
      }
    }
    boom(x, y, r, dmg, small) {
      this.fx('boom', x, y, { r, small });
      for (const e of this.enemies) if (!e.dead && e.x < W + 20) { const dx = Math.max(0, Math.abs(e.x - x) - e.w / 2), dy = Math.max(0, Math.abs(e.y - e.h / 2 - y) - e.h / 2); if (dx * dx + dy * dy < r * r) this.damage(e, dmg, { raw: 1 }); }
    }
    kill(e) {
      e.dead = true; this.kills++; this.combo++; this.comboT = COMBO_TIME; this.bestCombo = Math.max(this.bestCombo, this.combo);
      const pts = Math.round(e.d.pts || 10) * (e.affix ? 3 : 1); this.score += Math.round(pts * (1 + Math.min(2, this.combo * .03)));
      this.gain(e.boss === 'boss' ? 40 + this.stage * 10 : e.boss ? 18 : e.affix ? 5 : 1);
      if (this.combo % 15 === 0) { this.gain(5); this.fx('combo', this.p.x, this.p.y - 46, { n: this.combo }); }
      this.fx('kill', e.x, e.y - e.h / 2, { e });
      if (e.id === 'split' && !e.small) for (const o of [-10, 10]) this.timers.push({ t: .01, fn: () => { if (this.mode === 'wave') this.spawn('split', { small: 1, x: e.x + o }); } });
      if (e.affix === 'blast') for (let i = 0; i < 6; i++) this.bullet(e.x, e.y - e.h / 2, Math.PI + i / 5 * Math.PI, 120, 'orb', e);
      if (this.has('firework') && !e.boss) { const x = e.x, y = e.y - e.h / 2; this.timers.push({ t: .05, fn: () => this.boom(x, y, 40, 22 * this.p.s.dmg, 1) }); }
      if (this.has('fang') && ++this.fangN >= 35) { this.fangN = 0; this.heal(1); }
      if (e.boss) { this.boss = null; this.bullets.length = 0; this.beams.length = 0; this.waves.length = 0; if (e.boss === 'boss') for (const o of this.enemies) if (!o.dead) { o.dead = true; this.fx('kill', o.x, o.y - o.h / 2, { e: o }); } }
      this.rollLoot(e);
    }
    gain(n) { this.coins += Math.round(n * this.rt.coin * (this.has('piggy') ? 1.6 : 1) * 10) / 10; }
    heal(n) { const p = this.p, b = p.hp; p.hp = Math.min(p.s.maxHp, p.hp + n); if (p.hp > b) this.fx('heal', p.x, p.y - 30); }

    // ── 전리품: 처치 → 비행 → 파칭코 → 낙하 → 선택 ──────────────────────
    rollLoot(e) {
      const sure = e.boss || e.affix, chance = BASE_DROP * this.p.s.luck * this.rt.drop * (e.small ? .4 : 1) * (.7 + .15 * (e.d.cost || 2));
      this.pity++;
      if (!sure && this.pity < PITY && !this.lrng.chance(chance)) return;
      const groups = new Set([...this.flying, ...this.waiting].map(f => f.g)).size;
      if (groups >= QUEUE_MAX && !e.boss) { this.gain(1); return; }      // 대기열이 가득 차면 구슬로 바꾼다
      this.pity = 0;
      const n = e.boss ? 3 : this.lrng.weighted([1, 2, 3], k => [0, 15, 45, 40][k]), g = ++this.uid, bonus = this.rt.grade + (e.boss === 'boss' ? 1 : 0) + (e.affix ? 1 : 0);
      const items = this.makeBundle(n, bonus); this.groups[g] = { left: this.has('greed') ? 2 : 1, n: items.length, items };
      items.forEach((item, i) => this.flying.push({ g, i, n: items.length, item, x: e.x, y: e.y - e.h / 2, sx: e.x, sy: e.y - e.h / 2, ex: 114 + (i - (items.length - 1) / 2) * 26, t: -i * .12, dur: .95 }));
      this.fx('loot', e.x, e.y - e.h / 2, { n: items.length });
      Log.info('LOOT', { group: g, from: e.id, chance, items: items.map(x => x.id + '@' + x.grade).join(',') });
    }
    makeBundle(n, bonus, not) {
      const p = this.p, out = []; not = not || [];
      while (out.length < n) {
        const d = this.lrng.weighted(CD.ITEMS.filter(i => !not.includes(i.id) && !out.some(o => o.id === i.id)), i => i.id === 'heal' ? (p.hp >= p.s.maxHp ? 1 : p.hp <= 2 ? 14 : i.w) : i.id === p.weapon ? i.w * 1.4 : i.w);
        const r = this.lrng.next(); out.push({ id: d.id, grade: clamp((r < .82 ? 1 : r < .97 ? 2 : 3) + bonus, 1, 4) });
      }
      return out;
    }
    loot(dt) {
      for (let i = this.flying.length - 1; i >= 0; i--) {
        const f = this.flying[i]; f.t += dt; const k = clamp(f.t / f.dur, 0, 1), top = Math.min(f.sy, 26) - 30;
        f.x = f.sx + (f.ex - f.sx) * k; f.y = (1 - k) * (1 - k) * f.sy + 2 * k * (1 - k) * top + k * k * 26;
        if (k >= 1) { this.flying.splice(i, 1); this.waiting.push(f); this.fx('hopper', f.x, 26); }
      }
      if (this.waiting.length && !this.board.busy) {
        const g = this.waiting[0].g;
        if (!this.flying.some(f => f.g === g)) {
          this.waiting = this.waiting.filter(f => { if (f.g !== g) return true; f.item.g = g; this.board.drop(f.item, f.i, f.n); return false; });
          this.fx('release', 114, 30);
        }
      }
      const b = this.box();
      for (let i = this.drops.length - 1; i >= 0; i--) {
        const d = this.drops[i]; if (!d) continue;
        d.vy = Math.min(95, d.vy + 210 * dt); d.x = clamp(d.x + d.vx * dt, 14, 214); d.y += d.vy * dt; d.vx *= 1 - 1.2 * dt;
        if (d.y > GY - 7) { d.y = GY - 7; d.vy = d.vy > 50 ? -d.vy * .35 : 0; d.vx *= .6; d.t -= dt; }
        if (d.t <= 0) { this.drops.splice(i, 1); this.fx('fizzle', d.x, d.y); Log.debug('PICK', { event: 'expired', id: d.item.id, grade: d.item.grade, group: d.item.g }); continue; }
        if (b.x1 + 6 > d.x - 7 && b.x0 - 6 < d.x + 7 && b.y1 > d.y - 7 && b.y0 - 2 < d.y + 7) { this.drops.splice(i, 1); this.pick(d.item, d.x, d.y); i = Math.min(i, this.drops.length); }
      }
    }
    onGate(c, g) {
      const it = c.item, b = it.grade, was = it.id;
      const bonus = this.fever > 0 ? 1 : 0;
      if (g.type === 'swap') { const d = this.makeBundle(1, 0, (this.groups[it.g] ? this.groups[it.g].items : []).map(x => x.id))[0]; it.id = d.id; it.grade = Math.min(4, it.grade + 1); } else it.grade = Math.min(4, it.grade + (g.type === 'up2' ? 2 : 1) + bonus);
      Log.info('GATE', { event: 'pass', type: g.type, group: it.g, id: was === it.id ? was : was + '→' + it.id, grade_before: b, grade_after: it.grade });
      this.fx('gate', c.x, c.y, { grade: it.grade, up: it.grade > b, type: g.type });
      if (this.fever <= 0) { this.gauge++; if (this.gauge >= this.feverNeed()) { this.gauge = 0; this.fever = FEVER_TIME; this.board.golden = true; this.fx('fever', 114, 100); Log.info('GATE', { event: 'fever', sec: FEVER_TIME }); } }
    }
    feverNeed() { return this.has('fever') ? 4 : 7; }
    onExit(c) { this.drops.push({ item: c.item, x: c.x, y: c.y, vx: c.vx * .5, vy: 30, t: DROP_TTL }); this.fx('exit', c.x, c.y); }
    pick(item, x, y) {
      const g = this.groups[item.g]; this.apply(item); this.fx('pick', x, y, { item });
      if (g && --g.left <= 0) {
        // 같은 묶음의 나머지 후보는 사라진다(셋 중 하나를 고르는 구조)
        const gone = q => { const v = q.item.g === item.g; if (v) { this.fx('fizzle', q.x, q.y); this.gain(1); } return !v; };
        this.board.caps = this.board.caps.filter(gone); this.drops = this.drops.filter(gone); delete this.groups[item.g];
      }
    }
    apply(item) {
      const p = this.p, d = CD.ITEM[item.id], v = d.v[item.grade], s0 = p.s, b = { dmg: s0.dmg, rate: s0.rate, weapon: p.weapon, lv: p.lv, hp: p.hp };
      if (d.type === 'weapon') { if (p.weapon === d.weapon) p.lv += v; else { p.weapon = d.weapon; p.lv = Math.max(p.lv, v); p.cool = 0; } }
      else if (d.type === 'stat') { p.m[d.id] += v; }
      else if (d.type === 'device') this.board.addEnergy(d.id, v);
      p.picks[d.id] = (p.picks[d.id] || 0) + 1; p.device = this.board.device; this.recalc();
      if (d.id === 'maxHp') this.heal(v); else if (d.id === 'heal') this.heal(v); else if (d.id === 'shield') p.armor = Math.min(6, p.armor + v);
      else if (d.id === 'bomb') { this.bullets.length = 0; this.fx('nuke', W / 2, H / 2); for (const e of this.enemies.slice()) if (e.x < W) this.damage(e, v * (.6 + .4 * this.stage) * p.s.dmg, { raw: 1 }); }
      this.score += 25 * item.grade;
      Log.info('PICK', { id: d.id, grade: item.grade, value: v, weapon: `${b.weapon}→${p.weapon}`, lv: `${b.lv}→${p.lv}`, dmg: `${b.dmg.toFixed(2)}→${p.s.dmg.toFixed(2)}`, rate: `${b.rate.toFixed(2)}→${p.s.rate.toFixed(2)}`, hp: `${b.hp}→${p.hp}` });
    }

    // ── 탄 ────────────────────────────────────────────────
    updShots(dt) {
      const a = this.shots; let n = 0;
      for (const s of a) {
        s.life -= dt; if (s.life <= 0) { if (s.expl) this.boom(s.x, s.y, s.expl, s.dmg, 1); continue; }
        if (s.homing) {
          let t = null, bd = 1e9; for (const e of this.enemies) if (!e.dead && e.x < W) { const d = dist2(e.x, e.y - e.h / 2, s.x, s.y); if (d < bd) { bd = d; t = e; } }
          if (t) { const c = Math.atan2(s.vy, s.vx), w = Math.atan2(t.y - t.h / 2 - s.y, t.x - s.x), da = Math.atan2(Math.sin(w - c), Math.cos(w - c)), v = Math.hypot(s.vx, s.vy), na = c + clamp(da, -s.homing * dt, s.homing * dt); s.vx = Math.cos(na) * v; s.vy = Math.sin(na) * v; }
        }
        if (s.kind === 'flame') { s.vx *= 1 - 1.5 * dt; s.r += 9 * dt; }
        s.x += s.vx * dt; s.y += s.vy * dt;
        let gone = s.x < -10 || s.x > W + 10 || s.y < -20;
        if (s.y > GY) { if (s.expl) this.boom(s.x, GY, s.expl, s.dmg, 1); else this.fx('spark', s.x, GY); gone = true; }
        if (!gone) for (const e of this.enemies) {
          if (e.dead || e.x > W + 6 || s.hit.includes(e.uid)) continue;
          if (Math.abs(s.x - e.x) > e.w / 2 + s.r || s.y < e.y - e.h - s.r || s.y > e.y + s.r) continue;
          if (s.expl) { this.boom(s.x, s.y, s.expl, s.dmg); gone = true; break; }
          s.hit.push(e.uid); this.damage(e, s.dmg, { x: s.x, y: s.y });
          if (s.burn) e.burn = Math.min(3, e.burn + .5);
          if (this.p.s.expl && s.kind !== 'flame') this.boom(s.x, s.y, 22 * this.p.s.radius, s.dmg * this.p.s.expl, 1);
          if (s.pierce-- <= 0) { gone = true; break; }
        }
        if (!gone) a[n++] = s;
      }
      a.length = n;
    }
    updBullets(dt) {
      const b = this.box(), p = this.p, a = this.bullets, keep = [];
      const inBox = (x, y, r) => x > b.x0 - r && x < b.x1 + r && y > b.y0 - r && y < b.y1 + r;
      for (const s of a) {
        s.t -= dt; if (s.t <= 0) continue;
        if (s.g) s.vy += s.g * dt;
        if (s.home) { const c = Math.atan2(s.vy, s.vx), w = Math.atan2(p.y - 14 - s.y, p.x - s.x), da = Math.atan2(Math.sin(w - c), Math.cos(w - c)), v = Math.hypot(s.vx, s.vy), na = c + clamp(da, -s.home * dt, s.home * dt); s.vx = Math.cos(na) * v; s.vy = Math.sin(na) * v; }
        s.x += s.vx * dt; s.y += s.vy * dt;
        if (s.x < -20 || s.x > W + 30 || s.y < -80) continue;
        if (s.y >= GY - 2) {
          if (s.boom) { this.fx('eboom', s.x, GY - 4, { r: s.boom }); if (Math.abs(p.x - s.x) < s.boom * .75 && p.y > GY - 22) this.hurt(s.by); } else this.fx('spark', s.x, GY);
          continue;
        }
        if (inBox(s.x, s.y, s.r * .7) && p.inv <= 0) { this.hurt(s.by); this.fx('spark', s.x, s.y); continue; }
        keep.push(s);
      }
      if (this.bullets === a) this.bullets = keep; else if (this.bullets.length) this.bullets = this.bullets.filter(x => keep.includes(x) || !a.includes(x));
      for (const w of this.waves) { w.x += w.v * dt; w.t -= dt; if (Math.abs(w.x - p.x) < 10 && b.y1 > GY - w.h) this.hurt(w.by); }
      this.waves = this.waves.filter(w => w.t > 0 && w.x > -20 && w.x < W + 20);
      for (const m of this.beams) {
        if (m.tele > 0) { m.tele -= dt; if (m.tele <= 0) this.fx('beam', m.e.x, m.y0); } else { m.dur -= dt; if (b.y1 > m.y0 && b.y0 < m.y1 && p.x < m.e.x) this.hurt(m.by); }
      }
      this.beams = this.beams.filter(m => m.dur > 0 && !m.e.dead);
    }
    updDrones(dt) {
      const n = Math.min(6, this.p.s.drone), p = this.p;
      while (this.drones.length < n) this.drones.push({ x: p.x, y: p.y - 40, cd: this.drones.length * .15 }); this.drones.length = n;
      this.drones.forEach((d, i) => {
        const a = this.t * 1.6 + i / n * 6.283; d.x += (p.x + Math.cos(a) * 24 - d.x) * 6 * dt; d.y += (p.y - 38 + Math.sin(a) * 8 - d.y) * 6 * dt; d.cd -= dt;
        if (d.cd > 0) return; let t = null, bd = 1e9; for (const e of this.enemies) if (!e.dead && e.x < W) { const q = dist2(e.x, e.y, d.x, d.y); if (q < bd) { bd = q; t = e; } }
        if (!t) return; d.cd = .62; const g = Math.atan2(t.y - t.h / 2 - d.y, t.x - d.x);
        this.shots.push({ x: d.x, y: d.y, vx: Math.cos(g) * 380, vy: Math.sin(g) * 380, dmg: 6 * p.s.dmg * p.s.droneMul * lvMul(p.lv), life: 1.6, kind: 'drone', pierce: 0, expl: 0, homing: 0, burn: 0, hit: [], lv: 1, r: 2 });
      });
    }

    // ── 스테이지 클리어 → 유물 → 갈림길 ──────────────────────────
    stageClear() {
      this.mode = 'choose'; this.score += 500 * this.stage;
      const pool = CD.RELICS.filter(r => !this.has(r.id)); this.relicPick = this.lrng.sample(pool, 3).map(r => r.id);
      const risk = this.lrng.sample(['rich', 'elite', 'barrage'], 2); this.routePick = ['safe', ...risk];
      Log.info('STAGE', { event: 'clear', stage: this.stage, time: this.stageT, hp: this.p.hp, score: this.score, relic_choices: this.relicPick.join(',') || '없음' });
      if (this.hooks.clear) this.hooks.clear();
    }
    takeRelic(id) {
      if (!CD.RELIC[id] || this.has(id)) { Log.warn('RELIC', { id, reason: '유효하지_않은_선택' }); return; }
      this.relics.push(id); const b = this.p.s.dmg; this.recalc(); Log.info('RELIC', { id, name: CD.RELIC[id].name, dmg: `${b.toFixed(2)}→${this.p.s.dmg.toFixed(2)}`, max_hp: this.p.s.maxHp });
    }
    takeRoute(id) { this.route = CD.ROUTES[id] ? id : 'safe'; this.startStage(this.stage + 1); }
  }
  Sim.PLAT = PLAT; Sim.DROP_TTL = DROP_TTL; Sim.QUEUE_MAX = QUEUE_MAX;
  CD.Sim = Sim;
})(globalThis.CD = globalThis.CD || {});
