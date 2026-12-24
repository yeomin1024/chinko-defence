// VERSION: v8.0.0 — 2026-12-24 — 제자리 발사, 전 구역 사거리, 장치 설치와 이동, 벽 효과와 튕김판, 유닛별 전리품
// 입력, 고정 시간 루프, DOM UI, 저장(localStorage). 게임 규칙은 sim.js에만 둔다.
(function (CD) {
  'use strict';
  const $ = id => document.getElementById(id), S = CD.Sprites, A = CD.Audio, Log = CD.Log, KEY = 'chinko-defence.v1';
  const DEF = { coins: 0, meta: {}, unlocked: ['hana'], char: 'hana', best: 0, bestStage: 0, runs: 0, deck: CD.DECK0, muted: false, run: null, daily: null };
  let store = { ...DEF, meta: {} };
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) || 'null');
    if (raw && typeof raw === 'object') {
      store = { ...DEF, ...raw, meta: { ...raw.meta } };
      if (!Number.isFinite(store.coins)) store.coins = 0;
      if (!Array.isArray(store.unlocked)) store.unlocked = ['hana'];
      if (!CD.CHARS[store.char]) store.char = 'hana';
      if (!CD.Sim.validDeck(store.deck)) store.deck = CD.DECK0.slice();
      if (store.run && store.run.v !== 6) { Log.info('SAVE', { event: 'old_run_dropped', reason: '규칙이_다른_이전_버전의_판' }); store.run = null; }   // 구슬, 강화, 해금은 유지된다
      if (store.run && !CD.Sim.validSave(store.run)) { Log.warn('SAVE', { reason: '저장된_판이_손상됨', next: '이어하기_비활성화' }); store.run = null; }
    }
  } catch (e) { Log.warn('SAVE', { stage: 'load', error: e.message, next: '기본값으로_시작' }); }
  const persist = () => { try { localStorage.setItem(KEY, JSON.stringify(store)); } catch (e) { Log.warn('SAVE', { stage: 'write', error: e.message, next: '이번_접속에서만_유지' }); } };
  const lv = location.hash === '#debug' ? 'DEBUG' : 'INFO'; Log.level = lv;
  Log.sink = (line, l) => { (l === 'WARN' ? console.warn : console.log)(line); if (!$('log').hidden) showLog(); };
  const showLog = () => { const el = $('log'); el.textContent = Log.buffer.slice(-60).join('\n'); el.scrollTop = el.scrollHeight; };

  const cv = $('game'), rd = new CD.Renderer(cv), over = $('over'); let sim, demo = true, paused = false, state = 'title', mem = {}, daily = false, seenWin = false, slow = 0;
  A.muted = !!store.muted;
  const keys = new Set(); const aim = { id: null, h: null, x: 0, y: 0, p: 0, ang: 0 }, ctl = { id: null, x: 180, y: 300 }; let sel = null; let acc = 0, last = 0, hudT = 0;

  // ── 입력: e.code를 써서 한글 입력 상태에서도 WASD가 동작한다 ──
  const MAP = { ArrowLeft: 'cl', ArrowRight: 'cr', ArrowUp: 'cu', ArrowDown: 'cd' };
  addEventListener('keydown', e => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.code === 'KeyL') { $('log').hidden = !$('log').hidden; showLog(); return; }
    if (e.code === 'KeyM') return toggleMute();
    if (e.code === 'KeyF' && !e.repeat) return full();
    if (state === 'part' && e.code === 'Escape') { e.preventDefault(); state = 'play'; paused = false; hide(); return; }
    if (state === 'play' || state === 'pause') { if ((e.code === 'KeyP' || e.code === 'Escape') && !e.repeat) { e.preventDefault(); return pause(state === 'play'); } }
    if (state === 'play') { const k = MAP[e.code]; if (k) { e.preventDefault(); keys.add(k); } else if (e.code === 'Space') { e.preventDefault(); }
      const dg = /^(?:Digit|Numpad)([1-6])$/.exec(e.code); if (dg && !e.repeat) summon(sim.pool[dg[1] - 1]); if (e.code === 'KeyQ' && !e.repeat) skill(); return; }
    // 스페이스바 연타가 보상 카드나 재도전 버튼을 눌러버리지 않게 막는다
    if (e.code === 'Space' && (state === 'choose' || state === 'over')) { e.preventDefault(); return; }
    const n = { Digit1: 0, Digit2: 1, Digit3: 2, Numpad1: 0, Numpad2: 1, Numpad3: 2 }[e.code]; if (n !== undefined && !e.repeat) { const b = over.querySelectorAll('.card')[n]; if (b) b.click(); }
  });
  addEventListener('keyup', e => { if (e.code === 'Space' && (state === 'choose' || state === 'over')) e.preventDefault(); const k = MAP[e.code]; if (k) keys.delete(k); });
  const release = () => { keys.clear(); aim.id = aim.h = ctl.id = null; aim.p = 0; place.id = place.h = place.pid = null; mv.pid = mv.q = null; mv.on = false; };
  addEventListener('blur', () => { release(); if (state === 'play') pause(true); });
  document.addEventListener('visibilitychange', () => { if (document.hidden && state === 'play') pause(true); });
  // 터치/마우스: 유닛을 당겼다 놓으면 그 자리에서 발사. 길게(LONG초) 누른 뒤 끌면 칸 이동과 합체. 짧게 누르면 선택.
  // 봉과 장치는 누르면 강화 화면, 끌면 위치 이동. 전리품은 누르면 고른 유닛(없으면 가까운 유닛)이 획득.
  // 전리품이 있을 때 빈 곳을 누르면 조작 장치(자석, 기울임)가 작동한다. 손가락마다 따로 추적한다.
  const LONG = .35, PULL = 105, DEAD = 12, cab = $('cab'), at = e => { const r = cv.getBoundingClientRect(), k = CD.W / r.width; return { x: (e.clientX - r.left) * k, y: (e.clientY - r.top) * k }; };
  // 영웅 버튼을 누른 채 끌면 유닛이 손가락 위쪽을 따라오고, 뗀 자리에 놓인다. 제자리에서 떼면 빈자리에 자동 배치.
  const place = { pid: null, id: null, h: null, x: 0, y: 0, moved: false };
  function grab(id, e) { if (demo || state !== 'play' || place.pid !== null || (e.button | 0) > 0) return; if (!sim.canSummon()) { A.play('fizzle'); rd.text(CD.W / 2, 440, sim.total >= sim.p.s.cap ? '정원이 가득 찼습니다' : '골드가 부족합니다', '#ff8a7a', 16, .9); return; } A.init(); e.preventDefault(); Object.assign(place, { pid: e.pointerId, id, sx: e.clientX, sy: e.clientY, moved: false, lift: e.pointerType === 'mouse' ? 0 : 44 }); sel = null; cab.setPointerCapture(e.pointerId); drag(e); }
  function drag(e) { const q = at(e); place.x = q.x; place.y = q.y - place.lift; if (Math.hypot(e.clientX - place.sx, e.clientY - place.sy) > 14) place.moved = true; }
  // 장치 옮기기(q=장치)와 새 봉 설치(q=null). 놓을 자리는 at(가장 가까운 빈자리)으로 미리 보여 준다
  const mv = { pid: null, q: null, on: false, moved: false, x: 0, y: 0, at: null };
  function mvStart(q, e, lift) { const o = at(e); Object.assign(mv, { pid: e.pointerId, q, on: true, moved: false, sx: e.clientX, sy: e.clientY, x: o.x, y: o.y, lift: e.pointerType === 'mouse' ? 0 : lift, at: null }); }
  function mvMove(e) { const o = at(e); if (Math.hypot(e.clientX - mv.sx, e.clientY - mv.sy) > 12) mv.moved = true; mv.x = o.x; mv.y = o.y - mv.lift; mv.at = mv.moved ? sim.board.near(mv.x, mv.y, mv.q) : null; }
  function mvEnd(e) {
    const { q, moved, at: a } = mv; mv.pid = mv.q = mv.at = null; mv.on = false; hudT = 0; if (state !== 'play' || e.type === 'pointercancel') return;
    if (q && !moved) return partMenu(q.i); if (q && typeof q.i !== 'number') return; if (q) { if (a) sim.movePart(q.i, a.x, a.y); return; }
    if (!moved) sim.addPart(); else if (a) sim.addPart(a.x, a.y);
  }
  function grabPeg(e) {
    if (demo || state !== 'play' || mv.pid !== null || (e.button | 0) > 0) return; const full = sim.board.slots.length >= CD.Board.MAX; if (full || sim.gold < sim.pegCost) { A.play('fizzle'); rd.text(CD.W / 2, 420, full ? '봉을 더 설치할 수 없습니다' : '골드가 부족합니다', '#ff8a7a', 16, .9); return; }
    A.init(); e.preventDefault(); mvStart(null, e, 40); cab.setPointerCapture(e.pointerId);
  }
  function lift(u, e) { Object.assign(place, { pid: e.pointerId, id: u.id, h: u, sx: e.clientX, sy: e.clientY, moved: true, lift: e.pointerType === 'mouse' ? 0 : 36 }); drag(e); A.play('ui'); if (navigator.vibrate) navigator.vibrate(15); }
  function drop(e) {
    const { id, h: u, x, y, moved } = place; place.pid = place.id = place.h = null; hudT = 0; if (state !== 'play' || e.type === 'pointercancel') return; const ok = y < CD.Sim.LINE + 26 && y > CD.Sim.DZ - 60;
    if (!u) { if (!moved) summon(id); else if (ok) summon(id, x, y); return; }
    if (!sim.heroes.includes(u)) return; if (ok) { const r = sim.moveHero(u, x, y); sel = null; if (r && r !== 'merge') A.play('ui'); }
  }
  const flyAt = q => { let t = null, bd = 64 * 64; for (const h of sim.heroes) if (!h.ghost && h.fly && !h.dock && !h.enter) { const d = CD.dist2(h.x, h.y, q.x, q.y); if (d < bd) { bd = d; t = h; } } return t; };
  const heroAt = q => { let t = null, bd = 27 * 27; for (const h of sim.heroes) if (!h.ghost && !h.fly) { const d = CD.dist2(h.x, h.y, q.x, q.y); if (d < bd) { bd = d; t = h; } } return t; };
  cab.addEventListener('pointerdown', e => {
    if (state !== 'play' || e.target.closest('button,pre')) return; e.preventDefault(); const q = at(e);
    const f = flyAt(q); if (f && sim.pinHero(f)) { sel = f; hudT = 0; return; }   // 날아가는 유닛을 누르면 그 자리에 고정
    if (sim.tapPick(q.x, q.y, sel)) return;
    const h = heroAt(q);
    if (h && h.dock) { if (aim.id === null) Object.assign(aim, { id: e.pointerId, h, x: q.x, y: q.y, p: 0, t: 0, ev: e }); return; }
    if (h && h.pin) { sim.unpin(h); sel = null; return; }
    if (sel && sel.dock && !sel.fly && q.y > CD.Sim.DZ) { sim.moveHero(sel, q.x, q.y); sel = null; hudT = 0; return; }   // 고른 유닛은 빈칸을 눌러도 옮겨진다
    const part = sim.board.at(q.x, q.y); if (part && mv.pid === null) return mvStart(part, e, 30);
    if (sim.items.length && sim.board.energy > 0 && ctl.id === null && q.y < CD.Sim.DZ) { ctl.id = e.pointerId; ctl.x = q.x; ctl.y = q.y; } sel = null; hudT = 0;
  });
  addEventListener('pointermove', e => { if (e.pointerId === place.pid) drag(e); else if (e.pointerId === mv.pid) mvMove(e); else if (e.pointerId === ctl.id) { const q = at(e); ctl.x = q.x; ctl.y = q.y; } else if (e.pointerId === aim.id) { const q = at(e), dx = aim.x - q.x, dy = aim.y - q.y, d = Math.hypot(dx, dy); aim.p = d < DEAD ? 0 : Math.min(1, d / PULL); aim.ang = Math.atan2(dy, dx); aim.ev = e; } });
  const up = e => { if (e.pointerId === place.pid) return drop(e); if (e.pointerId === mv.pid) return mvEnd(e); if (e.pointerId === ctl.id) ctl.id = null; if (e.pointerId !== aim.id) return; const h = aim.h, p = aim.p; aim.id = aim.h = null; aim.p = 0; hudT = 0; if (state !== 'play' || e.type === 'pointercancel') return; if (p > 0) { if (sim.flick(h, aim.ang, p)) sel = null; else rd.text(h.x, h.y - 24, h.stun > 0 ? '기절 중' : `재발사까지 ${Math.ceil(h.rest)}초`, '#fff3d6', 13, .7); } else sel = sel === h ? null : h; };
  for (const t of ['pointerup', 'pointercancel']) addEventListener(t, up);
  cab.addEventListener('contextmenu', e => e.preventDefault());
  function readInput(dt) {
    const arrows = keys.has('cl') || keys.has('cr') || keys.has('cu') || keys.has('cd'), cur = { on: arrows || ctl.id !== null };
    if (arrows) { const c = sim.board.cur, v = 330 * dt; cur.x = c.x + ((keys.has('cr') ? 1 : 0) - (keys.has('cl') ? 1 : 0)) * v; cur.y = c.y + ((keys.has('cd') ? 1 : 0) - (keys.has('cu') ? 1 : 0)) * v; } else if (cur.on) { cur.x = ctl.x; cur.y = ctl.y; }
    return { cur };
  }
  const summon = (id, x, y) => { if (!demo && state === 'play' && sim.summon(id, x, y)) hudT = 0; }, skill = () => { if (!demo && state === 'play' && sim.skill()) hudT = 0; };

  // ── 메인 루프 ──
  const DT = 1 / 60;
  function frame(now) {
    requestAnimationFrame(frame);
    let dt = Math.min(.1, (now - last) / 1000 || 0); const prev = last; last = now;
    if (paused) { rd.draw(sim, 0, { demo }); return; }
    if (rd.stop > 0) { rd.stop -= dt; } else {
      if (slow > 0) { slow -= dt; dt *= .35; } else if ((aim.p > 0 || place.id || mv.moved && mv.on) && !demo) dt *= .4;   // 조준하는 동안 느려진다
      acc += dt; let n = 0;
      while (acc >= DT && n++ < 6) { acc -= DT; sim.step(DT, demo ? CD.bot(sim, mem) : readInput(DT)); if (demo && (sim.over || sim.mode === 'choose' || sim.t > 100)) startDemo(); }
      if (n > 6) acc = 0;
    }
    if (aim.h && aim.p === 0 && !demo && state === 'play' && place.pid === null && (aim.t += (now - prev) / 1000) > LONG) { const { h, ev } = aim; aim.id = aim.h = null; if (sim.heroes.includes(h) && h.dock && !h.fly) lift(h, ev); }
    if (sel && !sim.heroes.includes(sel)) sel = null; if (aim.h && !sim.heroes.includes(aim.h)) { aim.id = aim.h = null; aim.p = 0; }
    rd.draw(sim, dt, { demo, sel: demo ? null : sel, aim: aim.h ? aim : null, place: !demo && place.id && place.moved && (!place.h || sim.heroes.includes(place.h)) ? place : null, mv: !demo && mv.on && mv.moved && !(mv.q && typeof mv.q.i !== 'number') ? mv : null });
    if ((hudT -= dt) <= 0) { hudT = .1; hud(); A.intensity = state !== 'play' ? 0 : sim.boss || sim.warn > 0 ? 2 : sim.mode === 'wave' ? 1 : 0; }
  }
  function startDemo() { const lvl = Log.level; Log.level = 'OFF'; sim = new CD.Sim({ seed: Math.random() * 4294967296, char: store.char, hooks: { fx: (t, x, y, d) => { const p = A.play; A.play = () => {}; rd.fx(t, x, y, d); A.play = p; } } }); Log.level = lvl; demo = true; mem = {}; $('cab').className = 'demo'; }

  // ── HUD(DOM) ── 내용이 바뀐 칸만 다시 그린다
  const memo = {}; const put = (id, key, fn) => { if (memo[id] === key) return; memo[id] = key; const el = $(id); el.replaceChildren(...[].concat(fn())); };
  const h = (tag, a, ...kids) => { const e = document.createElement(tag); for (const [k, v] of Object.entries(a || {})) { if (k === 'on') e.addEventListener('click', v); else if (k === 'cls') e.className = v; else if (k === 'css') e.style.cssText = v; else e.setAttribute(k, v); } for (const k of kids.flat()) if (k !== null && k !== undefined) e.append(k); return e; };
  const pic = (src) => { const c = S.mk(src.width, src.height); c.getContext('2d').drawImage(src, 0, 0); c.style.imageRendering = 'pixelated'; return c; };
  function hud() {
    if (demo) return;
    const p = sim.p, kb = $('bSkill'), full = sim.total >= p.s.cap, ch = Math.floor(sim.charge / CD.Sim.SKILL_NEED * 100), own = {}; for (const h of sim.heroes) if (!h.ghost) own[h.id] = (own[h.id] || 0) + 1; const down = {}; for (const f of sim.fallen) down[f.id] = Math.min(down[f.id] || 99, Math.ceil(f.t));
    if (!place.id) put('heroes', JSON.stringify([sim.pool, own, sim.cost, full, daily, down]), () => sim.pool.map(id => { const D = CD.HEROES[id], b = h('button', { on: e => { e.currentTarget.blur(); if (!e.detail) summon(id); }, 'aria-label': D.name + ' 소환' }, pic(S.marble(id)), h('span', {}, full ? '정원' : sim.cost + 'G')); b.addEventListener('pointerdown', e => grab(id, e)); if (down[id]) b.append(h('u', {}, `부활 ${down[id]}`)); b.style.setProperty('--c', CD.TRAITS[D.el].col); if (own[id]) b.append(h('i', {}, own[id])); return b; })); $('heroes').classList.toggle('off', !sim.canSummon());
    put('bPeg', sim.pegCost + '/' + sim.board.slots.length, () => [h('b', {}, '봉 설치'), h('span', {}, sim.board.slots.length >= CD.Board.MAX ? '가득' : sim.pegCost + 'G')]); $('bPeg').classList.toggle('off', sim.gold < sim.pegCost);
    put('bSkill', ch, () => [h('b', {}, CD.CHARS[sim.charId].skill), h('span', {}, ch >= 100 ? '준비 완료!' : ch + '%')]); kb.style.setProperty('--q', ch + '%'); kb.classList.toggle('ready', ch >= 100);
    $('hud').classList.toggle('sel', !!sel);
    if (sel) { const D = CD.HEROES[sel.id]; put('build', 'sel' + [sel.uid, sel.star, sel.dock, sel.pin, sel.lv, sim.gold >= CD.lvCost(sel.lv), Object.values(sel.m), Math.ceil(sel.hp / 5), sim.total], () => [h('div', { cls: 'info' }, h('b', {}, `${D.name} ${sel.star}성 Lv.${sel.lv}`), (() => { const b = btn(`레벨업 ${CD.lvCost(sel.lv)}G`, () => { sim.levelUp(sel); hudT = 0; }, 'mini go2'); b.disabled = sim.gold < CD.lvCost(sel.lv); return b; })(), sim.total > 1 ? btn(`판매 +${6 * Math.pow(2, sel.star - 1)}`, () => { if (sim.sell(sel)) { sel = null; hudT = 0; } }, 'mini') : null, h('span', {}, `체력 ${Math.ceil(sel.hp)}/${Math.round(sim.maxHpOf(sel))} · 공격 ×${(sim.lvMul(sel) * (1 + sel.m.dmg)).toFixed(2)}`), ate(sel))]); return; }
    put('build', JSON.stringify([sim.count, sim.relics, p.picks, p.energy > 0 && p.device, Math.ceil(p.energy)]), () => { const a = build(); return Object.keys(sim.count).length ? a : [...a, h('p', {}, '영웅을 소환하면 시너지가 켜집니다.')]; });
  }
  // 유닛이 먹은 전리품
  const ate = u => Object.entries(u.m).filter(([, v]) => v).map(([k, v]) => h('span', { title: CD.ITEM[k].name }, pic(S.icon(k)), CD.ITEM[k].big(v)));
  const trait = ([id, n]) => { const T = CD.TRAITS[id], on = n >= 2; return h('span', { css: on ? `background:${T.col};color:#fff` : '', title: `2명: ${T.t2} / 3명: ${T.t3}` }, T.name, h('i', {}, n >= 3 ? '3' : `${n}/${n >= 2 ? 3 : 2}`)); };
  const build = full => [...Object.entries(sim.count).sort((a, b) => b[1] - a[1]).map(trait), sim.p.energy > 0 ? h('span', { cls: 'd' }, `${CD.DEVICES[sim.p.device]} ${Math.ceil(sim.p.energy)}초`) : null, ...sim.relics.map(r => h('span', { cls: 'r', title: CD.RELIC[r].desc }, CD.RELIC[r].name)), ...Object.entries(sim.p.picks).filter(([k]) => CD.ITEM[k].type === 'stat').map(([k, n]) => h('span', { title: CD.ITEM[k].name + ' ' + n + '개' }, pic(S.icon(k)), CD.ITEM[k].s, n > 1 ? h('i', {}, n) : null))].filter(Boolean);
  // 일시정지 화면: 켜진 시너지와 이번 판 영웅 목록
  const detail = () => h('div', { cls: 'detail' }, h('div', { cls: 'chips' }, build()), ...sim.p.s.on.map(o => { const T = CD.TRAITS[o.slice(0, -1)], k = o.slice(-1); return h('p', {}, h('b', { css: 'color:' + (T.lit || '#ffd23f') }, `${T.name} ${k}`), ' ' + T['t' + k]); }), h('div', { cls: 'pool' }, sim.pool.map(id => h('div', {}, pic(S.marble(id)), h('b', {}, CD.HEROES[id].name), h('span', {}, CD.TRAITS[CD.HEROES[id].el].name + ' ' + CD.TRAITS[CD.HEROES[id].cl].name)))));

  // ── 봉 강화 화면 ── 게임을 멈추고 고른다
  const partPic = (type, l) => { const c = S.mk(120, 120), r = Object.create(CD.Renderer.prototype), x = c.getContext('2d'); r.c = x; r.t = .4; x.setTransform(2.6, 0, 0, 2.6, 0, 0); const q = CD.Board.part(0, 23, 23, type, l || 1); if (q.len) { q.len = 17; q.a = -.5; } if (q.w && type === 'spin') q.w = 40; r.part(q, 23, 23, 0); return c; };
  function partMenu(i, armed = false) {
    const q = sim.board.get(i), P = CD.PARTS[q.type], next = sim.partCost(q, q.type), edge = !!sim.board.edge[i], X = l => `경험치 +${P.xp * l}, ${P.desc(l)}`; state = 'part'; paused = true; release(); A.init(); if (!armed) A.play('ui');
    // 화면을 연 그 터치가 버튼까지 누르지 않게, 새로 누른 뒤에만 받는다. 산 뒤에도 화면을 유지해 이어서 올릴 수 있다
    const buy = (type, e) => { if (!armed && e.detail) return; if (sim.upgradePart(i, type)) partMenu(i, true); else A.play('fizzle'); }, close = () => { state = 'play'; paused = false; hide(); hudT = 0; };
    const up = h('button', { cls: 'up', on: e => buy(q.type, e) }, partPic(q.type, q.lv), h('b', {}, `${P.name} ${q.lv}단계 → ${q.lv + 1}단계`), h('em', {}, next + 'G'), h('span', {}, X(q.lv + 1))); up.disabled = !(sim.gold >= next);
    const list = Object.entries(CD.PARTS).filter(([k]) => k !== q.type && k !== 'peg' && k !== 'wall' && sim.fits(q, k));
    layer('mid part', h('h2', {}, i === 'N' ? '튕김판 강화' : edge ? '벽 효과' : '장치 강화'), h('p', {}, `가진 골드 ${Math.floor(sim.gold)}G` + (list.length ? ' · 종류를 바꾸면 1단계부터 시작합니다' : '')), btn('닫기', close, 'go'), up,
      list.length ? h('div', { cls: 'pick' }, list.map(([k, D]) => { const b = h('button', { on: e => buy(k, e) }, partPic(k), h('b', {}, D.name), h('em', {}, D.cost + 'G'), h('small', {}, `경험치 +${D.xp}, ${D.desc(1)}`)); b.disabled = sim.gold < D.cost; return b; })) : null); over.onpointerdown = () => { armed = true; };
  }
  // ── 화면(레이어) ──
  function layer(cls, ...kids) { over.className = 'layer on ' + (cls || ''); over.replaceChildren(...kids.filter(Boolean)); over.scrollTop = 0; const f = over.querySelector('[data-focus]'); if (f) f.focus({ preventScroll: true }); }
  const hide = () => { over.className = 'layer'; over.replaceChildren(); if (document.activeElement) document.activeElement.blur(); };
  const btn = (t, on, cls, extra) => h('button', { on: () => { A.init(); A.play('ui'); on(); }, ...(cls ? { cls } : {}), ...extra }, t);
  const K = (k, t) => h('span', {}, h('kbd', {}, k), ' ' + t);
  const today = () => { const d = new Date(); return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`; };

  function title() {
    state = 'title'; paused = false; A.playing = false; if (!demo) startDemo();
    const deck = h('button', { cls: 'deck', on: () => { A.init(); A.play('ui'); pickDeck(); } }, h('b', {}, '영웅 편성'), h('span', {}, store.deck.map(id => pic(S.marble(id))))), chars = h('div', { cls: 'chars' }, Object.entries(CD.CHARS).map(([id, c]) => {
      const own = store.unlocked.includes(id), b = btn('', () => { if (own) store.char = id; else if (store.coins >= c.cost) { store.coins -= c.cost; store.unlocked.push(id); store.char = id; } else return; persist(); title(); }, '', { 'aria-pressed': String(store.char === id) });
      if (!own && store.coins < c.cost) b.disabled = true; b.append(pic(S.hero(id, 1, 0)), h('b', {}, c.name), h('span', {}, own ? c.desc : `구슬 ${c.cost}개로 해금`)); return b;
    }));
    const r = store.run, dl = store.daily && store.daily.date === today() ? ` (최고 ${store.daily.score.toLocaleString('ko-KR')})` : '';
    layer('title', h('div', {}, h('h1', {}, '파칭코', h('br'), '디펜스'),
      h('p', {}, '유닛을 발사해 봉에 튕기며 키우고, 디펜스 구역에서 대군을 막으세요.'), chars, deck,
      h('div', { cls: 'row2' }, r ? btn(`이어하기 · 스테이지 ${r.stage}`, () => begin({ save: r }), 'go', { 'data-focus': 1 }) : null, btn(r ? '새 게임' : '게임 시작', () => begin({}), r ? '' : 'go', r ? {} : { 'data-focus': 1 }), btn('오늘의 도전' + dl, () => begin({ seed: CD.hashSeed(today()), daily: true })), btn(`강화 상점 · 구슬 ${Math.floor(store.coins)}`, shop), btn('도움말', () => help(title))),
      h('div', { cls: 'keys' }, K('유닛 당겼다 놓기', '발사'), K('길게 눌러 끌기', '이동'), K('봉 누르기', '강화'), h('span', {}, store.best ? `최고 점수 ${store.best.toLocaleString('ko-KR')}` : '디펜스 공격은 자동'))));
  }
  // 12명 중 6명을 골라 편성한다. 이 6명만 전투에서 소환할 수 있다.
  function pickDeck(sel) {
    state = 'shop'; const d = sel || store.deck.slice(), T = CD.TRAITS, cnt = {}; for (const id of d) for (const t of [CD.HEROES[id].el, CD.HEROES[id].cl]) cnt[t] = (cnt[t] || 0) + 1;
    const top = over.scrollTop, ok = btn('편성 저장', () => { store.deck = d; persist(); title(); }, 'go'); ok.disabled = d.length !== CD.DECK;
    layer('mid', h('h2', {}, `영웅 편성 ${d.length}/${CD.DECK}`), h('p', {}, '첫 번째 영웅과 함께 시작합니다. 같은 원소나 직업을 모으면 시너지가 켜집니다.'),
      h('div', { cls: 'pick' }, Object.entries(CD.HEROES).map(([id, D]) => { const i = d.indexOf(id), b = btn('', () => pickDeck(i >= 0 ? d.filter(x => x !== id) : d.length < CD.DECK ? [...d, id] : d), '', { 'aria-pressed': String(i >= 0) }); b.append(pic(S.marble(id)), h('b', {}, D.name), h('em', {}, `${T[D.el].name} ${T[D.cl].name}`), h('small', {}, D.desc)); if (i >= 0) b.append(h('i', {}, i + 1)); return b; })),
      h('div', { cls: 'chips' }, Object.entries(cnt).filter(([, n]) => n > 1).map(([t, n]) => h('span', { css: `background:${T[t].col};color:#fff` }, `${T[t].name} ${Math.min(3, n)}: ${n > 2 ? T[t].t3 : T[t].t2}`))), h('div', { cls: 'row2' }, ok, btn('취소', title))); over.scrollTop = top;
  }
  function begin(o) {
    A.init(); A.playing = true; A.intensity = 1; sel = null; daily = !!o.daily; seenWin = !!(o.save && o.save.stage > 5); demo = false; $('cab').className = ''; rd.parts.length = 0; rd.banner = null; acc = 0; release();
    if (!o.save) store.runs++;
    if (o.save && o.save.daily) daily = true;
    const seed = o.save ? o.save.seed : o.seed !== undefined ? o.seed : (Math.random() * 4294967296) >>> 0;
    sim = new CD.Sim({ seed, char: o.save ? o.save.char : store.char, deck: daily ? undefined : store.deck, meta: daily ? {} : store.meta, save: o.save, hooks: { fx: (t, x, y, d) => { rd.fx(t, x, y, d); if (t === 'kill' && d.e.boss === 'boss') slow = .9; }, checkpoint: s => { s.daily = daily; store.run = s; persist(); }, over: () => setTimeout(() => finish(false), 1100), clear: () => setTimeout(cleared, 500) } });
    CD.sim = sim; state = 'play'; paused = false; hide(); hudT = 0; for (const k in memo) delete memo[k];
  }
  function cleared() { release(); state = 'choose'; A.play('clear'); if (sim.stage >= 5 && !seenWin) { seenWin = true; return victory(); } relic(); }
  function victory() {
    layer('mid', h('h2', {}, '마왕의 오락실을 무너뜨렸습니다'), stats(), h('p', {}, '여기서 끝내고 구슬을 챙기거나, 점점 강해지는 무한 모드에 도전하세요.'), h('div', { cls: 'row2' }, btn('무한 모드 계속', relic, 'go', { 'data-focus': 1 }), btn('여기서 마무리', () => finish(true))));
  }
  function relic() {
    if (!sim.relicPick.length) return route();
    layer('mid', h('h2', {}, '유물을 하나 고르세요'), h('div', { cls: 'cards' }, sim.relicPick.map((id, i) => { const b = btn('', () => { sim.takeRelic(id); route(); }, 'card', i ? {} : { 'data-focus': 1 }); b.append(h('kbd', {}, i + 1), h('b', {}, CD.RELIC[id].name), h('small', {}, CD.RELIC[id].desc)); return b; })), null);
  }
  function route() {
    const nx = CD.STAGES[sim.stage % CD.STAGES.length];
    layer('mid', h('h2', {}, `다음: ${nx.name}`), h('p', {}, '가는 길에 따라 위험과 보상이 달라집니다.'), h('div', { cls: 'cards' }, sim.routePick.map((id, i) => { const R = CD.ROUTES[id], b = btn('', () => { hide(); state = 'play'; release(); sim.takeRoute(id); }, 'card', i ? {} : { 'data-focus': 1 }); b.append(h('kbd', {}, i + 1), h('b', {}, R.name), h('small', {}, R.desc)); return b; })));
  }
  const stats = () => { const m = Math.floor(sim.t / 60), s = Math.floor(sim.t % 60); return h('div', { cls: 'sum' }, [[Math.floor(sim.score).toLocaleString('ko-KR'), '점수'], [sim.stage + '-' + Math.min(7, sim.stepI + 1), '도달'], [sim.kills, '처치'], [sim.walls, '벽 충돌'], [sim.bestCombo, '연속 처치'], [sim.merges, '합체'], [sim.downs, '쓰러짐'], [`${m}:${String(s).padStart(2, '0')}`, '시간'], ['+' + Math.floor(sim.coins), '구슬']].map(([b, t]) => h('div', {}, h('b', {}, b), h('span', {}, t)))); };
  function finish(win) {
    if (state === 'over') return; state = 'over'; A.playing = false; release(); const sc = Math.floor(sim.score), rec = sc > store.best;
    store.coins += Math.floor(sim.coins); store.best = Math.max(store.best, sc); store.bestStage = Math.max(store.bestStage, sim.stage); store.run = null;
    if (daily) store.daily = { date: today(), score: Math.max(sc, store.daily && store.daily.date === today() ? store.daily.score : 0) }; persist();
    const seed = sim.seed, d = daily;
    layer('mid', h('h2', {}, win ? '클리어!' : '게임 오버'), h('p', {}, (win ? '마왕을 쓰러뜨리고 돌아왔습니다.' : `${sim.killer}의 공격에 쓰러졌습니다.`) + (rec ? ' 최고 점수를 갱신했습니다!' : '')), stats(),
      h('div', { cls: 'row2' }, btn('다시 도전', () => begin(d ? { seed, daily: true } : {}), 'go', { 'data-focus': 1 }), btn(`강화 상점 · 구슬 ${store.coins}`, shop), d ? null : btn('같은 시드로', () => begin({ seed })), btn('타이틀로', title)), h('p', { css: 'font-size:14px' }, `시드 ${seed}`));
  }
  function shop() {
    state = 'shop'; layer('mid', h('h2', {}, `강화 상점 · 구슬 ${Math.floor(store.coins)}`), h('p', {}, '모든 판에 영구 적용됩니다. 오늘의 도전에는 적용되지 않습니다.'), h('div', { cls: 'shop' }, CD.META.map(m => { const l = store.meta[m.id] | 0, cost = m.cost[l], b = btn('', () => { if (l >= m.max || store.coins < cost) return; store.coins -= cost; store.meta[m.id] = l + 1; Log.info('SHOP', { id: m.id, level: `${l}→${l + 1}`, cost, coins_left: store.coins }); persist(); shop(); }); if (l >= m.max || store.coins < cost) b.disabled = true; b.append(h('b', {}, m.name), h('em', {}, l >= m.max ? '완료' : cost), h('span', {}, `${m.desc} (${l}/${m.max})`)); return b; })), btn('타이틀로', title, 'go'));
  }
  function help(back) {
    const D = (a, b) => [h('dt', {}, a), h('dd', {}, b)], cat = (id, t) => h('div', {}, pic(S.capsule(id)), h('b', { css: 'color:' + CD.CATS[CD.ITEM[id].cat].lit }, CD.CATS[CD.ITEM[id].cat].name), h('span', {}, t));
    layer('mid', h('h2', {}, '노는 법'),
      h('div', { cls: 'cats pads' }, Object.entries(CD.PARTS).map(([k, P]) => h('div', {}, partPic(k), h('b', {}, P.name), h('span', {}, P.desc(1))))),
      h('dl', {}, D('배치', '아래 영웅 버튼을 끌어 원하는 칸에 놓습니다. 한 칸에 유닛 하나만 들어갑니다. 유닛을 길게 누른 뒤 끌면 자리를 옮기고, 같은 유닛 위에 놓으면 합체합니다'), D('발사', '유닛을 그 자리에서 당겼다 놓으면 날아갑니다. 떨어지면 자기 칸으로 돌아오고, 발사 8초 뒤에 다시 쏠 수 있습니다'), D('레벨', '봉과 장치에 튕길 때마다 경험치를 얻습니다. 공격력, 충돌 피해, 체력이 레벨에 비례해 오릅니다(레벨마다 +8%). 유닛을 누르면 골드로도 올릴 수 있습니다. 상한은 없습니다'), D('장치', '봉을 누르면 위 장치로 바꾸거나 단계를 올립니다(상한 없음). 끌면 위치를 옮기고, 봉 설치 버튼으로 더 놓습니다. 판이 끝날 때까지 유지됩니다'), D('벽과 튕김판', '양옆과 위쪽 벽을 누르면 부딪힐 때 발동하는 효과를 답니다. 구역 위 튕김판은 떨어지는 유닛을 다시 튕겨 올립니다'), D('무적', '날아가는 동안에는 피해를 입지 않습니다'), D('공격', '모든 유닛은 원거리 공격을 하며, 맨 위에서 나온 적까지 자동으로 공격합니다'), D('고정', '날아가는 유닛을 누르면 그 자리에 고정되고, 다시 누르면 떨어집니다'), D('적', '디펜스 구역에 들어오지 못하고 그 앞에서 공격합니다. 유닛이 모두 쓰러지면 방어선이 뚫려 목숨을 잃습니다. 쓰러진 유닛은 14초 이상 지나면 부활합니다'), D('구분', '흰 테두리는 아군, 붉은 테두리는 적, 네모는 강화 장치, 고리가 있는 것은 전리품입니다'), D('벽', '세게 밀린 적이 벽이나 범퍼에 부딪히면 추가 피해를 입습니다'), D('기세', '튕길수록 쌓여 모든 공격이 강해지고, 쉬면 식습니다'), D('합체', '같은 영웅, 같은 별끼리 부딪히면 별이 오릅니다'), D('반응', '알까기 구역에서 원소가 다른 영웅끼리 부딪히면 원소 반응이 터집니다'), D('핀볼', '등급과 분신 구간은 전리품 등급을 올리거나 알을 나눕니다'), D('777', '표적 7을 모두 맞히면 쇠구슬 멀티볼'), D('전리품', '장치에만 튕깁니다. 날아가는 유닛이 부딪히면 등급이 하나 오른 채로 먹고, 누르면 고른 유닛(없으면 가까운 유닛)이 먹습니다. 효과는 먹은 유닛에게만 적용되고, 7초 동안 그대로 두면 사라집니다'), D('키보드', '숫자 1~6 소환, Q 필살기, P 일시정지, M 소리, L 로그')),
      h('div', { cls: 'cats' }, cat('ticket', '네모'), cat('dmg', '동그라미'), cat('impact', '오각형'), cat('heal', '육각형'), cat('magnet', '마름모')), h('div', { cls: 'detail' }, Object.entries(CD.REACT).map(([k, R]) => h('p', {}, h('b', { css: 'color:' + R.col }, R.name), ' ' + k.split('+').map(x => CD.TRAITS[x].name).join(' + ')))), btn('돌아가기', back, 'go', { 'data-focus': 1 }));
  }
  function pause(on) {
    if (on) { if (sim.over || sim.mode === 'choose') return; state = 'pause'; paused = true; A.playing = false; release(); layer('mid', h('h2', {}, '일시정지'), h('div', { cls: 'row2' }, btn(A.muted ? '소리 켜기' : '소리 끄기', () => { toggleMute(); pause(true); }), btn('계속하기', () => pause(false), 'go', { 'data-focus': 1 }), btn('도움말', () => help(() => pause(true))), btn('타이틀로', title)), detail(), h('p', {}, `타이틀로 나가도 스테이지 ${sim.stage} 처음부터 이어할 수 있습니다.`)); }
    else { state = 'play'; paused = false; A.playing = true; hide(); }
  }
  function toggleMute() { A.init(); A.mute(!A.muted); store.muted = A.muted; persist(); label(); }
  const label = () => { $('bMute').textContent = A.muted ? '소리 끔' : '소리 켬'; };
  function full() { try { const p = document.fullscreenElement ? document.exitFullscreen() : $('cab').requestFullscreen(); if (p && p.catch) p.catch(e => Log.warn('UI', { event: 'fullscreen', error: e.message })); } catch (e) { Log.warn('UI', { event: 'fullscreen', error: e.message }); } }
  $('bPeg').addEventListener('pointerdown', grabPeg); $('bPeg').onclick = e => { e.currentTarget.blur(); if (!e.detail && !demo && state === 'play') { sim.addPart(); hudT = 0; } };
  $('bSkill').onclick = e => { e.currentTarget.blur(); skill(); };
  $('bPause').onclick = e => { e.currentTarget.blur(); if (state === 'play') pause(true); else if (state === 'pause') pause(false); }; $('bMute').onclick = e => { e.currentTarget.blur(); toggleMute(); }; $('bFull').onclick = e => { e.currentTarget.blur(); full(); };
  new ResizeObserver(() => rd.resize()).observe(cv);
  Log.info('BOOT', { version: CD.VERSION, log_level: lv, saved_run: !!store.run, coins: store.coins });
  label(); startDemo(); title(); requestAnimationFrame(t => { last = t; frame(t); });
})(globalThis.CD = globalThis.CD || {});
