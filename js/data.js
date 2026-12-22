// VERSION: v2.0.0 — 2026-12-22 — 세로 모바일 화면, 드래그 이동, 3택 1 카드
// 밸런스 데이터. 수치를 바꾸면 CHANGELOG에 기록하고 `node tests/balance.js`로 전후를 비교할 것.
(function (CD) {
  'use strict';

  CD.GRADES = [null,
    { name: '일반', col: '#e9e2cf' }, { name: '희귀', col: '#4fc3f7' },
    { name: '영웅', col: '#ff7ac8' }, { name: '전설', col: '#ffd23f' }];
  const G = (a, b, c, d) => [0, a, b, c, d];

  // ── 무기 ── rate=초당 발사, life=탄 수명(초), expl=폭발 반경
  CD.WEAPONS = {
    pistol:  { name: '권총',       rate: 5,   dmg: 9,   speed: 430, count: 1, spread: .02, life: 1.6, kind: 'shot' },
    mg:      { name: '헤비머신건', rate: 11,  dmg: 6,   speed: 480, count: 1, spread: .07, life: 1.4, kind: 'shot' },
    shotgun: { name: '산탄총',     rate: 2.3, dmg: 9,   speed: 430, count: 6, spread: .2,  life: .85, kind: 'pellet', pierce: 1, add: 2 },
    rocket:  { name: '로켓 런처',  rate: 1.8, dmg: 30,  speed: 270, count: 1, spread: .01, life: 2.4, kind: 'rocket', expl: 34 },
    laser:   { name: '레이저 건',  rate: 5.5, dmg: 9,   speed: 640, count: 1, spread: 0,   life: 1.1, kind: 'laser', pierce: 99 },
    flame:   { name: '화염방사기', rate: 18,  dmg: 3.6, speed: 260, count: 1, spread: .13, life: 1.05, kind: 'flame', pierce: 99, burn: 5 },
    homing:  { name: '추적 미사일', rate: 3.6, dmg: 14, speed: 260, count: 1, spread: .3,  life: 2.6, kind: 'homing', homing: 7 },
  };

  // ── 전리품 ── v[grade] = 등급별 수치
  const weapon = id => ({ id, type: 'weapon', weapon: id, name: CD.WEAPONS[id].name, w: 5.5, v: G(1, 2, 3, 4),
    desc: (v, p) => p && p.weapon === id ? `무기 레벨 +${v}` : `무기 교체, 최소 레벨 ${v}` });
  const stat = (id, name, w, v, desc) => ({ id, type: 'stat', name, w, v, desc });
  const pct = v => Math.round(v * 100) + '%';
  CD.ITEMS = [
    ...['mg', 'shotgun', 'rocket', 'laser', 'flame', 'homing'].map(weapon),
    stat('dmg', '화약 강화', 10, G(.12, .2, .32, .5), v => `공격력 +${pct(v)}`),
    stat('rate', '속사 장치', 9, G(.1, .16, .25, .38), v => `연사 속도 +${pct(v)}`),
    stat('crit', '정밀 조준경', 6, G(.08, .13, .2, .32), v => `치명타 확률 +${pct(v)}`),
    stat('speed', '회피 망토', 4, G(.06, .09, .13, .18), v => `회피 확률 +${pct(v)}`),
    stat('pierce', '관통탄', 5, G(1, 1, 2, 3), v => `관통 +${v}`),
    stat('multi', '다중 총열', 4, G(1, 1, 2, 3), v => `탄환 +${v}`),
    stat('expl', '작열탄', 5, G(.18, .28, .42, .65), v => `명중 시 폭발 피해 ${pct(v)}`),
    stat('chain', '번개 코일', 5, G(.12, .2, .3, .45), v => `연쇄 번개 확률 +${pct(v)}`),
    stat('luck', '행운 부적', 4, G(.1, .16, .25, .4), v => `전리품 확률 +${pct(v)}`),
    stat('drone', '전투 드론', 3, G(1, 1, 2, 3), v => `드론 +${v}`),
    stat('maxHp', '강심장', 3, G(1, 1, 2, 2), v => `최대 목숨 +${v}, 회복`),
    { id: 'heal', type: 'use', name: '도시락', w: 7, v: G(1, 2, 3, 9), desc: v => v > 8 ? '목숨 전부 회복' : `목숨 ${v} 회복` },
    { id: 'shield', type: 'use', name: '방탄복', w: 6, v: G(1, 2, 3, 4), desc: v => `피격 ${v}회 방어` },
    { id: 'bomb', type: 'use', name: '섬멸 폭탄', w: 4, v: G(90, 170, 300, 600), desc: () => '전체 공격 + 탄막 제거' },
    { id: 'magnet', type: 'device', name: '자석 장치', w: 5, v: G(10, 15, 22, 32), desc: v => `파칭코 자석 ${v}초` },
    { id: 'paddle', type: 'device', name: '튕김판 장치', w: 5, v: G(10, 15, 22, 32), desc: v => `파칭코 튕김판 ${v}초` },
    { id: 'tilt', type: 'device', name: '기울임 장치', w: 5, v: G(10, 15, 22, 32), desc: v => `파칭코 기울이기 ${v}초` },
  ];
  CD.ITEM = Object.fromEntries(CD.ITEMS.map(i => [i.id, i]));
  CD.DEVICES = { magnet: '자석', paddle: '튕김판', tilt: '기울임' };

  // ── 전리품 표시 ── cat=분류(색과 모양), s=보드 위 짧은 이름, what/big=카드의 큰 글씨
  CD.CATS = {
    weapon: { name: '무기', col: '#e2452f', lit: '#ff9b7d', shape: 'box' }, power: { name: '강화', col: '#2277dd', lit: '#8cc6ff', shape: 'round' },
    life: { name: '생존', col: '#239a52', lit: '#8fe6a6', shape: 'hex' }, device: { name: '조작', col: '#8a45d6', lit: '#d0a6ff', shape: 'dia' },
  };
  const ui = (id, cat, s, what, big) => Object.assign(CD.ITEM[id], { cat, s, what, big });
  for (const [id, s] of [['mg', '머신건'], ['shotgun', '산탄'], ['rocket', '로켓'], ['laser', '레이저'], ['flame', '화염'], ['homing', '추적']])
    ui(id, 'weapon', s, (v, p) => p.weapon === id ? '지금 무기' : '무기 교체', (v, p) => p.weapon === id ? 'Lv+' + v : 'Lv.' + Math.max(p.lv, v));
  const P = v => '+' + pct(v), N = v => '+' + v;
  ui('dmg', 'power', '공격', () => '공격력', P); ui('rate', 'power', '연사', () => '연사 속도', P); ui('crit', 'power', '치명', () => '치명타', P);
  ui('pierce', 'power', '관통', () => '관통', N); ui('multi', 'power', '탄환', () => '탄환 수', N); ui('expl', 'power', '폭발', () => '명중 폭발', P);
  ui('chain', 'power', '번개', () => '연쇄 번개', P); ui('luck', 'power', '행운', () => '전리품', P); ui('drone', 'power', '드론', () => '드론', N);
  ui('bomb', 'power', '폭탄', () => '전체 공격', () => '쾅!'); ui('speed', 'life', '회피', () => '회피', P); ui('maxHp', 'life', '최대↑', () => '최대 목숨', N);
  ui('heal', 'life', '회복', () => '목숨 회복', v => v > 8 ? '전부' : '+' + v); ui('shield', 'life', '방어', () => '피격 방어', v => v + '회');
  ui('magnet', 'device', '자석', () => '파칭코 자석', v => v + '초'); ui('paddle', 'device', '튕김', () => '파칭코 튕김', v => v + '초'); ui('tilt', 'device', '기울임', () => '기울이기', v => v + '초');

  // ── 시너지 ── 조건이 맞는 무기를 들고 있는 동안만 적용
  CD.SYNERGIES = [
    { id: 'storm',  name: '납탄 폭풍', need: '헤비머신건 + 다중 총열', test: p => p.weapon === 'mg' && p.m.multi >= 1, mul: { rate: 1.3 } },
    { id: 'carpet', name: '융단 폭격', need: '로켓 런처 + 작열탄', test: p => p.weapon === 'rocket' && p.m.expl > 0, mul: { radius: 1.5, dmg: 1.15 } },
    { id: 'prism',  name: '프리즘 저격', need: '레이저 건 + 정밀 조준경', test: p => p.weapon === 'laser' && p.m.crit > 0, mul: { critMul: 1.6 } },
    { id: 'hell',   name: '지옥불', need: '화염방사기 + 화약 강화', test: p => p.weapon === 'flame' && p.m.dmg > 0, mul: { dmg: 1.3 } },
    { id: 'hive',   name: '벌집 편대', need: '추적 미사일 + 전투 드론', test: p => p.weapon === 'homing' && p.m.drone >= 1, mul: { dmg: 1.25, drone: 2 } },
    { id: 'close',  name: '근접 도살', need: '산탄총 + 회피 망토', test: p => p.weapon === 'shotgun' && p.m.speed > 0, mul: { rate: 1.35 } },
  ];

  // ── 유물(스테이지 클리어 보상) ──
  CD.RELICS = [
    { id: 'boots',   name: '안전화', desc: '피격 후 무적 시간이 0.8초 늘어난다' },
    { id: 'glass',   name: '유리 대포', desc: '공격력 +60%. 대신 최대 목숨 -1' },
    { id: 'goldpin', name: '황금 핀', desc: '강화 구간이 하나 늘어난다' },
    { id: 'wide',    name: '넓은 관문', desc: '강화 구간 폭 +45%' },
    { id: 'phoenix', name: '불사조 깃털', desc: '쓰러지면 목숨 3으로 한 번 부활한다' },
    { id: 'clover',  name: '네잎클로버', desc: '전리품 확률 +35%' },
    { id: 'thorn',   name: '가시 갑옷', desc: '피격 시 주변을 폭파하고 적 탄을 지운다' },
    { id: 'fever',   name: '피버 중독', desc: '피버에 필요한 구간 통과 7회 → 4회' },
    { id: 'reaper',  name: '처형인의 낫', desc: '체력 18% 이하인 적을 즉사시킨다(보스 제외)' },
    { id: 'battery', name: '무한 배터리', desc: '매 스테이지 파칭코 조작 +15초, 소모 절반' },
    { id: 'firework', name: '폭죽 주머니', desc: '처치한 몬스터가 폭발해 주변에 피해를 준다' },
    { id: 'fang',    name: '흡혈 송곳니', desc: '35마리 처치마다 목숨 1 회복' },
    { id: 'wing',    name: '호위 드론', desc: '드론 +2' },
    { id: 'piggy',   name: '돼지 저금통', desc: '획득 구슬 +60%' },
  ];
  CD.RELIC = Object.fromEntries(CD.RELICS.map(r => [r.id, r]));

  // ── 갈림길(다음 스테이지 조건) ──
  CD.ROUTES = {
    safe:   { name: '우회로', desc: '목숨 2 회복. 특별한 위험 없음', hp: 1, drop: 1, coin: 1, elite: 1, bullet: 1, grade: 0, heal: 2 },
    rich:   { name: '보물 창고', desc: '적 체력 +25% / 전리품 확률 +50%', hp: 1.25, drop: 1.5, coin: 1, elite: 1, bullet: 1, grade: 0 },
    elite:  { name: '정예 소굴', desc: '정예 몬스터 4배 / 구슬 2배', hp: 1, drop: 1, coin: 2, elite: 4, bullet: 1, grade: 0 },
    barrage:{ name: '탄막 지대', desc: '적 탄속 +20% / 전리품 시작 등급 +1', hp: 1, drop: 1, coin: 1, elite: 1, bullet: 1.2, grade: 1 },
  };

  // ── 몬스터 ── cost=웨이브 예산, from=등장 스테이지, hold=멈춰서 쏘는 높이(없으면 끝까지 돌진), shots=공격 후보
  CD.ENEMIES = {
    slime:   { name: '젤리 졸병', hp: 24, spd: 40, w: 20, h: 16, cost: 1, from: 1, ai: 'hop', cd: 3.4, shots: ['spit'], pts: 10 },
    rifle:   { name: '고블린 소총수', hp: 32, spd: 38, w: 18, h: 28, cost: 2, from: 1, ai: 'walk', hold: [290, 390], cd: 2.4, shots: ['aim1'], pts: 20 },
    bat:     { name: '폭격 박쥐', hp: 20, spd: 60, w: 26, h: 18, cost: 2, from: 1, ai: 'fly', hold: [270, 380], cd: 2.4, shots: ['drop'], pts: 20 },
    bomber:  { name: '폭탄 두더지', hp: 40, spd: 32, w: 20, h: 24, cost: 3, from: 2, ai: 'walk', hold: [270, 340], cd: 2.9, shots: ['lob1'], pts: 30 },
    shield:  { name: '방패병', hp: 46, shield: 60, spd: 28, w: 22, h: 30, cost: 3, from: 2, ai: 'walk', hold: [350, 420], cd: 2.6, shots: ['aim1'], pts: 35 },
    boar:    { name: '돌격 멧돼지', hp: 60, spd: 40, w: 28, h: 26, cost: 3, from: 2, ai: 'charge', hold: [280, 330], cd: 2.2, shots: ['dash'], pts: 35 },
    split:   { name: '분열 젤리', hp: 56, spd: 34, w: 26, h: 22, cost: 3, from: 3, ai: 'hop', cd: 3, shots: ['spit'], pts: 35 },
    mage:    { name: '부유 주술사', hp: 48, spd: 34, w: 22, h: 32, cost: 4, from: 3, ai: 'fly', hold: [265, 330], cd: 3.2, shots: ['orb1'], pts: 45 },
    sniper:  { name: '해골 저격수', hp: 40, spd: 34, w: 18, h: 32, cost: 4, from: 3, ai: 'walk', hold: [255, 290], cd: 3.6, shots: ['snipe'], pts: 45 },
    tank:    { name: '깡통 전차', hp: 150, spd: 24, w: 40, h: 34, cost: 6, from: 4, ai: 'walk', hold: [270, 320], cd: 2.6, shots: ['lob2', 'aim3'], pts: 80 },
  };
  CD.MIDS = {
    golem:  { name: '벽돌 골렘', hp: 620, spd: 34, w: 56, h: 56, ai: 'walk', cd: 1.9, shots: ['lob3', 'wave', 'aim3'], pts: 400 },
    shaman: { name: '북치는 주술사', hp: 560, spd: 50, w: 40, h: 46, ai: 'fly', cd: 1.9, shots: ['orb2', 'summonBat', 'fan5'], pts: 400 },
    biker:  { name: '폭주 바이크', hp: 600, spd: 60, w: 40, h: 50, ai: 'walk', cd: 1.7, shots: ['burst', 'dash', 'lob2'], pts: 400 },
  };
  CD.BOSSES = {
    king:   { name: '젤리 대왕', hp: 1500, spd: 34, w: 84, h: 68, ai: 'hop', cd: 1.6, shots: ['lob3', 'wave', 'summonSlime', 'fan5'], pts: 1500 },
    crab:   { name: '강철 꽃게', hp: 1500, spd: 40, w: 96, h: 58, ai: 'walk', cd: 1.5, shots: ['beam1', 'burst', 'beam2', 'rain'], pts: 2000 },
    dragon: { name: '뼈다귀 비룡', hp: 1500, spd: 50, w: 76, h: 66, ai: 'fly', cd: 1.5, shots: ['fan5', 'rain', 'orb2', 'ring'], pts: 2500 },
    witch:  { name: '서리 마녀', hp: 1450, spd: 60, w: 48, h: 68, ai: 'fly', cd: 1.35, shots: ['ring', 'orb2', 'wave', 'summonBat', 'spears'], pts: 3000 },
    jackpot:{ name: '잭팟 마왕', hp: 1900, spd: 34, w: 86, h: 96, ai: 'walk', cd: 1.25, shots: ['rain', 'fan5', 'beam1', 'wave', 'jam', 'ring', 'beam2'], pts: 5000 },
  };

  CD.STAGES = [
    { name: '석양의 폐허', theme: 'city',   mid: 'golem',  boss: 'king' },
    { name: '독버섯 정글', theme: 'jungle', mid: 'biker',  boss: 'crab' },
    { name: '사막 제철소', theme: 'desert', mid: 'shaman', boss: 'dragon' },
    { name: '얼어붙은 항구', theme: 'ice',  mid: 'golem',  boss: 'witch' },
    { name: '마왕의 오락실', theme: 'palace', mid: 'biker', boss: 'jackpot' },
  ];
  // 스테이지 n(1부터, 6 이상은 무한 모드)의 난이도 계수
  const HP = [.85, 2.6, 6.5, 14, 28], MID = [1.05, 3.8, 10, 22, 40], BOSS = [1.6, 6, 15, 29, 52];   // 플레이어의 곱연산 성장에 맞춘 곡선
  const curve = (t, n, over) => t[Math.min(n, 5) - 1] * Math.pow(over, Math.max(0, n - 5));
  CD.difficulty = n => ({
    hp: curve(HP, n, 1.8), midHp: curve(MID, n, 1.9), bossHp: curve(BOSS, n, 1.9),
    bullet: Math.min(1.7, .78 + n * .1),
    cd: Math.max(.36, 1.3 - n * .18),
    budget: 6 + n * 9,
    interval: Math.max(.3, 1.35 - n * .19),
    elite: Math.min(.3, n * .025),
    alive: Math.min(22, 7 + n * 2.6),
  });
  CD.AFFIXES = {
    swift: { name: '질주', col: '#7df9ff', spd: 1.6, hp: 1.6, cd: .8 },
    giant: { name: '거대', col: '#ff6b5b', spd: .8, hp: 3, cd: 1, size: 1.5 },
    blast: { name: '폭발', col: '#ffb02e', spd: 1.1, hp: 1.8, cd: 1 },
    regen: { name: '재생', col: '#8ee36b', spd: 1, hp: 2, cd: 1 },
  };

  CD.CHARS = {
    hana:  { name: '하나', desc: '균형형. 권총으로 시작', hp: 5, speed: 1, weapon: 'pistol', gates: 0, energy: 8, cost: 0, col: ['#d8342c', '#e8c07a', '#4c6b3c'] },
    dol:   { name: '쇠돌', desc: '목숨 7, 산탄총. 조금 느리다', hp: 7, speed: .88, weapon: 'shotgun', gates: 0, energy: 6, cost: 250, col: ['#2f6fb8', '#5b4636', '#8a6a3c'] },
    gusul: { name: '구슬', desc: '목숨 4. 강화 구간 +1, 조작 20초', hp: 4, speed: 1.08, weapon: 'pistol', gates: 1, energy: 20, cost: 400, col: ['#f2b01e', '#30303a', '#8b3f7f'] },
  };
  // 영구 강화(구슬 상점)
  CD.META = [
    { id: 'hp',     name: '체력 단련', desc: '시작 목숨 +1', max: 2, cost: [120, 320] },
    { id: 'dmg',    name: '화약 창고', desc: '공격력 +6%', max: 5, cost: [40, 80, 140, 220, 320] },
    { id: 'rate',   name: '기름칠', desc: '연사 속도 +5%', max: 5, cost: [40, 80, 140, 220, 320] },
    { id: 'luck',   name: '단골 손님', desc: '전리품 확률 +8%', max: 4, cost: [50, 100, 180, 280] },
    { id: 'wide',   name: '핀 벌리기', desc: '강화 구간 폭 +8%', max: 4, cost: [50, 100, 180, 280] },
    { id: 'energy', name: '예비 배터리', desc: '시작 조작 시간 +5초', max: 4, cost: [30, 60, 100, 160] },
    { id: 'arms',   name: '무기 상자', desc: '무작위 무기로 시작', max: 1, cost: [200] },
  ];
})(globalThis.CD = globalThis.CD || {});
