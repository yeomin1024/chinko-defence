// VERSION: v8.0.0 — 2026-12-24 — 제자리 발사, 전 구역 사거리, 장치 설치와 이동, 벽 효과와 튕김판, 유닛별 전리품
// Sim 상태를 캔버스에 그린다. 파티클과 화면 흔들림은 순수 연출이며 게임 결과에 영향을 주지 않는다.
(function (CD) {
  'use strict';
  const { W, H, Board, Sim, clamp } = CD, S = CD.Sprites, TAU = Math.PI * 2;
  const FONT = '"Black Han Sans", "Apple SD Gothic Neo", "Malgun Gothic", sans-serif', rnd = (a, b) => a + Math.random() * (b - a);
  const BCOL = { ball: ['#ff5a3c', '#ffe9a8'], orb: ['#e0409a', '#ffd6ee'], homing: ['#8a4be0', '#e8d4ff'], spike: ['#2f9fd8', '#e6fbff'], shell: ['#e2541c', '#ffd23f'] };
  class Renderer {
    constructor(cv) {
      this.cv = cv; this.c = cv.getContext('2d', { alpha: false }); this.parts = []; this.shake = 0; this.stop = 0; this.banner = null; this.fl = 0; this.t = 0; this.bulbs = 0;
      this.calm = !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches); this.resize();
    }
    resize() { const w = this.cv.clientWidth || 960, k = clamp(Math.round(w * (window.devicePixelRatio || 1) / W), 2, 4); if (this.k !== k) { this.k = k; this.cv.width = W * k; this.cv.height = H * k; } }
    add(p) { if (this.parts.length < (p.k === 'text' ? 460 : 380)) this.parts.push(Object.assign({ vx: 0, vy: 0, g: 0, t: .5, r: 2, col: '#fff', k: 'dot' }, p, { T: p.t || .5, fl: p.y + rnd(6, 22) })); }
    burst(x, y, n, cols, sp, o) { if (this.calm) n = Math.ceil(n / 3); for (let i = 0; i < n; i++) { const a = rnd(0, TAU), v = rnd(.3, 1) * sp; this.add(Object.assign({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - sp * .25, g: 320, t: rnd(.25, .7), r: rnd(1, 2.6), col: cols[i % cols.length] }, o)); } }
    text(x, y, s, col, size, t) { this.add({ k: 'text', x, y, vy: -26, s, col, r: size || 10, t: t || .8 }); }
    jolt(n) { if (!this.calm) this.shake = Math.max(this.shake, n); }
    // Sim 이벤트 → 연출 + 효과음
    fx(type, x, y, d) {
      const A = CD.Audio; A.play(type === 'peg' && d.bump ? 'bump' : type, type === 'pick' ? { grade: d.item.grade } : d);
      switch (type) {
        case 'hit': if (!d.crit && !d.imp && Math.random() < .6) break; this.burst(x, y, d.crit ? 6 : 2, d.crit ? ['#ffd23f', '#fff'] : ['#fff3d6', '#ff9d2e'], d.crit ? 130 : 80, { t: .22 }); if ((d.crit || d.imp) && (this.texts = this.parts.filter(p => p.k === 'text').length) < 5) this.text(x + rnd(-6, 6), y - 8, Math.round(d.amt), d.imp ? '#fff' : '#ffd23f', d.imp ? 14 : 11, .6); break;
        case 'strike': this.burst(x, y, d.big ? 8 : 2, ['#fff', '#ffd23f', '#ff9d2e'], d.big ? 190 : 110, { t: .25 }); if (d.big) this.add({ k: 'ring', x, y, r: 34, t: .18, col: '#fff' }); if (d.big) { this.jolt(2.2); this.stop = Math.max(this.stop, .028); } break;
        case 'kill': { const e = d.e, big = !!e.boss, col = { slime: ['#58c4d8', '#b8f3f5', '#2a7f9c'], split: ['#d86bb0', '#ffc0e4'], king: ['#64bf5a', '#c7f0a0'] }[e.id] || ['#d8342c', '#ff9d2e', '#5c6672', '#fff3d6']; this.burst(x, y, big ? 70 : 6, col, big ? 260 : 150);
          if (big) { this.add({ k: 'boom', x, y, r: 70, t: .7 }); this.jolt(9); this.stop = .16; this.fl = .5; for (let i = 0; i < 6; i++) this.add({ k: 'boom', x: x + rnd(-40, 40), y: y + rnd(-30, 30), r: rnd(20, 40), t: rnd(.4, 1) }); this.text(x, y - 20, '격파!', '#ffd23f', 22, 1.4); }
          else if (Math.hypot(e.kx, e.ky) > 90) this.add({ k: 'corpse', x, y, vx: e.kx, vy: e.ky - 60, g: 380, t: .5, img: S.enemy(e.id, 0) }); else this.add({ k: 'boom', x, y, r: e.w * .6 + 4, t: .24 }); break; }
        case 'wall': this.add({ k: 'crack', x, y, t: .35, r: 12 + Math.min(14, d.v / 40) }); this.burst(x, y, 6, ['#fff', '#ffb02e', '#c9a07a'], 150, { t: .3 }); this.jolt(1); if (this.parts.filter(p => p.k === 'text').length < 4) this.text(clamp(x, 34, W - 34), y - 12, '쾅!', '#ffb02e', 15, .5); break;
        case 'sweep': this.add({ k: 'ring', x, y, r: d.r, t: .16, col: '#ffe9a8' }); break;
        case 'rampage': this.add({ k: 'text', x, y, vy: -14, s: d.n + ' 연속 처치!', col: '#ffd23f', r: 26, t: 1.2 }); this.jolt(3); break;
        case 'pad': { const P = CD.PARTS[d.type]; this.add({ k: 'ring', x, y, r: 46, t: .4, col: P.col }); this.burst(x, y, 14, [P.col, '#fff'], 150); this.text(clamp(x, 60, W - 60), y - 28, P.name + '!', '#fff', 16, .9); break; }
        case 'xp': if (this.parts.filter(p => p.k === 'text').length < 9) this.text(clamp(x + 16, 30, W - 30), y - 10, '+' + d.n, '#c9a2ff', 12 + Math.min(5, d.n / 4), .7); break;
        case 'level': this.add({ k: 'ring', x, y, r: 40, t: .4, col: '#c9a2ff' }); this.burst(x, y, 12, ['#c9a2ff', '#fff'], 150); this.text(clamp(x, 50, W - 50), y - 28, '레벨 ' + d.h.lv + '!', '#e2ccff', 17, 1.1); break;
        case 'part': { const P = CD.PARTS[d.type]; this.parted = 1; this.add({ k: 'ring', x, y, r: 60, t: .5, col: '#ffd23f' }); this.burst(x, y, 20, [P.col, '#fff', '#ffd23f'], 180); this.text(clamp(x, 60, W - 60), y - 30, `${P.name} ${d.lv}단계`, '#ffd23f', 17, 1.2); break; }
        case 'load': this.add({ k: 'ring', x, y, r: 40, t: .3, col: '#ffd23f' }); break;
        case 'pin': this.pinned = 1; this.add({ k: 'ring', x, y, r: 34, t: .3, col: '#fff' }); this.text(x, y - 26, '고정!', '#fff', 15, .7); break;
        case 'down': this.burst(x, y, 16, ['#fff', '#8a8f9a', '#5c6672'], 150); this.text(clamp(x, 50, W - 50), y - 16, CD.HEROES[d.h.id].name + ' 쓰러짐', '#ff8a7a', 15, 1.3); this.jolt(3); break;
        case 'bite': if (d.x0 !== undefined && this.parts.length < 300) this.add({ k: 'bolt', x: d.x0, y: d.y0, x2: x, y2: y, t: .12, col: '#ff6a5a' }); if (Math.random() < .5) this.burst(x, y, 2, ['#ff8a7a'], 80, { t: .2 }); break;
        case 'sling': this.burst(x, y, 10, ['#7df9ff', '#fff'], 150, { t: .25 }); break;
        case 'rotor': this.burst(x, y, 5, ['#7df9ff', '#fff'], 130, { t: .22 }); break;
        case 'spin': this.text(x, y - 14, '기세 +' + d.n, '#8ff5b8', 13, .6); break;
        case 'hole': this.add({ k: 'ring', x, y, r: 34, t: .5, col: '#ffd23f' }); break;
        case 'eject': this.jolt(3); this.burst(x, y, 14, ['#ffd23f', '#fff', '#ff9d2e'], 220); this.text(x, y - 18, '발사!', '#ffd23f', 16, .7); break;
        case 'dock': this.add({ k: 'ring', x, y, r: 24, t: .3, col: '#7dd8ff' }); break;
        case 'summon': case 'land': this.add({ k: 'ring', x, y, r: 26, t: .3, col: type === 'land' && d.ki ? '#ffb02e' : '#fff3d6' }); if (d.xp >= 1) this.text(clamp(x, 60, W - 60), y - 22, '경험치 +' + Math.round(d.xp), '#c9a2ff', 15, 1.1); break;
        case 'launch': this.flicked = 1; this.burst(x, y, 6, ['#fff3d6', '#c9a07a'], 90, { t: .3 }); break;
        case 'clack': this.burst(x, y, 5, ['#fff', '#ffe9a8'], 120, { t: .2, r: 1.5 }); break;
        case 'react': this.add({ k: 'ring', x, y, r: d.r, t: .45, col: d.col }); this.add({ k: 'boom', x, y, r: d.r * .5, t: .3 }); this.burst(x, y, 18, [d.col, '#fff'], 200); this.text(clamp(x, 60, W - 60), y - 20, d.name + '!', d.col, 19, 1.1); this.jolt(3); break;
        case 'merge': { const el = CD.HEROES[d.h.id]; this.add({ k: 'ring', x, y, r: 88, t: .5, col: '#ffd23f' }); this.burst(x, y, 24, ['#ffd23f', '#fff', CD.TRAITS[el.el].lit], 210); this.text(clamp(x, 70, W - 70), y - 28, `${el.name} ${d.h.star}성!`, '#ffd23f', 20, 1.4); this.fl = Math.max(this.fl, .22); this.stop = .06; this.jolt(4); break; }
        case 'target': this.text(clamp(x, 40, W - 40), y + 24, `표적 ${d.n}/${d.need}`, '#ffd23f', 15, 1); this.burst(x, y, 12, ['#ffd23f', '#fff'], 150); break;
        case 'mgate': this.text(clamp(x, 40, W - 40), y - 14, d.split ? '분신!' : '기세 +' + d.n, d.split ? '#ff9ad4' : '#8ff5b8', 15, .8); this.add({ k: 'ring', x, y, r: 28, t: .3, col: '#fff' }); break;
        case 'boost': this.text(x, y - 16, '가속!', '#7df9ff', 15, .7); break;
        case 'portal': this.add({ k: 'ring', x, y, r: 30, t: .35, col: '#c78cff' }); this.burst(x, y, 10, ['#c78cff', '#fff'], 120, { g: 0 }); break;
        case 'bowl': this.add({ k: 'ball', x, y, vy: -286, t: 2.15, r: d.r }); this.jolt(4); break;
        case 'skill': this.banner = { a: d.name + '!', b: '대장 필살기', t: 1.3, T: 1.3, col: '#ffd23f' }; this.fl = .3; break;
        case 'slash': this.add({ k: 'slash', x, y, a: d.a, r: d.r, t: .16, col: d.col }); break;
        case 'nova': this.add({ k: 'nova', x, y, r: d.r, t: .4, col: '#b8ecff' }); break;
        case 'breach': this.add({ k: 'boom', x, y, r: 40, t: .4 }); this.text(clamp(x, 40, W - 40), y - 26, '돌파!', '#ff4a3c', 20, 1); break;
        case 'stun': this.text(x, y - 8, '기절', '#ffe9a8', 13, .9); break;
        case 'chip': this.burst(x, y, 5, ['#ffb02e', '#8a7a78'], 90, { t: .3 }); break;
        case 'parry': this.burst(x, y, 6, ['#7df9ff', '#fff'], 130, { t: .25 }); break;
        case 'coin': this.text(x, y, '+' + d.n, '#ffd23f', 13, .8); break;
        case 'eheal': this.text(x, y, '+', '#8ee36b', 16, .6); break;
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
        case 'pick': { const D = CD.ITEM[d.item.id], col = CD.CATS[D.cat].lit; this.add({ k: 'ring', x, y, r: 70, t: .4, col }); this.burst(x, y, 22, [col, '#fff', '#ffd23f'], 170); this.text(clamp(x, 70, W - 70), y - 34, D.name + (d.h ? ` → ${CD.HEROES[d.h.id].name}` : ' 획득!'), col, 16, 1.4); break; }
        case 'fizzle': this.burst(x, y, 14, ['#8a7a78', '#5c4a50', '#d8cdb8'], 130, { t: .45, r: 3 }); break;
        case 'loot': this.burst(x, y, 10, ['#ffd23f', '#fff'], 120); break;
        case 'hopper': this.bulbs = .4; break;
        case 'tell': this.add({ k: 'text', x, y: y, vy: -6, s: '!', col: '#ff4a3c', r: d.boss ? 20 : 13, t: .4 }); break;
        case 'rage': this.text(x, y - 6, '분노!', '#ff4a3c', 15, 1.2); this.jolt(5); break;
        case 'combo': this.text(clamp(x, 60, W - 60), y, d.n + '번 튕김!', '#ffb02e', 17, 1); break;
        case 'synergy': this.text(W / 2, Sim.DZ + 32, `${d.name}: ${d.need}`, '#ffd23f', 17, 2.2); break;
        case 'fever': this.banner = { a: '멀티볼!', b: '쇠구슬 8개가 전장을 휩쓸어요', t: 1.4, T: 1.4, col: '#ffd23f' }; this.fl = .4; break;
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
      this.scroll = 0;
      const g = S.ground(sim.def.theme); for (let y = Math.floor(this.scroll) - S.TILE; y < H; y += S.TILE) c.drawImage(g, 0, y); this.ambient(sim.def.theme);
      c.fillStyle = '#14101cb0'; c.fillRect(0, 0, W, H);   // 배경을 어둡게 눌러 유닛, 적, 장치가 떠 보이게 한다
      this.arena(sim); this.board(sim, ui); this.marks(sim); this.rings(sim, ui); for (const e of sim.enemies.slice().sort((a, b) => a.y - b.y)) if (!e.dead) this.enemy(e, sim);
      this.shots(sim); this.heroes(sim, ui); this.pinball(sim); this.beams(sim); this.ebullets(sim); this.particles(dt, false);
      this.items(sim); if (ui.place) this.placing(sim, ui.place); if (ui.mv) { const m = ui.mv, q = m.q || { type: 'peg', r: 5, lv: 1, a: 0 }, x = m.at ? m.at.x : m.x, y = m.at ? m.at.y : m.y; this.part(q, x, y, 0); this.label(m.at ? (m.q ? '여기로 이동' : '여기에 설치') : '여기서 떼면 취소', clamp(x, 60, W - 60), y - 26, 14, m.at ? '#fff' : '#ff8a7a', 'center'); } this.guide(sim, ui); this.particles(0, true); this.hud(sim, ui, dt);
      c.setTransform(k, 0, 0, k, 0, 0); if (Math.abs(this.fl) > .02) { if (!this.calm) { c.globalAlpha = Math.min(.8, Math.abs(this.fl)); c.fillStyle = this.fl > 0 ? '#fff6df' : '#d8342c'; c.fillRect(0, 0, W, H); c.globalAlpha = 1; } this.fl *= Math.pow(.002, dt); }
    }
    ambient(theme) { if (this.calm || Math.random() > .12) return; this.add({ x: rnd(0, W), y: rnd(0, H), vx: rnd(-14, 14), vy: theme === 'ice' ? 40 : 18, t: 2.4, r: 1, col: S.TH[theme].amb }); }
    marks(sim) {
      const c = this.c; for (const m of sim.marks) {
        if (m.type === 'spot') { const q = 1 - m.t / m.T; c.globalAlpha = .3; c.fillStyle = '#ff3a2c'; c.beginPath(); c.arc(m.x, m.y, m.r, 0, TAU); c.fill(); c.globalAlpha = .55; c.beginPath(); c.arc(m.x, m.y, m.r * q, 0, TAU); c.fill(); c.globalAlpha = 1; c.strokeStyle = '#ffe9a8'; c.lineWidth = 1.6; c.beginPath(); c.arc(m.x, m.y, m.r, 0, TAU); c.stroke(); }
        else { const e = m.e; c.globalAlpha = .8; c.strokeStyle = '#ff3a2c'; c.lineWidth = 2; c.setLineDash([7, 5]); c.beginPath(); c.moveTo(e.x, e.y - e.h * .35); c.lineTo(e.x + Math.cos(m.a) * 700, e.y - e.h * .35 + Math.sin(m.a) * 700); c.stroke(); c.setLineDash([]); c.globalAlpha = 1; }
      }
    }
    beams(sim) {
      const c = this.c; for (const m of sim.beams) { const x = m.x - m.w / 2, y = Math.max(0, m.e.y - m.e.h * .4), h = H - y; if (m.tele > 0) { c.globalAlpha = .25 + .18 * Math.sin(this.t * 34); c.fillStyle = '#ff3a2c'; c.fillRect(x, y, m.w, h); c.globalAlpha = 1; c.fillStyle = '#ffe9a8'; c.fillRect(x, y, 2, h); c.fillRect(x + m.w - 2, y, 2, h); this.label('위험', m.x, 440, 16, '#fff', 'center'); } else for (const [q, col] of [[1, '#ff5a3c'], [.66, '#ffd23f'], [.3, '#fff']]) { c.fillStyle = col; c.fillRect(m.x - m.w / 2 * q, y, m.w * q, h); } }
      for (const w of sim.waves) { const f = Math.sin(this.t * 22) * 2; for (const [q, col] of [[9, S.INK], [7, '#ff6a2c'], [3, '#ffe9a8']]) { c.fillStyle = col; for (const [a, b] of [[0, w.gx - w.gw / 2], [w.gx + w.gw / 2, W]]) { c.beginPath(); c.moveTo(a, w.y - q); for (let x = a; x <= b; x += 8) c.lineTo(x, w.y - q - (x / 8 % 2 < 1 ? 5 : 0) + f); c.lineTo(b, w.y - q); c.lineTo(b, w.y + q); c.lineTo(a, w.y + q); c.fill(); } } c.fillStyle = '#8fffb0'; for (let i = 0; i < 2; i++) { const y = w.y - 4 + i * 9; c.beginPath(); c.moveTo(w.gx - 10, y - 5); c.lineTo(w.gx + 10, y - 5); c.lineTo(w.gx, y + 4); c.fill(); } }
    }
    shadow(x, y, w) { const c = this.c; c.fillStyle = '#1d101655'; c.beginPath(); c.ellipse(x, y, w, w * .32, 0, 0, TAU); c.fill(); }
    enemy(e) {
      const c = this.c, f = Math.floor(e.t * (e.d.ai === 'fly' ? 9 : 6)) % 4, col = e.affix ? CD.AFFIXES[e.affix].col : e.raged && Math.sin(this.t * 14) > 0 ? '#ff3a2c' : '#a3121f'; const s = S.enemy(e.id, f, col), wh = e.flash > 0 && !this.calm ? S.white(e.id + f + (col || ''), s) : null;
      const fly = e.d.ai === 'fly', z = (e.z || 0) + (fly ? 6 : 0), q = (e.scale || 1) * (e.small ? .65 : 1), wob = e.wind > 0 ? Math.sin(this.t * 50) * 1.2 : 0, lg = e.lunge > 0 ? 4 : 0; this.shadow(e.x, e.y + 1, e.w * .5 * (fly ? .7 : 1));
      c.save(); c.translate(Math.round(e.x + wob), Math.round(e.y + 3 - z + lg)); c.scale(q, q); c.drawImage(s, -s.width / 2, -s.height); if (wh) { c.globalAlpha = e.boss ? .28 : .75; c.drawImage(wh, -s.width / 2, -s.height); c.globalAlpha = 1; } c.restore();
      if (e.id === 'shield' && e.shield > 0) { const x = e.x, y = e.y - 20; c.fillStyle = S.INK; c.fillRect(x - 12, y - 1, 24, 21); c.fillStyle = '#9aa5b5'; c.fillRect(x - 11, y, 22, 19); c.fillStyle = '#dfe7ee'; c.fillRect(x - 11, y, 22, 4); c.fillStyle = '#d8342c'; c.fillRect(x - 3, y + 6, 6, 8); if (e.shield < e.maxShield * .5) { c.fillStyle = S.INK; c.fillRect(x - 8, y + 5, 6, 1.4); c.fillRect(x + 3, y + 2, 1.4, 9); } }
      if (e.burn > 0 && Math.random() < .3) this.add({ x: e.x + rnd(-e.w, e.w) * .4, y: e.y - rnd(0, e.h), vy: -40, t: .3, r: 2.2, col: Math.random() < .5 ? '#ff7a2e' : '#ffd23f' });
      if (!e.boss && (e.affix || (e.hp < e.maxHp && !e.d.fodder))) { const w = Math.max(18, e.w), y = e.y - e.h - 9 - z; c.fillStyle = S.INK; c.fillRect(e.x - w / 2 - 1, y - 1, w + 2, 5); c.fillStyle = e.affix ? col : '#ff4a3c'; c.fillRect(e.x - w / 2, y, w * clamp(e.hp / e.maxHp, 0, 1), 3); if (e.affix) this.label(CD.AFFIXES[e.affix].name, e.x, y - 8, 11, col, 'center'); }
    }
    // 두 구역: 위=알까기(벽 표시), 아래=디펜스(파란 격자 바닥)
    arena(sim) {
      const c = this.c, L = Sim.LINE, D = Sim.DZ, dg = sim.enemies.length && sim.enemies[sim.enemies.length - 1].y > D && Math.sin(this.t * 10) > 0;
      c.fillStyle = '#12405a'; c.fillRect(0, D, W, L - D); 
      for (const q of Sim.CELLS) { c.fillStyle = '#1a5674'; c.fillRect(q.x - 21, q.y - 20, 42, 44); c.strokeStyle = '#5fb8d8'; c.globalAlpha = .55; c.lineWidth = 1.5; c.strokeRect(q.x - 21, q.y - 20, 42, 44); c.globalAlpha = 1; }
      c.fillStyle = S.INK; c.fillRect(0, D - 2, W, 5); c.fillStyle = '#7dd8ff'; for (let x = (this.t * 14) % 20 - 20; x < W; x += 20) c.fillRect(x, D - 1, 12, 3); this.label('디펜스 구역', 8, D - 11, 12, '#9fe0ff');
      // 바깥벽: 부딪히면 단 효과가 발동한다. 효과 색과 이름표로 구분한다
      { const E = sim.board.edge, col = q => q.hit > 0 ? '#fff' : CD.PARTS[q.type].col, tag = (q, x, y) => { q.hit = Math.max(0, (q.hit || 0) - .06); if (q.type === 'wall') { if (q !== E.T) { for (const [r, cl] of [[8, S.INK], [6.5, '#1fa85a']]) { c.fillStyle = cl; c.beginPath(); c.arc(x, y, r, 0, TAU); c.fill(); } c.fillStyle = '#fff'; c.fillRect(x - 4, y - 1, 8, 2); c.fillRect(x - 1, y - 4, 2, 8); } else this.label('+ 위쪽 벽', x, y - 18, 11, '#ffcf7a', 'center'); return; } c.save(); c.translate(x, y); c.scale(.8, .8); this.part({ ...q, r: q.type === 'bump' ? 11 : 13 }, 0, 0, 0); c.restore(); this.label(q.lv, x + 9, y + 9, 11, '#ffd23f', 'center'); };
        for (const [q, x] of [[E.L, 0], [E.R, W - 6]]) { c.fillStyle = S.INK; c.fillRect(x ? x - 1 : 0, 26, 7, D - 28); c.fillStyle = col(q); c.fillRect(x, 26, 6, D - 28); c.fillStyle = '#ffffff66'; for (let y = 30; y < D - 14; y += 26) c.fillRect(x, y, 6, 10); }
        c.fillStyle = S.INK; c.fillRect(0, 25, W, 7); c.fillStyle = col(E.T); c.fillRect(0, 26, W, 5); c.fillStyle = '#ffffff66'; for (let x = 6; x < W; x += 26) c.fillRect(x, 26, 10, 5); tag(E.L, 12, E.L.y); tag(E.R, W - 12, E.R.y); tag(E.T, W / 2, E.T.type === 'wall' ? E.T.y : 42);
        const N = sim.board.net, k = N.hit = Math.max(0, (N.hit || 0) - .06); c.strokeStyle = S.INK; c.lineWidth = 6; c.beginPath(); c.moveTo(6, D - 4); c.quadraticCurveTo(W / 2, D - 4 + k * 12, W - 6, D - 4); c.stroke(); c.strokeStyle = k ? '#fff' : '#2fd0f0'; c.lineWidth = 3; c.stroke(); this.label(`튕김판 ${N.lv}`, W / 2, D - 13, 12, '#9ff0ff', 'center'); }
      c.fillStyle = S.INK; c.fillRect(0, L - 4, W, 12); for (let x = 0; x < W; x += 24) { c.fillStyle = dg ? '#ff4a3c' : '#ffc23f'; c.beginPath(); c.moveTo(x, L + 6); c.lineTo(x + 8, L - 2); c.lineTo(x + 20, L - 2); c.lineTo(x + 12, L + 6); c.fill(); }
      if (sim.p.armor) { c.strokeStyle = '#7dd8ff'; c.lineWidth = 3; c.globalAlpha = .75; c.beginPath(); c.moveTo(0, L - 8); c.lineTo(W, L - 8); c.stroke(); c.globalAlpha = 1; }
    }
    // 선택하거나 조준 중인 영웅의 사거리, 합체 상대, 예상 경로
    rings(sim, ui) {
      const c = this.c, h = ui.aim ? ui.aim.h : ui.sel; if (!h || !sim.heroes.includes(h)) return;
      for (const o of sim.heroes) if (o !== h && !o.ghost && o.id === h.id && o.star === h.star && h.star < CD.STAR_MAX && !o.fly) { const q = 3 * Math.sin(this.t * 9); c.strokeStyle = '#ffd23f'; c.lineWidth = 3; c.beginPath(); c.arc(o.x, o.y, o.r + 8 + q, 0, TAU); c.stroke(); this.label('합체', o.x, o.y - 32, 14, '#ffd23f', 'center'); }
      const a = ui.aim; if (!a || a.p <= 0) return; const pts = sim.preview(h, a.ang, a.p); pts.forEach(([x, y], i) => { const r = 4 - i * .1; if (r < 1) return; c.globalAlpha = 1 - i / pts.length * .7; c.fillStyle = S.INK; c.beginPath(); c.arc(x, y, r + 1.4, 0, TAU); c.fill(); c.fillStyle = i % 2 ? '#fff' : '#ffd23f'; c.beginPath(); c.arc(x, y, r, 0, TAU); c.fill(); }); c.globalAlpha = 1;
    }
    // 아군 토큰: 원소 색 받침 + 흰 테두리. 적은 붉은 외곽선이라 한눈에 갈린다
    marbleAt(h, x, y, k) {
      const c = this.c, s = S.marble(h.id), r = h.r * (k || 1), q = r / 14; c.globalAlpha = h.ghost ? .5 : h.stun > 0 ? .65 : 1; for (const [d, col] of [[5, S.INK], [3.6, '#fff'], [1.4, CD.TRAITS[CD.HEROES[h.id].el].col]]) { c.fillStyle = col; c.beginPath(); c.arc(x, y, r + d, 0, TAU); c.fill(); }
      c.save(); c.translate(x, y); if (h.fly) c.rotate(h.air * 7); c.scale(q, q); c.drawImage(s, -20, -22); c.restore(); if (h.hurtT > 0) { c.globalAlpha = .5; c.fillStyle = '#ff3a2c'; c.beginPath(); c.arc(x, y, r + 1, 0, TAU); c.fill(); } c.globalAlpha = 1;
    }
    // 유닛 아래: 체력 막대(보호막은 하늘색)와 경험치 막대, 오른쪽 아래: 레벨. 위: 별, 고정 표시
    badge(h, sim) {
      const c = this.c, w = 30, x = h.x - w / 2, y = h.y + h.r + 7, m = sim.maxHpOf(h), q = clamp(h.hp / m, 0, 1); c.fillStyle = S.INK; c.fillRect(x - 1.5, y - 1.5, w + 3, 10); c.fillStyle = '#3a1a20'; c.fillRect(x, y, w, 4); c.fillStyle = q > .5 ? '#5cf08a' : q > .25 ? '#ffc23f' : '#ff4a3c'; c.fillRect(x, y, w * q, 4); if (h.sh > 0) { c.fillStyle = '#7dd8ff'; c.fillRect(x, y - 3, w * clamp(h.sh / m, 0, 1), 3); }
      c.fillStyle = '#2a1a40'; c.fillRect(x, y + 5, w, 2.5); c.fillStyle = '#b07cff'; c.fillRect(x, y + 5, w * clamp(h.xp / CD.xpNeed(h.lv), 0, 1), 2.5);   // 보라색=경험치
      if (h.star > 1) this.stars(h.x + 1, h.y - h.r - 3, h.star); this.label(h.lv, h.x + h.r + 1, h.y + h.r - 1, 13, '#e2ccff', 'center');
      if (h.pin) { const Y = h.y - h.r - 9; c.fillStyle = S.INK; c.beginPath(); c.arc(h.x, Y, 6.5, 0, TAU); c.fill(); c.fillStyle = '#ff5a4a'; c.beginPath(); c.arc(h.x, Y, 5, 0, TAU); c.fill(); c.fillStyle = '#fff'; c.fillRect(h.x - 3, Y - 3, 2.4, 2.4); c.fillStyle = '#dfe7ee'; c.fillRect(h.x - 1, Y + 5, 2, 5); }
      let bx = h.x - h.r - 5; for (const [t, col, s] of [[h.bA, CD.PARTS.atk.col, 'atk'], [h.bR, CD.PARTS.rate.col, 'rate']]) if (t > 0 && (t > 2 || Math.sin(this.t * 16) > 0)) { c.fillStyle = S.INK; c.beginPath(); c.arc(bx, h.y - h.r + 2, 6.4, 0, TAU); c.fill(); c.fillStyle = col; c.beginPath(); c.arc(bx, h.y - h.r + 2, 5.2, 0, TAU); c.fill(); this.sym(s, bx, h.y - h.r + 2, .5); bx -= 12; }
    }
    // 강화 장치 기호
    sym(t, x, y, k) {
      const c = this.c, P = a => { c.beginPath(); a.forEach(([u, v], i) => c[i ? 'lineTo' : 'moveTo'](x + u * k, y + v * k)); c.closePath(); c.fill(); }; c.fillStyle = '#fff';
      if (t === 'heal') { c.fillRect(x - 2.6 * k, y - 8 * k, 5.2 * k, 16 * k); c.fillRect(x - 8 * k, y - 2.6 * k, 16 * k, 5.2 * k); } else if (t === 'rate') for (const o of [-6, 1]) P([[o - 2, -8], [o + 6, 0], [o - 2, 8], [o + 1, 0]]);
      else if (t === 'atk') P([[0, -9], [3, -5], [3, 3], [7, 3], [7, 6], [2, 6], [2, 9], [-2, 9], [-2, 6], [-7, 6], [-7, 3], [-3, 3], [-3, -5]]); else if (t === 'shield') P([[-7, -7], [0, -9], [7, -7], [7, 1], [0, 9], [-7, 1]]);
      else if (t === 'giant') { P([[0, -9], [6, -3], [-6, -3]]); P([[0, 9], [6, 3], [-6, 3]]); c.fillRect(x - 2 * k, y - 4 * k, 4 * k, 8 * k); } else if (t === 'coin') { c.beginPath(); c.arc(x, y, 8 * k, 0, TAU); c.fill(); c.fillStyle = CD.PARTS.coin.col; c.fillRect(x - 1.6 * k, y - 5 * k, 3.2 * k, 10 * k); } else { c.beginPath(); c.arc(x - k, y + 2 * k, 6.5 * k, 0, TAU); c.fill(); c.fillRect(x + 2 * k, y - 8 * k, 3 * k, 6 * k); c.fillRect(x + 3 * k, y - 9 * k, 5 * k, 2.6 * k); }
    }
    pad(q, x, y) {
      const c = this.c, P = CD.PARTS[q.type], r = 12 + (q.hit || 0) * 4; c.globalAlpha = q.cd > 0 ? .35 : 1; const B = (d, col) => { c.fillStyle = col; c.beginPath(); c.moveTo(x - r - d + 6, y - r - d); c.arcTo(x + r + d, y - r - d, x + r + d, y + r + d, 7); c.arcTo(x + r + d, y + r + d, x - r - d, y + r + d, 7); c.arcTo(x - r - d, y + r + d, x - r - d, y - r - d, 7); c.arcTo(x - r - d, y - r - d, x + r + d, y - r - d, 7); c.fill(); };
      B(2, S.INK); B(0, '#fff'); B(-2.5, P.col); this.sym(q.type, x, y - .7, .68); c.globalAlpha = 1;
    }
    // 핀볼 장치 하나. 도움말과 강화 화면에서도 같은 그림을 쓴다. lit=777에 켜진 칸 수
    part(q, x, y, lit) {
      const c = this.c, h = q.hit || 0, t = this.t || 0, disc = (x, y, r, col) => { c.fillStyle = col; c.beginPath(); c.arc(x, y, r, 0, TAU); c.fill(); }, line = (x1, y1, x2, y2, w, col) => { c.lineCap = 'round'; c.strokeStyle = col; c.lineWidth = w; c.beginPath(); c.moveTo(x1, y1); c.lineTo(x2, y2); c.stroke(); };
      switch (q.type) {
        case 'peg': disc(x + 2, y + 3, q.r + 1, '#1d101666'); disc(x, y, q.r + 1.6 + h * 2, S.INK); disc(x, y, q.r + h * 2, h ? '#fff' : ['#c3cdd6', '#7dd8ff', '#ffd23f', '#ff9ad4'][Math.min(3, q.lv - 1)]); disc(x - 2, y - 2, 1.6, '#fff'); break;
        case 'bump': { const r = q.r + h * 4; disc(x, y, r + 2, S.INK); disc(x, y, r, '#c4242c'); disc(x, y, r * .74, h ? '#fff' : '#ffc23f'); disc(x, y, r * .42, h ? '#ffd23f' : '#fff3d6'); disc(x - r * .3, y - r * .45, 2.2, '#fff'); break; }
        case 'wall': for (const [r, col] of [[14, S.INK], [12, q.lv > 1 ? '#ffb02e' : '#d87a10']]) { c.fillStyle = col; c.fillRect(x - 6 - (r - 12), y - r, 12 + (r - 12) * 2, r * 2); } c.fillStyle = '#ffcf7a'; c.fillRect(x - 6, y - 9, 12, 5); c.fillRect(x - 6, y + 3, 12, 5); break;
        case 'net': line(x - 14, y, x + 14, y, 8, S.INK); line(x - 14, y, x + 14, y, 5, '#2fd0f0'); disc(x, y - 9, 5, S.INK); disc(x, y - 9, 3.6, '#fff'); break;
        case 'target': { const r = q.r + 1 + h * 3; disc(x, y, r + 1.6, S.INK); disc(x, y, r, lit < 0 ? '#6b5a5e' : '#c4242c'); disc(x, y, r - 3, lit < 0 ? '#a89a94' : '#fff3d6'); this.label('7', x, y + 1, 12, '#c4242c', 'center', '#fff3d6'); for (let i = 0; i < 3; i++) disc(x - 7 + i * 7, y - r - 4, 2.4, i < lit ? '#ffd23f' : '#5c4a50'); break; }
        case 'rotor': { const u = Math.cos(q.a) * q.len, v = Math.sin(q.a) * q.len; line(x - u, y - v, x + u, y + v, 9, S.INK); line(x - u, y - v, x + u, y + v, 6, h ? '#fff' : '#2fb8c8'); disc(x, y, 5, S.INK); disc(x, y, 3.6, '#ffd23f'); break; }
        case 'spin': { const w = q.w / 2, k = Math.cos(q.a), hh = Math.max(1.5, Math.abs(k) * 8); line(x - w, y, x + w, y, 2.4, S.INK); for (const o of [-w, w]) { disc(x + o, y, 4, S.INK); disc(x + o, y, 2.6, '#8ff5b8'); } c.fillStyle = S.INK; c.fillRect(x - w + 5, y - hh - 1.5, q.w - 10, hh * 2 + 3); c.fillStyle = k > 0 ? '#1f9a6a' : '#8ff5b8'; c.fillRect(x - w + 6.5, y - hh, q.w - 13, hh * 2); break; }
        case 'hole': disc(x, y, 13, S.INK); disc(x, y, 11.5, '#ffc23f'); disc(x, y, 8.5, '#2a1016'); for (let i = 0; i < 3; i++) { const z = t * 3 + i * TAU / 3; disc(x + Math.cos(z) * 5, y + Math.sin(z) * 5, 1.6, '#ffd23f'); } break;
        case 'portal': c.save(); c.translate(x, y); c.rotate(t * 3); for (const [r, col] of [[13, S.INK], [11.5, '#6a2ab0'], [7.5, '#c78cff'], [3, '#fff']]) { c.fillStyle = col; c.beginPath(); c.ellipse(0, 0, r, r * .78, 0, 0, TAU); c.fill(); } c.restore(); break;
        case 'boost': disc(x, y, 13, S.INK); disc(x, y, 11.5, '#134a5c'); c.fillStyle = '#7df9ff'; for (let i = 0; i < 2; i++) { const Y = y + 5 - i * 6.5 - (t * 7) % 3; c.beginPath(); c.moveTo(x - 6.5, Y + 3); c.lineTo(x, Y - 3.5); c.lineTo(x + 6.5, Y + 3); c.lineTo(x, Y); c.fill(); } break;
        default: this.pad(q, x, y);
      }
    }
    heroes(sim, ui) {
      const c = this.c, km = sim.p.s.kiMax;
      for (const h of sim.heroes.slice().sort((a, b) => a.y - b.y)) {
        const a = ui.aim && ui.aim.h === h ? ui.aim : null, col = CD.TRAITS[CD.HEROES[h.id].el].lit, kick = h.swing > 0 ? 2.5 : 0, x = h.x - (a ? Math.cos(a.ang) * a.p * 22 : 0) - Math.cos(h.ang || 0) * kick, y = h.y - (a ? Math.sin(a.ang) * a.p * 22 : 0) - Math.sin(h.ang || 0) * kick;
        this.shadow(h.x + 2, h.y + h.r - 1, h.r);
        if (h.fly) { this.add({ k: 'trail', x: h.x, y: h.y, t: .22, r: h.r * .8, col }); if (h.ki > 8) this.add({ x: h.x + rnd(-8, 8), y: h.y + rnd(-8, 8), t: .4, r: 2.4, col: '#ff7a2e' }); }
        else if (!h.ghost && h.ki >= 4) { const q = Math.min(1, h.ki / km); c.strokeStyle = q > .6 ? '#ff5a2e' : '#ffb02e'; c.lineWidth = 3; c.beginPath(); c.arc(h.x, h.y, h.r + 7, -Math.PI / 2, -Math.PI / 2 + TAU * q); c.stroke(); }
        this.marbleAt(h, x, y); if (!h.ghost) this.badge(h, sim); if (h.stun > 0) for (let i = 0; i < 3; i++) { const q = this.t * 5 + i * 2.1; this.c.drawImage(S.star(1), h.x + Math.cos(q) * 13 - 5, h.y - h.r - 4 + Math.sin(q) * 4 - 5); }
        if (h.rest > 0 && !h.fly && !h.ghost) { c.globalAlpha = .5; c.fillStyle = S.INK; c.beginPath(); c.moveTo(h.x, h.y); c.arc(h.x, h.y, h.r + 1, -Math.PI / 2, -Math.PI / 2 + TAU * h.rest / Sim.REFLICK); c.fill(); c.globalAlpha = 1; this.label(Math.ceil(h.rest), h.x, h.y + 1, 14, '#fff', 'center'); }
        if (ui.sel === h) { c.strokeStyle = '#fff'; c.lineWidth = 2; c.beginPath(); c.arc(h.x, h.y, h.r + 7, 0, TAU); c.stroke(); }
      }
    }
    // 끌고 있는 영웅(새로 소환하거나 자리를 옮기는 중): 놓일 칸, 사거리, 합체 상대, 발사대
    placing(sim, u) {
      const c = this.c, own = u.h, D = CD.HEROES[u.id], star = own ? own.star : 1, r = 12 + star, ok = u.y < Sim.LINE + 26 && u.y > Sim.DZ - 60, i = sim.cellAt(u.x, u.y), q = Sim.CELLS[i], o = sim.owner(i, own), same = o && o.id === u.id && o.star === star && !o.fly && star < CD.STAR_MAX;
      for (const m of sim.heroes) if (m !== own && !m.ghost && !m.fly && m.dock && m.id === u.id && m.star === star && star < CD.STAR_MAX) { c.strokeStyle = '#ffd23f'; c.lineWidth = 3; c.beginPath(); c.arc(m.x, m.y, m.r + 8 + 2 * Math.sin(this.t * 9), 0, TAU); c.stroke(); this.label('합체', m.x, m.y - 28, 14, '#ffd23f', 'center'); }
      if (ok) { c.strokeStyle = same ? '#ffd23f' : '#fff'; c.lineWidth = 3; c.strokeRect(q.x - 22, q.y - 21, 44, 46); }
      c.globalAlpha = ok ? 1 : .4; this.marbleAt({ id: u.id, r, star }, clamp(u.x, r, W - r), clamp(u.y, 40, H - 20), 1.15); c.globalAlpha = 1; this.label(!ok ? '여기서 떼면 취소' : same ? '합체!' : o ? (own ? '자리 바꾸기' : '빈칸에 배치') : '여기에 배치', clamp(u.x, 60, W - 60), clamp(u.y, 60, H) - 30, 15, ok ? '#fff' : '#ff8a7a', 'center');
    }
    // 처음 하는 사람을 위한 안내: 아직 해 보지 않은 조작만 한 가지씩 보여 준다
    guide(sim, ui) {
      if (ui.demo || ui.aim || ui.place || ui.mv || this.banner) return; const c = this.c, q = (this.t * .7) % 1, hint = (s, y) => this.label(s, W / 2, y + Math.sin(this.t * 5) * 2, 17, '#fff', 'center'), h = sim.heroes.find(h => h.dock && !h.fly);
      const hand = (x1, y1, x2, y2) => { const k = Math.min(1, q * 1.5), x = x1 + (x2 - x1) * k, y = y1 + (y2 - y1) * k; c.globalAlpha = q > .85 ? (1 - q) / .15 : 1; c.strokeStyle = '#fff'; c.lineWidth = 3; c.setLineDash([5, 5]); c.beginPath(); c.moveTo(x1, y1); c.lineTo(x, y); c.stroke(); c.setLineDash([]); for (const [r, col] of [[12, S.INK], [10, '#fff']]) { c.fillStyle = col; c.beginPath(); c.arc(x, y, r, 0, TAU); c.fill(); } c.globalAlpha = 1; };
      if (sim.stage > 1 && this.flicked && this.parted) return;
      if (!sim.summons && sim.canSummon()) hint('영웅 버튼을 끌어서 원하는 칸에 놓으세요', 416);
      else if (!this.flicked && h && h.rest <= 0) { hand(h.x, h.y, h.x, h.y + 66); hint('유닛을 당겼다 놓으면 발사!', 412); }
      else if (this.flicked && !this.parted && sim.gold >= 18) hint('봉과 벽을 누르면 강화, 끌면 이동!', 412);
      else if (sim.items.some(i => i.t0 <= 0) && !Object.keys(sim.p.picks).length) hint('유닛으로 맞히거나 눌러서 먹이세요', 405);
      else if (!this.pinned && sim.heroes.some(h => h.fly && !h.ghost && h.y < Sim.DZ - 40)) hint('날아가는 유닛을 누르면 그 자리에 고정!', 416);
    }
    pinball(sim) {
      const c = this.c; for (const b of sim.balls) { for (const [r, col] of [[b.r + 1.5, S.INK], [b.r, '#aeb8c4'], [b.r * .7, '#e6ecf2']]) { c.fillStyle = col; c.beginPath(); c.arc(b.x, b.y, r, 0, TAU); c.fill(); } c.fillStyle = '#fff'; c.fillRect(b.x - 4, b.y - 4, 3, 3); this.add({ k: 'trail', x: b.x, y: b.y, t: .15, r: 7, col: '#ffd23f' }); }
    }
    shots(sim) {
      const c = this.c; for (const s of sim.shots) {
        const v = Math.hypot(s.vx, s.vy) || 1, ux = s.vx / v, uy = s.vy / v;
        if (s.look) { this.thrown(s, ux, uy); continue; }
        if (['ice', 'bolt', 'poison'].includes(s.kind)) { const T = CD.TRAITS[s.kind]; c.lineCap = 'round'; for (const [l, w, col] of [[10, 6, S.INK], [9, 4, T.col], [6, 2, T.lit]]) { c.strokeStyle = col; c.lineWidth = w; c.beginPath(); c.moveTo(s.x, s.y); c.lineTo(s.x - ux * l, s.y - uy * l); c.stroke(); } continue; }
        if (s.kind === 'flame') { const q = 1 - s.life / 1.05; c.globalAlpha = .85 - q * .6; c.fillStyle = q < .3 ? '#fff0a0' : q < .6 ? '#ffb02e' : '#e2541c'; c.beginPath(); c.arc(s.x, s.y, s.r * .9, 0, TAU); c.fill(); c.globalAlpha = 1; continue; }
        const line = (len, w, col) => { c.strokeStyle = col; c.lineWidth = w; c.lineCap = 'round'; c.beginPath(); c.moveTo(s.x, s.y); c.lineTo(s.x - ux * len, s.y - uy * len); c.stroke(); };
        if (s.kind === 'laser') { line(26, 6, '#0d8fb0'); line(24, 2.6, '#d8fbff'); } else if (s.kind === 'rocket' || s.kind === 'homing') { line(s.kind === 'rocket' ? 13 : 9, 7, S.INK); line(s.kind === 'rocket' ? 12 : 8, 4.4, s.kind === 'rocket' ? '#b6d68a' : '#c9b2f5'); if (Math.random() < .6) this.add({ x: s.x - ux * 13, y: s.y - uy * 13, t: .3, r: 2.8, col: Math.random() < .4 ? '#ffb02e' : '#e8dcc899' }); } else if (s.kind === 'drone') line(7, 3, '#9fe8ff'); else { line(11, 5, '#7a3a08'); line(10, 3.4, '#ffd23f'); line(7, 1.4, '#fff'); }
      }
    }
    // 던지는 무기: 도끼, 검기, 주먹, 곡괭이, 얼음 덩이
    thrown(s, ux, uy) {
      const c = this.c, a = Math.atan2(uy, ux), box = (x, y, w, h, col) => { c.fillStyle = S.INK; c.fillRect(x - 1.2, y - 1.2, w + 2.4, h + 2.4); c.fillStyle = col; c.fillRect(x, y, w, h); }; c.save(); c.translate(s.x, s.y);
      if (s.look === 'blade') { c.rotate(a); for (const [w, col] of [[9, S.INK], [6, '#7dd8ff'], [2.5, '#fff']]) { c.strokeStyle = col; c.lineWidth = w; c.lineCap = 'round'; c.beginPath(); c.arc(-8, 0, s.r + 2, -1, 1); c.stroke(); } }
      else if (s.look === 'fist') { c.rotate(a); box(-11, -3, 7, 6, '#ffe9a8'); box(-5, -6, 12, 12, '#e2452f'); c.fillStyle = '#ff9b7d'; c.fillRect(3, -5, 3, 3); }
      else if (s.look === 'ice') { c.rotate(this.t * 9); for (const [r, col] of [[9, S.INK], [7.5, '#7dd8ff'], [4, '#fff']]) { c.fillStyle = col; c.beginPath(); c.moveTo(0, -r); c.lineTo(r, 0); c.lineTo(0, r); c.lineTo(-r, 0); c.fill(); } }
      else { c.rotate(this.t * 22); box(-1.5, -8, 3, 16, '#8a5a34'); if (s.look === 'axe') box(1, -9, 7, 7, '#dfe7ee'); else box(-8, -9, 16, 3.4, '#c3cdd6'); }
      c.restore();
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
        p.t -= dt; if (p.t <= 0) continue; a[n++] = p; p.vy += p.g * dt; p.x += p.vx * dt; p.y += p.vy * dt; if (p.g && p.k !== 'corpse' && p.y > p.fl) { p.y = p.fl; p.vy *= -.4; p.vx *= .6; } const q = p.t / p.T;
        if (p.k === 'dot') { const r = p.r * (.4 + q * .6); c.fillStyle = p.col; c.fillRect(Math.round(p.x - r), Math.round(p.y - r), Math.max(1, Math.round(r * 2)), Math.max(1, Math.round(r * 2))); }
        else if (p.k === 'trail') { c.globalAlpha = q * .45; c.fillStyle = p.col; c.beginPath(); c.arc(p.x, p.y, p.r * q, 0, TAU); c.fill(); c.globalAlpha = 1; }
        else if (p.k === 'corpse') { c.save(); c.translate(p.x, p.y); c.rotate((1 - q) * 9); c.scale(.6 + q * .5, .6 + q * .5); c.globalAlpha = Math.min(1, q * 2); c.drawImage(p.img, -p.img.width / 2, -p.img.height / 2); c.restore(); }
        else if (p.k === 'ball') { for (const [r, col, o] of [[p.r + 2, S.INK, 0], [p.r, '#3a3f4a', 0], [p.r * .8, '#5c6672', -5], [p.r * .3, '#aeb8c4', -16]]) { c.fillStyle = col; c.beginPath(); c.arc(p.x + o, p.y + o, r, 0, TAU); c.fill(); } }
        else if (p.k === 'crack') { c.globalAlpha = q; c.strokeStyle = '#fff'; c.lineWidth = 3 * q; c.beginPath(); for (let i = 0; i < 7; i++) { const a = i / 7 * TAU + p.x; c.moveTo(p.x + Math.cos(a) * 4, p.y + Math.sin(a) * 4); c.lineTo(p.x + Math.cos(a) * p.r * (i % 2 ? 1.3 : .8), p.y + Math.sin(a) * p.r * (i % 2 ? 1.3 : .8)); } c.stroke(); c.globalAlpha = 1; }
        else if (p.k === 'slash') { c.globalAlpha = q; c.strokeStyle = p.col; c.lineWidth = 7 * q; c.beginPath(); c.arc(p.x, p.y, p.r * .75, p.a - 1.1 + (1 - q) * .8, p.a + 1.1); c.stroke(); c.globalAlpha = 1; }
        else if (p.k === 'nova') { c.globalAlpha = q * .5; c.strokeStyle = p.col; c.lineWidth = 7 * q; c.beginPath(); c.arc(p.x, p.y, p.r * (1 - q * q), 0, TAU); c.stroke(); c.globalAlpha = 1; }
        else if (p.k === 'boom') { const r = p.r * (1 - q * q * .5); const cols = q > .7 ? ['#fff6df', '#fff'] : q > .4 ? ['#ffb02e', '#ffe9a8'] : ['#7a4436', '#e2541c']; c.globalAlpha = q > .3 ? 1 : q / .3; c.fillStyle = cols[0]; for (let i = 0; i < 7; i++) { const an = i / 7 * TAU + p.x; c.beginPath(); c.arc(p.x + Math.cos(an) * r * .5, p.y + Math.sin(an) * r * .45, r * .48 * (q + .3), 0, TAU); c.fill(); } c.fillStyle = cols[1]; c.beginPath(); c.arc(p.x, p.y, r * .6 * q, 0, TAU); c.fill(); c.globalAlpha = 1; }
        else if (p.k === 'ring') { c.globalAlpha = q; c.strokeStyle = p.col; c.lineWidth = 1 + 4 * q; c.beginPath(); c.arc(p.x, p.y, p.r * (1 - q), 0, TAU); c.stroke(); c.globalAlpha = 1; }
        else if (p.k === 'flash') { c.save(); c.translate(p.x, p.y); c.rotate(p.ang - Math.PI / 2); c.fillStyle = '#ffb02e'; c.beginPath(); c.moveTo(-2, -p.r * .6); c.lineTo(p.r * 2.4, 0); c.lineTo(-2, p.r * .6); c.fill(); c.fillStyle = '#fff6df'; c.beginPath(); c.arc(1, 0, p.r * .5, 0, TAU); c.fill(); c.restore(); }
        else if (p.k === 'bolt') { c.strokeStyle = p.col; c.lineWidth = 2; c.beginPath(); c.moveTo(p.x, p.y); for (let i = 1; i < 6; i++) c.lineTo(p.x + (p.x2 - p.x) * i / 6 + rnd(-7, 7), p.y + (p.y2 - p.y) * i / 6 + rnd(-7, 7)); c.lineTo(p.x2, p.y2); c.stroke(); }
      } a.length = n;
    }
    // 핀볼 장치와 강화 구간
    board(sim, ui) {
      const c = this.c, b = sim.board, CX = Board.CX, warn = b.gateT < 1.6 && Math.sin(this.t * 26) > 0, disc = (x, y, r, col) => { c.fillStyle = col; c.beginPath(); c.arc(x, y, r, 0, TAU); c.fill(); }, fade = q => { q.hit = Math.max(0, q.hit - .06); return q.hit; };
      for (const g of b.gates) {
        fade(g); const x0 = Math.round(g.x - g.w / 2), y = Math.round(g.y), col = b.jam > 0 ? '#6b6470' : { up1: '#4be08a', up2: '#ffd23f', swap: '#ff7ac8' }[g.type];
        c.globalAlpha = warn ? .3 : .85; c.fillStyle = '#12222baa'; c.fillRect(x0, y - 8, g.w, 16); c.fillStyle = col; const o = (this.t * 18) % 8; for (let x = x0 - 8 + o; x < x0 + g.w; x += 8) { const a = Math.max(x, x0), z = Math.min(x + 4.6, x0 + g.w); if (z > a) { c.fillRect(a, y - 9, z - a, 2); c.fillRect(a, y + 7, z - a, 2); } }
        c.fillRect(x0 - 2, y - 10, 3, 20); c.fillRect(x0 + g.w - 1, y - 10, 3, 20); if (g.hit) { c.globalAlpha = g.hit; c.fillStyle = '#fff'; c.fillRect(x0, y - 8, g.w, 16); c.globalAlpha = 1; }
        this.label(b.jam > 0 ? '봉쇄' : g.type === 'swap' ? '분신' : '등급 +' + (g.type === 'up2' ? 2 : 1), g.x, y + .5, 12.5, col, 'center', '#12222b'); c.globalAlpha = 1;
      }
      if (ui.mv) { const m = ui.mv, A = Board.AREA; c.strokeStyle = '#7dd8ff'; c.lineWidth = 1.5; c.setLineDash([5, 5]); c.strokeRect(A.x0 - 8, A.y0 - 8, A.x1 - A.x0 + 16, A.y1 - A.y0 + 16); c.setLineDash([]); if (m.at) { disc(m.at.x, m.at.y, 17, '#7dd8ff44'); c.strokeStyle = '#fff'; c.lineWidth = 2; c.stroke(); } }
      for (const q of b.slots) {
        fade(q); this.part(q, q.x, q.y, sim.pin > 0 ? 3 : sim.pinCd > 0 ? -1 : sim.lit); const P = CD.PARTS[q.type], can = !ui.demo && sim.gold >= sim.partCost(q, q.type === 'peg' ? 'bump' : q.type);
        if (ui.mv && ui.mv.q === q) continue; if (q.type !== 'peg') this.label(P.name + (q.lv > 1 ? ' ' + q.lv : ''), q.x, q.y + 20, 10.5, '#fff', 'center'); else if (q.lv > 1) this.label(q.lv, q.x, q.y + 13, 10, '#ffd23f', 'center');
        if (can) { const X = q.x + (q.type === 'peg' ? 7 : 12), Y = q.y - (q.type === 'peg' ? 7 : 12); disc(X, Y, 4.8, S.INK); disc(X, Y, 3.8, '#1fa85a'); c.fillStyle = '#fff'; c.fillRect(X - 2.2, Y - .7, 4.4, 1.4); c.fillRect(X - .7, Y - 2.2, 1.4, 4.4); }   // 지금 강화할 수 있는 봉
      }
      const cur = b.cur; if (cur.on && b.energy > 0 && !ui.demo && sim.items.length) { if (b.device === 'magnet') { c.strokeStyle = '#ffd23f'; c.lineWidth = 2; const q = (this.t * 2) % 1; c.beginPath(); c.arc(cur.x, cur.y, 46 * (1 - q) + 9, 0, TAU); c.stroke(); this.img(S.icon('magnet'), cur.x - 8, cur.y - 8); } else { const a = clamp((cur.x - CX) / 100, -1, 1), s = Math.sign(a) || 1; c.fillStyle = '#ffd23f'; for (let i = 0; i < 3; i++) { const x = CX + a * (30 + i * 26); c.beginPath(); c.moveTo(x, cur.y - 11); c.lineTo(x + s * 15, cur.y); c.lineTo(x, cur.y + 11); c.fill(); } } }
    }
    stars(x, y, n) { for (let i = 0; i < n; i++) this.c.drawImage(S.star(1), Math.round(x + (i - n / 2) * 9), Math.round(y - 5)); }
    cap(it, x, y, name) { const c = this.c, K = CD.CATS[CD.ITEM[it.id].cat]; if (it.grade >= 3) { c.globalAlpha = .3 + .2 * Math.sin(this.t * 9); c.fillStyle = '#ffd23f'; c.beginPath(); c.arc(x, y, 18, 0, TAU); c.fill(); c.globalAlpha = 1; } this.img(S.capsule(it.id), x - 14, y - 14); if (it.grade > 1) this.stars(x, y - 14, it.grade); if (name) this.label(CD.ITEM[it.id].s, clamp(x, 28, W - 28), y + 17, 11.5, K.lit, 'center'); }
    // 전리품: 이름, 수치, 남은 시간 고리. 2초 남으면 깜빡인다
    items(sim) {
      const c = this.c; for (const d of sim.items) {
        if (d.t0 > 0) { this.cap(d, d.x, d.y); if (Math.random() < .6) this.add({ x: d.x, y: d.y, t: .35, r: 2, col: '#ffd23f' }); continue; }
        const D = CD.ITEM[d.id], K = CD.CATS[D.cat], q = clamp(d.t / Sim.ITEM_TTL, 0, 1), x = clamp(d.x, 34, W - 34); if (d.t < 2 && Math.floor(this.t * 9) % 2) c.globalAlpha = .35;
        c.fillStyle = '#1d1016b0'; c.beginPath(); c.arc(d.x, d.y, 19, 0, TAU); c.fill(); c.lineCap = 'butt'; c.strokeStyle = d.t < 2 ? '#ff4a3c' : K.lit; c.lineWidth = 3; c.beginPath(); c.arc(d.x, d.y, 18, -Math.PI / 2, -Math.PI / 2 + TAU * q); c.stroke();
        const a = c.globalAlpha; this.cap(d, d.x, d.y); c.globalAlpha = a; this.label(D.s + ' ' + D.big(D.v[d.grade]), x, d.y + 26, 12.5, K.lit, 'center'); c.globalAlpha = 1;
      }
    }
    hud(sim, ui, dt) {
      const c = this.c, p = sim.p; if (!ui.demo) {
        if (sim.pin > 0) this.label('멀티볼 ' + Math.ceil(sim.pin), W / 2, 15, 17, '#ffd23f', 'center');
        c.fillStyle = '#1d1016d9'; c.fillRect(0, H - 27, W, 27); c.fillStyle = '#c4242c'; c.fillRect(0, H - 28, W, 2);
        { const w = 150, q = clamp(p.hp / p.s.maxHp, 0, 1), low = q <= .3 && Math.sin(this.t * 10) > 0; c.fillStyle = S.INK; c.fillRect(8, H - 20, w + 2, 14); c.fillStyle = '#5c1a20'; c.fillRect(9, H - 19, w, 12); c.fillStyle = low ? '#fff' : q > .5 ? '#4be08a' : q > .3 ? '#ffc23f' : '#ff4a3c'; c.fillRect(9, H - 19, w * q, 12); c.fillStyle = '#ffffff55'; c.fillRect(9, H - 19, w * q, 3); this.label(`목숨 ${p.hp}/${p.s.maxHp}`, 84, H - 12.5, 13.5, '#fff', 'center'); }
        if (p.armor) this.label('방벽 ' + p.armor, 166, H - 12, 13, '#7dd8ff');
        this.label(Math.floor(sim.gold) + ' 골드', W - 8, H - 12, 16, '#ffd23f', 'right');
        this.label(Math.floor(sim.score).toLocaleString('ko-KR'), 10, 15, 15, '#fff'); this.label('구슬 ' + Math.floor(sim.coins), W - 10, 15, 14, '#ffd23f', 'right'); if (sim.combo > 9) this.label(sim.combo + ' 연속 처치', W - 10, 40, 16 + Math.min(8, sim.combo / 25), '#ff9d2e', 'right');
        if (!sim.boss) { const n = sim.steps.length; for (let i = 0; i < n; i++) { const x = W / 2 + (i - (n - 1) / 2) * 17, k = sim.steps[i], r = k === 'wave' ? 3.4 : 5.4; c.fillStyle = S.INK; c.beginPath(); c.arc(x, sim.pin > 0 ? 39 : 17, r + 1.6, 0, TAU); c.fill(); c.fillStyle = i < sim.stepI ? '#ffd23f' : i === sim.stepI ? (Math.sin(this.t * 8) > 0 ? '#fff' : '#ff9d2e') : k === 'wave' ? '#a8948a' : '#e0403c'; c.beginPath(); c.arc(x, sim.pin > 0 ? 39 : 17, r, 0, TAU); c.fill(); } }
      }
      const B = sim.boss; if (B && !ui.demo) { const w = 328, x = 16, y = 36, q = clamp(B.hp / B.maxHp, 0, 1); B.lag = B.lag === undefined ? 1 : B.lag + (q - B.lag) * Math.min(1, dt * 3); c.fillStyle = S.INK; c.fillRect(x - 2, y - 2, w + 4, 12); c.fillStyle = '#5c1a20'; c.fillRect(x, y, w, 8); c.fillStyle = '#ffe9a8'; c.fillRect(x, y, w * clamp(B.lag, 0, 1), 8); c.fillStyle = '#ff4a3c'; c.fillRect(x, y, w * q, 8); c.fillStyle = '#ff9d8a'; c.fillRect(x, y, w * q, 2.4); this.label(B.d.name, W / 2, y + 1, 14, '#fff3d6', 'center'); }
      const b = this.banner; if (b && !ui.demo) { b.t -= dt; if (b.t <= 0) this.banner = null; else { const q = Math.min(1, (b.T - b.t) * 6, b.t * 5), y = 330; c.globalAlpha = q; c.fillStyle = b.warn ? '#8a1420' : '#1d1016d9'; c.fillRect(0, y - 34 * q, W, 68 * q); if (b.warn) { c.fillStyle = '#ffc23f'; for (let x = -24 - (this.t * 40) % 24; x < W; x += 24) for (const Y of [y - 34, y + 27]) { c.beginPath(); c.moveTo(x, Y + 7); c.lineTo(x + 7, Y); c.lineTo(x + 19, Y); c.lineTo(x + 12, Y + 7); c.fill(); } } this.label(b.b, W / 2, y - 14, 14, '#fff3d6', 'center'); this.label(b.a, W / 2, y + 9, 28, b.col, 'center'); c.globalAlpha = 1; } }
    }
  }
  CD.Renderer = Renderer;
})(globalThis.CD = globalThis.CD || {});
