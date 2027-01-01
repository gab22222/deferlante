// All the sound is made on the spot from filtered noise: the sea, the rush of the board, the tube, the splashes.
export function createAudio() {
  let C = null, out, N, on = true, nodes = {}, said = -1; const A = {
    get on() { return on; },
    unlock() {
      if (C) { if (C.state !== 'running') C.resume?.(); return; } const K = window.AudioContext || window.webkitAudioContext; if (!K) return; try { C = new K(); } catch { return; }
      out = C.createGain(); out.gain.value = on ? .9 : 0; const comp = C.createDynamicsCompressor(); comp.threshold.value = -16; comp.ratio.value = 5; out.connect(comp); comp.connect(C.destination);
      N = C.createBuffer(1, C.sampleRate * 3, C.sampleRate); const d = N.getChannelData(0); let b0 = 0, b1 = 0, b2 = 0; for (let i = 0; i < d.length; i++) { const w = Math.random() * 2 - 1; b0 = .997 * b0 + w * .029; b1 = .985 * b1 + w * .032; b2 = .95 * b2 + w * .048; d[i] = (b0 + b1 + b2 + w * .05) * 1.5; } const f = C.sampleRate * .2 | 0; for (let i = 0; i < f; i++) { const k = i / f; d[i] = d[i] * k + d[d.length - f + i] * (1 - k); }
      const loop = (type, freq, q, g, rate = 1) => { const s = C.createBufferSource(); s.buffer = N; s.loop = true; s.loopEnd = 2.8; s.playbackRate.value = rate; const F = C.createBiquadFilter(); F.type = type; F.frequency.value = freq; F.Q.value = q; const G = C.createGain(); G.gain.value = g; s.connect(F); F.connect(G); G.connect(out); s.start(0, Math.random() * 2); return { F, G }; };
      nodes = { sea: loop('lowpass', 420, .3, .22, .7), roar: loop('lowpass', 170, .8, 0, .6), rush: loop('bandpass', 1100, .5, 0, 1.1), hiss: loop('highpass', 3200, .3, 0, 1.4), tube: loop('bandpass', 260, 2.2, 0, .8), wind: loop('bandpass', 620, 1.1, 0, 1) }; C.resume?.();
    },
    mute(v) { on = !v; if (C) out.gain.setTargetAtTime(on ? .9 : 0, C.currentTime, .05); },
    hush(v) { if (C) out.gain.setTargetAtTime(on && !v ? .9 : 0, C.currentTime, .12); },
    set({ speed, lean, tube, air, near }) {                     // twenty times a second is plenty
      if (!C || Math.abs(C.currentTime - said) < .045) return; const t = said = C.currentTime, s = Math.min(1, speed / 24), q = (n, g, f) => { nodes[n].G.gain.setTargetAtTime(g, t, .09); if (f) nodes[n].F.frequency.setTargetAtTime(f, t, .12); }, w = 1 - air;
      q('rush', w * (.05 + .30 * s * s) * (1 - .4 * tube), 700 + 1500 * s); q('hiss', w * (.015 + .20 * lean * s)); q('roar', .10 + .65 * near * near, 130 + 90 * near); q('tube', tube * .55, 230 + 90 * s); q('wind', air * .34 * (.4 + s), 420 + 700 * s); q('sea', .22 * (1 - .5 * tube));
    },
    event(kind, k = 1) {
      if (!C) return; const t = C.currentTime, burst = (type, f0, f1, len, g) => { const s = C.createBufferSource(); s.buffer = N; const F = C.createBiquadFilter(); F.type = type; F.frequency.setValueAtTime(f0, t); F.frequency.exponentialRampToValueAtTime(f1, t + len); const G = C.createGain(); G.gain.setValueAtTime(0, t); G.gain.linearRampToValueAtTime(g, t + .015); G.gain.exponentialRampToValueAtTime(.001, t + len); s.connect(F); F.connect(G); G.connect(out); s.start(t, Math.random() * 2, len + .05); };
      const tone = (f, at, len, g) => { const o = C.createOscillator(), G = C.createGain(); o.type = 'sine'; o.frequency.value = f; G.gain.setValueAtTime(0, t + at); G.gain.linearRampToValueAtTime(g, t + at + .008); G.gain.exponentialRampToValueAtTime(.0008, t + at + len); o.connect(G); G.connect(out); o.start(t + at); o.stop(t + at + len + .02); };
      if (kind === 'spin') { burst('bandpass', 340, 1500, .42, .55 * k); } else if (kind === 'jump') burst('bandpass', 500, 2600, .45, .5 * k); else if (kind === 'land') { burst('lowpass', 1800, 180, .8, 1.1 * k); burst('highpass', 2600, 1200, .6, .35 * k); } else if (kind === 'fall') { burst('lowpass', 2400, 90, 1.8, 1.4); burst('bandpass', 1500, 300, 1.2, .5); }
      else if (kind === 'trick') { const S = [523, 587, 659, 784, 880, 1047, 1175, 1319], i = Math.min(7, k | 0); tone(S[i], 0, .35, .10); tone(S[i] * 1.5, .06, .4, .06); }
    },
  }; return A;
}
