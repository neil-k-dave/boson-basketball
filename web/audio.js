export class SoundFX {
  constructor() {
    this.ctx = null;
    this.muted = false;
  }

  // Browsers require a user click/keypress before starting audio
  unlock() {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx) this.ctx = new AudioCtx();
    }
    if (this.ctx && this.ctx.state === "suspended") {
      this.ctx.resume();
    }
  }

  toggleMute() {
    this.muted = !this.muted;
    return this.muted;
  }

  _tone(freq, endFreq, duration, type = "sine", volume = 0.12, delay = 0) {
    if (this.muted || !this.ctx) return;
    const now = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (endFreq !== null) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), now + duration);
    }
    gain.gain.setValueAtTime(volume, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + duration);
  }

  playLaunch() {
    this._tone(240, 520, 0.12, "triangle", 0.1);
  }

  playPlace(isAttractor = true) {
    const f = isAttractor ? 520 : 340;
    this._tone(f, f * 1.15, 0.06, "sine", 0.08);
  }

  playDelete() {
    this._tone(300, 140, 0.07, "sine", 0.07);
  }

  playBounce(speed = 6.0) {
    // Scale pitch softly between ~180Hz and ~640Hz based on particle speed
    const norm = Math.min(1, Math.max(0, speed / 12.0));
    const base = 180 + norm * 460;
    this._tone(base, base * 0.55, 0.09, "triangle", 0.08 + norm * 0.07);
  }

  playScore() {
    // Crisp major triad chime
    this._tone(523.25, null, 0.28, "sine", 0.11, 0.00); // C5
    this._tone(659.25, null, 0.28, "sine", 0.11, 0.08); // E5
    this._tone(783.99, null, 0.40, "sine", 0.13, 0.16); // G5
  }
}
