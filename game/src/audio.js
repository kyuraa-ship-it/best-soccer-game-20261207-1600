// Original match sounds synthesized with WebAudio: whistle, boot on ball,
// the post's clang, a keeper's parry and the goal cheer. The context is
// created lazily on the first user gesture; every call is guarded so the
// game runs silently where audio is unavailable.

export function createAudio() {
  let ctx = null;
  let master = null;

  function ensure() {
    if (ctx) {
      if (ctx.state === 'suspended') ctx.resume();
      return true;
    }
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return false;
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = 0.16;
      master.connect(ctx.destination);
      return true;
    } catch {
      return false;
    }
  }

  function tone(freq, dur, type, gainValue, slideTo) {
    if (!ensure()) return;
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    gain.gain.setValueAtTime(gainValue, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + dur);
    osc.connect(gain);
    gain.connect(master);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }

  function noise(dur, gainValue, filterFreq) {
    if (!ensure()) return;
    const t = ctx.currentTime;
    const length = Math.max(1, Math.floor(ctx.sampleRate * dur));
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) data[i] = Math.random() * 2 - 1;
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = filterFreq;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(gainValue, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + dur);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(master);
    src.start(t);
  }

  function whistle(long) {
    if (!ensure()) return;
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(2350, t);
    // The pea rattle: a fast tremolo on the gain.
    const lfo = ctx.createOscillator();
    const lfoGain = ctx.createGain();
    lfo.frequency.value = 38;
    lfoGain.gain.value = 0.05;
    lfo.connect(lfoGain);
    lfoGain.connect(gain.gain);
    gain.gain.setValueAtTime(0.09, t);
    const dur = long ? 0.85 : 0.32;
    gain.gain.setValueAtTime(0.09, t + dur - 0.05);
    gain.gain.exponentialRampToValueAtTime(0.001, t + dur);
    osc.connect(gain);
    gain.connect(master);
    osc.start(t);
    lfo.start(t);
    osc.stop(t + dur + 0.02);
    lfo.stop(t + dur + 0.02);
  }

  function playEvent(name) {
    switch (name) {
      case 'whistle_start':
        whistle(false);
        break;
      case 'whistle_end':
        whistle(true);
        setTimeout(() => whistle(true), 260);
        break;
      case 'kick':
        tone(150, 0.12, 'sine', 0.5, 55);
        noise(0.06, 0.12, 900);
        break;
      case 'dragon':
        tone(180, 0.3, 'sawtooth', 0.3, 720);
        tone(120, 0.16, 'sine', 0.55, 48);
        noise(0.22, 0.16, 1600);
        break;
      case 'pass':
        tone(200, 0.08, 'sine', 0.3, 90);
        break;
      case 'bounce':
        tone(260, 0.06, 'triangle', 0.18, 180);
        break;
      case 'post':
        tone(1180, 0.4, 'triangle', 0.3, 1150);
        tone(1770, 0.25, 'sine', 0.14, 1700);
        break;
      case 'save':
        noise(0.14, 0.3, 700);
        tone(320, 0.12, 'triangle', 0.25, 190);
        break;
      case 'steal':
      case 'control':
      case 'claim':
        tone(420, 0.06, 'triangle', 0.16, 300);
        break;
      case 'lunge':
        noise(0.1, 0.1, 500);
        break;
      case 'corner':
      case 'goalkick':
        tone(520, 0.1, 'triangle', 0.18, 430);
        break;
      case 'golden':
        tone(660, 0.16, 'triangle', 0.25);
        setTimeout(() => tone(880, 0.22, 'triangle', 0.25), 140);
        break;
      case 'goal':
        noise(0.9, 0.32, 1200);
        tone(523, 0.18, 'triangle', 0.3);
        setTimeout(() => tone(659, 0.18, 'triangle', 0.3), 130);
        setTimeout(() => tone(784, 0.3, 'triangle', 0.32), 260);
        break;
      case 'foul':
        whistle(false);
        setTimeout(() => whistle(false), 180);
        break;
      case 'replay':
        noise(0.35, 0.12, 900);
        tone(392, 0.2, 'sine', 0.14, 523);
        break;
      case 'trophy':
        noise(1.2, 0.3, 1300);
        [523, 659, 784, 1046].forEach((f, i) =>
          setTimeout(() => tone(f, 0.34, 'triangle', 0.3), i * 150),
        );
        break;
      default:
        break;
    }
  }

  return { playEvent, unlock: ensure };
}
