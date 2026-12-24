// VERSION: v7.0.0 — 2026-12-24 — 칸 배치와 발사대, 레벨과 경험치, 봉 강화, 전원 원거리, 비행 중 무적
// 알까기 구역의 핀볼판: 봉 12개로 시작하고, 봉을 눌러 여러 장치로 바꾸거나 단계를 올린다. 판이 끝날 때까지 유지된다.
// 영웅 알, 핀볼 구슬, 전리품이 모두 collide() 하나를 함께 쓴다.
(function (CD) {
  'use strict';
  const X0 = 12, X1 = 348, CX = 180, DZ = 452;                    // DZ: 이 선 아래는 디펜스 구역(장치 없음)
  const GATE_PERIOD = 9, GATE_W = 84, DEVICE_MAX = 60;
  // 봉 자리: 엇갈린 12곳. 사이를 넓게 두어 겨냥한 대로 나가게 한다
  const SLOTS = [[100, 128], [260, 128], [45, 190], [180, 190], [315, 190], [105, 255], [255, 255], [45, 320], [180, 320], [315, 320], [108, 385], [252, 385]];
  const SPOTS = []; for (const y of [159, 222, 288, 352, 420]) for (const x of [70, 180, 290]) SPOTS.push([x, y]);   // 강화 구간은 봉 줄 사이에만 놓는다
  const SHAPE = {
    peg: { r: 6, e: .85, kick: 0, solid: 1 }, bump: { r: 16, e: .9, kick: 190, solid: 1 }, target: { r: 14, e: .9, kick: 60, solid: 1 }, rotor: { r: 5, e: .7, kick: 0, solid: 1, len: 34, w: 1.8 },
    spin: { r: 8, w: 58 }, hole: { r: 15 }, portal: { r: 15 }, boost: { r: 16 },
  };

  class Board {
    constructor(rng, hooks, stage, parts) {
      this.rng = rng; this.hooks = hooks || {}; this.gates = []; this.gateT = 0; this.gateN = 0; this.gateW = GATE_W; this.period = GATE_PERIOD; this.jam = 0; this.stage = stage || 1;
      this.cur = { x: CX, y: 300, on: false }; this.device = 'magnet'; this.energy = 0; this.using = false;
      this.slots = SLOTS.map(([x, y], i) => Board.part(i, x, y, parts && parts[i] ? parts[i][0] : 'peg', parts && parts[i] ? parts[i][1] : 1)); this.refresh(); this.shuffleGates();
    }
    static part(i, x, y, type, lv) { return { i, x, y, type, lv, hit: 0, cd: 0, a: 0, v: 0, ...(SHAPE[type] || { r: 19 }) }; }
    set(i, type, lv) { const q = this.slots[i]; this.slots[i] = Board.part(i, q.x, q.y, type, lv); this.slots[i].hit = 1; this.refresh(); return this.slots[i]; }
    refresh() { this.solids = this.slots.filter(q => q.solid); this.passes = this.slots.filter(q => !q.solid); this.bumps = this.slots.filter(q => q.type === 'bump'); }
    at(x, y) { let t = null, bd = 28 * 28; for (const q of this.slots) { const d = CD.dist2(q.x, q.y, x, y); if (d < bd) { bd = d; t = q; } } return t; }
    // o={x,y,vx,vy,r}를 모든 고체 장치와 충돌시킨다. dry=미리보기(장치 상태를 바꾸지 않음)
    collide(o, cb, dry) {
      for (const q of this.solids) {
        let px = q.x, py = q.y, sx = 0, sy = 0; if (Math.abs(o.x - px) > 60 || Math.abs(o.y - py) > 60) continue;
        if (q.type === 'rotor') { const ax = Math.cos(q.a) * q.len, ay = Math.sin(q.a) * q.len, t = CD.clamp(((o.x - q.x) * ax + (o.y - q.y) * ay) / (q.len * q.len), -1, 1); px += ax * t; py += ay * t; sx = -(py - q.y) * q.w; sy = (px - q.x) * q.w; }
        const dx = o.x - px, dy = o.y - py, rr = o.r + q.r, d2 = dx * dx + dy * dy; if (d2 >= rr * rr) continue;
        const d = Math.sqrt(d2) || .01, nx = d2 ? dx / d : 0, ny = d2 ? dy / d : -1, vn = (o.vx - sx) * nx + (o.vy - sy) * ny; o.x = px + nx * rr; o.y = py + ny * rr; if (vn >= 0) continue;
        o.vx -= (1 + q.e) * vn * nx; o.vy -= (1 + q.e) * vn * ny; if (q.kick && vn < -25) { const k = q.kick * (.85 + .15 * q.lv) * (o.soft || 1); o.vx += nx * k; o.vy += ny * k; } if (!dry && vn < -18) { q.hit = 1; if (cb) cb(q, -vn, px, py); }
      }
    }
    shuffleGates() {
      const old = this.gates.map(g => g.key), pick = this.rng.sample(SPOTS.map((s, i) => i).filter(i => !old.includes(i)), this.gateN);
      this.gates = pick.map((i, k) => { const roll = this.rng.next(), type = roll < .5 ? 'up1' : roll < .68 ? 'up2' : 'swap', w = this.gateW * (type === 'up2' ? .8 : 1); return { id: ++Board.gid, key: i, x: CD.clamp(SPOTS[i][0], w / 2 + 6, 354 - w / 2), y: SPOTS[i][1], w, type, hit: 0 }; });
      this.gateT = this.period; CD.Log.debug('GATE', { event: 'move', period: this.period, gates: this.gates.map(g => `${g.type}@${g.x | 0},${g.y | 0}`).join('|') });
    }
    addEnergy(type, sec) { this.device = type; this.energy = Math.min(DEVICE_MAX, this.energy + sec); }
    step(dt, busy) {
      this.gateT -= dt; if (this.gateT <= 0) this.shuffleGates(); if (this.jam > 0) this.jam -= dt;
      for (const q of this.slots) { if (q.cd > 0) q.cd -= dt; if (q.type === 'rotor') q.a += q.w * dt; else if (q.type === 'spin') { q.a += q.v * dt; q.v *= 1 - 1.6 * dt; } }
      this.using = this.cur.on && this.energy > 0 && busy; if (this.using) this.energy = Math.max(0, this.energy - dt); this.cur.x = CD.clamp(this.cur.x, X0, X1); this.cur.y = CD.clamp(this.cur.y, 60, DZ - 10);
    }
  }
  Board.gid = 0; Object.assign(Board, { X0, X1, CX, DZ, GATE_W, DEVICE_MAX, SLOTS }); CD.Board = Board;
})(globalThis.CD = globalThis.CD || {});
