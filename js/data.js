// VERSION: v8.0.0 — 2026-12-24 — 제자리 발사, 전 구역 사거리, 장치 설치와 이동, 벽 효과와 튕김판, 유닛별 전리품
// 밸런스 데이터. 수치를 바꾸면 CHANGELOG에 기록하고 `tests/balance-all.sh`로 전후를 비교할 것.
(function (CD) {
  'use strict';
  const pf = v => v.toFixed(1), pct = v => Math.round(v * 100) + '%', P = v => '+' + pct(v), N = v => '+' + v, G = (a, b, c, d) => [0, a, b, c, d];
  CD.GRADES = [null, { name: '일반', col: '#e9e2cf' }, { name: '희귀', col: '#4fc3f7' }, { name: '영웅', col: '#ff7ac8' }, { name: '전설', col: '#ffd23f' }];

  // ── 원소와 직업 ── n2/n3 = 서로 다른 영웅 2/3명이 전장에 있을 때의 효과(누적)
  CD.TRAITS = {
    fire:   { name: '불',   col: '#e2452f', lit: '#ffb08a', n2: { dmg: 1.2 }, n3: { burn: 1 }, t2: '공격력 +20%', t3: '모든 공격에 화상' },
    ice:    { name: '얼음', col: '#2f8fd8', lit: '#b8ecff', n2: { slow: 1 }, n3: { freeze: .08 }, t2: '모든 공격이 둔화', t3: '8% 확률로 빙결' },
    bolt:   { name: '번개', col: '#d89a10', lit: '#fff0a0', n2: { rate: 1.2 }, n3: { chain: .15 }, t2: '공격 속도 +20%', t3: '연쇄 번개 15%' },
    poison: { name: '독',   col: '#3f9a3a', lit: '#c4f08a', n2: { poison: 1.6 }, n3: { spread: 1 }, t2: '독 피해 +60%', t3: '죽을 때 독 전염' },
    ranger: { name: '사수', col: '#5c6672', n2: { pierce: 1 }, n3: { multi: 1 }, t2: '모든 탄환 관통 +1', t3: '사수 탄환 +1' },
    warrior:{ name: '전사', col: '#8a4a34', n2: { impact: 1.5 }, n3: { ki: 1.5 }, t2: '알까기 피해 +50%', t3: '기세 획득 +50%' },
    mage:   { name: '술사', col: '#6a4aa8', n2: { area: 1.25 }, n3: { dmg: 1.25 }, t2: '폭발 범위 +25%', t3: '공격력 +25%' },
    support:{ name: '지원', col: '#0f7b78', n2: { gold: 1.3 }, n3: { keep: .4 }, t2: '골드 +30%', t3: '기세가 천천히 식음' },
  };
  CD.ELEMENTS = ['fire', 'ice', 'bolt', 'poison'];

  // ── 영웅 알 ── hit=알까기 기본 피해, m=무게, dmg/rate/range=타워 공격
  CD.HEROES = {
    gunner: { name: '총잡이', el: 'fire', cl: 'ranger', hit: 22, m: 1, dmg: 7, rate: 3, range: 640, pierce: 2, atk: 'shot', desc: '빠른 관통 연사' },
    berserk:{ name: '광전사', el: 'fire', cl: 'warrior', hit: 36, m: 1.5, dmg: 19, rate: 1.3, range: 640, pierce: 3, atk: 'shot', look: 'axe', sz: 8, desc: '관통하는 도끼 투척. 기세 효과 2배' },
    pyro:   { name: '화염술사', el: 'fire', cl: 'mage', hit: 20, m: 1, dmg: 20, rate: .8, range: 640, atk: 'blast', area: 44, desc: '폭발 화염구' },
    sniper: { name: '저격수', el: 'ice', cl: 'ranger', hit: 20, m: .9, dmg: 38, rate: .6, range: 640, atk: 'pierce', desc: '모든 적을 꿰뚫는 저격' },
    knight: { name: '기사', el: 'ice', cl: 'warrior', hit: 34, m: 2.4, dmg: 13, rate: 1, range: 640, pierce: 5, atk: 'shot', look: 'blade', sz: 13, desc: '넓은 검기. 받는 피해 -40%' },
    frost:  { name: '서리술사', el: 'ice', cl: 'mage', hit: 18, m: 1, dmg: 13, rate: .8, range: 640, atk: 'blast', area: 52, look: 'ice', desc: '넓게 얼리는 얼음 폭탄' },
    boxer:  { name: '권투가', el: 'bolt', cl: 'warrior', hit: 32, m: 1.3, dmg: 11, rate: 1.9, range: 640, pierce: 1, atk: 'shot', look: 'fist', sz: 8, knock: 90, desc: '적을 밀쳐내는 주먹 탄' },
    storm:  { name: '번개술사', el: 'bolt', cl: 'mage', hit: 20, m: 1, dmg: 13, rate: 1.1, range: 640, atk: 'chain', desc: '다섯 명에게 튀는 번개' },
    bard:   { name: '악사', el: 'bolt', cl: 'support', hit: 18, m: 1, dmg: 5, rate: 1, range: 640, atk: 'shot', aura: { rate: .3 }, desc: '주변 아군 공격 속도 +30%' },
    archer: { name: '독궁수', el: 'poison', cl: 'ranger', hit: 20, m: .9, dmg: 9, rate: 1.4, range: 640, pierce: 1, atk: 'shot', poison: 6, desc: '맞은 적을 중독시킴' },
    herb:   { name: '약초사', el: 'poison', cl: 'support', hit: 18, m: 1, dmg: 6, rate: 1, range: 640, atk: 'shot', poison: 4, aura: { dmg: .3 }, desc: '주변 아군 공격력 +30%' },
    miner:  { name: '광부', el: 'poison', cl: 'support', hit: 30, m: 1.6, dmg: 9, rate: 1, range: 640, pierce: 1, atk: 'shot', look: 'pick', sz: 7, gold: 7, desc: '곡괭이 투척. 7초마다 골드를 캠' },
  };
  CD.DECK = 6; CD.DECK0 = ['gunner', 'knight', 'pyro', 'storm', 'archer', 'boxer'];   // 편성 인원과 기본 편성
  CD.STAR_MUL = 2.15; CD.STAR_MAX = 4;
  // ── 원소 반응 ── 다른 원소의 영웅 알끼리 부딪히면 발동
  CD.REACT = {
    'fire+ice':    { name: '증기 폭발', dmg: 2.6, r: 78, knock: 120, col: '#ffd8c0' }, 'bolt+fire': { name: '과부하', dmg: 1.8, r: 90, knock: 330, col: '#ffb02e' },
    'bolt+ice':    { name: '초전도', dmg: 1.4, r: 100, vul: 5, slow: 2, col: '#b8ecff' }, 'fire+poison': { name: '유독 화염', dmg: 1.2, r: 90, burn: 4, poison: 3, col: '#d8f060' },
    'ice+poison':  { name: '맹독 서리', dmg: 1, r: 95, freeze: 1.6, poison: 2, col: '#a0f0d0' }, 'bolt+poison': { name: '감전 확산', dmg: 1.6, r: 130, poison: 2, chain: 1, col: '#e8ff70' },
  };
  // ── 핀볼 장치 ── 봉을 눌러 바꾼다. 모든 장치는 기본으로 경험치(xp × 단계)를 주고, 그 위에 고유 효과가 붙는다
  // cost=설치 비용, 단계 올리기는 cost × 현재 단계^1.25 (상한 없음)
  CD.PARTS = {
    // where: 벽=wall, 튕김판=net. wall:1은 벽에도 달 수 있는 효과
    wall:   { name: '벽', where: 'wall', col: '#d87a10', xp: 2, cost: 12, desc: l => '튕기면 경험치' }, net: { name: '튕김판', where: 'net', col: '#1fa8c8', xp: 4, cost: 18, desc: l => `떨어지는 유닛을 한 번 날 때 ${CD.netMax(l)}번 다시 튕김` },
    peg:    { name: '봉', col: '#8d99a5', xp: 3, cost: 12, desc: l => '튕기면 경험치' }, bump: { name: '범퍼', wall: 1, col: '#c4242c', xp: 5, cost: 18, desc: l => `세게 튕겨내고 골드 +${pf(.2 + .2 * l)}` },
    spin:   { name: '스피너', col: '#1f9a6a', xp: 5, cost: 18, desc: l => `빠르게 지날수록 기세 +${l}~${l + 4}` }, rotor: { name: '회전막대', col: '#2fb8c8', xp: 5, cost: 18, desc: l => '돌면서 알을 쳐올림' },
    boost:  { name: '가속', col: '#134a5c', xp: 5, cost: 20, desc: l => '알을 위로 다시 쏘아 올림' }, portal: { name: '포털', col: '#6a2ab0', xp: 6, cost: 24, desc: l => '맨 위로 순간 이동' },
    hole:   { name: '사출구', col: '#b8860b', xp: 6, cost: 26, desc: l => '적이 많은 곳으로 강하게 발사' }, target: { name: '777', col: '#c4242c', xp: 6, cost: 28, desc: l => '세 번 맞히면 멀티볼' },
    heal:   { name: '회복', col: '#1fa85a', xp: 6, cost: 20, pad: 1, wall: 1, desc: l => `체력 ${Math.min(100, 25 + 15 * l)}% 회복` }, rate: { name: '연사', col: '#d8a010', xp: 6, cost: 26, pad: 1, wall: 1, desc: l => `12초간 공격 속도 +${50 + 10 * l}%` },
    atk:    { name: '공격', col: '#d8342c', xp: 6, cost: 26, pad: 1, wall: 1, desc: l => `12초간 공격력 +${40 + 10 * l}%` }, shield: { name: '보호막', col: '#2f8fd8', xp: 6, cost: 20, pad: 1, wall: 1, desc: l => `체력 ${25 + 15 * l}%만큼 피해 흡수` },
    giant:  { name: '거대화', col: '#8a45d6', xp: 6, cost: 24, pad: 1, wall: 1, desc: l => `이번 비행 동안 ${Math.min(2.4, 1.35 + .15 * l).toFixed(2)}배로 커짐` }, coin: { name: '골드', col: '#b8860b', xp: 6, cost: 26, pad: 1, wall: 1, desc: l => `골드 +${2 + 2 * l}` },
    bomb:   { name: '폭발', col: '#e2661c', xp: 6, cost: 26, pad: 1, wall: 1, desc: l => '그 자리에서 폭발' },
  };
  CD.netMax = l => 1 + Math.floor((l - 1) / 4); CD.PADS = Object.fromEntries(Object.entries(CD.PARTS).filter(([, p]) => p.pad));
  // ── 유닛 레벨 ── 공격력, 알까기 피해, 체력이 레벨에 비례한다: 1 + LV_GAIN × (레벨 - 1)
  CD.LV_GAIN = .08; CD.xpNeed = lv => 12 + 8 * (lv - 1); CD.lvCost = lv => 6 + 4 * lv;   // 상한 없음. lvCost=골드로 한 레벨 올리는 값
  // 영웅 체력: 전사는 앞에서 버티고 나머지는 약하다
  CD.HERO_HP = { warrior: 340, support: 170, ranger: 130, mage: 130 };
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
    it('gold', 'hero', 'use', '골드', '골드 주머니', 6, G(12, 22, 40, 75), N, v => `골드 +${v}`),
    it('dmg', 'power', 'stat', '공격', '화약 강화', 9, G(.3, .5, .8, 1.3), P, v => `공격력 +${pct(v)}`),
    it('rate', 'power', 'stat', '연사', '속사 장치', 8, G(.2, .35, .55, .9), P, v => `공격 속도 +${pct(v)}`),
    it('crit', 'power', 'stat', '치명', '정밀 조준경', 5, G(.15, .25, .4, .6), P, v => `치명타 확률 +${pct(v)}`),
    it('pierce', 'power', 'stat', '관통', '송곳 탄두', 4, G(1, 2, 3, 5), N, v => `탄환 관통 +${v}`),
    it('expl', 'power', 'stat', '폭발', '작열탄', 4, G(.15, .25, .4, .6), P, v => `명중 시 폭발 피해 ${pct(v)}`),
    it('chain', 'power', 'stat', '번개', '번개 코일', 4, G(.15, .25, .4, .6), P, v => `연쇄 번개 +${pct(v)}`),
    it('bomb', 'power', 'use', '폭탄', '섬멸 폭탄', 4, G(30, 50, 90, 160), () => '쾅!', () => '전체 공격과 탄막 제거'),
    it('impact', 'marble', 'stat', '묵직', '쇳가루 코팅', 7, G(.4, .7, 1.1, 1.8), P, v => `알까기 피해 +${pct(v)}`),
    it('push', 'marble', 'stat', '밀치기', '탄력 고무', 5, G(.3, .5, .8, 1.2), P, v => `밀치는 힘과 벽 충돌 피해 +${pct(v)}`),
    it('ki', 'marble', 'stat', '기세', '기세 부적', 5, G(5, 8, 12, 20), N, v => `기세 최대치 +${v}`),
    it('split', 'marble', 'use', '분신', '분신 가루', 5, G(3, 5, 8, 12), v => v + '회', v => `이 유닛의 다음 ${v}번 발사에 분신 2개`),
    it('heal', 'life', 'use', '회복', '도시락', 6, G(3, 5, 8, 99), v => v > 8 ? '전부' : N(v), v => (v > 8 ? '목숨 전부 회복' : `목숨 ${v} 회복`) + ', 먹은 유닛 체력 전부 회복'),
    it('maxHp', 'life', 'stat', '최대↑', '강심장', 3, G(2, 3, 4, 6), N, v => `최대 목숨 +${v}, 회복`),
    it('shield', 'life', 'use', '방어', '방벽', 5, G(3, 5, 8, 12), v => v + '회', v => `돌파 ${v}회 방어`),
    it('magnet', 'device', 'device', '자석', '자석 장치', 4, G(10, 15, 22, 32), v => v + '초', v => `전리품을 손가락으로 끌기 ${v}초`),
    it('tilt', 'device', 'device', '기울임', '기울임 장치', 3, G(10, 15, 22, 32), v => v + '초', v => `전리품 기울이기 ${v}초`),
  ];
  CD.ITEM = Object.fromEntries(CD.ITEMS.map(i => [i.id, i]));
  CD.DEVICES = { magnet: '자석', tilt: '기울임' };

  CD.RELICS = [
    { id: 'twin', name: '쌍둥이 알', desc: '발사할 때마다 분신 1개가 함께 나간다' },
    { id: 'homing', name: '자석 구슬', desc: '날아가는 알이 가까운 적 쪽으로 휜다' },
    { id: 'quake', name: '착지 충격', desc: '알을 공중에 고정할 때 주변에 충격파를 일으킨다' },
    { id: 'snow', name: '눈덩이', desc: '날아가는 알이 튕길수록 커진다' },
    { id: 'glass', name: '유리 구슬', desc: '알까기 피해 2배. 대신 일반 공격력 -15%' },
    { id: 'crowd', name: '넓은 판', desc: '영웅 최대 인원 +2' },
    { id: 'goldpin', name: '황금 핀', desc: '강화 구간이 하나 늘어난다' },
    { id: 'wide', name: '넓은 관문', desc: '강화 구간 폭 +45%' },
    { id: 'fever', name: '럭키 세븐', desc: '777 표적을 두 번만 맞혀도 멀티볼' },
    { id: 'phoenix', name: '불사조 깃털', desc: '쓰러지면 목숨 8로 한 번 부활한다' },
    { id: 'clover', name: '네잎클로버', desc: '전리품 확률 +40%' },
    { id: 'thorn', name: '가시 방어선', desc: '돌파당하면 방어선 근처를 폭파한다' },
    { id: 'reaper', name: '처형인의 낫', desc: '체력 15% 이하인 적을 즉사시킨다(보스 제외)' },
    { id: 'firework', name: '폭죽 주머니', desc: '처치한 몬스터가 폭발한다' },
    { id: 'piggy', name: '돼지 저금통', desc: '골드 획득 +40%' },
  ];
  CD.RELIC = Object.fromEntries(CD.RELICS.map(r => [r.id, r]));
  CD.ROUTES = {
    safe:   { name: '우회로', desc: '목숨 5 회복. 특별한 위험 없음', hp: 1, drop: 1, coin: 1, elite: 1, speed: 1, grade: 0, heal: 5 },
    rich:   { name: '보물 창고', desc: '적 체력 +25% / 전리품 확률 +50%', hp: 1.25, drop: 1.5, coin: 1, elite: 1, speed: 1, grade: 0 },
    elite:  { name: '정예 소굴', desc: '정예 몬스터 4배 / 구슬 2배', hp: 1, drop: 1, coin: 2, elite: 4, speed: 1, grade: 0 },
    rush:   { name: '내리막길', desc: '적 이동 속도 +20% / 전리품 시작 등급 +1', hp: 1, drop: 1, coin: 1, elite: 1, speed: 1.2, grade: 1 },
  };

  // ── 몬스터 ── m=무게(가벼울수록 잘 밀림), shots=공격 후보
  // pack=한 번에 몰려오는 수, fodder=물량 담당(쓸어버리는 적), leak=방어선을 넘었을 때 잃는 목숨
  CD.ENEMIES = {
    slime:   { name: '젤리 졸병', hp: 11, atk: 4, spd: 27, m: 1, w: 20, h: 16, pack: [10, 16], fodder: 1, from: 1, ai: 'hop', pts: 5, gold: .5 },
    grunt:   { name: '고블린 졸개', hp: 16, atk: 5, spd: 24, m: 1.2, w: 17, h: 26, pack: [10, 18], fodder: 1, from: 1, ai: 'walk', pts: 6, gold: .55 },
    bat:     { name: '돌진 박쥐', hp: 9, atk: 3.5, spd: 38, m: .7, w: 24, h: 18, pack: [7, 12], fodder: 1, from: 2, ai: 'fly', pts: 6, gold: .5 },
    rifle:   { name: '고블린 소총수', hp: 34, atk: 6, spd: 19, m: 1.4, w: 18, h: 28, pack: [2, 3], from: 1, ai: 'walk', cd: 4.5, shots: ['shot'], pts: 20, gold: 1.6 },
    bomber:  { name: '폭탄 두더지', hp: 46, atk: 8, spd: 19, m: 1.7, w: 20, h: 24, pack: [1, 2], from: 2, ai: 'walk', cd: 5, shots: ['lob'], pts: 30, gold: 2 },
    shield:  { name: '방패병', hp: 40, atk: 8, shield: 45, spd: 17, m: 3, w: 22, h: 30, pack: [5, 7], from: 2, ai: 'walk', pts: 25, gold: 1.4 },
    boar:    { name: '돌격 멧돼지', hp: 60, atk: 14, spd: 24, m: 2.4, w: 28, h: 26, pack: [2, 4], from: 2, ai: 'walk', cd: 5, shots: ['dash'], pts: 35, gold: 1.8 },
    split:   { name: '분열 젤리', hp: 36, atk: 8, spd: 22, m: 1.5, w: 26, h: 22, pack: [4, 7], from: 3, ai: 'hop', pts: 25, gold: 1 },
    mage:    { name: '부유 주술사', hp: 60, atk: 8, spd: 18, m: 1.2, w: 22, h: 32, pack: [1, 2], from: 3, ai: 'fly', cd: 5.5, shots: ['heal', 'orb'], pts: 45, gold: 2.5 },
    sniper:  { name: '해골 저격수', hp: 48, atk: 6, spd: 16, m: 1.2, w: 18, h: 32, pack: [1, 2], from: 3, ai: 'walk', cd: 5.5, shots: ['snipe'], pts: 45, gold: 2.5 },
    tank:    { name: '깡통 전차', hp: 260, atk: 22, spd: 13, m: 8, w: 40, h: 34, pack: [1, 2], from: 4, ai: 'walk', cd: 4.5, shots: ['lob', 'fan3'], pts: 90, gold: 5, leak: 3 },
  };
  CD.MIDS = {
    golem:  { name: '벽돌 골렘', hp: 620, atk: 40, spd: 9, m: 30, w: 56, h: 56, ai: 'walk', cd: 3.4, shots: ['lob3', 'wave'], pts: 400, gold: 20, leak: 5 },
    shaman: { name: '북치는 주술사', hp: 560, atk: 30, spd: 9, m: 20, w: 40, h: 46, ai: 'fly', cd: 3.2, shots: ['summonBat', 'heal', 'fan5'], pts: 400, gold: 20, leak: 5 },
    biker:  { name: '폭주 바이크', hp: 600, atk: 40, spd: 12, m: 20, w: 40, h: 50, ai: 'walk', cd: 3.2, shots: ['burst', 'dash'], pts: 400, gold: 20, leak: 5 },
  };
  CD.BOSSES = {
    king:   { name: '젤리 대왕', hp: 1500, atk: 55, spd: 7, m: 45, w: 84, h: 68, ai: 'hop', cd: 3, shots: ['summonSlime', 'lob3', 'wave'], pts: 1500, gold: 45, leak: 8 },
    crab:   { name: '강철 꽃게', hp: 1500, atk: 55, spd: 7, m: 55, w: 96, h: 58, ai: 'walk', cd: 2.8, shots: ['beam', 'burst', 'lob3'], pts: 2000, gold: 45, leak: 8 },
    dragon: { name: '뼈다귀 비룡', hp: 1500, atk: 55, spd: 8, m: 40, w: 76, h: 66, ai: 'fly', cd: 2.8, shots: ['fan5', 'ring', 'summonBat'], pts: 2500, gold: 45, leak: 8 },
    witch:  { name: '서리 마녀', hp: 1450, atk: 45, spd: 8, m: 35, w: 48, h: 68, ai: 'fly', cd: 2.6, shots: ['ring', 'wave', 'heal', 'burst'], pts: 3000, gold: 45, leak: 8 },
    jackpot:{ name: '잭팟 마왕', hp: 1900, atk: 65, spd: 7, m: 60, w: 86, h: 96, ai: 'walk', cd: 2.5, shots: ['jam', 'beam', 'lob3', 'summonSlime', 'ring'], pts: 5000, gold: 60, leak: 8 },
  };
  CD.STAGES = [
    { name: '석양의 폐허', theme: 'city',   mid: 'golem',  boss: 'king' }, { name: '독버섯 정글', theme: 'jungle', mid: 'biker',  boss: 'crab' },
    { name: '사막 제철소', theme: 'desert', mid: 'shaman', boss: 'dragon' }, { name: '얼어붙은 항구', theme: 'ice',  mid: 'golem',  boss: 'witch' },
    { name: '마왕의 오락실', theme: 'palace', mid: 'biker', boss: 'jackpot' },
  ];
  const HP = [2.6, 30, 230, 1130, 3700], MID = [1.2, 13, 90, 460, 1550], BOSS = [1.7, 18, 118, 600, 2050];
  const curve = (t, n, over) => t[Math.min(n, 5) - 1] * Math.pow(over, Math.max(0, n - 5));
  // env: 벽 충돌, 당구, 폭발, 원소 반응처럼 유닛이 아닌 피해의 기준. 적 체력(hp)과 따로 둔다
  const ENV = [.95, 10.5, 80, 450, 1500];
  CD.difficulty = n => ({
    env: curve(ENV, n, 1.7), hp: curve(HP, n, 1.7), midHp: curve(MID, n, 1.75), bossHp: curve(BOSS, n, 1.75), atk: [1.2, 3, 7.5, 17, 34][Math.min(n, 5) - 1] * Math.pow(1.5, Math.max(0, n - 5)), speed: Math.min(2.4, .82 + n * .22), cd: Math.max(.5, 1.15 - n * .1),
    count: 56 + n * 24, interval: Math.max(.6, 1.7 - n * .18), elite: Math.min(.5, .08 + n * .06), alive: Math.min(170, 70 + n * 20), dropEvery: 34 + n * 20,
  });
  CD.AFFIXES = {
    swift: { name: '질주', col: '#7df9ff', spd: 1.5, hp: 1.6 }, giant: { name: '거대', col: '#ff6b5b', spd: .8, hp: 3, size: 1.5, m: 4 },
    blast: { name: '폭발', col: '#ffb02e', spd: 1.1, hp: 1.8 }, regen: { name: '재생', col: '#8ee36b', spd: 1, hp: 2 },
  };

  // ── 대장 ── 시작 영웅과 필살기가 다르다
  CD.CHARS = {
    hana:  { name: '하나', desc: '총공격: 모든 유닛이 한꺼번에 발사', skill: '총공격', hp: 20, gates: 0, energy: 8, cost: 0, col: ['#d8342c', '#e8c07a', '#4c6b3c'] },
    dol:   { name: '쇠돌', desc: '목숨 28. 볼링: 거대 쇠공이 전장을 쓸어버림', skill: '볼링', hp: 28, gates: 0, energy: 6, cost: 250, col: ['#2f6fb8', '#5b4636', '#8a6a3c'] },
    gusul: { name: '구슬', desc: '구간 +1. 잭팟: 즉시 멀티볼', skill: '잭팟', hp: 16, gates: 1, energy: 20, cost: 400, col: ['#f2b01e', '#30303a', '#8b3f7f'] },
  };
  CD.META = [
    { id: 'hp',     name: '체력 단련', desc: '시작 목숨 +2', max: 2, cost: [120, 320] },
    { id: 'dmg',    name: '화약 창고', desc: '공격과 알까기 피해 +6%', max: 5, cost: [40, 80, 140, 220, 320] },
    { id: 'rate',   name: '기름칠', desc: '공격 속도 +5%', max: 5, cost: [40, 80, 140, 220, 320] },
    { id: 'luck',   name: '단골 손님', desc: '전리품 확률 +8%', max: 4, cost: [50, 100, 180, 280] },
    { id: 'wide',   name: '핀 벌리기', desc: '강화 구간 폭 +8%', max: 4, cost: [50, 100, 180, 280] },
    { id: 'energy', name: '비상금', desc: '시작 골드 +8', max: 4, cost: [30, 60, 100, 160] },
    { id: 'arms',   name: '동료 상자', desc: '편성 2번 영웅도 함께 시작', max: 1, cost: [200] },
  ];
})(globalThis.CD = globalThis.CD || {});
