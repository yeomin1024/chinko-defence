// VERSION: v2.0.0 — 2026-12-22 — 세로 모바일 화면, 드래그 이동, 3택 1 카드 (변경 이력: CHANGELOG.md)
// 공통 기반: 버전, 구조화 로그, 시드 난수, 수학 유틸. DOM에 의존하지 않는다(Node 테스트에서도 사용).
(function (CD) {
  'use strict';
  CD.VERSION = '2.0.0';

  // 논리 해상도(=픽셀 아트 1px). 화면에는 정수배로 확대해 그린다.
  // 세로 9:16. FRONT=파칭코 기계 아랫변(몬스터가 나오는 선)
  CD.W = 360; CD.H = 640; CD.FRONT = 212;

  // ── 로그: [STAGE] [TIMESTAMP] key=value ... ────────────────────────────
  const LV = { DEBUG: 0, INFO: 1, WARN: 2, OFF: 3 };
  const Log = {
    level: 'INFO', buffer: [], max: 400, sink: null,
    write(level, stage, fields) {
      if (LV[level] < LV[Log.level]) return;
      const kv = Object.entries(fields || {}).map(([k, v]) =>
        k + '=' + (typeof v === 'number' && !Number.isInteger(v) ? v.toFixed(3) : String(v).replace(/\s+/g, '_'))).join(' ');
      const line = `[${stage}] [${new Date().toISOString()}] ${level === 'INFO' ? '' : 'level=' + level + ' '}${kv}`;
      Log.buffer.push(line);
      if (Log.buffer.length > Log.max) Log.buffer.shift();
      if (Log.sink) Log.sink(line, level);
    },
    debug: (s, f) => Log.write('DEBUG', s, f),
    info: (s, f) => Log.write('INFO', s, f),
    warn: (s, f) => Log.write('WARN', s, f),
  };
  CD.Log = Log;

  // ── 시드 난수(mulberry32). 게임 결과에 영향을 주는 난수는 모두 이것을 쓴다. ──
  class RNG {
    constructor(seed) { this.s = seed >>> 0; }
    next() {
      let t = (this.s = (this.s + 0x6D2B79F5) >>> 0);
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    }
    range(a, b) { return a + (b - a) * this.next(); }
    int(a, b) { return Math.floor(this.range(a, b + 1)); }
    chance(p) { return this.next() < p; }
    pick(arr) { return arr[Math.floor(this.next() * arr.length)]; }
    weighted(arr, w) {
      let tot = 0; for (const a of arr) tot += w(a);
      let r = this.next() * tot;
      for (const a of arr) { r -= w(a); if (r < 0) return a; }
      return arr[arr.length - 1];
    }
    sample(arr, n) {
      const a = arr.slice(), out = [];
      while (out.length < n && a.length) out.push(a.splice(Math.floor(this.next() * a.length), 1)[0]);
      return out;
    }
  }
  CD.RNG = RNG;
  CD.hashSeed = str => { let h = 2166136261; for (const c of String(str)) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return h >>> 0; };
  CD.clamp = (v, a, b) => v < a ? a : v > b ? b : v;
  CD.dist2 = (ax, ay, bx, by) => (ax - bx) * (ax - bx) + (ay - by) * (ay - by);
})(globalThis.CD = globalThis.CD || {});
