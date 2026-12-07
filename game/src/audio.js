// Tiny synthesised sound for the Halcyon Reach: no audio files, no
// network — every blip is an oscillator started by the game itself.
// Muted by default until the player interacts (browsers block audio
// before a gesture); M toggles it.

export function createAudio() {
  return { ctx: null, muted: false };
}

function ensureCtx(audio) {
  if (audio.ctx) return audio.ctx;
  try {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    audio.ctx = new AC();
    return audio.ctx;
  } catch {
    return null;
  }
}

/** A short tone: frequency in Hz, seconds long, `type` an oscillator type. */
export function beep(audio, freq, seconds = 0.12, type = 'sine', gain = 0.05) {
  if (audio.muted) return;
  const ctx = ensureCtx(audio);
  if (!ctx || ctx.state === 'suspended') return;
  try {
    const osc = ctx.createOscillator();
    const amp = ctx.createGain();
    osc.type = type;
    osc.frequency.value = freq;
    amp.gain.setValueAtTime(gain, ctx.currentTime);
    amp.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + seconds);
    osc.connect(amp);
    amp.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + seconds);
  } catch {
    // Sound is garnish; a failure never stops the game.
  }
}

export function playDiscovery(audio) {
  beep(audio, 523.25, 0.14, 'sine', 0.06);
  setTimeout(() => beep(audio, 783.99, 0.22, 'sine', 0.06), 120);
}

export function playClick(audio) {
  beep(audio, 660, 0.06, 'triangle', 0.04);
}

export function playAlarm(audio) {
  beep(audio, 180, 0.2, 'sawtooth', 0.05);
}

export function playDock(audio) {
  beep(audio, 392, 0.12, 'sine', 0.05);
  setTimeout(() => beep(audio, 523.25, 0.18, 'sine', 0.05), 110);
}
