// Tuned values from sound_tuner.html
const TUNING = {
  turnSensitivity: 0.14,
  turnAttack: 0.3,
  turnRecovery: 0.38,
  maxDipDepth: 0.35,
  ignoreBounceAngle: 1.1,

  minFreq: 210,
  maxFreqAdd: 620,
  minVol: 0,
  maxVolAdd: 0.045,
  panStrength: 0.85,

  swishSnapVol: 0.45,
  swishBodyVol: 0,
  swishDuration: 0.5,
  swishStartFreq: 1225,
  swishPeakFreq: 2775,
  swishEndFreq: 1600,
  swishQ: 6,
  swishLowpass: 3750,
  swishDip: 0.9,

  // Ambient field hum (active whenever >= 1 charge is on the field)
  humVol: 0.05,
  humVolPerEmitter: 0.016,
  humMaxVol: 0.085,
  humBaseFreq: 75,
  humFilterCutoff: 170,
  humPulseRate: 1.5,
  humPulseDepth: 0.012,
};

export class SoundFX {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.pinkBuffer = null;
    this.whiteBuffer = null;

    this.whooshGain = null;
    this.whooshFilter = null;
    this.whooshPanner = null;
    this.prevHeading = null;
    this.smoothedTurn = 0;

    // Ambient field hum nodes
    this.humOsc = null;
    this.humFilter = null;
    this.humGain = null;
    this.humLfo = null;
    this.humLfoGain = null;
  }

  unlock() {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();
      this._initNoiseBuffers();
      this._initContinuousAudio();
    }
    if (this.ctx && this.ctx.state === "suspended") {
      this.ctx.resume();
    }
  }

  _initNoiseBuffers() {
    const sampleRate = this.ctx.sampleRate;
    const length = sampleRate * 3;

    this.whiteBuffer = this.ctx.createBuffer(1, length, sampleRate);
    const wData = this.whiteBuffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      wData[i] = Math.random() * 2 - 1;
    }

    this.pinkBuffer = this.ctx.createBuffer(1, length, sampleRate);
    const pData = this.pinkBuffer.getChannelData(0);
    let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.99886 * b0 + white * 0.0555179;
      b1 = 0.99332 * b1 + white * 0.0750759;
      b2 = 0.96900 * b2 + white * 0.1538520;
      b3 = 0.86650 * b3 + white * 0.3104856;
      b4 = 0.55000 * b4 + white * 0.5329522;
      b5 = -0.7616 * b5 - white * 0.0168980;
      pData[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.08;
      b6 = white * 0.115926;
    }
  }

  _initContinuousAudio() {
    // 1. Pink-noise wind
    const noiseSrc = this.ctx.createBufferSource();
    noiseSrc.buffer = this.pinkBuffer;
    noiseSrc.loop = true;

    this.whooshFilter = this.ctx.createBiquadFilter();
    this.whooshFilter.type = "bandpass";
    this.whooshFilter.frequency.value = 320;
    this.whooshFilter.Q.value = 0.75;

    const soften = this.ctx.createBiquadFilter();
    soften.type = "lowpass";
    soften.frequency.value = 1450;

    this.whooshGain = this.ctx.createGain();
    this.whooshGain.gain.value = 0.0;

    if (this.ctx.createStereoPanner) {
      this.whooshPanner = this.ctx.createStereoPanner();
      this.whooshPanner.pan.value = 0;
    }

    noiseSrc.connect(this.whooshFilter);
    this.whooshFilter.connect(soften);
    soften.connect(this.whooshGain);
    if (this.whooshPanner) {
      this.whooshGain.connect(this.whooshPanner);
      this.whooshPanner.connect(this.ctx.destination);
    } else {
      this.whooshGain.connect(this.ctx.destination);
    }
    noiseSrc.start();

    // 2. Dull ambient field hum
    this.humOsc = this.ctx.createOscillator();
    this.humOsc.type = "triangle";
    this.humOsc.frequency.value = TUNING.humBaseFreq;

    this.humFilter = this.ctx.createBiquadFilter();
    this.humFilter.type = "lowpass";
    this.humFilter.frequency.value = TUNING.humFilterCutoff;

    this.humGain = this.ctx.createGain();
    this.humGain.gain.value = 0.0;

    this.humLfo = this.ctx.createOscillator();
    this.humLfo.type = "sine";
    this.humLfo.frequency.value = TUNING.humPulseRate;

    this.humLfoGain = this.ctx.createGain();
    this.humLfoGain.gain.value = TUNING.humPulseDepth;

    this.humLfo.connect(this.humLfoGain);
    this.humLfoGain.connect(this.humGain.gain);

    this.humOsc.connect(this.humFilter);
    this.humFilter.connect(this.humGain);
    this.humGain.connect(this.ctx.destination);

    this.humOsc.start();
    this.humLfo.start();
  }

  toggleMute() {
    this.muted = !this.muted;
    if (this.muted) {
      this.stopContinuous();
      this.updateFieldHum(0, false);
    }
    return this.muted;
  }

  // Call every frame in PLAY or EDITOR mode
  updateFieldHum(emitterCount, active = true) {
    if (!this.ctx || !this.humGain) return;
    const now = this.ctx.currentTime;
    if (this.muted || !active || emitterCount <= 0) {
      this.humGain.gain.setTargetAtTime(0.0, now, 0.12);
      this.humLfoGain.gain.setTargetAtTime(0.0, now, 0.12);
      return;
    }

    const vol = Math.min(
      TUNING.humMaxVol,
      TUNING.humVol + Math.max(0, emitterCount - 1) * TUNING.humVolPerEmitter
    );
    this.humOsc.frequency.setTargetAtTime(TUNING.humBaseFreq, now, 0.1);
    this.humFilter.frequency.setTargetAtTime(TUNING.humFilterCutoff, now, 0.1);
    this.humLfo.frequency.setTargetAtTime(TUNING.humPulseRate, now, 0.1);
    this.humLfoGain.gain.setTargetAtTime(
      Math.min(vol * 0.6, TUNING.humPulseDepth),
      now,
      0.12
    );
    this.humGain.gain.setTargetAtTime(vol, now, 0.15);
  }

  updateMotion(vx, vy, active = false) {
    if (!this.ctx || !this.whooshGain) return;
    const now = this.ctx.currentTime;
    if (this.muted || !active) {
      this.stopContinuous();
      return;
    }

    const speed = Math.hypot(vx, vy);
    const norm = Math.min(1, Math.max(0, speed / 12.0));

    let rawTurn = 0;
    if (speed > 0.25) {
      const heading = Math.atan2(vy, vx);
      if (this.prevHeading !== null) {
        let delta = heading - this.prevHeading;
        while (delta > Math.PI) delta -= Math.PI * 2;
        while (delta < -Math.PI) delta += Math.PI * 2;
        const absDelta = Math.abs(delta);
        if (absDelta < TUNING.ignoreBounceAngle) {
          rawTurn = Math.min(1, absDelta / TUNING.turnSensitivity);
        }
      }
      this.prevHeading = heading;
    } else {
      this.prevHeading = null;
    }

    const coeff = rawTurn > this.smoothedTurn ? TUNING.turnAttack : TUNING.turnRecovery;
    this.smoothedTurn += (rawTurn - this.smoothedTurn) * coeff;

    const dip = 1.0 - this.smoothedTurn * TUNING.maxDipDepth;
    const targetFreq = (TUNING.minFreq + norm * TUNING.maxFreqAdd) * (0.65 + dip * 0.35);
    const targetVol = (TUNING.minVol + norm * TUNING.maxVolAdd) * dip;

    this.whooshFilter.frequency.setTargetAtTime(targetFreq, now, 0.03);
    this.whooshGain.gain.setTargetAtTime(targetVol, now, 0.03);

    if (this.whooshPanner) {
      const pan = Math.max(-TUNING.panStrength, Math.min(TUNING.panStrength, (vx / 10.0) * TUNING.panStrength));
      this.whooshPanner.pan.setTargetAtTime(pan, now, 0.05);
    }
  }

  stopContinuous() {
    if (!this.ctx || !this.whooshGain) return;
    this.prevHeading = null;
    this.smoothedTurn = 0;
    const now = this.ctx.currentTime;
    this.whooshGain.gain.setTargetAtTime(0.0, now, 0.06);
    if (this.whooshPanner) {
      this.whooshPanner.pan.setTargetAtTime(0, now, 0.08);
    }
  }

  _tone(freq, endFreq, duration, type = "sine", volume = 0.12, delay = 0) {
    if (this.muted || !this.ctx || volume <= 0) return;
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
    this._tone(240, 520, 0.12, "triangle", 0.07);
  }

  playPlace(isAttractor = true) {
    const base = isAttractor ? 92 : 68;
    this._tone(base, base * 1.12, 0.18, "triangle", 0.09);
  }

  playDelete() {
    this._tone(260, 120, 0.08, "sine", 0.06);
  }

  playBounce(speed = 6.0) {
    const norm = Math.min(1, Math.max(0, speed / 12.0));
    const base = 180 + norm * 420;
    this._tone(base, base * 0.55, 0.08, "triangle", 0.07 + norm * 0.06);
  }

  playScore() {
    this.stopContinuous();
    if (this.muted || !this.ctx || !this.pinkBuffer) return;

    const now = this.ctx.currentTime;
    const dur = TUNING.swishDuration;

    this._tone(220, 85, 0.06, "triangle", TUNING.swishBodyVol, 0.01);

    const src = this.ctx.createBufferSource();
    src.buffer = this.pinkBuffer;
    src.loop = true;

    const bp = this.ctx.createBiquadFilter();
    bp.type = "bandpass";
    bp.Q.value = TUNING.swishQ;
    bp.frequency.setValueAtTime(TUNING.swishStartFreq, now);
    bp.frequency.exponentialRampToValueAtTime(TUNING.swishPeakFreq, now + dur * 0.35);
    bp.frequency.exponentialRampToValueAtTime(TUNING.swishEndFreq, now + dur);

    const lp = this.ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.value = TUNING.swishLowpass;

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(TUNING.swishSnapVol * 0.75, now + 0.018);
    g.gain.linearRampToValueAtTime(TUNING.swishSnapVol * TUNING.swishDip, now + 0.045);
    g.gain.linearRampToValueAtTime(TUNING.swishSnapVol, now + 0.072);
    g.gain.exponentialRampToValueAtTime(0.0001, now + dur);

    src.connect(bp);
    bp.connect(lp);
    lp.connect(g);
    g.connect(this.ctx.destination);
    src.start(now);
    src.stop(now + dur + 0.02);
  }
}
