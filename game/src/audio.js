// audio.js — all sound is synthesised with WebAudio; there are no files.
// The context is created lazily on the first user gesture, and in
// screenshot mode nothing here ever starts.

export function createAudio(enabled) {
  let ctx = null;
  let master = null;
  let engineOsc = null;
  let engineGain = null;
  let windSource = null;
  let windGain = null;
  let muted = false;

  function ensure() {
    if (!enabled || ctx) return ctx;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = muted ? 0 : 0.5;
      master.connect(ctx.destination);
      startEngine();
      startWind();
    } catch (err) {
      ctx = null;
    }
    return ctx;
  }

  function noiseBuffer() {
    const len = ctx.sampleRate * 1.2;
    const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    return buffer;
  }

  function startEngine() {
    engineOsc = ctx.createOscillator();
    engineOsc.type = 'sawtooth';
    engineOsc.frequency.value = 55;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 320;
    engineGain = ctx.createGain();
    engineGain.gain.value = 0.0;
    engineOsc.connect(filter);
    filter.connect(engineGain);
    engineGain.connect(master);
    engineOsc.start();
  }

  function startWind() {
    windSource = ctx.createBufferSource();
    windSource.buffer = noiseBuffer();
    windSource.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 700;
    windGain = ctx.createGain();
    windGain.gain.value = 0;
    windSource.connect(filter);
    filter.connect(windGain);
    windGain.connect(master);
    windSource.start();
  }

  function tone(freq, at, dur, type, gainValue) {
    if (!ctx) return;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type || 'sine';
    osc.frequency.value = freq;
    const start = ctx.currentTime + at;
    gain.gain.setValueAtTime(0, start);
    gain.gain.linearRampToValueAtTime(gainValue || 0.22, start + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.001, start + dur);
    osc.connect(gain);
    gain.connect(master);
    osc.start(start);
    osc.stop(start + dur + 0.05);
  }

  return {
    ensure,
    resume() {
      if (ctx && ctx.state === 'suspended') ctx.resume();
    },
    // Called every frame with live flight values.
    updateEngine(plane) {
      if (!ctx || !engineOsc) return;
      const rpm = plane.engineOut ? 0 : plane.throttle;
      const target = 48 + rpm * 68 + plane.speed * 0.22;
      engineOsc.frequency.setTargetAtTime(target, ctx.currentTime, 0.08);
      engineGain.gain.setTargetAtTime(plane.engineOut ? 0.008 : 0.05 + rpm * 0.11, ctx.currentTime, 0.1);
      if (windGain) {
        const wind = Math.min(0.16, plane.speed / 620);
        windGain.gain.setTargetAtTime(plane.onGround ? wind * 0.3 : wind, ctx.currentTime, 0.15);
      }
    },
    ringChime() {
      if (!ensure()) return;
      tone(880, 0, 0.22, 'sine', 0.24);
      tone(1318, 0.09, 0.3, 'sine', 0.2);
    },
    successJingle() {
      if (!ensure()) return;
      tone(523, 0, 0.25, 'triangle', 0.24);
      tone(659, 0.14, 0.25, 'triangle', 0.24);
      tone(784, 0.28, 0.4, 'triangle', 0.26);
      tone(1046, 0.44, 0.55, 'triangle', 0.22);
    },
    thud(strength) {
      if (!ensure()) return;
      tone(72, 0, 0.28, 'sine', Math.min(0.5, 0.2 + strength * 0.04));
      tone(49, 0.02, 0.4, 'sine', 0.3);
    },
    toggleMute() {
      muted = !muted;
      if (master && ctx) master.gain.setTargetAtTime(muted ? 0 : 0.5, ctx.currentTime, 0.03);
      return muted;
    },
    isMuted() {
      return muted;
    },
  };
}
