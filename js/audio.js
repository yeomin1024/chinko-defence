// VERSION: v8.0.0 — 2026-12-24 — 제자리 발사, 전 구역 사거리, 장치 설치와 이동, 벽 효과와 튕김판, 유닛별 전리품
// 효과음과 배경 음악을 WebAudio로 합성한다(외부 음원 없음).
(function (CD) {
  'use strict';
  let ac = null, master, sfxBus, musBus, noise, timer = null, step = 0, nextT = 0;
  const last = {};
  const A = {
    muted: false, intensity: 0, playing: false,
    init() {                                                    // 반드시 사용자 입력 안에서 호출
      if (ac) { if (ac.state === 'suspended') ac.resume().catch(() => {}); return; }
      try {
        ac = new (window.AudioContext || window.webkitAudioContext)();
        const comp = ac.createDynamicsCompressor(); comp.connect(ac.destination);
        master = ac.createGain(); master.gain.value = A.muted ? 0 : .55; master.connect(comp);
        sfxBus = ac.createGain(); sfxBus.connect(master); musBus = ac.createGain(); musBus.gain.value = .3; musBus.connect(master);
        noise = ac.createBuffer(1, ac.sampleRate, ac.sampleRate); const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
        timer = setInterval(sched, 60);
      } catch (e) { CD.Log.warn('AUDIO', { error: e.message, next: '소리_없이_계속' }); ac = null; }
    },
    mute(v) { A.muted = v; if (master) master.gain.value = v ? 0 : .55; },
    play(n, o) {
      if (!ac || A.muted) return; const now = ac.currentTime, gap = GAP[n] || .03; if (last[n] && now - last[n] < gap) return; last[n] = now; const f = SFX[n]; if (f) f(now, o || {});
    },
  };
  const env = (t, v, d, bus) => { const g = ac.createGain(); g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(.0008, t + d); g.connect(bus || sfxBus); return g; };
  function tone(t, type, f0, f1, d, v, bus) { const o = ac.createOscillator(); o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + d); o.connect(env(t, v, d, bus)); o.start(t); o.stop(t + d); }
  function hiss(t, d, v, freq, type, bus) { const s = ac.createBufferSource(); s.buffer = noise; const f = ac.createBiquadFilter(); f.type = type || 'lowpass'; f.frequency.setValueAtTime(freq, t); f.frequency.exponentialRampToValueAtTime(Math.max(60, freq * .25), t + d); s.connect(f); f.connect(env(t, v, d, bus)); s.start(t, Math.random() * .5, d); }
  const arp = (t, fs, gap, d, v, type) => fs.forEach((f, i) => tone(t + i * gap, type || 'square', f, f, d, v));
  const GAP = { fire: .055, hit: .05, peg: .035, eshot: .08, boom: .07, kill: .05, clank: .08, strike: .04, bite: .09, wall: .07, sling: .05, rotor: .06, spin: .1, clack: .04, slash: .07, nova: .1, parry: .05, chip: .06 };
  const SFX = {
    fire: (t, o) => { const w = o.w; if (w === 'laser') tone(t, 'sawtooth', 1500, 380, .1, .07); else if (w === 'rocket' || w === 'homing') hiss(t, .22, .2, 1600); else if (w === 'flame') hiss(t, .12, .08, 900); else if (w === 'shotgun') { hiss(t, .2, .32, 2600); tone(t, 'square', 160, 50, .1, .12); } else { hiss(t, .06, .16, 4200); tone(t, 'square', 320, 90, .05, .06); } },
    level: t => arp(t, [659, 880, 1319], .05, .18, .12), part: t => { arp(t, [392, 587, 784, 1175], .06, .2, .13); hiss(t, .08, .15, 4000); }, load: t => { tone(t, 'square', 300, 620, .1, .1); hiss(t, .04, .14, 2600); },
    hit: t => tone(t, 'square', 210, 110, .04, .05), clank: t => tone(t, 'triangle', 1400, 900, .07, .12),
    kill: t => { hiss(t, .2, .2, 1500); tone(t, 'square', 260, 60, .15, .09); }, boom: t => { hiss(t, .38, .34, 900); tone(t, 'sine', 130, 34, .3, .3); },
    nuke: t => { hiss(t, 1.1, .6, 1400); tone(t, 'sine', 110, 24, 1, .5); }, eshot: t => tone(t, 'triangle', 520, 240, .09, .07),
    peg: t => tone(t, 'sine', 1900 + Math.random() * 900, 1500, .05, .06), bump: t => tone(t, 'square', 700, 1300, .07, .06),
    gate: (t, o) => arp(t, [523, 659, 784, 1047].slice(0, 1 + (o.grade || 2)), .055, .13, .1), loot: t => arp(t, [660, 880], .06, .1, .07, 'triangle'), hopper: t => tone(t, 'triangle', 900, 500, .06, .1),
    pick: (t, o) => { arp(t, [392, 523, 659, 784, 1047].slice(0, 2 + (o.grade || 1)), .06, .16, .11); }, fizzle: t => tone(t, 'triangle', 480, 160, .12, .05),
    hurt: t => { tone(t, 'sawtooth', 380, 70, .3, .22); hiss(t, .2, .25, 900); }, block: t => tone(t, 'triangle', 900, 1500, .12, .16), heal: t => arp(t, [523, 784], .08, .16, .09, 'triangle'),
    strike: (t, o) => { tone(t, 'triangle', o.big ? 260 : 420, 70, .12, o.big ? .34 : .2); hiss(t, .06, .22, 3000); }, clack: t => { tone(t, 'sine', 2300, 1500, .05, .2); tone(t, 'triangle', 900, 500, .04, .12); }, launch: t => tone(t, 'triangle', 240, 760, .12, .16), land: t => tone(t, 'sine', 240, 110, .09, .14), summon: t => arp(t, [523, 784], .05, .1, .08),
    pad: (t, o) => arp(t, o.type === 'heal' ? [523, 784, 1047] : o.type === 'bomb' ? [200, 150] : [659, 880, 1175], .05, .16, .13), pin: t => { tone(t, 'square', 900, 300, .07, .16); hiss(t, .04, .2, 3000); }, rush: t => arp(t, [220, 330], .06, .12, .12, 'sawtooth'), down: t => arp(t, [330, 247, 165], .1, .2, .14, 'sawtooth'), bite: t => tone(t, 'triangle', 190, 90, .06, .1),
    wall: t => { tone(t, 'sine', 170, 45, .14, .28); hiss(t, .08, .22, 1300); }, sling: t => tone(t, 'square', 380, 1150, .09, .1), rotor: t => tone(t, 'triangle', 1250, 640, .08, .12), spin: t => arp(t, [1175, 988, 1175, 988], .035, .05, .06), hole: t => tone(t, 'sine', 760, 180, .3, .16), eject: t => { hiss(t, .2, .34, 2000); tone(t, 'square', 180, 900, .18, .14); }, dock: t => arp(t, [494, 370], .06, .1, .1, 'triangle'), rampage: t => arp(t, [523, 784, 1047, 1568], .05, .18, .13, 'sawtooth'), merge: t => arp(t, [523, 659, 784, 1047, 1319], .05, .22, .13), react: t => { hiss(t, .4, .32, 2200); arp(t, [330, 494, 740], .04, .2, .1, 'sawtooth'); }, target: t => arp(t, [988, 1319], .07, .18, .12), mgate: t => arp(t, [659, 988], .04, .1, .08), boost: t => tone(t, 'sawtooth', 300, 1400, .16, .09), portal: t => tone(t, 'sine', 300, 1300, .2, .14), combo: t => arp(t, [784, 988, 1175], .04, .1, .09), flip: t => tone(t, 'square', 150, 90, .06, .16), drain: t => tone(t, 'triangle', 400, 90, .3, .1),
    skill: t => { arp(t, [262, 392, 523, 784], .05, .3, .13, 'sawtooth'); hiss(t, .5, .25, 1800); }, bowl: t => tone(t, 'sine', 70, 45, 1.6, .5), slash: t => hiss(t, .07, .14, 5200, 'highpass'), nova: t => tone(t, 'sine', 1400, 500, .2, .06), breach: t => { tone(t, 'sawtooth', 200, 50, .4, .25); hiss(t, .3, .3, 700); }, stun: t => tone(t, 'triangle', 700, 200, .25, .1), parry: t => tone(t, 'triangle', 1800, 2400, .05, .1), coin: t => arp(t, [988, 1319], .05, .08, .06),
    jump: t => tone(t, 'square', 230, 430, .09, .04), warning: t => { for (let i = 0; i < 4; i++) tone(t + i * .42, 'sawtooth', 480, 300, .34, .12); }, beam: t => { tone(t, 'sawtooth', 1300, 90, .45, .2); hiss(t, .4, .25, 3000); },
    fever: t => arp(t, [523, 659, 784, 1047, 784, 1047, 1319], .07, .2, .12), synergy: t => arp(t, [440, 554, 659, 880], .07, .25, .1, 'sawtooth'), clear: t => arp(t, [523, 523, 659, 784, 1047], .12, .3, .12), death: t => arp(t, [392, 330, 262, 196], .16, .35, .14, 'sawtooth'), chain: t => tone(t, 'sawtooth', 2200, 500, .07, .05), ui: t => tone(t, 'square', 700, 900, .05, .06), stomp: t => tone(t, 'sine', 90, 34, .22, .35),
  };
  // 16스텝 루프. intensity 0=타이틀/정비, 1=전투, 2=보스
  const ROOT = [110, 110, 87.3, 98], LEAD = [0, 7, 12, 10, 7, 5, 7, 3, 0, 3, 5, 7, 10, 7, 5, 3];
  function sched() {
    if (!A.playing || ac.state !== 'running') { nextT = 0; return; }
    if (!nextT || nextT < ac.currentTime - .2) nextT = ac.currentTime + .05;
    while (nextT < ac.currentTime + .15) {
      const sp = [.15, .118, .105][A.intensity], s = step % 16, bar = (step >> 4) % 4, r = ROOT[bar] * (A.intensity === 2 ? .944 : 1), t = nextT;
      if (s % 2 === 0) tone(t, 'sawtooth', r * (s % 8 === 6 ? 1.5 : 1), r, .13, .2, musBus);
      if (A.intensity > 0) { if (s % 4 === 0) tone(t, 'sine', 140, 42, .13, .6, musBus); if (s % 8 === 4) hiss(t, .13, .4, 3200, 'lowpass', musBus); if (s % 2) hiss(t, .03, .12, 9000, 'highpass', musBus); }
      if (s % 2 === 0 || (A.intensity === 2)) { const n = LEAD[(s + bar * 3) % 16]; if ((step >> 6) % 2 || A.intensity !== 1) tone(t, 'square', r * 4 * Math.pow(2, n / 12), r * 4 * Math.pow(2, n / 12), .1, .06, musBus); }
      nextT += sp; step++;
    }
  }
  CD.Audio = A;
})(globalThis.CD = globalThis.CD || {});
