const SOUND_STORAGE_KEY = 'tetris_iphone_sound_enabled';

export class SoundEffects {
  constructor() {
    this.ctx = null;
    this.enabled = this.loadPref();
  }

  loadPref() {
    try {
      const saved = localStorage.getItem(SOUND_STORAGE_KEY);
      return saved === null ? true : saved === '1';
    } catch {
      return true;
    }
  }

  toggle() {
    this.enabled = !this.enabled;
    try {
      localStorage.setItem(SOUND_STORAGE_KEY, this.enabled ? '1' : '0');
    } catch {
      // ignore storage failure in private mode
    }
    if (this.enabled) {
      this.unlock();
      this.playTone(587.33, 0.06, 'sine', 0.08);
    }
    return this.enabled;
  }

  unlock() {
    if (!this.enabled) return;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  playTone(freq, duration = 0.06, type = 'triangle', volume = 0.08, delay = 0) {
    if (!this.enabled) return;
    this.unlock();
    if (!this.ctx || this.ctx.state !== 'running') return;

    const now = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(volume, now + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  move() {
    this.playTone(300, 0.035, 'triangle', 0.045);
  }

  rotate() {
    this.playTone(460, 0.045, 'sine', 0.06);
  }

  drop() {
    this.playTone(175, 0.075, 'square', 0.06);
  }

  lock() {
    this.playTone(210, 0.045, 'triangle', 0.05);
  }

  hold() {
    this.playTone(392, 0.045, 'sine', 0.055);
    this.playTone(523.25, 0.05, 'sine', 0.055, 0.04);
  }

  clear(count) {
    const notes = count >= 4 ? [523.25, 659.25, 783.99, 1046.5] : [440, 554.37, 659.25];
    notes.slice(0, Math.min(notes.length, count + 1)).forEach((freq, i) => {
      this.playTone(freq, 0.09, 'triangle', 0.085, i * 0.05);
    });
  }

  gameOver() {
    [392, 349.23, 311.13, 261.63].forEach((freq, i) => {
      this.playTone(freq, 0.14, 'sawtooth', 0.06, i * 0.09);
    });
  }
}
