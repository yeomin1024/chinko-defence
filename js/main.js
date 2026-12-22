// VERSION: v1.0.0 — 2026-12-22 — 최초 구현
// 입력, 고정 시간 루프, DOM UI, 저장(localStorage). 게임 규칙은 sim.js에만 둔다.
(function (CD) {
  'use strict';
  const $ = id => document.getElementById(id), S = CD.Sprites, A = CD.Audio, Log = CD.Log, KEY = 'chinko-defence.v1';
  const DEF = { coins: 0, meta: {}, unlocked: ['hana'], char: 'hana', best: 0, bestStage: 0, runs: 0, muted: false, run: null, daily: null };
  let store = { ...DEF, meta: {} };
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) || 'null');
    if (raw && typeof raw === 'object') {
      store = { ...DEF, ...raw, meta: { ...raw.meta } };
      if (!Number.isFinite(store.coins)) store.coins = 0;
      if (!Array.isArray(store.unlocked)) store.unlocked = ['hana'];
      if (!CD.CHARS[store.char]) store.char = 'hana';
      if (store.run && !CD.Sim.validSave(store.run)) { Log.warn('SAVE', { reason: '저장된_판이_손상됨', next: '이어하기_비활성화' }); store.run = null; }
    }
  } catch (e) { Log.warn('SAVE', { stage: 'load', error: e.message, next: '기본값으로_시작' }); }
  const persist = () => { try { localStorage.setItem(KEY, JSON.stringify(store)); } catch (e) { Log.warn('SAVE', { stage: 'write', error: e.message, next: '이번_접속에서만_유지' }); } };
  const lv = location.hash === '#debug' ? 'DEBUG' : 'INFO'; Log.level = lv;
  Log.sink = (line, l) => { (l === 'WARN' ? console.warn : console.log)(line); if (!$('log').hidden) showLog(); };
  const showLog = () => { const el = $('log'); el.textContent = Log.buffer.slice(-60).join('\n'); el.scrollTop = el.scrollHeight; };

  const cv = $('game'), rd = new CD.Renderer(cv), over = $('over'); let sim, demo = true, paused = false, state = 'title', mem = {}, daily = false, seenWin = false, slow = 0;
  A.muted = !!store.muted;
  const keys = new Set(); let jumpQ = false, mouse = { x: 114, y: 150, down: false }, acc = 0, last = 0, hudT = 0;

  // ── 입력: e.code를 써서 한글 입력 상태에서도 WASD가 동작한다 ──
  const MAP = { KeyA: 'left', KeyD: 'right', KeyW: 'up', KeyS: 'down', Space: 'jump', ArrowLeft: 'cl', ArrowRight: 'cr', ArrowUp: 'cu', ArrowDown: 'cd' };
  addEventListener('keydown', e => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.code === 'KeyL') { $('log').hidden = !$('log').hidden; showLog(); return; }
    if (e.code === 'KeyM') return toggleMute();
    if (e.code === 'KeyF' && !e.repeat) return full();
    if (state === 'play' || state === 'pause') { if ((e.code === 'KeyP' || e.code === 'Escape') && !e.repeat) { e.preventDefault(); return pause(state === 'play'); } }
    if (state === 'play') { const k = MAP[e.code]; if (k) { e.preventDefault(); if (k === 'jump' && !e.repeat) jumpQ = true; keys.add(k); } return; }
    // 점프 연타가 보상 카드나 재도전 버튼을 눌러버리지 않게 막는다
    if (e.code === 'Space' && (state === 'choose' || state === 'over')) { e.preventDefault(); return; }
    const n = { Digit1: 0, Digit2: 1, Digit3: 2, Numpad1: 0, Numpad2: 1, Numpad3: 2 }[e.code]; if (n !== undefined && !e.repeat) { const b = over.querySelectorAll('.card')[n]; if (b) b.click(); }
  });
  addEventListener('keyup', e => { if (e.code === 'Space' && (state === 'choose' || state === 'over')) e.preventDefault(); const k = MAP[e.code]; if (k) keys.delete(k); });
  const release = () => { keys.clear(); mouse.down = false; jumpQ = false; };
  addEventListener('blur', () => { release(); if (state === 'play') pause(true); });
  document.addEventListener('visibilitychange', () => { if (document.hidden && state === 'play') pause(true); });
  const pos = e => { const r = cv.getBoundingClientRect(); mouse.x = (e.clientX - r.left) / r.width * CD.W; mouse.y = (e.clientY - r.top) / r.height * CD.H; };
  cv.addEventListener('pointermove', pos);
  cv.addEventListener('pointerdown', e => { pos(e); mouse.down = true; try { cv.setPointerCapture(e.pointerId); } catch (_) { /* 합성 이벤트 */ } e.preventDefault(); });
  for (const t of ['pointerup', 'pointercancel']) cv.addEventListener(t, () => { mouse.down = false; });
  cv.addEventListener('contextmenu', e => e.preventDefault());
  if (matchMedia('(pointer: coarse)').matches) $('touch').hidden = false;
  for (const b of document.querySelectorAll('#touch button')) {
    b.addEventListener('pointerdown', e => { e.preventDefault(); if (b.dataset.k === 'jump') jumpQ = true; keys.add(b.dataset.k); });
    for (const t of ['pointerup', 'pointercancel', 'pointerleave']) b.addEventListener(t, () => keys.delete(b.dataset.k));
  }
  function readInput(dt) {
    const arrows = keys.has('cl') || keys.has('cr') || keys.has('cu') || keys.has('cd');
    if (arrows) { const c = sim.board.cur, v = 190 * dt; mouse.x = CD.clamp(c.x + ((keys.has('cr') ? 1 : 0) - (keys.has('cl') ? 1 : 0)) * v, 20, 208); mouse.y = CD.clamp(c.y + ((keys.has('cd') ? 1 : 0) - (keys.has('cu') ? 1 : 0)) * v, 50, 192); }
    const inside = mouse.x < 226 && mouse.y < 214, cur = { on: arrows || (mouse.down && inside) }; if (arrows || inside) { cur.x = mouse.x; cur.y = mouse.y; }
    const i = { left: keys.has('left'), right: keys.has('right'), up: keys.has('up'), down: keys.has('down'), jump: jumpQ, jumpHeld: keys.has('jump'), cur }; jumpQ = false; return i;
  }

  // ── 메인 루프 ──
  const DT = 1 / 60;
  function frame(now) {
    requestAnimationFrame(frame);
    let dt = Math.min(.1, (now - last) / 1000 || 0); last = now;
    if (paused) { rd.draw(sim, 0, { demo }); return; }
    if (rd.stop > 0) { rd.stop -= dt; } else {
      if (slow > 0) { slow -= dt; dt *= .35; }
      acc += dt; let n = 0;
      while (acc >= DT && n++ < 6) { acc -= DT; sim.step(DT, demo ? CD.bot(sim, mem) : readInput(DT)); if (demo && (sim.over || sim.mode === 'choose' || sim.t > 75)) startDemo(); }
      if (n > 6) acc = 0;
    }
    rd.draw(sim, dt, { demo });
    if ((hudT -= dt) <= 0) { hudT = .1; hud(); A.intensity = state !== 'play' ? 0 : sim.boss || sim.warn > 0 ? 2 : sim.mode === 'wave' ? 1 : 0; }
  }
  function startDemo() { const lvl = Log.level; Log.level = 'OFF'; sim = new CD.Sim({ seed: Math.random() * 4294967296, char: store.char, hooks: { fx: (t, x, y, d) => { const p = A.play; A.play = () => {}; rd.fx(t, x, y, d); A.play = p; } } }); Log.level = lvl; demo = true; mem = {}; $('cab').className = 'demo'; }

  // ── HUD(DOM) ── 내용이 바뀐 칸만 다시 그린다
  const memo = {}; const put = (id, key, fn) => { if (memo[id] === key) return; memo[id] = key; const el = $(id); el.replaceChildren(...[].concat(fn())); };
  const h = (tag, a, ...kids) => { const e = document.createElement(tag); for (const [k, v] of Object.entries(a || {})) { if (k === 'on') e.addEventListener('click', v); else if (k === 'cls') e.className = v; else if (k === 'css') e.style.cssText = v; else e.setAttribute(k, v); } for (const k of kids.flat()) if (k !== null && k !== undefined) e.append(k); return e; };
  const pic = (src) => { const c = S.mk(src.width, src.height); c.getContext('2d').drawImage(src, 0, 0); c.style.imageRendering = 'pixelated'; return c; };
  function hud() {
    if (demo) return;
    const p = sim.p, e = Math.ceil(p.energy);
    put('arms', [p.weapon, p.lv, e, p.device].join(), () => [h('div', { cls: 'row' }, h('b', {}, CD.WEAPONS[p.weapon].name), h('b', {}, 'Lv.' + p.lv)), h('div', { cls: 'row', css: 'margin-top:8px;font-size:13px' }, h('span', {}, '파칭코 ' + CD.DEVICES[p.device]), h('strong', {}, e + '초')), h('div', { cls: 'bar' }, h('i', { css: `width:${e / CD.Board.DEVICE_MAX * 100}%` })), h('p', {}, e ? '화살표 또는 마우스 누르기' : '장치를 주우면 조작 가능')]);
    // 지금 고를 수 있는 묶음: 바닥에 떨어진 것 → 보드 안 → 날아오는 중 순서
    const src = [...sim.drops.map(d => [d.item, '바닥']), ...sim.board.caps.map(c => [c.item, '낙하 중'])], g = src.length ? src[0][0].g : null, list = src.filter(x => x[0].g === g), wait = new Set([...sim.waiting, ...sim.flying].map(w => w.g)).size;
    put('picks', list.map(([i, w]) => i.id + i.grade + w).join() + wait + p.weapon, () => { const out = list.map(([i, w]) => { const D = CD.ITEM[i.id], G = CD.GRADES[i.grade]; return h('div', { cls: 'pick' }, pic(S.capsule(i.id, i.grade)), h('div', {}, h('b', {}, D.name), ' ', h('em', { css: 'background:' + G.col }, G.name)), h('div', {}, D.desc(D.v[i.grade], p))); }); while (out.length < 3) out.push(h('div', { cls: 'pick off' }, !out.length ? (wait ? '전리품 도착 중' : '몬스터를 처치하면 전리품이 나옵니다') : wait && out.length === 2 ? `대기 묶음 ${wait}개` : '')); return out; });
    put('build', JSON.stringify(p.picks) + sim.relics + p.s.syn.map(s => s.id), () => { const a = [...p.s.syn.map(s => h('span', { cls: 's', title: s.need }, s.name)), ...sim.relics.map(r => h('span', { cls: 'r', title: CD.RELIC[r].desc }, CD.RELIC[r].name)), ...Object.entries(p.picks).filter(([k]) => CD.ITEM[k].type === 'stat').map(([k, n]) => h('span', { title: CD.ITEM[k].name + ' ' + n + '개' }, pic(S.icon(k)), n > 1 ? h('i', {}, n) : null))]; return a.length ? a : h('p', {}, '획득한 강화가 여기에 쌓입니다.'); });
  }

  // ── 화면(레이어) ──
  function layer(cls, ...kids) { over.className = 'layer on ' + (cls || ''); over.replaceChildren(...kids); over.scrollTop = 0; const f = over.querySelector('[data-focus]'); if (f) f.focus({ preventScroll: true }); }
  const hide = () => { over.className = 'layer'; over.replaceChildren(); if (document.activeElement) document.activeElement.blur(); };
  const btn = (t, on, cls, extra) => h('button', { on: () => { A.init(); A.play('ui'); on(); }, ...(cls ? { cls } : {}), ...extra }, t);
  const K = (k, t) => h('span', {}, h('kbd', {}, k), ' ' + t);
  const today = () => { const d = new Date(); return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`; };

  function title() {
    state = 'title'; paused = false; A.playing = false; if (!demo) startDemo();
    const chars = h('div', { cls: 'chars' }, Object.entries(CD.CHARS).map(([id, c]) => {
      const own = store.unlocked.includes(id), b = btn('', () => { if (own) store.char = id; else if (store.coins >= c.cost) { store.coins -= c.cost; store.unlocked.push(id); store.char = id; } else return; persist(); title(); }, '', { 'aria-pressed': String(store.char === id) });
      if (!own && store.coins < c.cost) b.disabled = true; b.append(pic(S.hero(id, 'idle', 0)), h('b', {}, c.name), h('span', {}, own ? c.desc : `구슬 ${c.cost}개로 해금`)); return b;
    }));
    const r = store.run, dl = store.daily && store.daily.date === today() ? ` (최고 ${store.daily.score.toLocaleString('ko-KR')})` : '';
    layer('title', h('div', {}, h('h1', {}, '파칭코', h('br'), '디펜스'),
      h('p', {}, '몰려오는 몬스터를 쏘고, 파칭코를 타고 내려온 전리품 셋 중 하나를 골라 먹으세요.'), chars,
      h('div', { cls: 'row2', css: 'justify-content:flex-start' }, r ? btn(`이어하기 · 스테이지 ${r.stage}`, () => begin({ save: r }), 'go', { 'data-focus': 1 }) : null, btn(r ? '새 게임' : '게임 시작', () => begin({}), r ? '' : 'go', r ? {} : { 'data-focus': 1 }), btn('오늘의 도전' + dl, () => begin({ seed: CD.hashSeed(today()), daily: true })), btn(`강화 상점 · 구슬 ${Math.floor(store.coins)}`, shop), btn('도움말', () => help(title))),
      h('div', { cls: 'keys' }, K('WASD', '이동, 위 조준, 숙이기'), K('Space', '점프'), K('화살표/마우스', '파칭코 조작'), h('span', {}, store.best ? `최고 점수 ${store.best.toLocaleString('ko-KR')}` : '공격은 자동'))));
  }
  function begin(o) {
    A.init(); A.playing = true; A.intensity = 1; daily = !!o.daily; seenWin = !!(o.save && o.save.stage > 5); demo = false; $('cab').className = ''; rd.parts.length = 0; rd.banner = null; acc = 0; release(); mouse.x = 114; mouse.y = 150;
    if (!o.save) store.runs++;
    if (o.save && o.save.daily) daily = true;
    const seed = o.save ? o.save.seed : o.seed !== undefined ? o.seed : (Math.random() * 4294967296) >>> 0;
    sim = new CD.Sim({ seed, char: o.save ? o.save.char : store.char, meta: daily ? {} : store.meta, save: o.save, hooks: { fx: (t, x, y, d) => { rd.fx(t, x, y, d); if (t === 'kill' && d.e.boss === 'boss') slow = .9; }, checkpoint: s => { s.daily = daily; store.run = s; persist(); }, over: () => setTimeout(() => finish(false), 1100), clear: () => setTimeout(cleared, 500) } });
    CD.sim = sim; state = 'play'; paused = false; hide(); hudT = 0; for (const k in memo) delete memo[k];
  }
  function cleared() { release(); state = 'choose'; A.play('clear'); if (sim.stage >= 5 && !seenWin) { seenWin = true; return victory(); } relic(); }
  function victory() {
    layer('mid', h('h2', {}, '마왕의 오락실을 무너뜨렸습니다'), stats(), h('p', {}, '여기서 끝내고 구슬을 챙기거나, 점점 강해지는 무한 모드에 도전하세요.'), h('div', { cls: 'row2' }, btn('무한 모드 계속', relic, 'go', { 'data-focus': 1 }), btn('여기서 마무리', () => finish(true))));
  }
  function relic() {
    if (!sim.relicPick.length) return route();
    layer('mid', h('h2', {}, '유물을 하나 고르세요'), h('div', { cls: 'cards' }, sim.relicPick.map((id, i) => { const b = btn('', () => { sim.takeRelic(id); route(); }, 'card', i ? {} : { 'data-focus': 1 }); b.append(h('kbd', {}, i + 1), h('b', {}, CD.RELIC[id].name), h('small', {}, CD.RELIC[id].desc)); return b; })), h('p', {}, '숫자 키 1~3으로도 고를 수 있습니다.'));
  }
  function route() {
    const nx = CD.STAGES[sim.stage % CD.STAGES.length];
    layer('mid', h('h2', {}, `다음: ${nx.name}`), h('p', {}, '가는 길에 따라 위험과 보상이 달라집니다.'), h('div', { cls: 'cards' }, sim.routePick.map((id, i) => { const R = CD.ROUTES[id], b = btn('', () => { hide(); state = 'play'; release(); sim.takeRoute(id); }, 'card', i ? {} : { 'data-focus': 1 }); b.append(h('kbd', {}, i + 1), h('b', {}, R.name), h('small', {}, R.desc)); return b; })));
  }
  const stats = () => { const m = Math.floor(sim.t / 60), s = Math.floor(sim.t % 60); return h('div', { cls: 'sum' }, [[Math.floor(sim.score).toLocaleString('ko-KR'), '점수'], [sim.stage + '-' + Math.min(7, sim.stepI + 1), '도달'], [sim.kills, '처치'], [sim.bestCombo, '최고 연속'], [`${m}:${String(s).padStart(2, '0')}`, '시간'], ['+' + Math.floor(sim.coins), '구슬']].map(([b, t]) => h('div', {}, h('b', {}, b), h('span', {}, t)))); };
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
    const D = (a, b) => [h('dt', {}, h('kbd', {}, a)), h('dd', {}, b)];
    layer('mid', h('h2', {}, '노는 법'), h('dl', {}, D('A / D', '좌우 이동'), D('W', '위 대각선 조준. 날아다니는 적을 노릴 때'), D('S', '숙여서 높은 공격 피하기. 공중에서는 아래 조준과 빠른 낙하, 발판 위에서는 Space와 함께 내려오기'), D('Space', '점프. 길게 누르면 높이'), D('화살표 / 마우스', '파칭코 장치 조작. 남은 시간은 보드에 전리품이 있을 때만 줄어듭니다'), D('P / M / F', '일시정지 / 소리 / 전체 화면'), D('L', '동작 로그 보기')),
      h('p', {}, '초록 구간은 등급 +1, 금색은 +2, 분홍은 다른 아이템으로 변신하며 +1입니다. 보드 위쪽 막대가 다 닳으면 구간 위치가 바뀝니다. 구간을 7번 지나면 피버가 터집니다.'), btn('돌아가기', back, 'go', { 'data-focus': 1 }));
  }
  function pause(on) {
    if (on) { if (sim.over || sim.mode === 'choose') return; state = 'pause'; paused = true; A.playing = false; release(); layer('mid', h('h2', {}, '일시정지'), h('div', { cls: 'row2' }, btn('계속하기', () => pause(false), 'go', { 'data-focus': 1 }), btn('도움말', () => help(() => pause(true))), btn('타이틀로', title)), h('p', {}, `타이틀로 나가도 스테이지 ${sim.stage} 처음부터 이어할 수 있습니다.`)); }
    else { state = 'play'; paused = false; A.playing = true; hide(); }
  }
  function toggleMute() { A.init(); A.mute(!A.muted); store.muted = A.muted; persist(); label(); }
  const label = () => { $('bMute').textContent = A.muted ? '소리 끔' : '소리 켬'; };
  function full() { try { const p = document.fullscreenElement ? document.exitFullscreen() : $('cab').requestFullscreen(); if (p && p.catch) p.catch(e => Log.warn('UI', { event: 'fullscreen', error: e.message })); } catch (e) { Log.warn('UI', { event: 'fullscreen', error: e.message }); } }
  $('bPause').onclick = e => { e.currentTarget.blur(); if (state === 'play') pause(true); else if (state === 'pause') pause(false); }; $('bMute').onclick = e => { e.currentTarget.blur(); toggleMute(); }; $('bFull').onclick = e => { e.currentTarget.blur(); full(); };
  new ResizeObserver(() => rd.resize()).observe(cv);
  Log.info('BOOT', { version: CD.VERSION, log_level: lv, saved_run: !!store.run, coins: store.coins });
  label(); startDemo(); title(); requestAnimationFrame(t => { last = t; frame(t); });
})(globalThis.CD = globalThis.CD || {});
