// Synthesized sound only: short oscillator and noise envelopes through WebAudio,
// no audio files, no network. The context is created lazily on the first user
// gesture (autoplay policy); every method is a no-op until then and in ?shot= mode
// the game never initialises audio, so screenshots are silent.

export function createAudio() {
  let ctx = null;
  let master = null;
  let engineOsc = null;
  let engineGain = null;
  let engineFilter = null;
  let driftNoise = null;
  let driftGain = null;
  let driftFilter = null;
  let muted = false;
  let noiseBuffer = null;

  function ensure() {
    if (ctx) return true;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return false;
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = 0.25;
      master.connect(ctx.destination);
      const len = Math.floor(ctx.sampleRate * 1);
      noiseBuffer = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = noiseBuffer.getChannelData(0);
      // Deterministic white noise (fixed-seed LCG), never Math.random: the audio
      // must not touch the world's seeded stream or the screenshot determinism.
      let s = 123456789;
      for (let i = 0; i < len; i += 1) {
        s = (Math.imul(s, 1103515245) + 12345) | 0;
        data[i] = (s / 2147483648) - 1;
      }
      engineOsc = ctx.createOscillator();
      engineOsc.type = 'sawtooth';
      engineOsc.frequency.value = 70;
      engineFilter = ctx.createBiquadFilter();
      engineFilter.type = 'lowpass';
      engineFilter.frequency.value = 800;
      engineGain = ctx.createGain();
      engineGain.gain.value = 0;
      engineOsc.connect(engineFilter);
      engineFilter.connect(engineGain);
      engineGain.connect(master);
      engineOsc.start();
      driftNoise = ctx.createBufferSource();
      driftNoise.buffer = noiseBuffer;
      driftNoise.loop = true;
      driftFilter = ctx.createBiquadFilter();
      driftFilter.type = 'bandpass';
      driftFilter.frequency.value = 1400;
      driftGain = ctx.createGain();
      driftGain.gain.value = 0;
      driftNoise.connect(driftFilter);
      driftFilter.connect(driftGain);
      driftGain.connect(master);
      driftNoise.start();
    } catch {
      ctx = null;
      return false;
    }
    return true;
  }

  function tone(freq, dur, type, gain, slideTo, delay) {
    if (!ctx || muted) return;
    const t0 = ctx.currentTime + (delay || 0);
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t0 + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t0);
    g.gain.linearRampToValueAtTime(gain, t0 + 0.01);
    g.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
    osc.connect(g);
    g.connect(master);
    osc.start(t0);
    osc.stop(t0 + dur + 0.05);
  }

  function noiseBurst(dur, filterFreq, gain, sweepTo) {
    if (!ctx || muted || !noiseBuffer) return;
    const t0 = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(filterFreq, t0);
    if (sweepTo) filter.frequency.exponentialRampToValueAtTime(sweepTo, t0 + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(gain, t0);
    g.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
    src.connect(filter);
    filter.connect(g);
    g.connect(master);
    src.start(t0);
    src.stop(t0 + dur + 0.05);
  }

  return {
    ensure,
    setMuted(value) {
      muted = value;
      if (master) master.gain.value = value ? 0 : 0.25;
    },
    isMuted() { return muted; },
    /** Continuous engine hum: pitch rises with speed. Call once per frame. */
    engine(speedRatio) {
      if (!ctx || muted || !engineGain) return;
      engineOsc.frequency.setTargetAtTime(70 + 130 * speedRatio, ctx.currentTime, 0.05);
      engineGain.gain.setTargetAtTime(speedRatio > 0.02 ? 0.08 : 0, ctx.currentTime, 0.1);
    },
    driftStart() {
      if (!ctx || muted || !driftGain) return;
      driftGain.gain.setTargetAtTime(0.18, ctx.currentTime, 0.06);
    },
    driftStop() {
      if (!ctx || muted || !driftGain) return;
      driftGain.gain.setTargetAtTime(0, ctx.currentTime, 0.1);
    },
    slipstream() {
      noiseBurst(0.18, 900, 0.2, 2400);
      tone(880, 0.12, 'sine', 0.12);
    },
    scrape() {
      noiseBurst(0.12, 1200, 0.25);
      tone(110, 0.15, 'square', 0.15, 55);
    },
    countdownBeep() { tone(440, 0.12, 'square', 0.15); },
    goChord() {
      tone(523, 0.25, 'sine', 0.18);
      tone(784, 0.25, 'sine', 0.18);
    },
    earlyBrake() { tone(660, 0.1, 'sine', 0.15, 990); },
    overtake() { tone(784, 0.08, 'sine', 0.15); },
    lapChime() {
      tone(523, 0.1, 'sine', 0.15);
      tone(784, 0.1, 'sine', 0.15, null, 0.08);
    },
    finishFanfare() {
      const notes = [392, 523, 659, 784];
      notes.forEach((f, i) => tone(f, 0.15, 'sine', 0.18, null, i * 0.1));
    },
    click() { tone(700, 0.05, 'square', 0.12); },
  };
}
