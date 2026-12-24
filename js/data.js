// VERSION: v4.0.0 — 2026-12-24 — 알까기 타워 디펜스로 개편
// 밸런스 데이터. 수치를 바꾸면 CHANGELOG에 기록하고 `tests/balance-all.sh`로 전후를 비교할 것.
(function (CD) {
  'use strict';
  const pct = v => Math.round(v * 100) + '%', P = v => '+' + pct(v), N = v => '+' + v, G = (a, b, c, d) => [0, a, b, c, d];
  CD.GRADES = [null, { name: '일반', col: '#e9e2cf' }, { name: '희귀', col: '#4fc3f7' }, { name: '영웅', col: '#ff7ac8' }, { name: '전설', col: '#ffd23f' }];

  // ── 원소와 직업 ── n2/n3 = 서로 다른 영웅 2/3명이 전장에 있을 때의 효과(누적)
  CD.TRAITS = {
    fire:   { name: '불',   col: '#e2452f', lit: '#ffb08a', n2: { dmg: 1.2 }, n3: { burn: 1 }, t2: '공격력 +20%', t3: '모든 공격에 화상' },
    ice:    { name: '얼음', col: '#2f8fd8', lit: '#b8ecff', n2: { slow: 1 }, n3: { freeze: .08 }, t2: '모든 공격이 둔화', t3: '8% 확률로 빙결' },
    bolt:   { name: '번개', col: '#d89a10', lit: '#fff0a0', n2: { rate: 1.2 }, n3: { chain: .15 }, t2: '공격 속도 +20%', t3: '연쇄 번개 15%' },
    poison: { name: '독',   col: '#3f9a3a', lit: '#c4f08a', n2: { poison: 1.6 }, n3: { spread: 1 }, t2: '독 피해 +60%', t3: '죽을 때 독 전염' },
    ranger: { name: '사수', col: '#5c6672', n2: { range: 1.2 }, n3: { multi: 1 }, t2: '사거리 +20%', t3: '사수 탄환 +1' },
    warrior:{ name: '전사', col: '#8a4a34', n2: { impact: 1.5 }, n3: { ki: 1.5 }, t2: '알까기 피해 +50%', t3: '기세 획득 +50%' },
    mage:   { name: '술사', col: '#6a4aa8', n2: { area: 1.25 }, n3: { dmg: 1.25 }, t2: '폭발 범위 +25%', t3: '공격력 +25%' },
    support:{ name: '지원', col: '#0f7b78', n2: { gold: 1.3 }, n3: { keep: .4 }, t2: '골드 +30%', t3: '기세가 천천히 식음' },
  };
  CD.ELEMENTS = ['fire', 'ice', 'bolt', 'poison'];

  // ── 영웅 알 ── hit=알까기 기본 피해, m=무게, dmg/rate/range=타워 공격
  CD.HEROES = {
    gunner: { name: '총잡이', el: 'fire', cl: 'ranger', hit: 22, m: 1, dmg: 7, rate: 3, range: 150, atk: 'shot', desc: '빠른 연사' },
    berserk:{ name: '광전사', el: 'fire', cl: 'warrior', hit: 36, m: 1.5, dmg: 20, rate: 1.5, range: 62, atk: 'melee', desc: '기세 효과 2배' },
    pyro:   { name: '화염술사', el: 'fire', cl: 'mage', hit: 20, m: 1, dmg: 20, rate: .8, range: 140, atk: 'blast', area: 34, desc: '폭발 화염구' },
    sniper: { name: '저격수', el: 'ice', cl: 'ranger', hit: 20, m: .9, dmg: 38, rate: .6, range: 300, atk: 'pierce', desc: '전장 전체 관통 저격' },
    knight: { name: '기사', el: 'ice', cl: 'warrior', hit: 34, m: 2.4, dmg: 16, rate: 1.1, range: 58, atk: 'melee', desc: '무거운 알, 적을 막아 세움' },
    frost:  { name: '서리술사', el: 'ice', cl: 'mage', hit: 18, m: 1, dmg: 10, rate: .8, range: 88, atk: 'nova', desc: '주변을 얼리는 파동' },
    boxer:  { name: '권투가', el: 'bolt', cl: 'warrior', hit: 32, m: 1.3, dmg: 11, rate: 2.4, range: 56, atk: 'melee', knock: 90, desc: '때릴 때마다 밀쳐냄' },
    storm:  { name: '번개술사', el: 'bolt', cl: 'mage', hit: 20, m: 1, dmg: 13, rate: 1.1, range: 135, atk: 'chain', desc: '세 명에게 튀는 번개' },
    bard:   { name: '악사', el: 'bolt', cl: 'support', hit: 18, m: 1, dmg: 5, rate: 1, range: 95, atk: 'shot', aura: { rate: .3 }, desc: '주변 아군 공격 속도 +30%' },
    archer: { name: '독궁수', el: 'poison', cl: 'ranger', hit: 20, m: .9, dmg: 9, rate: 1.4, range: 190, atk: 'shot', poison: 6, desc: '긴 사거리와 중독' },
    herb:   { name: '약초사', el: 'poison', cl: 'support', hit: 18, m: 1, dmg: 6, rate: 1, range: 95, atk: 'shot', poison: 4, aura: { dmg: .3 }, desc: '주변 아군 공격력 +30%' },
    miner:  { name: '광부', el: 'poison', cl: 'support', hit: 30, m: 1.6, dmg: 9, rate: 1, range: 60, atk: 'melee', gold: 7, desc: '7초마다 골드를 캠' },
  };
  CD.STAR_MUL = 2.15; CD.STAR_MAX = 4;
  // ── 원소 반응 ── 다른 원소의 영웅 알끼리 부딪히면 발동
  CD.REACT = {
    'fire+ice':    { name: '증기 폭발', dmg: 2.6, r: 78, knock: 120, col: '#ffd8c0' }, 'bolt+fire': { name: '과부하', dmg: 1.8, r: 90, knock: 330, col: '#ffb02e' },
    'bolt+ice':    { name: '초전도', dmg: 1.4, r: 100, vul: 5, slow: 2, col: '#b8ecff' }, 'fire+poison': { name: '유독 화염', dmg: 1.2, r: 90, burn: 4, poison: 3, col: '#d8f060' },
    'ice+poison':  { name: '맹독 서리', dmg: 1, r: 95, freeze: 1.6, poison: 2, col: '#a0f0d0' }, 'bolt+poison': { name: '감전 확산', dmg: 1.6, r: 130, poison: 2, chain: 1, col: '#e8ff70' },
  };
  CD.reactKey = (a, b) => [a, b].sort().join('+');

  // ── 전리품 ── cat=분류(색과 모양), v[grade]=등급별 수치
  CD.CATS = {
    hero:   { name: '영웅', col: '#e2452f', lit: '#ff9b7d', shape: 'box' }, power: { name: '강화', col: '#2277dd', lit: '#8cc6ff', shape: 'round' },
    marble: { name: '알까기', col: '#d87a10', lit: '#ffcf7a', shape: 'tri' }, life: { name: '생존', col: '#239a52', lit: '#8fe6a6', shape: 'hex' }, device: { name: '조작', col: '#8a45d6', lit: '#d0a6ff', shape: 'dia' },
  };
  const it = (id, cat, type, s, name, w, v, big, desc) => ({ id, cat, type, s, name, w, v, big, desc });
  CD.ITEMS = [
    it('ticket', 'hero', 'use', '영웅', '영웅 초대장', 8, G(1, 1, 2, 3), v => v + '성', v => `무작위 ${v}성 영웅`),
    it('star', 'hero', 'use', '승급', '승급 도장', 4, G(1, 2, 3, 3), v => v + '→' + (v + 1) + '성', v => `${v}성 이하 영웅 하나를 승급`),
    it('gold', 'hero', 'use', '골드', '골드 주머니', 6, G(15, 28, 50, 90), N, v => `골드 +${v}`),
    it('dmg', 'power', 'stat', '공격', '화약 강화', 9, G(.08, .13, .2, .32), P, v => `타워 공격력 +${pct(v)}`),
    it('rate', 'power', 'stat', '연사', '속사 장치', 8, G(.06, .1, .16, .25), P, v => `타워 공격 속도 +${pct(v)}`),
    it('crit', 'power', 'stat', '치명', '정밀 조준경', 5, G(.08, .13, .2, .3), P, v => `치명타 확률 +${pct(v)}`),
    it('range', 'power', 'stat', '사거리', '망원 렌즈', 4, G(.08, .12, .18, .26), P, v => `사거리 +${pct(v)}`),
    it('expl', 'power', 'stat', '폭발', '작열탄', 4, G(.1, .16, .25, .4), P, v => `명중 시 폭발 피해 ${pct(v)}`),
    it('chain', 'power', 'stat', '번개', '번개 코일', 4, G(.08, .13, .2, .3), P, v => `연쇄 번개 +${pct(v)}`),
    it('bomb', 'power', 'use', '폭탄', '섬멸 폭탄', 4, G(60, 110, 200, 400), () => '쾅!', () => '전체 공격과 탄막 제거'),
    it('impact', 'marble', 'stat', '묵직', '쇳가루 코팅', 7, G(.15, .25, .4, .65), P, v => `알까기 피해 +${pct(v)}`),
    it('push', 'marble', 'stat', '밀치기', '탄력 고무', 5, G(.15, .25, .4, .6), P, v => `밀치는 힘 +${pct(v)}`),
    it('ki', 'marble', 'stat', '기세', '기세 부적', 5, G(2, 3, 5, 8), N, v => `기세 최대치 +${v}`),
    it('split', 'marble', 'use', '분신', '분신 가루', 5, G(3, 5, 8, 12), v => v + '회', v => `다음 ${v}번 발사에 분신 2개`),
    it('heal', 'life', 'use', '회복', '도시락', 6, G(1, 2, 3, 9), v => v > 8 ? '전부' : N(v), v => v > 8 ? '목숨 전부 회복' : `목숨 ${v} 회복`),
    it('maxHp', 'life', 'stat', '최대↑', '강심장', 3, G(1, 1, 2, 2), N, v => `최대 목숨 +${v}, 회복`),
    it('shield', 'life', 'use', '방어', '방벽', 5, G(1, 2, 3, 4), v => v + '회', v => `돌파 ${v}회 방어`),
    it('magnet', 'device', 'device', '자석', '자석 장치', 4, G(10, 15, 22, 32), v => v + '초', v => `전리품을 손가락으로 끌기 ${v}초`),
    it('paddle', 'device', 'device', '튕김', '튕김판 장치', 3, G(10, 15, 22, 32), v => v + '초', v => `전리품 튕김판 ${v}초`),
    it('tilt', 'device', 'device', '기울임', '기울임 장치', 3, G(10, 15, 22, 32), v => v + '초', v => `전리품 기울이기 ${v}초`),
  ];
  CD.ITEM = Object.fromEntries(CD.ITEMS.map(i => [i.id, i]));
  CD.DEVICES = { magnet: '자석', paddle: '튕김판', tilt: '기울임' };

  CD.RELICS = [
    { id: 'twin', name: '쌍둥이 알', desc: '새 영웅을 던질 때마다 분신 1개가 함께 나간다' },
    { id: 'homing', name: '자석 구슬', desc: '날아가는 알이 가까운 적 쪽으로 휜다' },
    { id: 'quake', name: '착지 충격', desc: '알이 멈출 때 주변에 충격파를 일으킨다' },
    { id: 'snow', name: '눈덩이', desc: '날아가는 알이 튕길수록 커진다' },
    { id: 'glass', name: '유리 구슬', desc: '알까기 피해 2배. 대신 타워 공격력 -15%' },
    { id: 'crowd', name: '넓은 판', desc: '영웅 최대 인원 +2' },
    { id: 'goldpin', name: '황금 핀', desc: '강화 구간이 하나 늘어난다' },
    { id: 'wide', name: '넓은 관문', desc: '강화 구간 폭 +45%' },
    { id: 'fever', name: '럭키 세븐', desc: '777 표적을 2개만 맞혀도 핀볼 피버' },
    { id: 'phoenix', name: '불사조 깃털', desc: '쓰러지면 목숨 3으로 한 번 부활한다' },
    { id: 'clover', name: '네잎클로버', desc: '전리품 확률 +40%' },
    { id: 'thorn', name: '가시 방어선', desc: '돌파당하면 방어선 근처를 폭파한다' },
    { id: 'reaper', name: '처형인의 낫', desc: '체력 15% 이하인 적을 즉사시킨다(보스 제외)' },
    { id: 'firework', name: '폭죽 주머니', desc: '처치한 몬스터가 폭발한다' },
    { id: 'piggy', name: '돼지 저금통', desc: '골드 획득 +40%' },
  ];
  CD.RELIC = Object.fromEntries(CD.RELICS.map(r => [r.id, r]));
  CD.ROUTES = {
    safe:   { name: '우회로', desc: '목숨 2 회복. 특별한 위험 없음', hp: 1, drop: 1, coin: 1, elite: 1, speed: 1, grade: 0, heal: 2 },
    rich:   { name: '보물 창고', desc: '적 체력 +25% / 전리품 확률 +50%', hp: 1.25, drop: 1.5, coin: 1, elite: 1, speed: 1, grade: 0 },
    elite:  { name: '정예 소굴', desc: '정예 몬스터 4배 / 구슬 2배', hp: 1, drop: 1, coin: 2, elite: 4, speed: 1, grade: 0 },
    rush:   { name: '내리막길', desc: '적 이동 속도 +20% / 전리품 시작 등급 +1', hp: 1, drop: 1, coin: 1, elite: 1, speed: 1.2, grade: 1 },
  };

  // ── 몬스터 ── m=무게(가벼울수록 잘 밀림), shots=공격 후보
  CD.ENEMIES = {
    slime:   { name: '젤리 졸병', hp: 26, spd: 25, m: 1, w: 20, h: 16, cost: 1, from: 1, ai: 'hop', pts: 10, gold: 2 },
    rifle:   { name: '고블린 소총수', hp: 38, spd: 20, m: 1.3, w: 18, h: 28, cost: 2, from: 1, ai: 'walk', cd: 4, shots: ['shot'], pts: 20, gold: 3 },
    bat:     { name: '폭격 박쥐', hp: 24, spd: 34, m: .7, w: 26, h: 18, cost: 2, from: 1, ai: 'fly', pts: 20, gold: 3 },
    bomber:  { name: '폭탄 두더지', hp: 48, spd: 19, m: 1.6, w: 20, h: 24, cost: 3, from: 2, ai: 'walk', cd: 4.5, shots: ['lob'], pts: 30, gold: 4 },
    shield:  { name: '방패병', hp: 50, shield: 60, spd: 17, m: 3, w: 22, h: 30, cost: 3, from: 2, ai: 'walk', pts: 35, gold: 4 },
    boar:    { name: '돌격 멧돼지', hp: 64, spd: 24, m: 2.2, w: 28, h: 26, cost: 3, from: 2, ai: 'walk', cd: 4.5, shots: ['dash'], pts: 35, gold: 4 },
    split:   { name: '분열 젤리', hp: 60, spd: 22, m: 1.5, w: 26, h: 22, cost: 3, from: 3, ai: 'hop', pts: 35, gold: 3 },
    mage:    { name: '부유 주술사', hp: 56, spd: 19, m: 1.1, w: 22, h: 32, cost: 4, from: 3, ai: 'fly', cd: 5, shots: ['heal', 'orb'], pts: 45, gold: 5 },
    sniper:  { name: '해골 저격수', hp: 46, spd: 17, m: 1.1, w: 18, h: 32, cost: 4, from: 3, ai: 'walk', cd: 5, shots: ['snipe'], pts: 45, gold: 5 },
    tank:    { name: '깡통 전차', hp: 170, spd: 13, m: 7, w: 40, h: 34, cost: 6, from: 4, ai: 'walk', cd: 4, shots: ['lob', 'fan3'], pts: 80, gold: 8 },
  };
  CD.MIDS = {
    golem:  { name: '벽돌 골렘', hp: 620, spd: 9, m: 30, w: 56, h: 56, ai: 'walk', cd: 3.4, shots: ['lob3', 'wave'], pts: 400, gold: 30 },
    shaman: { name: '북치는 주술사', hp: 560, spd: 9, m: 20, w: 40, h: 46, ai: 'fly', cd: 3.2, shots: ['summonBat', 'heal', 'fan5'], pts: 400, gold: 30 },
    biker:  { name: '폭주 바이크', hp: 600, spd: 12, m: 20, w: 40, h: 50, ai: 'walk', cd: 3.2, shots: ['burst', 'dash'], pts: 400, gold: 30 },
  };
  CD.BOSSES = {
    king:   { name: '젤리 대왕', hp: 1500, spd: 7, m: 45, w: 84, h: 68, ai: 'hop', cd: 3, shots: ['summonSlime', 'lob3', 'wave'], pts: 1500, gold: 60 },
    crab:   { name: '강철 꽃게', hp: 1500, spd: 7, m: 55, w: 96, h: 58, ai: 'walk', cd: 2.8, shots: ['beam', 'burst', 'lob3'], pts: 2000, gold: 60 },
    dragon: { name: '뼈다귀 비룡', hp: 1500, spd: 8, m: 40, w: 76, h: 66, ai: 'fly', cd: 2.8, shots: ['fan5', 'ring', 'summonBat'], pts: 2500, gold: 60 },
    witch:  { name: '서리 마녀', hp: 1450, spd: 8, m: 35, w: 48, h: 68, ai: 'fly', cd: 2.6, shots: ['ring', 'wave', 'heal', 'burst'], pts: 3000, gold: 60 },
    jackpot:{ name: '잭팟 마왕', hp: 1900, spd: 7, m: 60, w: 86, h: 96, ai: 'walk', cd: 2.5, shots: ['jam', 'beam', 'lob3', 'summonSlime', 'ring'], pts: 5000, gold: 90 },
  };
  CD.STAGES = [
    { name: '석양의 폐허', theme: 'city',   mid: 'golem',  boss: 'king' }, { name: '독버섯 정글', theme: 'jungle', mid: 'biker',  boss: 'crab' },
    { name: '사막 제철소', theme: 'desert', mid: 'shaman', boss: 'dragon' }, { name: '얼어붙은 항구', theme: 'ice',  mid: 'golem',  boss: 'witch' },
    { name: '마왕의 오락실', theme: 'palace', mid: 'biker', boss: 'jackpot' },
  ];
  const HP = [1, 3.2, 8.5, 18, 34], MID = [1.15, 4.6, 11, 24, 45], BOSS = [1.35, 5.2, 13, 28, 52];
  const curve = (t, n, over) => t[Math.min(n, 5) - 1] * Math.pow(over, Math.max(0, n - 5));
  CD.difficulty = n => ({
    hp: curve(HP, n, 1.7), midHp: curve(MID, n, 1.75), bossHp: curve(BOSS, n, 1.75), speed: Math.min(1.7, .92 + n * .08), cd: Math.max(.5, 1.15 - n * .1),
    budget: 5 + n * 8, interval: Math.max(.35, 1.7 - n * .22), elite: Math.min(.3, n * .025), alive: Math.min(26, 10 + n * 3),
  });
  CD.AFFIXES = {
    swift: { name: '질주', col: '#7df9ff', spd: 1.5, hp: 1.6 }, giant: { name: '거대', col: '#ff6b5b', spd: .8, hp: 3, size: 1.5, m: 4 },
    blast: { name: '폭발', col: '#ffb02e', spd: 1.1, hp: 1.8 }, regen: { name: '재생', col: '#8ee36b', spd: 1, hp: 2 },
  };

  // ── 대장 ── 시작 영웅과 필살기가 다르다
  CD.CHARS = {
    hana:  { name: '하나', desc: '총공격: 모든 영웅 알이 한꺼번에 돌격', skill: '총공격', hp: 6, start: 'gunner', gates: 0, energy: 8, cost: 0, col: ['#d8342c', '#e8c07a', '#4c6b3c'] },
    dol:   { name: '쇠돌', desc: '목숨 8. 볼링: 거대 쇠공이 전장을 쓸어버림', skill: '볼링', hp: 8, start: 'knight', gates: 0, energy: 6, cost: 250, col: ['#2f6fb8', '#5b4636', '#8a6a3c'] },
    gusul: { name: '구슬', desc: '구간 +1. 잭팟: 즉시 핀볼 피버', skill: '잭팟', hp: 5, start: 'storm', gates: 1, energy: 20, cost: 400, col: ['#f2b01e', '#30303a', '#8b3f7f'] },
  };
  CD.META = [
    { id: 'hp',     name: '체력 단련', desc: '시작 목숨 +1', max: 2, cost: [120, 320] },
    { id: 'dmg',    name: '화약 창고', desc: '타워와 알까기 피해 +6%', max: 5, cost: [40, 80, 140, 220, 320] },
    { id: 'rate',   name: '기름칠', desc: '타워 공격 속도 +5%', max: 5, cost: [40, 80, 140, 220, 320] },
    { id: 'luck',   name: '단골 손님', desc: '전리품 확률 +8%', max: 4, cost: [50, 100, 180, 280] },
    { id: 'wide',   name: '핀 벌리기', desc: '강화 구간 폭 +8%', max: 4, cost: [50, 100, 180, 280] },
    { id: 'energy', name: '비상금', desc: '시작 골드 +8', max: 4, cost: [30, 60, 100, 160] },
    { id: 'arms',   name: '동료 상자', desc: '시작 영웅 +1명', max: 1, cost: [200] },
  ];
})(globalThis.CD = globalThis.CD || {});
