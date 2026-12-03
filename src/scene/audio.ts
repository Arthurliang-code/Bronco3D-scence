export class OverlandAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private windFilter: BiquadFilterNode | null = null;
  private windGain: GainNode | null = null;
  private engineOsc: OscillatorNode | null = null;
  private engineSub: OscillatorNode | null = null;
  private engineGain: GainNode | null = null;
  private enabled = false;

  public setEnabled(on: boolean): void {
    this.enabled = on;
    if (on) {
      this.ensureInitialized();
      if (this.ctx && this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
      if (this.masterGain && this.ctx) {
        this.masterGain.gain.setTargetAtTime(0.24, this.ctx.currentTime, 0.25);
      }
    } else if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(0.0, this.ctx.currentTime, 0.2);
    }
  }

  private ensureInitialized(): void {
    if (this.ctx) return;
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    const ctx = new AudioCtx();
    this.ctx = ctx;

    const master = ctx.createGain();
    master.gain.value = 0;
    master.connect(ctx.destination);
    this.masterGain = master;

    // Procedural ambient wind (filtered pink-ish noise)
    const bufferLen = ctx.sampleRate * 3;
    const noiseBuffer = ctx.createBuffer(1, bufferLen, ctx.sampleRate);
    const data = noiseBuffer.getChannelData(0);
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    for (let i = 0; i < bufferLen; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.997 * b0 + white * 0.029;
      b1 = 0.985 * b1 + white * 0.032;
      b2 = 0.95 * b2 + white * 0.048;
      data[i] = (b0 + b1 + b2 + white * 0.02) * 0.5;
    }

    const noiseSrc = ctx.createBufferSource();
    noiseSrc.buffer = noiseBuffer;
    noiseSrc.loop = true;

    const windFilter = ctx.createBiquadFilter();
    windFilter.type = 'bandpass';
    windFilter.frequency.value = 340;
    windFilter.Q.value = 1.4;
    this.windFilter = windFilter;

    const windGain = ctx.createGain();
    windGain.gain.value = 0.22;
    this.windGain = windGain;

    noiseSrc.connect(windFilter);
    windFilter.connect(windGain);
    windGain.connect(master);
    noiseSrc.start();

    // Subtle warm Bronco V6 rumble
    const engGain = ctx.createGain();
    engGain.gain.value = 0.06;
    const engFilter = ctx.createBiquadFilter();
    engFilter.type = 'lowpass';
    engFilter.frequency.value = 155;

    const osc1 = ctx.createOscillator();
    osc1.type = 'sawtooth';
    osc1.frequency.value = 52;
    const osc2 = ctx.createOscillator();
    osc2.type = 'triangle';
    osc2.frequency.value = 26;

    osc1.connect(engFilter);
    osc2.connect(engFilter);
    engFilter.connect(engGain);
    engGain.connect(master);
    osc1.start();
    osc2.start();

    this.engineOsc = osc1;
    this.engineSub = osc2;
    this.engineGain = engGain;
  }

  public update(biomeProgress: number, isCruising: boolean): void {
    if (!this.enabled || !this.ctx) return;
    const t = this.ctx.currentTime;
    // Desert wind is drier and mid-band (320Hz); forest canopy breeze is airier (620Hz)
    if (this.windFilter) {
      const targetFreq = 310 + biomeProgress * 320;
      this.windFilter.frequency.setTargetAtTime(targetFreq, t, 0.2);
    }
    if (this.windGain) {
      this.windGain.gain.setTargetAtTime(0.18 + (isCruising ? 0.08 : 0), t, 0.3);
    }
    if (this.engineOsc && this.engineSub && this.engineGain) {
      const baseHz = isCruising ? 66 : 44;
      this.engineOsc.frequency.setTargetAtTime(baseHz, t, 0.25);
      this.engineSub.frequency.setTargetAtTime(baseHz * 0.5, t, 0.25);
      this.engineGain.gain.setTargetAtTime(isCruising ? 0.075 : 0.035, t, 0.25);
    }
  }

  public triggerTransferSweep(toForest: boolean): void {
    if (!this.enabled || !this.ctx || !this.masterGain) return;
    const t = this.ctx.currentTime;

    // Ethereal resonant harmonic shimmer sweep
    const osc = this.ctx.createOscillator();
    const osc2 = this.ctx.createOscillator();
    const filter = this.ctx.createBiquadFilter();
    const gain = this.ctx.createGain();

    osc.type = 'sine';
    osc2.type = 'triangle';
    const startFreq = toForest ? 196 : 293.66;
    const endFreq = toForest ? 293.66 : 196;
    osc.frequency.setValueAtTime(startFreq, t);
    osc.frequency.exponentialRampToValueAtTime(endFreq, t + 1.8);
    osc2.frequency.setValueAtTime(startFreq * 1.5, t);
    osc2.frequency.exponentialRampToValueAtTime(endFreq * 1.5, t + 1.8);

    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(320, t);
    filter.frequency.exponentialRampToValueAtTime(1600, t + 0.9);
    filter.frequency.exponentialRampToValueAtTime(420, t + 2.2);

    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.linearRampToValueAtTime(0.16, t + 0.45);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 2.3);

    osc.connect(filter);
    osc2.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);

    osc.start(t);
    osc2.start(t);
    osc.stop(t + 2.35);
    osc2.stop(t + 2.35);
  }

  public dispose(): void {
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
    }
  }
}
