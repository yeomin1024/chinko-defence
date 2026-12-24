// VERSION: v4.0.0 — 2026-12-24 — 알까기 타워 디펜스로 개편
// 전장 장치: 봉, 범퍼, 강화 구간, 777 표적, 포털, 가속판과 전리품 캡슐 물리. 영웅 알의 물리는 sim.js가 이 배치를 함께 쓴다.
(function (CD) {
  'use strict';
  const X0 = 12, X1 = 348, Y0 = 176, Y1 = 452, R = 11, CX = (X0 + X1) / 2, W2 = X0 + X1;          // 보드 내부 영역, 캡슐 반지름
  const COL = (X1 - X0) / 6, ROW0 = 200, ROWH = 46, ROWS = 6;
  const GRAV = 215, VMAX = 215, GATE_PERIOD = 9, PADDLE_W = 84, GATE_W = 80;
  const DEVICE_MAX = 60;

  class Board {
    constructor(rng, hooks, stage) {
      this.rng = rng; this.hooks = hooks || {};
      this.caps = []; this.gates = []; this.gateT = 0; this.gateN = 3; this.gateW = GATE_W;
      this.period = GATE_PERIOD; this.golden = false; this.jam = 0; this.cur = { x: CX, y: 320, on: false };
      this.device = 'magnet'; this.energy = 0; this.drain = 1; this.using = false;
      this.buildPegs(stage); this.shuffleGates();
    }
    // 스테이지마다 핀 일부를 튕김 범퍼로 바꿔 배치에 변화를 준다.
    buildPegs(stage) {
      const pegs = [];
      for (let r = 0; r < ROWS; r++) {
        const y = ROW0 + r * ROWH;
        if (r % 2 === 0) for (let i = 1; i < 6; i++) pegs.push({ x: X0 + i * COL, y, r: 4, e: .52, hit: 0 });
        else {
          for (let i = 1; i < 5; i++) pegs.push({ x: X0 + (i + .5) * COL, y, r: 4, e: .52, hit: 0 });
          pegs.push({ x: X0, y, r: 7, e: .5, hit: 0, wall: 1 }, { x: X1, y, r: 7, e: .5, hit: 0, wall: 1 });
        }
      }
      for (const p of this.rng.sample(pegs.filter(p => !p.wall), 4)) { p.r = 11; p.e = 1.05; p.bump = 1; }
      // 봉 일부를 빼서 길을 내고, 그 자리에 포털과 가속판을 놓는다(스테이지가 오르면 장치가 늘어난다)
      const gone = this.rng.sample(pegs.filter(p => !p.wall && !p.bump), 9), n = stage || 1; this.pegs = pegs.filter(p => !gone.includes(p));
      this.portals = n >= 2 ? this.rng.sample(gone, 2).map(p => ({ x: p.x, y: p.y, r: 13 })) : [];
      if (this.portals.length && Math.hypot(this.portals[0].x - this.portals[1].x, this.portals[0].y - this.portals[1].y) < 90) this.portals[1].x = this.portals[0].x > CX ? 60 : W2 - 60;
      const rest = gone.filter(p => !this.portals.some(q => Math.hypot(q.x - p.x, q.y - p.y) < 40));
      this.boosts = n >= 3 ? rest.slice(0, 2).map(p => ({ x: p.x, y: p.y, r: 14 })) : [];
      this.targets = [54, 180, 306].map(x => ({ x, y: 118, r: 13, on: false, hit: 0 }));
    }
    shuffleGates() {
      const spots = [];
      for (let k = 0; k < ROWS - 1; k++) for (let c = 0; c < 4; c++) spots.push({ k, c });
      const old = this.gates.map(g => g.key);
      const picks = this.rng.sample(spots.filter(s => !old.includes(s.k * 10 + s.c)), 12), used = [];
      this.gates = [];
      for (const s of picks) {                                  // 같은 높이에는 하나만 두어 겹치지 않게 한다
        if (this.gates.length >= this.gateN) break;
        if (used.includes(s.k)) continue;
        used.push(s.k);
        const roll = this.rng.next(), type = roll < .5 ? 'up1' : roll < .68 ? 'up2' : 'swap';
        const w = this.gateW * (type === 'up2' ? .75 : 1);
        const cx = CD.clamp(X0 + (s.c + .5) * (X1 - X0) / 4, X0 + w / 2, X1 - w / 2);
        this.gates.push({ id: ++Board.gid, key: s.k * 10 + s.c, x: cx, y: ROW0 + ROWH * s.k + ROWH / 2, w, type, hit: 0 });
      }
      this.gateT = this.period;
      CD.Log.debug('GATE', { event: 'move', period: this.period, gates: this.gates.map(g => `${g.type}@${g.x | 0},${g.y | 0}`).join('|') });
    }
    get busy() { return this.caps.length > 0; }
    drop(item, idx, n) {
      const span = n > 1 ? (idx - (n - 1) / 2) * 96 : 0;
      this.caps.push({ item, x: CD.clamp(CX + span + this.rng.range(-24, 24), X0 + R, X1 - R), y: Y0 + 10 - idx * 4,
        vx: this.rng.range(-30, 30), vy: 20, a: 0, still: 0, age: 0, passed: [] });
    }
    addEnergy(type, sec) { this.device = type; this.energy = Math.min(DEVICE_MAX, this.energy + sec); }

    step(dt) {
      this.gateT -= dt; if (this.gateT <= 0) this.shuffleGates();
      if (this.jam > 0) this.jam -= dt;
      this.using = this.cur.on && this.energy > 0 && this.busy;
      if (this.using) this.energy = Math.max(0, this.energy - dt * this.drain);
      this.cur.x = CD.clamp(this.cur.x, X0, X1); this.cur.y = CD.clamp(this.cur.y, Y0 + 14, Y1 - 6);
      const h = dt / 2;
      for (let s = 0; s < 2; s++) for (const c of this.caps) this.move(c, h);
      for (let i = this.caps.length - 1; i >= 0; i--) {
        const c = this.caps[i];
        if (c.y > Y1 + 4) { this.caps.splice(i, 1); this.hooks.exit && this.hooks.exit(c); }
      }
    }
    move(c, h) {
      const py = c.y; c.age += h;
      let ax = 0, ay = GRAV;
      if (this.using) {
        const dx = this.cur.x - c.x, dy = this.cur.y - c.y;
        if (this.device === 'magnet') {
          const d = Math.hypot(dx, dy) || 1, f = d < 140 ? 620 * Math.min(1, d / 18) : 0;
          ax += dx / d * f; ay += dy / d * f * .8; c.vx *= 1 - 2.2 * h;
        } else if (this.device === 'tilt') ax += CD.clamp((this.cur.x - CX) / 100, -1, 1) * 380;
      }
      c.vx += ax * h; c.vy += ay * h; c.vx *= 1 - .5 * h;
      c.vx = CD.clamp(c.vx, -VMAX, VMAX); c.vy = CD.clamp(c.vy, -VMAX * 1.25, VMAX);
      c.x += c.vx * h; c.y += c.vy * h; c.a += c.vx * h * .07;
      if (c.x < X0 + R) { c.x = X0 + R; c.vx = Math.abs(c.vx) * .6; }
      if (c.x > X1 - R) { c.x = X1 - R; c.vx = -Math.abs(c.vx) * .6; }
      if (c.y < Y0) { c.y = Y0; c.vy = Math.abs(c.vy) * .4; }
      if (c.age < 22) {                                         // 22초를 넘기면 핀을 통과시켜 끼임을 막는다
        for (const p of this.pegs) {
          const dx = c.x - p.x, dy = c.y - p.y, rr = R + p.r, d2 = dx * dx + dy * dy;
          if (d2 >= rr * rr) continue;
          const d = Math.sqrt(d2) || .01, nx = d2 ? dx / d : 0, ny = d2 ? dy / d : -1, vn = c.vx * nx + c.vy * ny;
          c.x = p.x + nx * rr; c.y = p.y + ny * rr;
          if (vn < 0) {
            const k = -(1 + p.e) * vn; c.vx += nx * k + this.rng.range(-9, 9); c.vy += ny * k;
            if (p.bump) { c.vx += nx * 45; c.vy += ny * 45; }
            if (vn < -22) { p.hit = 1; this.hooks.peg && this.hooks.peg(p, c); }
          }
        }
        if (this.using && this.device === 'paddle' && c.vy > 0 && Math.abs(c.x - this.cur.x) < PADDLE_W / 2 + 3
          && py + R <= this.cur.y + 8 && c.y + R >= this.cur.y - 1) {
          c.y = this.cur.y - R - 1; c.vy = -185; c.vx += (c.x - this.cur.x) * 3; this.hooks.peg && this.hooks.peg(this.cur, c);
        }
        for (const o of this.caps) {
          if (o === c) continue;
          const dx = c.x - o.x, dy = c.y - o.y, d2 = dx * dx + dy * dy;
          if (d2 < 4 * R * R && d2 > 0) {
            const d = Math.sqrt(d2), nx = dx / d, ny = dy / d, ov = (2 * R - d) / 2, rv = (c.vx - o.vx) * nx + (c.vy - o.vy) * ny;
            c.x += nx * ov; c.y += ny * ov; o.x -= nx * ov; o.y -= ny * ov;
            if (rv < 0) { c.vx -= nx * rv * .8; c.vy -= ny * rv * .8; o.vx += nx * rv * .8; o.vy += ny * rv * .8; }
          }
        }
      }
      c.still = Math.hypot(c.vx, c.vy) < 9 && !this.using ? c.still + h : 0;
      if (c.still > .35) { c.vx += this.rng.range(-90, 90); c.vy -= 40; c.still = 0; }
      if (this.jam <= 0) for (const g of this.gates) {
        if ((py - g.y) * (c.y - g.y) <= 0 && py !== c.y && Math.abs(c.x - g.x) <= g.w / 2 && !c.passed.includes(g.id)) {
          c.passed.push(g.id); g.hit = 1; this.hooks.gate && this.hooks.gate(c, g);
        }
      }
    }
  }
  Board.gid = 0;
  Object.assign(Board, { X0, X1, Y0, Y1, R, CX, PADDLE_W, GATE_W, DEVICE_MAX });
  CD.Board = Board;
})(globalThis.CD = globalThis.CD || {});
