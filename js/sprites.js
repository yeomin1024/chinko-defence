// VERSION: v1.0.0 — 2026-12-22 — 최초 구현
// 픽셀 아트를 코드로 굽는다: 도형을 1배율로 그린 뒤 알파를 이진화하고 1px 외곽선을 입혀 캐시한다.
(function (CD) {
  'use strict';
  const cache = new Map(), TAU = Math.PI * 2, INK = '#1d1016';
  const mk = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
  let c;                                                         // 현재 굽는 컨텍스트
  const E = (x, y, rx, ry, col) => { c.fillStyle = col; c.beginPath(); c.ellipse(x, y, Math.max(.1, rx), Math.max(.1, ry), 0, 0, TAU); c.fill(); };
  const R = (x, y, w, h, col) => { c.fillStyle = col; c.fillRect(x, y, w, h); };
  const P = (p, col) => { c.fillStyle = col; c.beginPath(); for (let i = 0; i < p.length; i += 2) c.lineTo(p[i], p[i + 1]); c.closePath(); c.fill(); };
  const L = (x1, y1, x2, y2, w, col) => { c.strokeStyle = col; c.lineWidth = w; c.lineCap = 'round'; c.beginPath(); c.moveTo(x1, y1); c.lineTo(x2, y2); c.stroke(); };
  // 왼쪽 위에서 빛이 드는 음영 구
  const B = (x, y, rx, ry, base, lit, dark) => { c.save(); E(x, y, rx, ry, dark); c.beginPath(); c.ellipse(x, y, rx, ry, 0, 0, TAU); c.clip(); E(x - rx * .16, y - ry * .2, rx * .95, ry * .92, base); E(x - rx * .38, y - ry * .48, rx * .42, ry * .34, lit); c.restore(); };
  const box = (x, y, w, h, base, lit, dark) => { R(x, y, w, h, base); R(x, y, w, Math.max(1, h * .18), lit); R(x, y + h * .75, w, h * .25, dark); };
  const eye = (x, y, r, dir) => { E(x, y, r, r * 1.1, '#fff'); E(x + r * .35 * dir, y + r * .1, r * .52, r * .62, INK); };

  function finish(cv, outline) {
    const x = cv.getContext('2d'), w = cv.width, h = cv.height, im = x.getImageData(0, 0, w, h), d = im.data, a = new Uint8Array(w * h);
    for (let i = 0; i < a.length; i++) { a[i] = d[i * 4 + 3] > 120 ? 1 : 0; d[i * 4 + 3] = a[i] ? 255 : 0; }
    if (outline) {
      const o = parseInt(outline.slice(1), 16);
      for (let y = 0; y < h; y++) for (let X = 0; X < w; X++) { const i = y * w + X; if (a[i]) continue; if ((X && a[i - 1]) || (X < w - 1 && a[i + 1]) || (y && a[i - w]) || (y < h - 1 && a[i + w])) { d[i * 4] = o >> 16; d[i * 4 + 1] = o >> 8 & 255; d[i * 4 + 2] = o & 255; d[i * 4 + 3] = 255; } }
    }
    x.putImageData(im, 0, 0); return cv;
  }
  function bake(key, w, h, fn, outline) {
    let s = cache.get(key); if (s) return s;
    s = mk(w, h); const prev = c; c = s.getContext('2d'); fn(w, h); c = prev; finish(s, outline === undefined ? INK : outline); cache.set(key, s); return s;
  }
  function white(key, src) { const k = key + '#w'; let s = cache.get(k); if (s) return s; s = mk(src.width, src.height); const x = s.getContext('2d'); x.drawImage(src, 0, 0); x.globalCompositeOperation = 'source-in'; x.fillStyle = '#fff6df'; x.fillRect(0, 0, s.width, s.height); cache.set(k, s); return s; }

  // ── 플레이어(중심 x=20, 발 y=42) ──
  function hero(id, pose, f) {
    const [red, hair, pants] = CD.CHARS[id].col;
    return bake(`h${id}${pose}${f}`, 44, 46, () => {
      const cr = pose === 'crouch', g = 43, hip = cr ? 34 : 29, a = f / 8 * TAU, sw = pose === 'run' ? Math.sin(a) * 6 : pose === 'air' ? 4 : 2.6, up = pose === 'run' ? Math.max(0, Math.cos(a)) * 4 : pose === 'air' ? 3 : 0, up2 = pose === 'run' ? Math.max(0, -Math.cos(a)) * 4 : pose === 'air' ? 6 : 0;
      const bob = pose === 'run' ? Math.abs(Math.sin(a)) * 1.4 : pose === 'idle' ? (f % 2 ? .8 : 0) : 0, y = hip - bob;
      const leg = (dx, l, col) => { L(19 + dx * .2, y, 19 + dx * .7, (y + g - l) / 2 + 1, 5.4, col); L(19 + dx * .7, (y + g - l) / 2 + 1, 19 + dx, g - 3 - l, 4.6, col); box(16 + dx, g - 5 - l, 8, 5, '#5a3a26', '#8a5c3a', '#38210f'); };
      leg(-sw, up2, '#3a4430'); leg(sw, up, pants);
      B(18, y - 6, 7, 8, '#c9a86a', '#ead09a', '#8d6d3c');                 // 조끼
      R(13, y - 1, 12, 2.5, '#5a3a26'); R(18, y - 1, 3, 2.5, '#ffd23f'); L(13, y - 11, 22, y - 3, 1.6, '#6b4527');
      const hy = y - 17;
      const flap = Math.sin(a * 2) * 2; P([12, hy - 3, 3, hy - 4 + flap, 5, hy + flap, 1, hy + 3 + flap, 12, hy + 1], red);
      B(19, hy, 8, 8.2, '#f0b98a', '#ffdcb4', '#c07f55');
      E(17, hy - 5, 8.4, 5, hair); P([11, hy - 5, 9, hy + 3, 13, hy + 1], hair); P([20, hy - 9, 28, hy - 6, 26, hy - 2], hair); E(15, hy - 7.5, 3, 1.4, '#ffffff55');
      R(11, hy - 4, 16, 3.4, red); R(12, hy - 4, 10, 1, '#ffffff66');
      R(21.4, hy - .2, 2, 3.8, INK); R(25, hy - .2, 1.6, 3.6, INK); L(22, hy + 5, 25, hy + 4.6, 1, '#8c4a3a');
    });
  }
  // 총+팔: 회전 중심 (14,16)
  const GUN = {
    pistol: () => { box(20, 12, 9, 3.5, '#8d99a6', '#dfe7ee', '#4c5560'); R(20, 14, 3, 5, '#4a3322'); },
    mg: () => { box(15, 11, 19, 5, '#5c6672', '#aab6c2', '#363d46'); R(33, 12.4, 6, 2, '#2b3036'); box(20, 16, 5, 6, '#c08a2c', '#f0c35c', '#7d5714'); },
    shotgun: () => { box(15, 12, 22, 3, '#70787f', '#c3cdd6', '#434a50'); box(20, 15, 10, 3, '#8b5a2f', '#bd844c', '#5b3818'); },
    rocket: () => { box(9, 8, 28, 7, '#5d7a43', '#93b26b', '#3b5227'); R(35, 7, 3, 9, '#33441f'); R(9, 7, 3, 9, '#33441f'); R(20, 15, 3, 4, '#33302c'); R(26, 9, 3, 5, '#d8342c'); },
    laser: () => { box(14, 11, 16, 6, '#e6e9ee', '#fff', '#9aa5b5'); R(29, 13, 8, 2, '#33d6e8'); R(17, 13, 8, 2, '#33d6e8'); E(37, 14, 2, 2, '#c8fbff'); },
    flame: () => { box(15, 12, 18, 4, '#a5382c', '#e3705c', '#6b1e18'); R(33, 12, 4, 4, '#3a3a3a'); B(21, 19, 5, 4, '#c98f2a', '#f4cf6b', '#7e5511'); },
    homing: () => { box(14, 8, 18, 10, '#7a5fa8', '#b39ade', '#4d3972'); for (const [x, y] of [[31, 10], [31, 15]]) { R(29, y - 1.6, 4, 3.6, '#2b2038'); E(33, y, 1.6, 1.6, '#ffb02e'); } },
  };
  const gun = (w, ai) => bake(`g${w}${ai}`, 84, 84, () => { c.translate(42, 42); c.rotate(-ai * TAU / 32); c.translate(-14, -16); L(12, 16, 19, 17, 4.4, '#f0b98a'); GUN[w](); L(15, 18, 22, 17.5, 4, '#f0b98a'); });

  // ── 몬스터: 왼쪽(플레이어 쪽)을 바라보게 그린다. 발끝 y=h-2, 중심 x=w/2 ──
  const goblin = (x, g, s, f, cloth) => { L(x - 2, g - 9, x - 3 - s, g - 2, 3.6, '#4e7a2c'); L(x + 2, g - 9, x + 3 + s, g - 2, 3.6, '#3d6121'); R(x - 6 - s, g - 3, 5, 3, '#3a2a1c'); R(x + 1 + s, g - 3, 5, 3, '#3a2a1c'); box(x - 5, g - 17, 10, 9, cloth, '#ffffff44', '#00000033'); P([x + 5, g - 22, x + 14, g - 27, x + 6, g - 17], '#5c8f35'); B(x, g - 21, 7, 6.4, '#74ab42', '#a9d870', '#4b7a26'); eye(x - 3, g - 22, 2.1, -1); R(x - 5, g - 17.6, 5, 1.2, INK); };
  const jelly = (w, h, f, base, lit, dark, crown) => { const q = Math.sin(f / 4 * TAU) * .07, rx = w * .44 * (1 + q), ry = h * .44 * (1 - q), cy = h - 2 - ry; B(w / 2, cy, rx, ry, base, lit, dark); E(w / 2 - rx * .35, cy - ry * .5, rx * .16, ry * .12, '#fff'); eye(w / 2 - rx * .45, cy - ry * .02, Math.max(2, rx * .17), -1); eye(w / 2 + rx * .05, cy - ry * .02, Math.max(2, rx * .17), -1); L(w / 2 - rx * .45, cy + ry * .42, w / 2 + rx * .05, cy + ry * .42, Math.max(1.2, rx * .07), dark); };
  const DRAW = {
    slime: [24, 20, (w, h, f) => jelly(w, h, f, '#58c4d8', '#b8f3f5', '#2a7f9c')],
    split: [30, 26, (w, h, f) => { jelly(w, h, f, '#d86bb0', '#ffc0e4', '#8f3475'); L(w / 2 + 1, 6, w / 2 + 3, h - 4, 1.4, '#8f3475'); }],
    rifle: [38, 34, (w, h, f) => { goblin(21, h - 2, Math.sin(f / 4 * TAU) * 3, f, '#8a5a34'); E(21, h - 28, 8, 3.4, '#6b7278'); R(12, h - 27, 18, 2, '#454b50'); L(6, h - 13, 24, h - 14, 3, '#3b4046'); L(18, h - 13, 26, h - 11, 3, '#7a4a26'); }],
    bomber: [32, 32, (w, h, f) => { const s = Math.sin(f / 4 * TAU) * 2; L(13, h - 7, 12 - s, h - 3, 4, '#4d3a30'); L(19, h - 7, 20 + s, h - 3, 4, '#4d3a30'); B(16, h - 13, 9, 9, '#8a6a58', '#b8967f', '#594236'); E(9, h - 14, 4, 3, '#f0a0a0'); E(7, h - 15, 1.6, 1.6, '#5a2430'); eye(12, h - 19, 2, -1); box(9, h - 27, 15, 5, '#ffb02e', '#ffe08a', '#b87410'); R(7, h - 23, 18, 2, '#b87410'); E(9, h - 25, 2, 2, '#fff8c8'); B(24, h - 13, 5, 5, '#3a3a44', '#8a8a98', '#1c1c22'); L(26, h - 18, 28, h - 21, 1.4, f % 2 ? '#ff6b2e' : '#ffd23f'); }],
    shield: [36, 36, (w, h, f) => { goblin(22, h - 2, Math.sin(f / 4 * TAU) * 2.5, f, '#4c5f85'); P([14, h - 25, 22, h - 32, 30, h - 25], '#9aa5b5'); R(14, h - 26, 16, 2, '#6b7686'); }],
    boar: [40, 28, (w, h, f) => { const s = Math.sin(f / 4 * TAU) * 4; for (const x of [12, 28]) { L(x, h - 9, x - s, h - 3, 4, '#5a3226'); L(x + 4, h - 9, x + 4 + s, h - 3, 4, '#44241a'); } B(23, h - 13, 14, 8.5, '#a05a3c', '#d48c64', '#66321e'); P([14, h - 21, 20, h - 26, 26, h - 21, 32, h - 24, 34, h - 17], '#4a2418'); B(10, h - 12, 7.5, 7, '#b46a48', '#dc9a72', '#743c26'); E(4, h - 10, 3, 3.6, '#eba48c'); R(2, h - 11, 1.4, 2, INK); R(5, h - 11, 1.4, 2, INK); P([7, h - 8, 4, h - 15, 10, h - 9], '#fff3d6'); eye(10, h - 15, 1.9, -1); }],
    bat: [36, 26, (w, h, f) => { const u = [-7, -2, 5, 0][f % 4]; for (const s of [-1, 1]) P([18, 12, 18 + s * 9, 8 + u, 18 + s * 17, 11 + u, 18 + s * 13, 15 + u * .5, 18 + s * 9, 14, 18 + s * 5, 18], '#6d4a9c'); P([12, 8, 13, 1, 17, 6], '#50337a'); P([24, 8, 23, 1, 19, 6], '#50337a'); B(18, 12, 7, 7, '#8a63bd', '#bd9bea', '#50337a'); eye(15, 11, 2.2, -1); eye(20.5, 11, 2.2, -1); P([14, 16, 15.5, 20, 17, 16], '#fff'); }],
    mage: [34, 36, (w, h, f) => { const s = Math.sin(f / 4 * TAU) * 1.6; P([17, 12, 7, 32 + s, 12, 30, 17, 34 - s, 22, 30, 28, 32 + s], '#5a2f86'); P([17, 14, 11, 30, 17, 32], '#7d4bb0'); B(17, 13, 7, 6.4, '#2b1838', '#3d2450', '#1a0d24'); E(14, 13, 1.8, 2.2, '#ffd23f'); E(18.6, 13, 1.8, 2.2, '#ffd23f'); P([4, 10, 30, 10, 21, 7, 24, 0, 13, 6], '#7d4bb0'); R(11, 7, 13, 2, '#ffd23f'); L(5, 16, 5, 33, 2, '#8a5a34'); B(5, 14, 3.4, 3.4, '#ff5fa2', '#ffd0e4', '#a81f5c'); }],
    sniper: [42, 36, (w, h, f) => { const g = h - 2, s = Math.sin(f / 4 * TAU) * 3; for (const [d, col] of [[s, '#e8dfc6'], [-s, '#b9ae90']]) { L(24, g - 11, 24 + d, g - 3, 2.4, col); R(20 + d, g - 3, 6, 3, '#4c3a5c'); } P([18, g - 21, 31, g - 21, 33, g - 8, 17, g - 9], '#4c3a5c'); P([18, g - 21, 23, g - 21, 20, g - 9, 17, g - 9], '#7a6090'); B(24, g - 25, 6.4, 6, '#f2ead2', '#fff', '#b9ae90'); E(20.8, g - 25, 1.9, 2.3, INK); E(25.4, g - 25, 1.6, 2, INK); E(20.6, g - 25, .9, 1, '#ff4a3c'); R(20, g - 21, 6, 1, INK); P([16, g - 27, 33, g - 27, 29, g - 33, 20, g - 32], '#4c3a5c'); L(2, g - 16, 30, g - 17, 2.6, '#3b4046'); R(13, g - 21, 8, 3, '#23282c'); }],
    tank: [54, 34, (w, h, f) => { for (let i = 0; i < 5; i++) E(10 + i * 8.5, h - 6, 4.6, 4.6, '#3a3f45'); R(6, h - 11, 42, 8, '#4a5058'); for (let i = 0; i < 9; i++) R(6 + ((i * 5 + f * 1.25) % 42), h - 11, 2, 2, '#23272b'); for (let i = 0; i < 5; i++) E(10 + i * 8.5, h - 6, 2.4, 2.4, '#9aa5b0'); box(8, h - 18, 38, 8, '#a8763a', '#dcae66', '#6b4619'); B(29, h - 20, 11, 7, '#b88444', '#e8bd78', '#70491b'); L(20, h - 22, 3, h - 26, 4.4, '#6b4619'); R(1, h - 29, 4, 6, '#50330f'); R(27, h - 28, 7, 3, '#50330f'); eye(24, h - 21, 2.4, -1); }],
    golem: [64, 62, (w, h, f) => { const s = Math.sin(f / 4 * TAU) * 3, g = h - 2; const br = (x, y, W, H, b) => { box(x, y, W, H, b || '#b5604a', '#e09478', '#74352a'); R(x, y + H / 2, W, 1, '#74352a'); R(x + W / 3, y, 1, H / 2, '#74352a'); R(x + W * .66, y + H / 2, 1, H / 2, '#74352a'); }; br(18 - s, g - 14, 12, 14); br(36 + s, g - 14, 12, 14, '#96493a'); br(14, g - 40, 38, 27); br(3, g - 38 + s, 13, 25); br(50, g - 38 - s, 12, 25, '#96493a'); br(20, g - 56, 24, 17); R(22, g - 50, 7, 4, '#ffd23f'); R(33, g - 50, 7, 4, '#ffd23f'); R(24, g - 50, 3, 4, '#fff8d0'); R(23, g - 43, 15, 2, INK); P([20, g - 56, 26, g - 60, 34, g - 57, 40, g - 60, 44, g - 56], '#6fa046'); E(18, g - 38, 5, 2.4, '#6fa046'); }],
    shaman: [56, 52, (w, h, f) => { const s = Math.sin(f / 4 * TAU) * 3; E(28, h - 4, 20, 3, '#ffb02e'); B(28, h - 10, 17, 9, '#b5443a', '#e88070', '#6e1f1c'); E(28, h - 17, 17, 4.6, '#f6e4bc'); for (let i = 0; i < 5; i++) R(14 + i * 6.5, h - 12, 2, 8, '#ffd23f'); B(28, h - 27, 9, 8, '#74ab42', '#a9d870', '#4b7a26'); eye(23, h - 28, 2.8, -1); eye(30, h - 28, 2.8, -1); R(23, h - 23, 8, 1.6, INK); for (let i = -3; i <= 3; i++) P([28 + i * 3.4 - 2, h - 33, 28 + i * 6, h - 48 + Math.abs(i) * 2.5, 28 + i * 3.4 + 2, h - 33], ['#d8342c', '#ffd23f', '#2fa7b8'][(i + 3) % 3]); R(18, h - 35, 20, 3, '#8a5a34'); L(19, h - 24, 11, h - 21 + s, 3, '#5c8f35'); L(11, h - 21 + s, 17, h - 18 + s, 2, '#f6e4bc'); L(37, h - 24, 45, h - 21 - s, 3, '#4b7a26'); L(45, h - 21 - s, 39, h - 18 - s, 2, '#f6e4bc'); }],
    biker: [70, 48, (w, h, f) => { for (const x of [15, 54]) { B(x, h - 11, 10, 10, '#3a3a44', '#6a6a78', '#1c1c22'); E(x, h - 11, 5, 5, '#c3cdd6'); const a = f / 4 * Math.PI; L(x - Math.cos(a) * 5, h - 11 - Math.sin(a) * 5, x + Math.cos(a) * 5, h - 11 + Math.sin(a) * 5, 1.4, '#565e68'); } P([14, h - 22, 40, h - 21, 58, h - 24, 54, h - 10, 24, h - 9], '#d8342c'); P([14, h - 22, 40, h - 21, 38, h - 17, 16, h - 18], '#ff8a72'); L(10, h - 28, 15, h - 12, 3, '#c3cdd6'); E(9, h - 22, 4, 4, '#ffe88a'); L(46, h - 8, 66, h - 12, 4, '#9aa5b0'); if (f % 2) P([66, h - 15, 70, h - 12, 66, h - 9], '#ffb02e'); goblin(36, h - 14, 0, f, '#30303a'); box(28, h - 42, 16, 5, '#30303a', '#5c5c6c', '#17171d'); L(30, h - 27, 14, h - 27, 3, '#5c8f35'); }],
    king: [100, 82, (w, h, f) => { jelly(w, h - 0, f, '#64bf5a', '#c7f0a0', '#2f7a3f'); const y = h * .16 + Math.sin(f / 4 * TAU) * 3; P([30, y + 14, 27, y - 6, 39, y + 4, 50, y - 11, 61, y + 4, 73, y - 6, 70, y + 14], '#f0b01e'); P([30, y + 14, 27, y - 6, 39, y + 4, 44, y + 14], '#ffe07a'); R(30, y + 11, 40, 4, '#a86f0c'); E(50, y + 5, 3.4, 3.4, '#d8342c'); E(34, y + 8, 2, 2, '#33b6e8'); E(66, y + 8, 2, 2, '#33b6e8'); for (const [x, Y, r] of [[70, 60, 5], [78, 50, 3], [62, 70, 3]]) E(x, Y, r, r, '#a8e08a'); P([31, 58, 35, 66, 39, 58], '#fff'); P([45, 58, 49, 65, 52, 58], '#fff'); }],
    crab: [118, 72, (w, h, f) => { const s = Math.sin(f / 4 * TAU) * 3; for (let i = 0; i < 3; i++) for (const d of [-1, 1]) { const x = 62 + d * (12 + i * 11); L(62 + d * 12, h - 22, x + d * 7, h - 24 - (i % 2 ? s : -s), 4.4, '#8b2f24'); L(x + d * 7, h - 24 - (i % 2 ? s : -s), x + d * 11, h - 4, 3.6, '#c3cdd6'); } B(62, h - 30, 33, 18, '#d8512e', '#ff9d70', '#86281a'); R(33, h - 28, 58, 4, '#6b7686'); for (let i = 0; i < 7; i++) E(38 + i * 8, h - 26, 1.4, 1.4, '#e8eef4'); for (const x of [48, 64]) { L(x, h - 45, x - 2, h - 56, 3, '#8b2f24'); eye(x - 2, h - 58, 5, -1); } for (let i = 0; i < 4; i++) R(38 + i * 6, h - 20, 3, 5, '#fff3d6'); L(34, h - 32, 20, h - 38 + s, 6, '#8b2f24'); B(16, h - 44 + s, 14, 11, '#d8512e', '#ff9d70', '#86281a'); P([0, h - 46 + s, 16, h - 42 + s, 2, h - 39 + s], '#2a1614'); L(92, h - 36, 104, h - 42 - s, 6, '#6b1f16'); B(106, h - 48 - s, 10, 9, '#b8401f', '#e87c52', '#6b1f16'); box(66, h - 58, 20, 12, '#6b7686', '#aab6c4', '#3f4854'); L(68, h - 54, 46, h - 60, 5, '#3f4854'); }],
    dragon: [120, 90, (w, h, f) => { const u = [-20, -6, 14, 2][f % 4]; const bn = '#efe6cc', bd = '#b7a983'; for (const [s, col] of [[1, '#7a3f8f'], [-1, '#9c56b5']]) { P([62, 42, 62 + s * 24, 26 + u, 62 + s * 54, 32 + u, 62 + s * 44, 44 + u * .6, 62 + s * 34, 42 + u * .4, 62 + s * 22, 54], col); L(62, 42, 62 + s * 24, 26 + u, 3.4, bn); L(62 + s * 24, 26 + u, 62 + s * 54, 32 + u, 2.6, bn); L(62 + s * 24, 26 + u, 62 + s * 34, 42 + u * .4, 1.8, bd); } for (let i = 0; i < 6; i++) B(78 + i * 6, 52 + i * 3 + Math.sin(f / 4 * TAU + i) * 2, 5 - i * .6, 5 - i * .6, bn, '#fff', bd); B(62, 50, 17, 13, '#5d2f70', '#7a4390', '#3c1c4a'); for (let i = 0; i < 5; i++) { L(51 + i * 5.4, 40, 49 + i * 5.4, 60, 2.6, bn); } L(46, 46, 30, 38, 7, bd); L(46, 45, 30, 37, 4, bn); B(24, 36, 14, 10, bn, '#fff', bd); P([14, 34, 1, 38, 2, 44, 20, 45], bn); P([4, 46, 22, 46, 26, 50, 8, 52], bd); for (let i = 0; i < 4; i++) P([4 + i * 4, 43, 6 + i * 4, 48, 8 + i * 4, 43], '#fff'); E(20, 35, 4, 4.4, INK); E(19, 35, 2, 2.4, '#5ff0c8'); E(5, 39, 1.2, 1.2, INK); P([28, 28, 42, 14, 34, 30], bd); P([22, 27, 32, 11, 29, 29], bn); L(56, 62, 52, 74, 3, bn); L(68, 62, 70, 74, 3, bd); }],
    witch: [70, 80, (w, h, f) => { const s = Math.sin(f / 4 * TAU) * 2.4; P([35, 34, 14, 72 + s, 24, 70, 32, 78 - s, 42, 70, 50, 77 + s, 58, 71], '#2f6fa8'); P([35, 34, 14, 72 + s, 24, 70, 30, 74], '#6fb6e0'); P([22, 32, 48, 32, 53, 40, 17, 40], '#e8f6ff'); for (let i = 0; i < 6; i++) E(20 + i * 6, 40, 4, 3, '#fff'); P([44, 20, 58, 40 + s, 52, 52 + s, 45, 42], '#bfe6f5'); P([25, 22, 18, 40 - s, 25, 48, 28, 32], '#dff5ff'); B(34, 24, 10, 9.5, '#cfe6f2', '#fff', '#8fb4cc'); R(27, 23, 3, 5, '#1d3f78'); R(35, 23, 3, 5, '#1d3f78'); L(26, 20, 31, 22, 1.4, '#1d3f78'); L(39, 20, 34, 22, 1.4, '#1d3f78'); L(30, 31, 35, 30.4, 1.2, '#7a2f58'); P([21, 17, 24, 3, 29, 12, 34, 0, 39, 12, 45, 3, 47, 17], '#7fd8f0'); P([21, 17, 24, 3, 29, 12, 31, 17], '#d8f8ff'); L(24, 42, 10, 48 + s, 4, '#cfe6f2'); L(8, 24, 10, 72, 2.4, '#7f9db8'); P([8, 10, 1, 20, 8, 30, 15, 20], '#7fd8f0'); P([8, 10, 1, 20, 8, 20], '#e8fcff'); }],
    jackpot: [112, 112, (w, h, f) => { const s = Math.sin(f / 4 * TAU) * 2.4, g = h - 2; P([20, 32, 6, 4, 34, 20], '#5b1a22'); P([92, 32, 106, 4, 78, 20], '#5b1a22'); P([20, 32, 6, 4, 22, 20], '#a83a3a'); box(26 - s, g - 10, 18, 10, '#30303a', '#5c5c6c', '#17171d'); box(68 + s, g - 10, 18, 10, '#30303a', '#5c5c6c', '#17171d'); L(18, 60, 4, 76 + s, 7, '#7a2430'); B(6, 80 + s, 6, 6, '#c3cdd6', '#fff', '#76818c'); L(94, 60, 106, 46 - s, 6, '#7a2430'); B(106, 40 - s, 6, 6, '#ffd23f', '#fff6c0', '#b87d10'); c.fillStyle = '#c4242c'; c.beginPath(); c.roundRect(16, 18, 80, 84, 14); c.fill(); c.fillStyle = '#f0584e'; c.beginPath(); c.roundRect(18, 20, 50, 7, 4); c.fill(); R(16, 88, 80, 8, '#7a1420'); c.fillStyle = '#ffd23f'; c.beginPath(); c.roundRect(24, 30, 64, 32, 6); c.fill(); R(28, 34, 56, 24, '#fff3d6'); R(46, 34, 1.6, 24, INK); R(64, 34, 1.6, 24, INK); eye(37, 45, 7, -1); eye(74, 45, 7, -1); c.fillStyle = '#d8342c'; c.fillRect(50, 38, 11, 4); P([61, 38, 61, 42, 56, 54, 51, 54, 56, 42], '#d8342c'); P([28, 34, 44, 40, 44, 34], '#7a1420'); P([84, 34, 68, 40, 68, 34], '#7a1420'); P([26, 68, 86, 68, 78, 86, 34, 86], '#2a0a10'); for (let i = 0; i < 7; i++) { P([28 + i * 8, 68, 32 + i * 8, 76, 36 + i * 8, 68], '#fff3d6'); if (i > 0 && i < 6) P([30 + i * 8, 86, 34 + i * 8, 79, 38 + i * 8, 86], '#fff3d6'); } for (let i = 0; i < 9; i++) E(22 + i * 8.5, 97, 2, 2, (i + f) % 2 ? '#fff6c0' : '#ff9d2e'); }],
  };
  // 공격 준비 자세 대신 외곽선 색으로 정예를 구분한다
  function enemy(id, f, outline) { const [w, h, fn] = DRAW[id]; return bake(`e${id}${f}${outline || ''}`, w + 4, h + 4, () => { c.translate(2, 2); fn(w, h, f); }, outline || INK); }

  // ── 전리품 캡슐 ── 배경색=등급, 가운데=아이콘
  const ICON = {
    mg: () => { box(3, 7, 11, 3, '#4c5560', '#9aa5b0', '#30363c'); R(6, 10, 3, 3, '#c08a2c'); }, shotgun: () => { R(3, 7, 11, 2, '#5c6672'); R(5, 9, 6, 2, '#8b5a2f'); R(4, 9, 2, 4, '#8b5a2f'); },
    rocket: () => { P([3, 6, 10, 6, 14, 8.5, 10, 11, 3, 11], '#5d7a43'); P([10, 6, 14, 8.5, 10, 11], '#d8342c'); }, laser: () => { L(3, 12, 13, 5, 2.4, '#12a5bd'); E(13, 5, 2, 2, '#12a5bd'); },
    flame: () => { P([8.5, 2, 13, 9, 11, 14, 6, 14, 4, 9], '#e2541c'); P([8.5, 7, 10.5, 11, 8.5, 14, 6.5, 11], '#ffd23f'); }, homing: () => { L(4, 12, 11, 6, 3, '#7a5fa8'); P([9, 4, 14, 4, 13, 9], '#7a5fa8'); },
    dmg: () => { P([8.5, 2, 10.5, 7, 15, 8.5, 10.5, 10.5, 8.5, 15, 6.5, 10.5, 2, 8.5, 6.5, 7], '#d8342c'); }, rate: () => { P([3, 4, 8, 8.5, 3, 13], '#d8342c'); P([8, 4, 13, 8.5, 8, 13], '#d8342c'); },
    crit: () => { c.strokeStyle = '#a81f5c'; c.lineWidth = 1.6; c.beginPath(); c.arc(8.5, 8.5, 4.4, 0, TAU); c.stroke(); R(8, 2, 1.4, 13, '#a81f5c'); R(2, 8, 13, 1.4, '#a81f5c'); }, speed: () => { P([5, 3, 9, 3, 9, 9, 14, 11, 14, 13, 5, 13], '#7a4a26'); },
    pierce: () => { L(3, 8.5, 11, 8.5, 2, '#5c6672'); P([10, 5, 15, 8.5, 10, 12], '#5c6672'); }, multi: () => { for (const y of [4, 8.5, 13]) L(4, y, 12, y, 2, '#c07a10'); }, expl: () => { B(8, 9.5, 4.6, 4.6, '#3a3a44', '#8a8a98', '#1c1c22'); L(11, 5, 13, 3, 1.6, '#e2541c'); },
    chain: () => { P([10, 1, 4, 9, 8, 9, 6, 16, 13, 7, 9, 7], '#1f7fd8'); }, luck: () => { for (const [x, y] of [[6, 6], [11, 6], [6, 11], [11, 11]]) E(x, y, 2.8, 2.8, '#3f9a3a'); }, drone: () => { R(4, 7, 9, 4, '#4c5560'); R(2, 4, 5, 1.6, '#8d99a6'); R(10, 4, 5, 1.6, '#8d99a6'); E(8.5, 9, 1.6, 1.6, '#ff4a3c'); },
    maxHp: () => { E(6, 6.5, 3.2, 3.2, '#d8342c'); E(11, 6.5, 3.2, 3.2, '#d8342c'); P([3, 8, 14, 8, 8.5, 14.5], '#d8342c'); R(7.8, 5, 1.6, 6, '#fff'); R(5.6, 7.2, 6, 1.6, '#fff'); }, heal: () => { P([8.5, 3, 14, 13, 3, 13], '#fff'); P([8.5, 3, 14, 13, 11, 13, 7, 5.5], '#e4e0d4'); R(6, 9, 5, 4, '#26402c'); },
    shield: () => { P([3, 3, 14, 3, 14, 9, 8.5, 15, 3, 9], '#2f6fb8'); P([3, 3, 8.5, 3, 8.5, 15, 3, 9], '#6fa8e0'); }, bomb: () => { E(8.5, 7, 5, 4.4, '#d8512e'); R(7, 9, 3, 5, '#e88a5c'); E(8.5, 14, 4, 1.6, '#d8512e'); },
    magnet: () => { c.strokeStyle = '#d8342c'; c.lineWidth = 3.4; c.beginPath(); c.arc(8.5, 7.5, 3.8, Math.PI, 0); c.stroke(); R(3, 7, 3.4, 5, '#d8342c'); R(10.6, 7, 3.4, 5, '#d8342c'); R(3, 11, 3.4, 3, '#5c6672'); R(10.6, 11, 3.4, 3, '#5c6672'); }, paddle: () => { L(3, 12, 14, 12, 2.6, '#7a5fa8'); E(8.5, 6, 2.6, 2.6, '#c07a10'); }, tilt: () => { L(3, 12, 14, 7, 2.4, '#1f8a7a'); P([8.5, 10, 12, 15, 5, 15], '#5c6672'); E(6, 6, 2.2, 2.2, '#c07a10'); },
  };
  const icon = id => bake('i' + id, 17, 17, () => ICON[id](), null);
  const capsule = (id, grade) => bake(`c${id}${grade}`, 19, 19, () => { const col = CD.GRADES[grade].col; E(9.5, 9.5, 8.5, 8.5, col); E(9.5, 9.5, 7, 7, '#fffaf0'); c.save(); c.translate(9.5, 9.5); c.scale(.72, .72); c.translate(-8.5, -8.5); ICON[id](); c.restore(); E(6, 5, 2.2, 1.4, '#fff'); });

  // ── 배경: 테마별로 그린 뒤 색을 줄이고 디더링해 픽셀 아트 질감을 낸다 ──
  const TH = {
    city:   { sky: ['#4b1f4f', '#c2475a', '#ffb35c'], sun: ['#fff0b0', 470, 190, 46], far: '#8a3a5c', mid: '#5a2648', near: '#331a35', gr: ['#7a4a3c', '#a8694c', '#4a2a2a'], pl: '#c88a5c' },
    jungle: { sky: ['#0f4a4a', '#2f9a7a', '#d8e88a'], sun: ['#fbffd0', 500, 120, 30], far: '#2f8a70', mid: '#1b6354', near: '#0e3c3a', gr: ['#4a6b2c', '#83a83c', '#2a3f1f'], pl: '#8ab04a' },
    desert: { sky: ['#2f6f9c', '#f0c078', '#ffe6a8'], sun: ['#ffffff', 420, 90, 26], far: '#d89a5c', mid: '#a8603c', near: '#5e3226', gr: ['#c08a4a', '#e8bd74', '#7d5228'], pl: '#c3cdd6' },
    ice:    { sky: ['#122a5c', '#3f7ab8', '#bfe8f5'], sun: ['#f4fbff', 450, 80, 24], far: '#7fb0d8', mid: '#4a7fb0', near: '#23497a', gr: ['#a8cfe6', '#eefaff', '#5c8ab0'], pl: '#eefaff' },
    palace: { sky: ['#2a0a24', '#7a1838', '#e0484a'], sun: null, far: '#5c1430', mid: '#3f0e28', near: '#24081c', gr: ['#6e1a2c', '#ffc23f', '#38101c'], pl: '#ffc23f' },
  };
  function background(theme) {
    const key = 'bg' + theme; let s = cache.get(key); if (s) return s;
    const t = TH[theme], W = CD.W, H = CD.H, G = CD.GROUND, r = new CD.RNG(CD.hashSeed(theme)); s = mk(W, H); const prev = c; c = s.getContext('2d');
    const g = c.createLinearGradient(0, 0, 0, G); g.addColorStop(0, t.sky[0]); g.addColorStop(.55, t.sky[1]); g.addColorStop(1, t.sky[2]); c.fillStyle = g; c.fillRect(0, 0, W, H);
    if (t.sun) { const [col, x, y, R0] = t.sun; const q = c.createRadialGradient(x, y, R0, x, y, R0 * 4); q.addColorStop(0, col + '88'); q.addColorStop(1, col + '00'); c.fillStyle = q; c.fillRect(0, 0, W, H); E(x, y, R0, R0, col); }
    const cloud = (x, y, w, col) => { for (let i = 0; i < 5; i++) E(x + (i - 2) * w * .2, y - Math.sin(i / 4 * Math.PI) * w * .1, w * .17, w * .08, col); };
    if (theme === 'city') {
      for (let i = 0; i < 6; i++) cloud(r.range(220, 640), r.range(30, 130), r.range(60, 130), '#ff8f7055');
      for (let x = 0; x < W; x += r.range(22, 44)) { const w = r.range(20, 46), h = r.range(60, 150); P([x, G, x, G - h, x + w * .4, G - h - r.range(0, 14), x + w * .6, G - h + 10, x + w, G - h + r.range(0, 20), x + w, G], t.far); }
      for (let x = -10; x < W; x += r.range(40, 74)) { const w = r.range(34, 62), h = r.range(40, 104), y = G - h; P([x, G, x, y, x + w * .3, y - 8, x + w * .5, y + 12, x + w, y + 4, x + w, G], t.mid); for (let i = 5; i < w - 8; i += 9) for (let j = 16; j < h - 8; j += 13) R(x + i, y + j, 4, 6, r.chance(.22) ? '#ffcf6b' : t.near); }
      for (const x of [240, 560]) { R(x, G - 96, 4, 96, t.near); R(x - 22, G - 96, 48, 3, t.near); L(x - 20, G - 94, x - 90, G - 60, 1, t.near); }
      P([360, G, 372, G - 20, 402, G - 26, 440, G - 18, 470, G - 22, 486, G], t.near); L(384, G - 24, 366, G - 40, 3, t.near); for (let i = 0; i < 14; i++) { const x = r.range(0, W), w = r.range(8, 26); P([x, G, x + w * .4, G - r.range(4, 12), x + w, G], t.near); }
    } else if (theme === 'jungle') {
      for (let i = 0; i < 9; i++) { const x = r.range(0, W), h = r.range(100, 190); L(x, G, x + r.range(-10, 10), G - h, 7, t.far); E(x, G - h, 44, 26, t.far); E(x + 26, G - h + 14, 30, 16, t.far); }
      for (const [x, h, w] of [[262, 118, 46], [400, 84, 34], [548, 138, 54], [610, 74, 30]]) { P([x - w * .13, G, x - w * .09, G - h, x + w * .09, G - h, x + w * .16, G], '#c9c7a0'); P([x, G, x + w * .02, G - h, x + w * .09, G - h, x + w * .16, G], '#8f9a78'); c.save(); c.beginPath(); c.rect(0, 0, W, G - h + 4); c.clip(); B(x, G - h + 4, w, w * .62, '#c4406a', '#f08aa0', '#7a2050'); for (let i = 0; i < 6; i++) E(x + (i - 2.6) * w * .3, G - h - 4 - (i % 2) * w * .26, w * .1, w * .07, '#ffe6c8'); c.restore(); R(x - w * .9, G - h + 3, w * 1.8, 3, '#5c1a40'); }
      for (let x = -10; x < W; x += 13) { const h = r.range(10, 34); P([x, G, x + r.range(-8, 8), G - h, x + 9, G], t.mid); } for (let i = 0; i < 9; i++) { const x = r.range(220, W); c.strokeStyle = t.near; c.lineWidth = 2; c.beginPath(); c.moveTo(x, 0); c.quadraticCurveTo(x + 14, 50, x + r.range(-10, 30), r.range(40, 110)); c.stroke(); }
      for (let x = -10; x < W; x += 22) E(x, 0, r.range(18, 34), r.range(10, 26), t.near); for (let x = 0; x < W; x += 17) P([x, G, x + r.range(-5, 5), G - r.range(5, 16), x + 8, G], t.near);
    } else if (theme === 'desert') {
      P([180, G, 270, G - 120, 330, G - 132, 380, G - 70, 470, G - 60, 560, G - 128, 640, G - 100, 640, G], '#e8b070'); P([0, G, 0, G - 50, 120, G - 74, 300, G - 36, 460, G - 66, 640, G - 40, 640, G], t.far);
      for (const [x, w, h] of [[250, 70, 74], [350, 56, 52], [440, 96, 88], [566, 80, 66]]) { box(x, G - h, w, h, t.mid, '#cf8658', '#7d4028'); for (let i = 6; i < w - 8; i += 12) R(x + i, G - h + 16, 7, 7, r.chance(.6) ? '#ffcf5c' : t.near); for (let i = 0; i < w; i += 10) P([x + i, G - h, x + i + 10, G - h - 8, x + i + 10, G - h], t.mid); }
      for (const [x, h] of [[282, 150], [474, 172], [508, 138], [610, 126]]) { box(x, G - h, 13, h, '#8a4a34', '#c07a54', '#5e3226'); for (let j = 0; j < h; j += 26) R(x, G - h + j, 13, 3, '#e8d0a0'); for (let k = 0; k < 4; k++) E(x + 8 + k * 9, G - h - 8 - k * 9, 7 + k * 3, 5 + k * 2, '#5e483c66'); }
      L(230, G - 34, 640, G - 34, 6, t.near); for (let x = 240; x < 640; x += 44) R(x, G - 34, 5, 34, t.near);
    } else if (theme === 'ice') {
      for (let k = 0; k < 3; k++) { c.strokeStyle = ['#8ef0c844', '#a8ffd833', '#c8a8ff33'][k]; c.lineWidth = 22; c.beginPath(); c.moveTo(180, 60 + k * 22); c.bezierCurveTo(330, 10 + k * 30, 430, 110 + k * 10, 660, 30 + k * 24); c.stroke(); }
      for (const [x, w, h] of [[220, 150, 110], [330, 190, 150], [480, 170, 120], [570, 170, 160]]) { P([x, G, x + w * .5, G - h, x + w, G], t.far); P([x + w * .5, G - h, x + w * .34, G - h * .68, x + w * .46, G - h * .74, x + w * .56, G - h * .64, x + w * .66, G - h * .68], '#fff'); }
      P([396, G - 12, 610, G - 12, 632, G - 50, 380, G - 40], '#8a3040'); R(380, G - 42, 250, 4, '#e8eef4'); box(520, G - 84, 56, 40, '#e8eef4', '#fff', '#9ab4cc'); for (let i = 0; i < 4; i++) R(526 + i * 12, G - 74, 7, 7, '#ffcf6b'); box(536, G - 112, 18, 30, '#d8743c', '#f0a070', '#8a3f1c'); L(430, G - 42, 430, G - 110, 3, t.near); L(430, G - 108, 480, G - 56, 2, t.near);
      for (let x = 0; x < W; x += r.range(16, 40)) { const h = r.range(8, 34); P([x, G, x + 5, G - h, x + 14, G], t.mid); P([x, G, x + 5, G - h, x + 6, G], '#d8f4ff'); } for (let i = 0; i < 150; i++) R(r.range(0, W) | 0, r.range(0, G) | 0, 1, 1, '#fff');
    } else {
      for (let x = 226; x < W; x += 104) { P([x, G, x, 90, x + 34, 40, x + 68, 90, x + 68, G], '#a82a3c'); P([x + 6, G, x + 6, 94, x + 34, 52, x + 62, 94, x + 62, G], t.far); for (let j = 0; j < 4; j++) E(x + 34, 96 + j * 46, 15, 15, ['#e0484a', '#ffc23f'][j % 2]); for (let j = 0; j < 4; j++) { E(x + 34, 96 + j * 46, 11, 11, '#fff3d6'); E(x + 34, 96 + j * 46, 5, 5, ['#ffc23f', '#d8342c'][j % 2]); } box(x + 74, 60, 22, G - 60, '#7a1c34', '#c04a54', '#3f0e28'); for (let j = 70; j < G; j += 18) E(x + 85, j, 2.6, 2.6, '#ffe08a'); }
      for (let x = 226; x < W + 40; x += 52) { L(x, 0, x + 26, 22, 1.6, '#ffc23f'); L(x + 26, 22, x + 52, 0, 1.6, '#ffc23f'); B(x + 26, 28, 9, 11, '#e0302c', '#ff8a70', '#8a1420'); R(x + 21, 18, 10, 3, '#ffc23f'); R(x + 21, 37, 10, 2, '#ffc23f'); }
      for (let x = 230; x < W; x += 58) { box(x, G - 58, 36, 58, '#3f0e28', '#7a2a4a', '#24081c'); R(x + 5, G - 50, 26, 28, ['#ffc23f', '#33b6c8', '#f07aa0'][(x / 58 | 0) % 3]); for (let i = 0; i < 9; i++) E(x + 9 + (i % 3) * 9, G - 45 + (i / 3 | 0) * 9, 1.4, 1.4, '#fff'); }
    }
    R(0, G, W, H - G, t.gr[0]); R(0, G, W, 4, t.gr[1]); for (let i = 0; i < 90; i++) R(r.range(0, W) | 0, r.range(G + 7, H) | 0, r.range(3, 14) | 0, 2, t.gr[2]); for (let i = 0; i < 40; i++) R(r.range(0, W) | 0, r.range(G + 6, H) | 0, r.range(2, 8) | 0, 1, t.gr[1]); if (theme === 'palace') for (let x = 0; x < W; x += 24) P([x, G + 10, x + 12, G + 22, x + 24, G + 10, x + 12, G + 34], t.gr[2]);
    const im = c.getImageData(0, 0, W, H), d = im.data, M = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = (y * W + x) * 4, o = (M[(y & 3) * 4 + (x & 3)] / 16 - .47) * 13; for (let k = 0; k < 3; k++) d[i + k] = Math.min(255, Math.round((d[i + k] + o) / 13) * 13); }
    c.putImageData(im, 0, 0); c = prev; cache.set(key, s); return s;
  }
  // ── 파칭코 기계 외장(투명 배경, 224×212) ──
  function machine() {
    return bake('machine', 228, 216, () => {
      const rr = (x, y, w, h, r, col) => { c.fillStyle = col; c.beginPath(); c.roundRect(x, y, w, h, r); c.fill(); };
      rr(2, 2, 224, 206, 14, '#8a1420'); rr(2, 2, 222, 202, 14, '#c4242c'); rr(5, 4, 214, 5, 3, '#f0675c'); rr(9, 27, 210, 178, 8, '#7a4a10'); rr(9, 26, 209, 176, 8, '#f0b83a'); rr(11, 28, 205, 3, 2, '#fff0b0');
      P([4, 196, 28, 196, 18, 214, 6, 212], '#8a1420'); P([224, 196, 200, 196, 210, 214, 222, 212], '#8a1420'); c.clearRect(18, 34, 192, 182); R(76, 2, 76, 27, '#7a1420'); rr(78, 4, 72, 24, 5, '#ffd23f'); rr(82, 7, 64, 18, 3, '#2a0a10');
      for (const x of [22, 34, 46, 58, 170, 182, 194, 206]) E(x, 17, 4.6, 4.6, '#7a1420');
    });
  }
  CD.Sprites = { hero, gun, enemy, white, capsule, icon, background, machine, bake, TH, INK, mk, size: id => DRAW[id] };
})(globalThis.CD = globalThis.CD || {});
