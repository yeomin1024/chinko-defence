// VERSION: v8.0.0 — 2026-12-24 — 제자리 발사, 전 구역 사거리, 장치 설치와 이동, 벽 효과와 튕김판, 유닛별 전리품
for (const f of ['core', 'data', 'pachinko', 'sim', 'bot']) require('../js/' + f + '.js');
const CD = globalThis.CD;
CD.Log.level = process.env.LOG || 'WARN';
CD.Log.sink = l => console.log(l);
// 봇으로 한 판을 끝까지(또는 maxStage 클리어까지) 돌린다
CD.playBot = function (seed, o) {
  o = o || {};
  const real = Math.random; const r = new CD.RNG(seed * 7 + 1); Math.random = () => r.next();   // 재현 가능하게 고정
  const st = { drops: 0, gate: 0, picks: 0, fevers: 0, reacts: 0, launches: 0, stageHp: [], stageT: [], dmgAt: [] };
  const sim = new CD.Sim({ seed, char: o.char, meta: o.meta, hooks: { fx: t => { if (t === 'loot') st.drops++; if (t === 'gate') st.gate++; if (t === 'pick') st.picks++; if (t === 'fever') st.fevers++; if (t === 'react') st.reacts++; if (t === 'launch') st.launches++; if (t === 'hurt') st.dmgAt.push(sim.stage + '.' + (sim.stepI + 1)); }, over() {}, clear() { st.stageHp.push(sim.p.hp); st.stageT.push(Math.round(sim.stageT)); } } });
  const mem = { skill: o.skill, lazy: o.lazy }; let n = 0;
  try {
    while (!sim.over && n++ < 60 * 60 * 25) {
      if (sim.mode === 'choose') { if (sim.stage >= (o.maxStage || 5)) break; if (sim.relicPick.length) sim.takeRelic(sim.relicPick[0]); sim.takeRoute('safe'); }
      sim.step(1 / 60, CD.bot(sim, mem)); if (o.each) o.each(sim);
    }
  } finally { Math.random = real; }
  return Object.assign(st, { sim, stage: sim.stage, win: !sim.over && sim.mode === 'choose', time: sim.t, score: sim.score, coins: sim.coins, frames: n });
};
module.exports = CD;
