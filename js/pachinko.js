// VERSION: v6.0.0 — 2026-12-24 — 유닛 체력과 교전, 중력, 위치 고정, 강화 장치, 끌어서 배치
// 알까기 구역의 핀볼 장치: 봉, 범퍼, 킥커, 회전막대, 스피너, 사출구, 포털, 가속판, 777 표적, 강화 구간.
// 영웅 알, 핀볼 구슬, 전리품, 밀려난 적이 모두 collide() 하나를 함께 쓴다.
(function (CD) {
  'use strict';
  const X0 = 12, X1 = 348, CX = 180, DZ = 452;                    // DZ: 이 선 아래는 디펜스 구역(장치 없음)
  const GATE_PERIOD = 9, GATE_W = 84, DEVICE_MAX = 60;
  // 좌우 대칭 배치. 가운데와 양옆에 넓은 길을 남겨 겨냥한 대로 나가게 한다.
  const m = a => a.flatMap(([x, ...r]) => [[x, ...r], [360 - x, ...r]]);
  const LAYOUT = [
    { pad: [[110, 150], [250, 150], [180, 262], [180, 395]], bump: [[180, 205], ...m([[88, 285]])], peg: m([[40, 190]]), sling: 1, spin: [[180, 320]], rotor: [], hole: [], portal: [], boost: [] },
    { pad: [[100, 140], [262, 140], [180, 225], [110, 385]], bump: m([[110, 215]]), peg: m([[60, 310]]), sling: 1, spin: [[180, 160]], rotor: [], hole: [[180, 300]], portal: [[40, 160], [320, 380]], boost: [] },
    { pad: [[120, 140], [240, 140], [180, 335], [180, 405]], bump: m([[70, 195]]), peg: [], sling: 1, spin: m([[116, 345]]), rotor: [[180, 250, 44, 1.6]], hole: [], portal: [], boost: m([[36, 330]]) },
    { pad: [[110, 150], [250, 150], [95, 330], [265, 330]], bump: [[180, 330]], peg: m([[40, 300]]), sling: 1, spin: [[180, 245]], rotor: [[96, 225, 36, 1.8], [264, 225, 36, -1.8]], hole: [[180, 165]], portal: [[36, 160], [324, 385]], boost: [] },
    { pad: [[110, 150], [250, 150], [180, 245], [180, 400]], bump: [[180, 180], ...m([[100, 235]])], peg: [], sling: 1, spin: m([[60, 320]]), rotor: [[180, 318, 42, 2]], hole: m([[34, 200]]), portal: [], boost: m([[126, 400]]) },
  ];
  const SPOTS = []; for (const y of [130, 175, 235, 270, 300, 350, 372, 395, 420]) for (const x of [58, 120, 180, 240, 302]) SPOTS.push([x, y]);   // 다른 장치와 겹치는 자리는 뽑을 때 제외

  class Board {
    constructor(rng, hooks, stage) {
      this.rng = rng; this.hooks = hooks || {}; this.gates = []; this.gateT = 0; this.gateN = 2; this.gateW = GATE_W; this.period = GATE_PERIOD; this.jam = 0;
      this.cur = { x: CX, y: 300, on: false }; this.device = 'magnet'; this.energy = 0; this.using = false; this.build(stage || 1); this.shuffleGates();
    }
    build(n) {
      const L = LAYOUT[(n - 1) % LAYOUT.length], C = (a, o) => a.map(([x, y]) => ({ x, y, hit: 0, ...o }));
      this.targets = C([[54, 92], [180, 92], [306, 92]], { r: 14, e: .9, kick: 40, target: 1, on: false });
      this.bumps = C(L.bump, { r: 17, e: .9, kick: 190, bump: 1 }); this.pegs = C(L.peg, { r: 5, e: .85, kick: 0 });
      this.slings = L.sling ? [{ x1: 22, y1: 372, x2: 62, y2: 424 }, { x1: 338, y1: 372, x2: 298, y2: 424 }].map(s => ({ ...s, r: 5, e: .7, kick: 230, hit: 0, sling: 1 })) : [];
      this.rotors = L.rotor.map(([x, y, len, w]) => ({ x, y, len, w, a: 0, r: 5, e: .7, kick: 0, hit: 0, rotor: 1 }));
      this.spins = C(L.spin, { w: 58, v: 0, a: 0 }); this.holes = C(L.hole, { r: 16 }); this.portals = C(L.portal, { r: 15 }); this.boosts = C(L.boost, { r: 17 });
      this.pads = []; for (const [x, y] of L.pad) this.pads.push({ x, y, r: 19, type: this.rollPad(), cd: 0, hit: 0 });
      this.circles = [...this.targets, ...this.bumps, ...this.pegs];
    }
    rollPad() { const used = (this.pads || []).map(p => p.type); return this.rng.pick(Object.keys(CD.PADS).filter(k => !used.includes(k))); }
    // o={x,y,vx,vy,r}를 모든 고체 장치와 충돌시킨다. dry=미리보기(장치 상태를 바꾸지 않음)
    collide(o, cb, dry) {
      const res = (q, px, py, sx, sy) => {
        const dx = o.x - px, dy = o.y - py, rr = o.r + q.r, d2 = dx * dx + dy * dy; if (d2 >= rr * rr) return;
        const d = Math.sqrt(d2) || .01, nx = d2 ? dx / d : 0, ny = d2 ? dy / d : -1, vn = (o.vx - sx) * nx + (o.vy - sy) * ny; o.x = px + nx * rr; o.y = py + ny * rr; if (vn >= 0) return;
        o.vx -= (1 + q.e) * vn * nx; o.vy -= (1 + q.e) * vn * ny; if (q.kick && vn < -25) { const k = q.kick * (o.soft || 1); o.vx += nx * k; o.vy += ny * k; } if (!dry && vn < -18) { q.hit = 1; if (cb) cb(q, -vn, px, py); }
      };
      for (const q of this.circles) res(q, q.x, q.y, 0, 0);
      const seg = (q, x1, y1, x2, y2) => { const ax = x2 - x1, ay = y2 - y1, t = CD.clamp(((o.x - x1) * ax + (o.y - y1) * ay) / (ax * ax + ay * ay), 0, 1), px = x1 + ax * t, py = y1 + ay * t; if (q.rotor) res(q, px, py, -(py - q.y) * q.w, (px - q.x) * q.w); else res(q, px, py, 0, 0); };
      for (const q of this.slings) seg(q, q.x1, q.y1, q.x2, q.y2);
      for (const q of this.rotors) { const c = Math.cos(q.a) * q.len, s = Math.sin(q.a) * q.len; seg(q, q.x - c, q.y - s, q.x + c, q.y + s); }
    }
    shuffleGates() {
      const old = this.gates.map(g => g.key), pick = this.rng.sample(SPOTS.map((s, i) => i).filter(i => !old.includes(i) && ![...this.pads, ...this.circles, ...this.holes, ...this.portals, ...this.spins, ...this.rotors].some(q => Math.abs(q.x - SPOTS[i][0]) < 66 && Math.abs(q.y - SPOTS[i][1]) < 30)), this.gateN);
      this.gates = pick.map((i, k) => { const roll = this.rng.next(), type = roll < .5 ? 'up1' : roll < .68 ? 'up2' : 'swap', w = this.gateW * (type === 'up2' ? .8 : 1); return { id: ++Board.gid, key: i, x: CD.clamp(SPOTS[i][0], w / 2 + 6, 354 - w / 2), y: SPOTS[i][1], w, type, hit: 0 }; });
      this.gateT = this.period; CD.Log.debug('GATE', { event: 'move', period: this.period, gates: this.gates.map(g => `${g.type}@${g.x | 0},${g.y | 0}`).join('|') });
    }
    addEnergy(type, sec) { this.device = type; this.energy = Math.min(DEVICE_MAX, this.energy + sec); }
    step(dt, busy) {
      this.gateT -= dt; if (this.gateT <= 0) this.shuffleGates(); if (this.jam > 0) this.jam -= dt;
      for (const q of this.pads) if (q.cd > 0 && (q.cd -= dt) <= 0) { q.type = null; q.type = this.rollPad(); } for (const q of this.rotors) q.a += q.w * dt; for (const q of this.spins) { q.a += q.v * dt; q.v *= 1 - 1.6 * dt; }
      this.using = this.cur.on && this.energy > 0 && busy; if (this.using) this.energy = Math.max(0, this.energy - dt); this.cur.x = CD.clamp(this.cur.x, X0, X1); this.cur.y = CD.clamp(this.cur.y, 60, DZ - 10);
    }
  }
  Board.gid = 0; Object.assign(Board, { X0, X1, CX, DZ, GATE_W, DEVICE_MAX, LAYOUT }); CD.Board = Board;
})(globalThis.CD = globalThis.CD || {});
