// VERSION: v2.0.0 — 2026-12-22 — 세로 모바일 화면, 드래그 이동, 3택 1 카드
// Sim 상태를 캔버스에 그린다. 파티클과 화면 흔들림은 순수 연출이며 게임 결과에 영향을 주지 않는다.
(function (CD) {
  'use strict';
  const { W, H, FRONT, Board, Sim, clamp } = CD, S = CD.Sprites, TAU = Math.PI * 2;
  const FONT = '"Black Han Sans", "Apple SD Gothic Neo", "Malgun Gothic", sans-serif', rnd = (a, b) => a + Math.random() * (b - a);
  const BCOL = { ball: ['#ff5a3c', '#ffe9a8'], orb: ['#e0409a', '#ffd6ee'], homing: ['#8a4be0', '#e8d4ff'], spike: ['#2f9fd8', '#e6fbff'], shell: ['#e2541c', '#ffd23f'] };
  class Renderer {
    constructor(cv) {
      this.cv = cv; this.c = cv.getContext('2d', { alpha: false }); this.parts = []; this.shake = 0; this.stop = 0; this.banner = null; this.fl = 0; this.t = 0; this.bulbs = 0;
      this.calm = !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches); this.resize();
    }
    resize() { const w = this.cv.clientWidth || 960, k = clamp(Math.round(w * (window.devicePixelRatio || 1) / W), 2, 4); if (this.k !== k) { this.k = k; this.cv.width = W * k; this.cv.height = H * k; } }
    add(p) { if (this.parts.length < 420) this.parts.push(Object.assign({ vx: 0, vy: 0, g: 0, t: .5, r: 2, col: '#fff', k: 'dot' }, p, { T: p.t || .5, fl: p.y + rnd(6, 22) })); }
    burst(x, y, n, cols, sp, o) { if (this.calm) n = Math.ceil(n / 3); for (let i = 0; i < n; i++) { const a = rnd(0, TAU), v = rnd(.3, 1) * sp; this.add(Object.assign({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - sp * .25, g: 320, t: rnd(.25, .7), r: rnd(1, 2.6), col: cols[i % cols.length] }, o)); } }
    text(x, y, s, col, size, t) { this.add({ k: 'text', x, y, vy: -26, s, col, r: size || 10, t: t || .8 }); }
    jolt(n) { if (!this.calm) this.shake = Math.max(this.shake, n); }
    // Sim 이벤트 → 연출 + 효과음
    fx(type, x, y, d) {
      const A = CD.Audio; A.play(type === 'peg' && d.bump ? 'bump' : type, type === 'pick' ? { grade: d.item.grade } : d);
      switch (type) {
        case 'fire': this.add({ k: 'flash', x, y, t: .05, r: d.w === 'shotgun' || d.w === 'rocket' ? 9 : 6, ang: d.ang }); if (d.w !== 'laser' && d.w !== 'flame') this.add({ x: x + 3, y: y + 18, vx: rnd(40, 80), vy: rnd(-90, -50), g: 420, t: .55, r: 1.4, col: '#ffcf5c' }); break;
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
        case 'dodge': this.text(x, y - 8, '회피!', '#8fe6a6', 13, .7); break;
        case 'stomp': this.jolt(4); this.burst(x, y - 2, 12, ['#c9a07a', '#7a4a3c'], 120); break;
        case 'peg': this.burst(x, y, d.bump ? 4 : 1, ['#fff6c0', '#ffd23f'], d.bump ? 90 : 40, { t: .22, r: 1, g: 90 }); break;
        case 'gate': this.add({ k: 'ring', x, y, r: 26, t: .35, col: CD.GRADES[d.grade].col }); this.burst(x, y, 10, [CD.GRADES[d.grade].col, '#fff'], 100, { g: 60 }); this.text(x, y - 8, d.type === 'swap' ? '변신!' : d.up ? CD.GRADES[d.grade].name + '!' : '최고 등급', CD.GRADES[d.grade].col, 12, .9); break;
        case 'pick': { const D = CD.ITEM[d.item.id], col = CD.CATS[D.cat].lit; this.add({ k: 'ring', x, y, r: 70, t: .4, col }); this.burst(x, y, 22, [col, '#fff', '#ffd23f'], 170); this.text(clamp(x, 70, W - 70), y - 34, D.name + ' 획득!', col, 17, 1.2); break; }
        case 'fizzle': this.burst(x, y, 14, ['#8a7a78', '#5c4a50', '#d8cdb8'], 130, { t: .45, r: 3 }); break;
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
      const c = this.c, k = this.k; this.t += dt; this.bulbs = Math.max(0, this.bulbs - dt);
      c.setTransform(k, 0, 0, k, 0, 0); c.imageSmoothingEnabled = false;
      this.shake = Math.max(0, this.shake - dt * 26); if (this.shake > .2) c.translate(rnd(-1, 1) * this.shake, rnd(-1, 1) * this.shake * .7);
      this.speed = (this.speed || 0) + ((sim.boss ? 0 : 26) - (this.speed || 0)) * Math.min(1, dt * 2); this.scroll = ((this.scroll || 0) + this.speed * dt) % S.TILE;
      const g = S.ground(sim.def.theme); for (let y = Math.floor(this.scroll) - S.TILE; y < H; y += S.TILE) c.drawImage(g, 0, y); this.ambient(sim.def.theme);
      this.lane(sim); this.marks(sim); for (const e of sim.enemies.slice().sort((a, b) => a.y - b.y)) if (!e.dead) this.enemy(e, sim); this.cards(sim);
      this.shots(sim); this.player(sim); this.beams(sim); this.ebullets(sim); this.particles(dt, false);
      this.board(sim, ui); this.flying(sim); this.particles(0, true); this.hud(sim, ui, dt);
      c.setTransform(k, 0, 0, k, 0, 0); if (Math.abs(this.fl) > .02) { if (!this.calm) { c.globalAlpha = Math.min(.8, Math.abs(this.fl)); c.fillStyle = this.fl > 0 ? '#fff6df' : '#d8342c'; c.fillRect(0, 0, W, H); c.globalAlpha = 1; } this.fl *= Math.pow(.002, dt); }
    }
    ambient(theme) { if (this.calm || Math.random() > .12) return; this.add({ x: rnd(0, W), y: rnd(FRONT, H), vx: rnd(-14, 14), vy: theme === 'ice' ? 40 : 18, t: 2.4, r: 1, col: S.TH[theme].amb }); }
    // 카드가 있을 때 지금 서 있는 칸을 바닥에 표시한다
    lane(sim) { if (sim.drops.length < 3) return; const c = this.c, l = sim.lane(), w = Sim.LANE_W; c.fillStyle = '#ffffff2b'; c.fillRect(l * w, sim.cardY + 30, w, H - sim.cardY - 58); c.fillStyle = '#ffffff66'; for (let i = 1; i < 3; i++) for (let y = sim.cardY + 34; y < H - 30; y += 14) c.fillRect(i * w - 1, y, 2, 8); }
    marks(sim) {
      const c = this.c; for (const m of sim.marks) {
        if (m.type === 'spot') { const q = 1 - m.t / m.T; c.globalAlpha = .3; c.fillStyle = '#ff3a2c'; c.beginPath(); c.arc(m.x, m.y, m.r, 0, TAU); c.fill(); c.globalAlpha = .55; c.beginPath(); c.arc(m.x, m.y, m.r * q, 0, TAU); c.fill(); c.globalAlpha = 1; c.strokeStyle = '#ffe9a8'; c.lineWidth = 1.6; c.beginPath(); c.arc(m.x, m.y, m.r, 0, TAU); c.stroke(); }
        else { const e = m.e, p = sim.p; c.globalAlpha = .8; c.strokeStyle = '#ff3a2c'; c.lineWidth = 2; c.setLineDash([7, 5]); c.beginPath(); c.moveTo(e.x, e.y - e.h * .35); c.lineTo(p.x, p.y - 14); c.stroke(); c.setLineDash([]); c.globalAlpha = 1; }
      }
    }
    beams(sim) {
      const c = this.c; for (const m of sim.beams) { const x = m.x - m.w / 2, y = Math.max(FRONT + 4, m.e.y - m.e.h * .4), h = H - y; if (m.tele > 0) { c.globalAlpha = .25 + .18 * Math.sin(this.t * 34); c.fillStyle = '#ff3a2c'; c.fillRect(x, y, m.w, h); c.globalAlpha = 1; c.fillStyle = '#ffe9a8'; c.fillRect(x, y, 2, h); c.fillRect(x + m.w - 2, y, 2, h); this.label('위험', m.x, 440, 16, '#fff', 'center'); } else for (const [q, col] of [[1, '#ff5a3c'], [.66, '#ffd23f'], [.3, '#fff']]) { c.fillStyle = col; c.fillRect(m.x - m.w / 2 * q, y, m.w * q, h); } }
      for (const w of sim.waves) { const f = Math.sin(this.t * 22) * 2; for (const [q, col] of [[9, S.INK], [7, '#ff6a2c'], [3, '#ffe9a8']]) { c.fillStyle = col; for (const [a, b] of [[0, w.gx - w.gw / 2], [w.gx + w.gw / 2, W]]) { c.beginPath(); c.moveTo(a, w.y - q); for (let x = a; x <= b; x += 8) c.lineTo(x, w.y - q - (x / 8 % 2 < 1 ? 5 : 0) + f); c.lineTo(b, w.y - q); c.lineTo(b, w.y + q); c.lineTo(a, w.y + q); c.fill(); } } c.fillStyle = '#8fffb0'; for (let i = 0; i < 2; i++) { const y = w.y - 4 + i * 9; c.beginPath(); c.moveTo(w.gx - 10, y - 5); c.lineTo(w.gx + 10, y - 5); c.lineTo(w.gx, y + 4); c.fill(); } }
    }
    shadow(x, y, w) { const c = this.c; c.fillStyle = '#1d101655'; c.beginPath(); c.ellipse(x, y, w, w * .32, 0, 0, TAU); c.fill(); }
    enemy(e) {
      const c = this.c, f = Math.floor(e.t * (e.d.ai === 'fly' ? 9 : 6)) % 4, col = e.affix ? CD.AFFIXES[e.affix].col : e.raged && Math.sin(this.t * 14) > 0 ? '#ff3a2c' : undefined; const s = S.enemy(e.id, f, col), wh = e.flash > 0 && !this.calm ? S.white(e.id + f + (col || ''), s) : null;
      const fly = e.d.ai === 'fly', z = (e.z || 0) + (fly ? 6 : 0), q = (e.scale || 1) * (e.small ? .65 : 1), wob = e.wind > 0 ? Math.sin(this.t * 50) * 1.2 : 0; this.shadow(e.x, e.y + 1, e.w * .5 * (fly ? .7 : 1));
      c.save(); c.translate(Math.round(e.x + wob), Math.round(e.y + 3 - z)); c.scale(q, q); c.drawImage(s, -s.width / 2, -s.height); if (wh) { c.globalAlpha = e.boss ? .28 : .75; c.drawImage(wh, -s.width / 2, -s.height); c.globalAlpha = 1; } c.restore();
      if (e.id === 'shield' && e.shield > 0) { const x = e.x, y = e.y - 20; c.fillStyle = S.INK; c.fillRect(x - 12, y - 1, 24, 21); c.fillStyle = '#9aa5b5'; c.fillRect(x - 11, y, 22, 19); c.fillStyle = '#dfe7ee'; c.fillRect(x - 11, y, 22, 4); c.fillStyle = '#d8342c'; c.fillRect(x - 3, y + 6, 6, 8); if (e.shield < e.maxShield * .5) { c.fillStyle = S.INK; c.fillRect(x - 8, y + 5, 6, 1.4); c.fillRect(x + 3, y + 2, 1.4, 9); } }
      if (e.burn > 0 && Math.random() < .3) this.add({ x: e.x + rnd(-e.w, e.w) * .4, y: e.y - rnd(0, e.h), vy: -40, t: .3, r: 2.2, col: Math.random() < .5 ? '#ff7a2e' : '#ffd23f' });
      if (!e.boss && (e.hp < e.maxHp || e.affix)) { const w = Math.max(18, e.w), y = e.y - e.h - 9 - z; c.fillStyle = S.INK; c.fillRect(e.x - w / 2 - 1, y - 1, w + 2, 5); c.fillStyle = col || '#ff5a3c'; c.fillRect(e.x - w / 2, y, w * clamp(e.hp / e.maxHp, 0, 1), 3); if (e.affix) this.label(CD.AFFIXES[e.affix].name, e.x, y - 8, 11, col, 'center'); }
    }
    player(sim) {
      const p = sim.p, c = this.c; if (sim.over) return; this.shadow(p.x, p.y + 1, 13);
      if (p.inv > 0 && Math.floor(this.t * 18) % 2) return;
      const lean = p.vx < -40 ? -1 : p.vx > 40 ? 1 : 0, f = Math.floor(this.t * 11) % 8, ai = 8 - Math.round(p.ang / TAU * 32), kick = p.flash > 0 ? 3 : 0;
      this.img(S.gun(p.weapon, ai), p.x + 8 - 42, p.y - 31 - 42 + kick); this.img(S.hero(sim.charId, f, lean), p.x - 22, p.y - 44);
      if (p.armor > 0) { c.strokeStyle = '#7dd8ff'; c.lineWidth = 2; c.globalAlpha = .6 + .2 * Math.sin(this.t * 5); c.beginPath(); c.ellipse(p.x, p.y - 20, 23, 28, 0, 0, TAU); c.stroke(); c.globalAlpha = 1; }
      if (sim.fever > 0 && Math.random() < .5) this.add({ x: p.x + rnd(-12, 12), y: p.y - rnd(0, 34), vy: -50, t: .35, r: 1.8, col: '#ffd23f' });
      for (const d of sim.drones) { c.fillStyle = S.INK; c.fillRect(d.x - 7, d.y - 5, 14, 10); c.fillStyle = '#5c6672'; c.fillRect(d.x - 6, d.y - 4, 12, 8); c.fillStyle = '#7dd8ff'; c.fillRect(d.x - 1.5, d.y - 4, 3, 4); c.fillStyle = '#dfe7ee'; const w = Math.sin(this.t * 60) * 7; c.fillRect(d.x - w, d.y - 8, w * 2, 2); }
    }
    shots(sim) {
      const c = this.c; for (const s of sim.shots) {
        const v = Math.hypot(s.vx, s.vy) || 1, ux = s.vx / v, uy = s.vy / v;
        if (s.kind === 'flame') { const q = 1 - s.life / 1.05; c.globalAlpha = .85 - q * .6; c.fillStyle = q < .3 ? '#fff0a0' : q < .6 ? '#ffb02e' : '#e2541c'; c.beginPath(); c.arc(s.x, s.y, s.r * .9, 0, TAU); c.fill(); c.globalAlpha = 1; continue; }
        const line = (len, w, col) => { c.strokeStyle = col; c.lineWidth = w; c.lineCap = 'round'; c.beginPath(); c.moveTo(s.x, s.y); c.lineTo(s.x - ux * len, s.y - uy * len); c.stroke(); };
        if (s.kind === 'laser') { line(26, 6, '#0d8fb0'); line(24, 2.6, '#d8fbff'); } else if (s.kind === 'rocket' || s.kind === 'homing') { line(s.kind === 'rocket' ? 13 : 9, 7, S.INK); line(s.kind === 'rocket' ? 12 : 8, 4.4, s.kind === 'rocket' ? '#b6d68a' : '#c9b2f5'); if (Math.random() < .6) this.add({ x: s.x - ux * 13, y: s.y - uy * 13, t: .3, r: 2.8, col: Math.random() < .4 ? '#ffb02e' : '#e8dcc899' }); } else if (s.kind === 'drone') line(7, 3, '#9fe8ff'); else { line(11, 5, '#7a3a08'); line(10, 3.4, '#ffd23f'); line(7, 1.4, '#fff'); }
      }
    }
    ebullets(sim) {
      const c = this.c; for (const b of sim.bullets) {
        if (b.boom) { const z = Math.sin(b.k * Math.PI) * b.arc, y = b.y - z; if (b.kind === 'shell') { c.lineCap = 'round'; for (const [w, col] of [[9, S.INK], [6, '#e2541c'], [2.4, '#ffd23f']]) { c.strokeStyle = col; c.lineWidth = w; c.beginPath(); c.moveTo(b.x, y - 8); c.lineTo(b.x, y - 22); c.stroke(); } continue; } const r = 5 + z * .03; c.fillStyle = S.INK; c.beginPath(); c.arc(b.x, y, r + 1.4, 0, TAU); c.fill(); c.fillStyle = b.boom > 20 ? '#5c5c6c' : '#58c4d8'; c.beginPath(); c.arc(b.x, y, r, 0, TAU); c.fill(); c.fillStyle = '#fff'; c.fillRect(b.x - 3, y - 3, 2, 2); if (b.boom > 20) { c.fillStyle = Math.sin(this.t * 40) > 0 ? '#ffd23f' : '#ff4a3c'; c.fillRect(b.x + 1, y - r - 4, 3, 4); } continue; }
        const [o, i] = BCOL[b.kind] || BCOL.ball, r = b.r + 1.4 + Math.sin(this.t * 20) * .5;
        if (b.kind === 'spike') { const v = Math.hypot(b.vx, b.vy) || 1; c.lineCap = 'round'; for (const [l, w, col] of [[19, 8, S.INK], [18, 5.5, o], [12, 2.4, i]]) { c.strokeStyle = col; c.lineWidth = w; c.beginPath(); c.moveTo(b.x, b.y); c.lineTo(b.x - b.vx / v * l, b.y - b.vy / v * l); c.stroke(); } continue; }
        for (const [q, col] of [[r + 2.4, S.INK], [r + 1.2, '#fff'], [r, o], [r * .45, i]]) { c.fillStyle = col; c.beginPath(); c.arc(b.x, b.y, q, 0, TAU); c.fill(); }
      }
    }
    particles(dt, top) {
      const c = this.c, a = this.parts; let n = 0; if (top) { for (const p of a) if (p.k === 'text') { c.globalAlpha = clamp(p.t / p.T * 2.4, 0, 1); this.label(p.s, clamp(p.x, 34, W - 34), Math.max(12, p.y), p.r, p.col, 'center'); } c.globalAlpha = 1; return; }
      for (const p of a) {
        p.t -= dt; if (p.t <= 0) continue; a[n++] = p; p.vy += p.g * dt; p.x += p.vx * dt; p.y += p.vy * dt; if (p.g && p.y > p.fl) { p.y = p.fl; p.vy *= -.4; p.vx *= .6; } const q = p.t / p.T;
        if (p.k === 'dot') { const r = p.r * (.4 + q * .6); c.fillStyle = p.col; c.fillRect(Math.round(p.x - r), Math.round(p.y - r), Math.max(1, Math.round(r * 2)), Math.max(1, Math.round(r * 2))); }
        else if (p.k === 'boom') { const r = p.r * (1 - q * q * .5); const cols = q > .7 ? ['#fff6df', '#fff'] : q > .4 ? ['#ffb02e', '#ffe9a8'] : ['#7a4436', '#e2541c']; c.globalAlpha = q > .3 ? 1 : q / .3; c.fillStyle = cols[0]; for (let i = 0; i < 7; i++) { const an = i / 7 * TAU + p.x; c.beginPath(); c.arc(p.x + Math.cos(an) * r * .5, p.y + Math.sin(an) * r * .45, r * .48 * (q + .3), 0, TAU); c.fill(); } c.fillStyle = cols[1]; c.beginPath(); c.arc(p.x, p.y, r * .6 * q, 0, TAU); c.fill(); c.globalAlpha = 1; }
        else if (p.k === 'ring') { c.globalAlpha = q; c.strokeStyle = p.col; c.lineWidth = 1 + 4 * q; c.beginPath(); c.arc(p.x, p.y, p.r * (1 - q), 0, TAU); c.stroke(); c.globalAlpha = 1; }
        else if (p.k === 'flash') { c.save(); c.translate(p.x, p.y); c.rotate(p.ang - Math.PI / 2); c.fillStyle = '#ffb02e'; c.beginPath(); c.moveTo(-2, -p.r * .6); c.lineTo(p.r * 2.4, 0); c.lineTo(-2, p.r * .6); c.fill(); c.fillStyle = '#fff6df'; c.beginPath(); c.arc(1, 0, p.r * .5, 0, TAU); c.fill(); c.restore(); }
        else if (p.k === 'bolt') { c.strokeStyle = p.col; c.lineWidth = 2; c.beginPath(); c.moveTo(p.x, p.y); for (let i = 1; i < 6; i++) c.lineTo(p.x + (p.x2 - p.x) * i / 6 + rnd(-7, 7), p.y + (p.y2 - p.y) * i / 6 + rnd(-7, 7)); c.lineTo(p.x2, p.y2); c.stroke(); }
      } a.length = n;
    }
    board(sim, ui) {
      const c = this.c, b = sim.board, gold = sim.fever > 0, CX = Board.CX; c.save(); c.beginPath(); c.rect(12, 32, 336, 178); c.clip(); c.fillStyle = gold ? '#7a2c14' : '#173d4f'; c.fillRect(12, 32, 336, 178); c.fillStyle = gold ? '#8c3b18' : '#1c4a5d'; for (let i = 0; i < 5; i++) { c.beginPath(); c.arc(CX, 214, 230 - i * 46, Math.PI, 0); c.arc(CX, 214, 208 - i * 46, 0, Math.PI, true); c.fill(); } c.restore();
      const gr = c.createLinearGradient(0, 210, 0, 234); gr.addColorStop(0, '#1d1016bb'); gr.addColorStop(1, '#1d101600'); c.fillStyle = gr; c.fillRect(0, 210, W, 24); c.fillStyle = '#7a1420'; c.fillRect(14, 206, 332, 6); c.fillStyle = '#ffc23f'; for (let x = 20; x < 340; x += 16) c.fillRect(x, 208, 8, 2);
      const warn = b.gateT < 1.6 && Math.sin(this.t * 26) > 0;
      for (const g of b.gates) {
        g.hit = Math.max(0, g.hit - .06); const x0 = Math.round(g.x - g.w / 2), y = Math.round(g.y), col = b.jam > 0 ? '#6b6470' : gold ? '#ffd23f' : { up1: '#4be08a', up2: '#ffd23f', swap: '#ff7ac8' }[g.type]; if (warn) c.globalAlpha = .35;
        c.fillStyle = col + '4d'; c.fillRect(x0, y - 8, g.w, 16); c.fillStyle = col; const o = (this.t * 18) % 8; for (let x = x0 - 8 + o; x < x0 + g.w; x += 8) { const a = Math.max(x, x0), z = Math.min(x + 4.6, x0 + g.w); if (z > a) { c.fillRect(a, y - 9, z - a, 2); c.fillRect(a, y + 7, z - a, 2); } } if (g.hit) { c.globalAlpha = g.hit; c.fillStyle = '#fff'; c.fillRect(x0, y - 8, g.w, 16); c.globalAlpha = 1; }
        c.fillStyle = S.INK; c.fillRect(x0 - 2, y - 10, 4, 20); c.fillRect(x0 + g.w - 2, y - 10, 4, 20); this.label(b.jam > 0 ? '봉쇄' : g.type === 'swap' ? '변신 +1' : '등급 +' + ((g.type === 'up2' ? 2 : 1) + (gold ? 1 : 0)), g.x, y + .5, 13, '#fff', 'center', '#12222b'); c.globalAlpha = 1;
      }
      for (const p of b.pegs) { p.hit = Math.max(0, p.hit - .07); c.fillStyle = '#0d2530'; c.beginPath(); c.arc(p.x + 1, p.y + 2, p.r, 0, TAU); c.fill(); c.fillStyle = p.hit ? '#fff' : p.bump ? '#ff5a3c' : p.wall ? '#c98f2a' : '#e9d9a8'; c.beginPath(); c.arc(p.x, p.y, p.r + p.hit * 1.6, 0, TAU); c.fill(); if (p.bump) { c.fillStyle = '#ffd23f'; c.beginPath(); c.arc(p.x, p.y, 3, 0, TAU); c.fill(); } else { c.fillStyle = '#fff'; c.fillRect(p.x - 1.5, p.y - 1.5, 1.4, 1.4); } }
      const cur = b.cur, on = cur.on;
      if (b.energy > 0 && !ui.demo && (on || b.busy)) { c.globalAlpha = on ? 1 : .5; const col = on ? '#ffd23f' : '#fff3d6'; if (b.device === 'paddle') { c.fillStyle = S.INK; c.fillRect(cur.x - 43, cur.y - 1, 86, 9); c.fillStyle = col; c.fillRect(cur.x - 42, cur.y, 84, 7); } else if (b.device === 'magnet') { c.strokeStyle = col; c.lineWidth = 2; const q = on ? (this.t * 2) % 1 : .5; c.beginPath(); c.arc(cur.x, cur.y, 46 * (1 - q) + 9, 0, TAU); c.stroke(); this.img(S.icon('magnet'), cur.x - 8, cur.y - 8); } else { const a = clamp((cur.x - CX) / 100, -1, 1), s = Math.sign(a) || 1; c.fillStyle = col; for (let i = 0; i < 3; i++) { const x = CX + a * (30 + i * 26); c.beginPath(); c.moveTo(x, cur.y - 11); c.lineTo(x + s * 15, cur.y); c.lineTo(x, cur.y + 11); c.fill(); } } c.globalAlpha = 1; }
      for (const k of b.caps) this.cap(k.item, k.x, k.y, 1);
      c.drawImage(S.machine(), 0, 0);
      const need = sim.feverNeed(); if (gold) this.label('피버 ' + Math.ceil(sim.fever), CX, 15, 15, '#ffd23f', 'center'); else for (let i = 0; i < need; i++) { const x = CX + (i - (need - 1) / 2) * 13; c.fillStyle = i < sim.gauge ? '#ffd23f' : '#6b2430'; c.fillRect(x - 5, 9, 10, 11); if (i < sim.gauge) { c.fillStyle = '#fff6c0'; c.fillRect(x - 5, 9, 10, 3); } }
      c.fillStyle = '#7a4a10'; c.fillRect(16, 30, 328, 3); c.fillStyle = b.gateT < 1.6 ? '#ff4a3c' : '#4be08a'; c.fillRect(16, 30, 328 * clamp(b.gateT / b.period, 0, 1), 3);
    }
    stars(x, y, n) { for (let i = 0; i < n; i++) this.c.drawImage(S.star(1), Math.round(x + (i - n / 2) * 9), Math.round(y - 5)); }
    cap(it, x, y, name) { const c = this.c, K = CD.CATS[CD.ITEM[it.id].cat]; if (it.grade >= 3) { c.globalAlpha = .3 + .2 * Math.sin(this.t * 9); c.fillStyle = '#ffd23f'; c.beginPath(); c.arc(x, y, 18, 0, TAU); c.fill(); c.globalAlpha = 1; } this.img(S.capsule(it.id), x - 14, y - 14); if (it.grade > 1) this.stars(x, y - 14, it.grade); if (name) this.label(CD.ITEM[it.id].s, clamp(x, 28, W - 28), y + 17, 11.5, K.lit, 'center'); }
    flying(sim) {
      for (const f of sim.flying) if (f.t > 0) { this.cap(f.item, f.x, f.y); if (Math.random() < .6) this.add({ x: f.x, y: f.y, t: .35, r: 2, col: '#ffd23f' }); }
      const n = new Set(sim.waiting.map(w => w.g)).size; if (n && (sim.board.busy || sim.drops.length)) this.label('다음 묶음 ' + n, W / 2, 43, 11, '#ffd23f', 'center');
    }
    // 전리품 카드: 분류 색 + 큰 아이콘 + 이름 + 큰 수치 + 별(등급)
    cards(sim) {
      const c = this.c, w = 114, h = 74, me = sim.drops.length === 3 ? sim.lane() : -1;
      for (const d of sim.drops) {
        const D = CD.ITEM[d.item.id], K = CD.CATS[D.cat], v = D.v[d.item.grade], on = d.lane === me, x = Math.round(d.x - w / 2), y = Math.round(d.y - h / 2), rr = (X, Y, W0, H0, r, col) => { c.fillStyle = col; c.beginPath(); c.roundRect(X, Y, W0, H0, r); c.fill(); };
        rr(x - 1, y + 3, w + 4, h + 2, 8, '#1d101666'); rr(x - (on ? 4 : 2), y - (on ? 4 : 2), w + (on ? 8 : 4), h + (on ? 8 : 4), 9, on ? '#ffd23f' : S.INK); rr(x, y, w, h, 7, K.col); rr(x, y, w, 6, 7, K.lit); rr(x + 3, y + 22, w - 6, h - 25, 5, '#fffaf0');
        this.label(D.name, d.x, y + 12, 14.5, '#fff', 'center'); c.drawImage(S.icon(d.item.id), x + 5, y + 23, 34, 34); this.stars(x + 22, y + 62, d.item.grade);
        c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillStyle = '#5c3a40'; c.font = `11.5px ${FONT}`; c.fillText(D.what(v, sim.p), x + 74, y + 33); const s = D.big(v, sim.p); c.fillStyle = K.col; c.font = `${s.length > 4 ? 20 : 24}px ${FONT}`; c.fillText(s, x + 74, y + 53);
      }
      if (sim.drops.length === 3 && sim.cardY < 330) this.label('하나만 선택! 원하는 칸으로 이동', W / 2, sim.cardY + 52, 13, '#fff', 'center');
    }
    hud(sim, ui, dt) {
      const c = this.c, p = sim.p; if (!ui.demo) {
        c.fillStyle = '#1d1016d9'; c.fillRect(0, H - 27, W, 27); c.fillStyle = '#c4242c'; c.fillRect(0, H - 28, W, 2);
        const gap = Math.min(17, 170 / p.s.maxHp); for (let i = 0; i < p.s.maxHp; i++) { const x = 8 + i * gap, y = H - 20, on = i < p.hp, q = on && p.hp <= 1 ? Math.sin(this.t * 12) * .6 : 0; for (const [o, col] of [[1.3, S.INK], [0, on ? '#ff4a4a' : '#5c3a40']]) { c.fillStyle = col; c.beginPath(); c.arc(x + 3.4, y + 4, 3.8 + o + q, 0, TAU); c.arc(x + 9.6, y + 4, 3.8 + o + q, 0, TAU); c.fill(); c.beginPath(); c.moveTo(x - o * 1.2, y + 5.4); c.lineTo(x + 13 + o * 1.2, y + 5.4); c.lineTo(x + 6.5, y + 13 + o * 1.3); c.fill(); } if (on) { c.fillStyle = '#ffd0d0'; c.fillRect(x + 2, y + 2, 2.4, 2.4); } }
        if (p.armor) this.label('방탄 ' + p.armor, 14 + p.s.maxHp * gap, H - 12, 13, '#7dd8ff'); this.label(CD.WEAPONS[p.weapon].name + ' Lv.' + p.lv, W - 8, H - 12, 14.5, '#ffd23f', 'right');
        this.label(Math.floor(sim.score).toLocaleString('ko-KR'), 10, 15, 15, '#fff'); this.label('구슬 ' + Math.floor(sim.coins), W - 10, 15, 14, '#ffd23f', 'right'); if (sim.combo > 4) this.label(sim.combo + ' 연속', W - 10, H - 40, 14, '#ff9d2e', 'right');
        if (!sim.boss) { const n = sim.steps.length; for (let i = 0; i < n; i++) { const x = W / 2 + (i - (n - 1) / 2) * 17, k = sim.steps[i], r = k === 'wave' ? 3.4 : 5.4; c.fillStyle = S.INK; c.beginPath(); c.arc(x, 222, r + 1.6, 0, TAU); c.fill(); c.fillStyle = i < sim.stepI ? '#ffd23f' : i === sim.stepI ? (Math.sin(this.t * 8) > 0 ? '#fff' : '#ff9d2e') : k === 'wave' ? '#a8948a' : '#e0403c'; c.beginPath(); c.arc(x, 222, r, 0, TAU); c.fill(); } }
      }
      const B = sim.boss; if (B && !ui.demo) { const w = 328, x = 16, y = 226, q = clamp(B.hp / B.maxHp, 0, 1); B.lag = B.lag === undefined ? 1 : B.lag + (q - B.lag) * Math.min(1, dt * 3); c.fillStyle = S.INK; c.fillRect(x - 2, y - 2, w + 4, 12); c.fillStyle = '#5c1a20'; c.fillRect(x, y, w, 8); c.fillStyle = '#ffe9a8'; c.fillRect(x, y, w * clamp(B.lag, 0, 1), 8); c.fillStyle = '#ff4a3c'; c.fillRect(x, y, w * q, 8); c.fillStyle = '#ff9d8a'; c.fillRect(x, y, w * q, 2.4); this.label(B.d.name, W / 2, y + 1, 14, '#fff3d6', 'center'); }
      const b = this.banner; if (b && !ui.demo) { b.t -= dt; if (b.t <= 0) this.banner = null; else { const q = Math.min(1, (b.T - b.t) * 6, b.t * 5), y = 384; c.globalAlpha = q; c.fillStyle = b.warn ? '#8a1420' : '#1d1016d9'; c.fillRect(0, y - 34 * q, W, 68 * q); if (b.warn) { c.fillStyle = '#ffc23f'; for (let x = -24 - (this.t * 40) % 24; x < W; x += 24) for (const Y of [y - 34, y + 27]) { c.beginPath(); c.moveTo(x, Y + 7); c.lineTo(x + 7, Y); c.lineTo(x + 19, Y); c.lineTo(x + 12, Y + 7); c.fill(); } } this.label(b.b, W / 2, y - 14, 14, '#fff3d6', 'center'); this.label(b.a, W / 2, y + 9, 28, b.col, 'center'); c.globalAlpha = 1; } }
    }
  }
  CD.Renderer = Renderer;
})(globalThis.CD = globalThis.CD || {});
