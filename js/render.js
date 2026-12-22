// VERSION: v1.0.0 — 2026-12-22 — 최초 구현
// Sim 상태를 캔버스에 그린다. 파티클과 화면 흔들림은 순수 연출이며 게임 결과에 영향을 주지 않는다.
(function (CD) {
  'use strict';
  const { W, H, GROUND: GY, Board, Sim, clamp } = CD, S = CD.Sprites, TAU = Math.PI * 2;
  const FONT = '"Black Han Sans", "Apple SD Gothic Neo", "Malgun Gothic", sans-serif', rnd = (a, b) => a + Math.random() * (b - a);
  const BCOL = { ball: ['#ff5a3c', '#ffe9a8'], orb: ['#e0409a', '#ffd6ee'], homing: ['#8a4be0', '#e8d4ff'], spike: ['#2f9fd8', '#e6fbff'], shell: ['#e2541c', '#ffd23f'] };
  class Renderer {
    constructor(cv) {
      this.cv = cv; this.c = cv.getContext('2d', { alpha: false }); this.parts = []; this.shake = 0; this.stop = 0; this.banner = null; this.fl = 0; this.t = 0; this.bulbs = 0;
      this.calm = !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches); this.resize();
    }
    resize() { const w = this.cv.clientWidth || 960, k = clamp(Math.round(w * (window.devicePixelRatio || 1) / W), 2, 4); if (this.k !== k) { this.k = k; this.cv.width = W * k; this.cv.height = H * k; } }
    add(p) { if (this.parts.length < 420) this.parts.push(Object.assign({ vx: 0, vy: 0, g: 0, t: .5, r: 2, col: '#fff', k: 'dot' }, p, { T: p.t || .5 })); }
    burst(x, y, n, cols, sp, o) { if (this.calm) n = Math.ceil(n / 3); for (let i = 0; i < n; i++) { const a = rnd(0, TAU), v = rnd(.3, 1) * sp; this.add(Object.assign({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - sp * .25, g: 320, t: rnd(.25, .7), r: rnd(1, 2.6), col: cols[i % cols.length] }, o)); } }
    text(x, y, s, col, size, t) { this.add({ k: 'text', x, y, vy: -26, s, col, r: size || 10, t: t || .8 }); }
    jolt(n) { if (!this.calm) this.shake = Math.max(this.shake, n); }
    // Sim 이벤트 → 연출 + 효과음
    fx(type, x, y, d) {
      const A = CD.Audio; A.play(type === 'peg' && d.bump ? 'bump' : type, type === 'pick' ? { grade: d.item.grade } : d);
      switch (type) {
        case 'fire': this.add({ k: 'flash', x, y, t: .05, r: d.w === 'shotgun' || d.w === 'rocket' ? 9 : 6, ang: d.ang, face: d.face }); if (d.w !== 'laser' && d.w !== 'flame') this.add({ x: x - d.face * 14, y: y + 1, vx: -d.face * rnd(30, 70), vy: rnd(-110, -70), g: 420, t: .55, r: 1.4, col: '#ffcf5c' }); break;
        case 'hit': this.burst(x, y, d.crit ? 7 : 3, d.crit ? ['#ffd23f', '#fff'] : ['#fff3d6', '#ff9d2e'], d.crit ? 130 : 80, { t: .22 }); if (d.crit) this.text(x + rnd(-6, 6), y - 8, Math.round(d.amt), '#ffd23f', 11, .55); break;
        case 'kill': { const e = d.e, big = !!e.boss; const col = { slime: ['#58c4d8', '#b8f3f5', '#2a7f9c'], split: ['#d86bb0', '#ffc0e4'], king: ['#64bf5a', '#c7f0a0'] }[e.id] || ['#d8342c', '#ff9d2e', '#5c6672', '#fff3d6']; this.burst(x, y, big ? 70 : 14, col, big ? 260 : 150); this.add({ k: 'boom', x, y, r: big ? 70 : e.w * .8 + 6, t: big ? .7 : .32 }); if (big) { this.jolt(9); this.stop = .16; this.fl = .5; for (let i = 0; i < 6; i++) this.add({ k: 'boom', x: x + rnd(-40, 40), y: y + rnd(-30, 30), r: rnd(20, 40), t: rnd(.4, 1) }); this.text(x, y - 20, '격파!', '#ffd23f', 22, 1.4); } else { this.jolt(1.2); if (e.affix) this.stop = .05; } break; }
        case 'boom': this.add({ k: 'boom', x, y, r: d.r, t: d.small ? .2 : .34 }); if (!d.small) { this.jolt(2.5); this.burst(x, y, 8, ['#ffb02e', '#5c4a40'], 130); } break;
        case 'eboom': this.add({ k: 'boom', x, y, r: d.r, t: .3 }); this.burst(x, y, 5, ['#ffb02e', '#7a4a3c'], 110); A.play('boom'); break;
        case 'nuke': this.fl = .9; this.jolt(10); this.add({ k: 'ring', x, y, r: 380, t: .6, col: '#fff' }); break;
        case 'hurt': this.fl = -.45; this.jolt(6); this.stop = .07; this.burst(x, y, 12, ['#ff5a3c', '#fff'], 140); break;
        case 'death': this.jolt(10); this.stop = .3; this.burst(x, y, 40, ['#d8342c', '#ffd23f', '#fff'], 210); break;
        case 'revive': this.fl = .7; this.add({ k: 'ring', x, y, r: 120, t: .7, col: '#ffb02e' }); this.text(x, y - 24, '부활!', '#ffd23f', 16, 1.3); break;
        case 'block': this.add({ k: 'ring', x, y, r: 26, t: .3, col: '#7dd8ff' }); break;
        case 'heal': this.text(x, y - 6, '+목숨', '#ff8fa8', 12, 1); break;
        case 'clank': if (Math.random() < .4) this.burst(x, y, 2, ['#dfe7ee', '#ffd23f'], 90, { t: .2 }); break;
        case 'break': this.burst(x, y, 14, ['#8b5a2f', '#dfe7ee'], 150); this.text(x, y - 14, '방패 파괴', '#dfe7ee', 10); break;
        case 'chain': this.add({ k: 'bolt', x, y, x2: d.x2, y2: d.y2, t: .16, col: '#9fe8ff' }); break;
        case 'spark': this.burst(x, y, 2, ['#ffe9a8'], 60, { t: .2, r: 1 }); break;
        case 'jump': case 'land': for (const s of [-1, 1]) this.add({ x: x + s * 4, y: y - 1, vx: s * 30, vy: -10, t: .25, r: 2, col: '#ffffff88' }); break;
        case 'stomp': this.jolt(4); this.burst(x, y - 2, 12, ['#c9a07a', '#7a4a3c'], 120); break;
        case 'peg': this.burst(x, y, d.bump ? 4 : 1, ['#fff6c0', '#ffd23f'], d.bump ? 90 : 40, { t: .22, r: 1, g: 90 }); break;
        case 'gate': this.add({ k: 'ring', x, y, r: 26, t: .35, col: CD.GRADES[d.grade].col }); this.burst(x, y, 10, [CD.GRADES[d.grade].col, '#fff'], 100, { g: 60 }); this.text(x, y - 8, d.type === 'swap' ? '변신!' : d.up ? CD.GRADES[d.grade].name + '!' : '최고 등급', CD.GRADES[d.grade].col, 12, .9); break;
        case 'pick': { const it = d.item, D = CD.ITEM[it.id], col = CD.GRADES[it.grade].col; this.add({ k: 'ring', x, y, r: 34, t: .35, col }); this.burst(x, y, 14, [col, '#fff'], 130); this.text(clamp(x, 60, 580), y - 16, D.name, col, 13, 1.3); break; }
        case 'fizzle': this.burst(x, y, 5, ['#d8cdb8', '#8a7a68'], 60, { t: .3 }); break;
        case 'loot': this.burst(x, y, 10, ['#ffd23f', '#fff'], 120); break;
        case 'hopper': this.bulbs = .4; break;
        case 'tell': this.add({ k: 'text', x, y: y, vy: -6, s: '!', col: '#ff4a3c', r: d.boss ? 20 : 13, t: .4 }); break;
        case 'rage': this.text(x, y - 6, '분노!', '#ff4a3c', 15, 1.2); this.jolt(5); break;
        case 'combo': this.text(x, y, d.n + ' 연속!', '#ffb02e', 14, 1); break;
        case 'synergy': this.banner = { a: '시너지: ' + d.name, b: d.need, t: 2.4, T: 2.4, col: '#ffd23f' }; break;
        case 'fever': this.banner = { a: '피버 타임!', b: '연사 1.6배, 강화 구간 효과 +1', t: 2, T: 2, col: '#ffd23f' }; this.fl = .4; break;
        case 'warning': this.banner = { a: d.name, b: d.mid ? '중간 보스 등장' : '보스 등장', t: 2.2, T: 2.2, col: '#ff5a3c', warn: 1 }; break;
        case 'stage': this.banner = { a: d.name, b: '스테이지 ' + d.n, t: 2.4, T: 2.4, col: '#fff3d6' }; break;
        case 'clear': this.banner = { a: '스테이지 클리어', b: '남은 전리품을 챙기세요', t: 2.4, T: 2.4, col: '#ffd23f' }; break;
        case 'jam': this.text(x, y, '구간 봉쇄!', '#ff4a3c', 16, 1.6); this.jolt(3); break;
        case 'beam': this.jolt(4); break;
      }
    }
    label(s, x, y, size, col, al, ink) { const c = this.c; c.font = `${size}px ${FONT}`; c.textAlign = al || 'left'; c.textBaseline = 'middle'; c.lineJoin = 'round'; c.lineWidth = Math.max(2, size * .24); c.strokeStyle = ink || S.INK; c.strokeText(s, x, y); c.fillStyle = col; c.fillText(s, x, y); }
    img(s, x, y, flip) { const c = this.c; if (flip) { c.save(); c.translate(Math.round(x), Math.round(y)); c.scale(-1, 1); c.drawImage(s, 0, 0); c.restore(); } else c.drawImage(s, Math.round(x), Math.round(y)); }

    draw(sim, dt, ui) {
      const c = this.c, k = this.k; this.t += dt; this.bulbs = Math.max(0, this.bulbs - dt); const th = S.TH[sim.def.theme];
      c.setTransform(k, 0, 0, k, 0, 0); c.imageSmoothingEnabled = false;
      this.shake = Math.max(0, this.shake - dt * 26); if (this.shake > .2) c.translate(rnd(-1, 1) * this.shake, rnd(-1, 1) * this.shake * .7);
      c.drawImage(S.background(sim.def.theme), 0, 0); this.ambient(sim.def.theme);
      const P = Sim.PLAT; c.fillStyle = S.INK; c.fillRect(P.x0 - 1, P.y - 1, P.x1 - P.x0 + 2, 10); c.fillStyle = th.gr[0]; c.fillRect(P.x0, P.y, P.x1 - P.x0, 8); c.fillStyle = th.pl; c.fillRect(P.x0, P.y, P.x1 - P.x0, 3); c.fillStyle = th.gr[2]; for (const x of [P.x0 + 8, P.x1 - 14]) { c.fillRect(x, P.y + 8, 5, GY - P.y - 8); } for (let x = P.x0 + 6; x < P.x1; x += 14) c.fillRect(x, P.y + 5, 6, 2);
      this.marks(sim); for (const e of sim.enemies) if (!e.dead) this.enemy(e, sim);
      this.player(sim); this.shots(sim); this.ebullets(sim); this.particles(dt, false);
      this.board(sim, ui); this.drops(sim); this.particles(0, true); this.hud(sim, ui, dt);
      c.setTransform(k, 0, 0, k, 0, 0); if (Math.abs(this.fl) > .02) { if (!this.calm) { c.globalAlpha = Math.min(.8, Math.abs(this.fl)); c.fillStyle = this.fl > 0 ? '#fff6df' : '#d8342c'; c.fillRect(0, 0, W, H); c.globalAlpha = 1; } this.fl *= Math.pow(.002, dt); }
    }
    ambient(theme) { if (this.calm || Math.random() > .16) return; const o = { city: { col: '#ffb35c', vy: -14, vx: -8, y: rnd(150, GY) }, jungle: { col: '#e8f7a0', vy: -8, vx: 6, y: rnd(80, GY) }, desert: { col: '#ffe6a8', vx: -70, vy: 4, y: rnd(150, GY) }, ice: { col: '#fff', vy: 34, vx: -18, y: rnd(-10, 160) }, palace: { col: '#ffc23f', vy: 22, vx: 5, y: rnd(0, 200) } }[theme]; this.add(Object.assign({ x: rnd(225, W + 20), t: 3, r: 1 }, o)); }
    marks(sim) {
      const c = this.c; for (const m of sim.marks) {
        if (m.type === 'spot') { c.globalAlpha = .55 + .3 * Math.sin(this.t * 24); c.fillStyle = '#ff4a3c'; c.beginPath(); c.ellipse(m.x, GY + 1, 14, 4, 0, 0, TAU); c.fill(); c.globalAlpha = 1; }
        else { const e = m.e, p = sim.p, x = e.x + e.face * e.w * .5, y = e.y - e.h * .6; c.globalAlpha = .75; c.strokeStyle = '#ff4a3c'; c.lineWidth = 1; c.setLineDash([5, 4]); c.beginPath(); c.moveTo(x, y); c.lineTo(p.x, p.y - 14); c.stroke(); c.setLineDash([]); c.globalAlpha = 1; }
      }
      for (const m of sim.beams) { const x1 = m.e.x - m.e.w * .4, h = m.y1 - m.y0; if (m.tele > 0) { c.globalAlpha = .28 + .2 * Math.sin(this.t * 40); c.fillStyle = '#ff4a3c'; c.fillRect(0, m.y0, x1, h); c.globalAlpha = 1; this.label(m.hi ? 'S 숙이기' : 'Space 점프', Math.min(400, sim.p.x + 44), m.hi ? m.y0 - 9 : m.y0 - 10, 11, '#fff', 'left'); } else { c.fillStyle = '#ff5a3c'; c.fillRect(0, m.y0, x1, h); c.fillStyle = '#ffd23f'; c.fillRect(0, m.y0 + h * .2, x1, h * .6); c.fillStyle = '#fff'; c.fillRect(0, m.y0 + h * .36, x1, h * .28); } }
    }
    shadow(x, y, w) { const c = this.c; c.fillStyle = '#1d101655'; c.beginPath(); c.ellipse(x, y, w, w * .22, 0, 0, TAU); c.fill(); }
    enemy(e, sim) {
      const c = this.c, f = Math.floor(e.t * (e.d.alt ? 9 : 6)) % 4, col = e.affix ? CD.AFFIXES[e.affix].col : e.raged && Math.sin(this.t * 14) > 0 ? '#ff3a2c' : undefined; let s = S.enemy(e.id, f, col); if (e.flash > 0) s = S.white(e.id + f + (col || ''), s);
      this.shadow(e.x, GY + 2, e.w * .55 * (e.d.alt ? .7 : 1)); let sx = 1, sy = 1; const wob = e.wind > 0 ? Math.sin(this.t * 50) * .8 : 0; if (e.d.ai === 'hop') { const v = clamp(e.vy / 300, -.25, .25); sx = 1 + v * .4; sy = 1 - v * .4; } const z = (e.scale || 1) * (e.small ? .65 : 1); sx *= z; sy *= z;
      c.save(); c.translate(Math.round(e.x + wob), Math.round(e.y + 3)); c.scale(e.face > 0 ? -sx : sx, sy); if (e.d.alt) c.translate(0, (s.height - e.h) / 2); c.drawImage(s, -s.width / 2, -s.height); c.restore();
      if (e.id === 'shield' && e.shield > 0) { const x = e.x + e.face * 11; c.fillStyle = S.INK; c.fillRect(x - 4, e.y - 28, 8, 25); c.fillStyle = '#9aa5b5'; c.fillRect(x - 3, e.y - 27, 6, 23); c.fillStyle = '#dfe7ee'; c.fillRect(x - 3, e.y - 27, 2, 23); c.fillStyle = '#d8342c'; c.fillRect(x - 1, e.y - 18, 3, 5); if (e.shield < e.maxShield * .5) { c.fillStyle = S.INK; c.fillRect(x - 2, e.y - 14, 4, 1); c.fillRect(x, e.y - 22, 1, 7); } }
      if (e.burn > 0 && Math.random() < .3) this.add({ x: e.x + rnd(-e.w, e.w) * .4, y: e.y - rnd(0, e.h), vy: -40, t: .3, r: 2.2, col: Math.random() < .5 ? '#ff7a2e' : '#ffd23f' });
      if (!e.boss && (e.hp < e.maxHp || e.affix)) { const w = Math.max(16, e.w), y = e.y - e.h - 9; c.fillStyle = S.INK; c.fillRect(e.x - w / 2 - 1, y - 1, w + 2, 4); c.fillStyle = col || '#ff5a3c'; c.fillRect(e.x - w / 2, y, w * clamp(e.hp / e.maxHp, 0, 1), 2); if (e.affix) this.label(CD.AFFIXES[e.affix].name, e.x, y - 7, 9, col, 'center'); }
    }
    player(sim) {
      const p = sim.p, c = this.c; if (sim.over) return; this.shadow(p.x, p.ground ? p.y + 1 : GY + 2, 9);
      if (p.inv > 0 && Math.floor(this.t * 18) % 2) return;
      const pose = p.crouch ? 'crouch' : !p.ground ? 'air' : Math.abs(p.vx) > 20 ? 'run' : 'idle', f = pose === 'run' ? Math.floor(p.anim / 7) % 8 : pose === 'idle' ? Math.floor(this.t * 3) % 2 : 0;
      this.img(S.hero(sim.charId, pose, f), p.face > 0 ? p.x - 19 : p.x + 19, p.y - 42, p.face < 0);
      const ai = Math.round(p.ang / TAU * 32), g = S.gun(p.weapon, ai), kick = p.flash > 0 ? -2 : 0, gy = p.y - (p.crouch ? 11 : 17); this.img(g, p.x + p.face * (kick - 41), gy - 42, p.face < 0);
      if (p.armor > 0) { c.strokeStyle = '#7dd8ff'; c.lineWidth = 1.4; c.globalAlpha = .55 + .2 * Math.sin(this.t * 5); c.beginPath(); c.ellipse(p.x, p.y - 17, 18, 23, 0, 0, TAU); c.stroke(); c.globalAlpha = 1; }
      if (sim.fever > 0 && Math.random() < .5) this.add({ x: p.x + rnd(-10, 10), y: p.y - rnd(0, 34), vy: -50, t: .35, r: 1.8, col: '#ffd23f' });
      for (const d of sim.drones) { c.fillStyle = S.INK; c.fillRect(d.x - 6, d.y - 4, 12, 8); c.fillStyle = '#5c6672'; c.fillRect(d.x - 5, d.y - 3, 10, 6); c.fillStyle = '#ff4a3c'; c.fillRect(d.x + 1, d.y - 1, 3, 2); c.fillStyle = '#dfe7ee'; const w = Math.sin(this.t * 60) * 6; c.fillRect(d.x - w, d.y - 7, w * 2, 1.5); }
    }
    shots(sim) {
      const c = this.c; for (const s of sim.shots) {
        const v = Math.hypot(s.vx, s.vy) || 1, ux = s.vx / v, uy = s.vy / v;
        if (s.kind === 'flame') { const q = 1 - s.life / .62; c.globalAlpha = .85 - q * .6; c.fillStyle = q < .3 ? '#fff0a0' : q < .6 ? '#ffb02e' : '#e2541c'; c.beginPath(); c.arc(s.x, s.y, s.r * .8, 0, TAU); c.fill(); c.globalAlpha = 1; continue; }
        const line = (len, w, col) => { c.strokeStyle = col; c.lineWidth = w; c.lineCap = 'round'; c.beginPath(); c.moveTo(s.x, s.y); c.lineTo(s.x - ux * len, s.y - uy * len); c.stroke(); };
        if (s.kind === 'laser') { line(24, 5, '#12a5bd'); line(22, 2.4, '#d8fbff'); } else if (s.kind === 'rocket' || s.kind === 'homing') { line(s.kind === 'rocket' ? 11 : 7, 5, S.INK); line(s.kind === 'rocket' ? 9 : 6, 3, s.kind === 'rocket' ? '#93b26b' : '#b39ade'); if (Math.random() < .7) this.add({ x: s.x - ux * 11, y: s.y - uy * 11, t: .3, r: 2.6, col: Math.random() < .4 ? '#ffb02e' : '#d8cdb899' }); } else if (s.kind === 'drone') line(6, 2, '#ff8a72'); else { line(9, 3.6, '#e2741c'); line(7, 1.8, '#fff6c0'); }
      }
    }
    ebullets(sim) {
      const c = this.c; for (const b of sim.bullets) {
        if (b.kind === 'bomb') { c.fillStyle = S.INK; c.beginPath(); c.arc(b.x, b.y, 5.4, 0, TAU); c.fill(); c.fillStyle = b.boom ? '#5c5c6c' : '#58c4d8'; c.beginPath(); c.arc(b.x, b.y, 4.2, 0, TAU); c.fill(); c.fillStyle = '#fff'; c.fillRect(b.x - 2, b.y - 3, 2, 2); if (b.boom) { c.fillStyle = Math.sin(this.t * 40) > 0 ? '#ffd23f' : '#ff4a3c'; c.fillRect(b.x + 1, b.y - 7, 2, 3); } continue; }
        const [o, i] = BCOL[b.kind] || BCOL.ball, r = b.r + 1 + Math.sin(this.t * 20) * .4;
        if (b.kind === 'spike' || b.kind === 'shell') { const v = Math.hypot(b.vx, b.vy) || 1; c.lineCap = 'round'; for (const [l, w, col] of [[15, 6.5, S.INK], [14, 4.5, o], [9, 2, i]]) { c.strokeStyle = col; c.lineWidth = w; c.beginPath(); c.moveTo(b.x, b.y); c.lineTo(b.x - b.vx / v * l, b.y - b.vy / v * l); c.stroke(); } continue; }
        for (const [q, col] of [[r + 1.2, S.INK], [r, o], [r * .5, i]]) { c.fillStyle = col; c.beginPath(); c.arc(b.x, b.y, q, 0, TAU); c.fill(); }
      }
      for (const w of sim.waves) { const s = Math.sign(w.v); for (const [q, col] of [[1.12, S.INK], [1, '#ff8a3c'], [.6, '#ffe9a8']]) { c.fillStyle = col; c.beginPath(); c.moveTo(w.x - s * 14 * q, GY + 1); c.quadraticCurveTo(w.x - s * 2, GY - 6, w.x + s * 3, GY - 19 * q); c.quadraticCurveTo(w.x + s * 12 * q, GY - 8, w.x + s * 9 * q, GY + 1); c.fill(); } }
    }
    particles(dt, top) {
      const c = this.c, a = this.parts; let n = 0; if (top) { for (const p of a) if (p.k === 'text') { c.globalAlpha = clamp(p.t / p.T * 2.4, 0, 1); this.label(p.s, clamp(p.x, 24, W - 24), Math.max(12, p.y), p.r, p.col, 'center'); } c.globalAlpha = 1; return; }
      for (const p of a) {
        p.t -= dt; if (p.t <= 0) continue; a[n++] = p; p.vy += p.g * dt; p.x += p.vx * dt; p.y += p.vy * dt; if (p.g && p.y > GY) { p.y = GY; p.vy *= -.4; p.vx *= .6; } const q = p.t / p.T;
        if (p.k === 'dot') { const r = p.r * (.4 + q * .6); c.fillStyle = p.col; c.fillRect(Math.round(p.x - r), Math.round(p.y - r), Math.max(1, Math.round(r * 2)), Math.max(1, Math.round(r * 2))); }
        else if (p.k === 'boom') { const r = p.r * (1 - q * q * .5); const cols = q > .7 ? ['#fff6df', '#fff'] : q > .4 ? ['#ffb02e', '#ffe9a8'] : ['#7a4436', '#e2541c']; c.globalAlpha = q > .3 ? 1 : q / .3; c.fillStyle = cols[0]; for (let i = 0; i < 7; i++) { const an = i / 7 * TAU + p.x; c.beginPath(); c.arc(p.x + Math.cos(an) * r * .5, p.y + Math.sin(an) * r * .45, r * .48 * (q + .3), 0, TAU); c.fill(); } c.fillStyle = cols[1]; c.beginPath(); c.arc(p.x, p.y, r * .6 * q, 0, TAU); c.fill(); c.globalAlpha = 1; }
        else if (p.k === 'ring') { c.globalAlpha = q; c.strokeStyle = p.col; c.lineWidth = 1 + 4 * q; c.beginPath(); c.arc(p.x, p.y, p.r * (1 - q), 0, TAU); c.stroke(); c.globalAlpha = 1; }
        else if (p.k === 'flash') { c.save(); c.translate(p.x, p.y); c.scale(p.face, 1); c.rotate(-p.ang); c.fillStyle = '#ffb02e'; c.beginPath(); c.moveTo(-2, -p.r * .6); c.lineTo(p.r * 2.4, 0); c.lineTo(-2, p.r * .6); c.fill(); c.fillStyle = '#fff6df'; c.beginPath(); c.arc(1, 0, p.r * .5, 0, TAU); c.fill(); c.restore(); }
        else if (p.k === 'bolt') { c.strokeStyle = p.col; c.lineWidth = 2; c.beginPath(); c.moveTo(p.x, p.y); for (let i = 1; i < 6; i++) c.lineTo(p.x + (p.x2 - p.x) * i / 6 + rnd(-7, 7), p.y + (p.y2 - p.y) * i / 6 + rnd(-7, 7)); c.lineTo(p.x2, p.y2); c.stroke(); }
      } a.length = n;
    }
    board(sim, ui) {
      const c = this.c, b = sim.board, gold = sim.fever > 0; c.save(); c.beginPath(); c.rect(16, 32, 196, 172); c.clip(); c.fillStyle = gold ? '#7a2c14' : '#173d4f'; c.fillRect(16, 32, 196, 172); c.fillStyle = gold ? '#93401a' : '#1f5064'; for (let i = 0; i < 5; i++) { c.beginPath(); c.arc(114, 200, 170 - i * 34, Math.PI, 0); c.arc(114, 200, 154 - i * 34, 0, Math.PI, true); c.fill(); } c.restore();
      const warn = b.gateT < 1.6 && Math.sin(this.t * 26) > 0;
      for (const g of b.gates) {
        g.hit = Math.max(0, g.hit - .06); const x0 = Math.round(g.x - g.w / 2), y = Math.round(g.y), col = b.jam > 0 ? '#6b6470' : gold ? '#ffd23f' : { up1: '#4be08a', up2: '#ffd23f', swap: '#ff7ac8' }[g.type]; if (warn) c.globalAlpha = .35;
        c.fillStyle = col + '44'; c.fillRect(x0, y - 6, g.w, 12); c.fillStyle = col; const o = (this.t * 14) % 6; for (let x = x0 - 6 + o; x < x0 + g.w; x += 6) { const a = Math.max(x, x0), z = Math.min(x + 3.4, x0 + g.w); if (z > a) { c.fillRect(a, y - 7, z - a, 1.6); c.fillRect(a, y + 5.4, z - a, 1.6); } } if (g.hit) { c.globalAlpha = g.hit; c.fillStyle = '#fff'; c.fillRect(x0, y - 6, g.w, 12); c.globalAlpha = 1; }
        c.fillStyle = S.INK; c.fillRect(x0 - 2, y - 8, 3, 16); c.fillRect(x0 + g.w - 1, y - 8, 3, 16); this.label(b.jam > 0 ? '봉쇄' : g.type === 'swap' ? '변신+1' : '등급+' + ((g.type === 'up2' ? 2 : 1) + (gold ? 1 : 0)), g.x, y + .5, 9, '#fff', 'center', '#12222b'); c.globalAlpha = 1;
      }
      for (const p of b.pegs) { p.hit = Math.max(0, p.hit - .07); c.fillStyle = '#0d2530'; c.beginPath(); c.arc(p.x + 1, p.y + 1.4, p.r, 0, TAU); c.fill(); c.fillStyle = p.hit ? '#fff' : p.bump ? '#ff5a3c' : p.wall ? '#c98f2a' : '#e9d9a8'; c.beginPath(); c.arc(p.x, p.y, p.r + p.hit * 1.2, 0, TAU); c.fill(); if (p.bump) { c.fillStyle = '#ffd23f'; c.beginPath(); c.arc(p.x, p.y, 2, 0, TAU); c.fill(); } else { c.fillStyle = '#fff'; c.fillRect(p.x - 1, p.y - 1, 1, 1); } }
      const cur = b.cur, has = b.energy > 0;
      if (has && !ui.demo && (cur.on || b.busy)) { const on = cur.on; c.globalAlpha = on ? 1 : .45; const col = on ? '#ffd23f' : '#fff3d6'; if (b.device === 'paddle') { c.fillStyle = S.INK; c.fillRect(cur.x - 24, cur.y - 1, 48, 6); c.fillStyle = col; c.fillRect(cur.x - 23, cur.y, 46, 4); } else if (b.device === 'magnet') { c.strokeStyle = col; c.lineWidth = 1.5; const q = on ? (this.t * 2) % 1 : .5; c.beginPath(); c.arc(cur.x, cur.y, 30 * (1 - q) + 6, 0, TAU); c.stroke(); this.img(S.icon('magnet'), cur.x - 8, cur.y - 8); } else { const a = clamp((cur.x - 114) / 60, -1, 1); c.fillStyle = col; for (let i = 0; i < 3; i++) { const x = 114 + a * (20 + i * 16), s = Math.sign(a) || 1; c.beginPath(); c.moveTo(x, cur.y - 7); c.lineTo(x + s * 9, cur.y); c.lineTo(x, cur.y + 7); c.fill(); } } c.globalAlpha = 1; }
      for (const k of b.caps) this.cap(k.item, k.x, k.y, k.a);
      c.drawImage(S.machine(), 0, 0);
      // 상단 피버 게이지(전구 = 구간 통과 횟수)
      const need = sim.feverNeed(), n = gold ? Math.ceil(sim.fever / 9 * need) : sim.gauge; for (let i = 0; i < 8; i++) { const x = [22, 34, 46, 58, 170, 182, 194, 206][i], on = gold || this.bulbs > 0 ? Math.sin(this.t * 18 + i) > 0 : Math.floor(this.t * 3 + i) % 4 === 0; c.fillStyle = on ? '#fff6c0' : '#ff9d2e'; c.beginPath(); c.arc(x, 17, 3.4, 0, TAU); c.fill(); }
      if (gold) this.label('피버 ' + Math.ceil(sim.fever), 114, 16.5, 13, '#ffd23f', 'center'); else for (let i = 0; i < need; i++) { const x = 114 + (i - (need - 1) / 2) * 8.4; c.fillStyle = i < n ? '#ffd23f' : '#6b2430'; c.fillRect(x - 3, 11, 6, 11); if (i < n) { c.fillStyle = '#fff6c0'; c.fillRect(x - 3, 11, 6, 3); } }
      c.fillStyle = '#7a4a10'; c.fillRect(20, 31, 188, 2.4); c.fillStyle = b.gateT < 1.6 ? '#ff4a3c' : '#4be08a'; c.fillRect(20, 31, 188 * clamp(b.gateT / b.period, 0, 1), 2.4);
    }
    cap(it, x, y, a) { const c = this.c, s = S.capsule(it.id, it.grade); if (it.grade >= 3) { c.globalAlpha = .35 + .2 * Math.sin(this.t * 9); c.fillStyle = CD.GRADES[it.grade].col; c.beginPath(); c.arc(x, y, 11, 0, TAU); c.fill(); c.globalAlpha = 1; } c.save(); c.translate(x, y); if (a) c.rotate(Math.round(clamp(a % TAU, -.5, .5) * 8) / 8); c.drawImage(s, -6.8, -6.8, 13.6, 13.6); c.restore(); }
    drops(sim) {
      for (const f of sim.flying) if (f.t > 0) { this.cap(f.item, f.x, f.y); if (Math.random() < .6) this.add({ x: f.x, y: f.y, t: .35, r: 1.8, col: '#ffd23f' }); }
      const g = [...new Set(sim.waiting.map(w => w.g))]; g.forEach((id, i) => sim.waiting.filter(w => w.g === id).forEach((w, j) => this.cap(w.item, 96 + j * 15 + i * 3, 16 - i * 3)));
      sim.drops.forEach((d, i) => {
        if (d.t < 2.5 && Math.floor(this.t * 10) % 2) return; const c = this.c, near = Math.abs(d.x - sim.p.x) < 40, G = CD.GRADES[d.item.grade];
        c.fillStyle = G.col + '55'; c.fillRect(d.x - 7, d.y + 4, 14, Math.max(0, GY - d.y - 4)); this.cap(d.item, d.x, d.y + (d.y > GY - 9 ? Math.sin(this.t * 5 + i) * 1.4 - 1 : 0)); this.label(CD.ITEM[d.item.id].name, clamp(d.x, 28, 210), d.y - 14 - (sim.drops.some((o, j) => j < i && Math.abs(o.x - d.x) < 44 && Math.abs(o.y - d.y) < 10) ? 11 : 0), near ? 11 : 9.5, G.col, 'center');
      });
    }
    hud(sim, ui, dt) {
      const c = this.c, p = sim.p; if (!ui.demo) {
        for (let i = 0; i < p.s.maxHp; i++) { const x = 236 + (i % 9) * 15, y = 8 + (i / 9 | 0) * 13, on = i < p.hp, q = on && p.hp <= 1 ? Math.sin(this.t * 12) : 0; for (const [o, col] of [[1.3, S.INK], [0, on ? '#ff4a4a' : '#5c3a40']]) { c.fillStyle = col; c.beginPath(); c.arc(x + 3, y + 4, 3.2 + o + q * .5, 0, TAU); c.arc(x + 8.4, y + 4, 3.2 + o + q * .5, 0, TAU); c.fill(); c.beginPath(); c.moveTo(x - o * 1.2, y + 5); c.lineTo(x + 11.4 + o * 1.2, y + 5); c.lineTo(x + 5.7, y + 11.6 + o * 1.3); c.fill(); } if (on) { c.fillStyle = '#ffd0d0'; c.fillRect(x + 1.6, y + 2, 2, 2); } }
        if (p.armor) this.label('방탄 ' + p.armor, 238, 30 + (p.s.maxHp > 9 ? 13 : 0), 10, '#7dd8ff');
        this.label(Math.floor(sim.score).toLocaleString('ko-KR'), W - 8, 13, 14, '#fff3d6', 'right'); this.label('구슬 ' + Math.floor(sim.coins), W - 8, 28, 10, '#ffd23f', 'right');
        if (sim.combo > 4) this.label(sim.combo + ' 연속', W - 8, 42, 11, '#ff9d2e', 'right');
        const n = sim.steps.length; for (let i = 0; i < n; i++) { const x = 432 + (i - n / 2) * 13, k = sim.steps[i], r = k === 'wave' ? 3 : 4.6; c.fillStyle = S.INK; c.beginPath(); c.arc(x, 13, r + 1.4, 0, TAU); c.fill(); c.fillStyle = i < sim.stepI ? '#ffd23f' : i === sim.stepI ? (Math.sin(this.t * 8) > 0 ? '#fff' : '#ff9d2e') : k === 'wave' ? '#8a7a68' : '#b0302c'; c.beginPath(); c.arc(x, 13, r, 0, TAU); c.fill(); }
      }
      const B = sim.boss; if (B && !ui.demo) { const w = 300, x = 258, y = 50; this.label(B.d.name, x, y - 9, 12, '#fff3d6'); c.fillStyle = S.INK; c.fillRect(x - 2, y - 2, w + 4, 10); c.fillStyle = '#5c1a20'; c.fillRect(x, y, w, 6); B.lag = B.lag === undefined ? 1 : B.lag + (B.hp / B.maxHp - B.lag) * Math.min(1, dt * 3); c.fillStyle = '#ffe9a8'; c.fillRect(x, y, w * clamp(B.lag, 0, 1), 6); c.fillStyle = '#ff4a3c'; c.fillRect(x, y, w * clamp(B.hp / B.maxHp, 0, 1), 6); c.fillStyle = '#ff9d8a'; c.fillRect(x, y, w * clamp(B.hp / B.maxHp, 0, 1), 2); }
      const b = this.banner; if (b && !ui.demo) { b.t -= dt; if (b.t <= 0) this.banner = null; else { const q = Math.min(1, (b.T - b.t) * 6, b.t * 5), y = 122; c.globalAlpha = q; c.fillStyle = b.warn ? '#8a1420' : '#1d1016d9'; c.fillRect(224, y - 26 * q, W - 224, 52 * q); if (b.warn) { c.fillStyle = '#ffc23f'; for (let x = 224 - (this.t * 40) % 24; x < W; x += 24) for (const Y of [y - 26, y + 20]) { c.beginPath(); c.moveTo(Math.max(224, x), Y + 6); c.lineTo(Math.max(224, x + 6), Y); c.lineTo(Math.max(224, x + 18), Y); c.lineTo(Math.max(224, x + 12), Y + 6); c.fill(); } } this.label(b.b, 432, y - 11, 11, '#fff3d6', 'center'); this.label(b.a, 432, y + 7, 22, b.col, 'center'); c.globalAlpha = 1; } }
    }
  }
  CD.Renderer = Renderer;
})(globalThis.CD = globalThis.CD || {});
