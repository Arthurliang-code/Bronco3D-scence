import {
  DADAO_POWERTRAIN_MAP,
  GOAT_MODE_MAP,
  type BiomeTarget,
  type DadaoPowertrainId,
  type GoatModeId,
  type VehicleId,
} from '../types/scene';
import type { PropColliderKind } from './biomeProps';
import type { VehicleRigId } from './vehicleRig';

interface EngineLaunchProfile {
  startHz: number;
  peakHz: number;
  settleHz: number;
  riseTime: number;
  holdEnd: number;
  duration: number;
  peakGain: number;
  subRatio: number;
  subGain: number;
  harmRatio: number;
  harmGain: number;
  filterStartHz: number;
  filterPeakHz: number;
  filterSettleHz: number;
  filterQ: number;
  intakeStartHz: number;
  intakePeakHz: number;
  intakeSettleHz: number;
  intakeQ: number;
  intakeGain: number;
  noiseDur: number;
  pulseHz: number;
  pulseDepth: number;
}

const ENGINE_LAUNCH_PROFILES: Record<'bronco' | 'dadaoDiesel' | 'dadaoGas', EngineLaunchProfile> = {
  bronco: {
    startHz: 68,
    peakHz: 118,
    settleHz: 82,
    riseTime: 0.16,
    holdEnd: 0.11,
    duration: 0.5,
    peakGain: 0.46,
    subRatio: 0.5,
    subGain: 0.5,
    harmRatio: 1.5,
    harmGain: 0.2,
    filterStartHz: 380,
    filterPeakHz: 760,
    filterSettleHz: 430,
    filterQ: 1.3,
    intakeStartHz: 680,
    intakePeakHz: 1150,
    intakeSettleHz: 760,
    intakeQ: 0.9,
    intakeGain: 0.1,
    noiseDur: 0.36,
    pulseHz: 0,
    pulseDepth: 0,
  },
  dadaoDiesel: {
    startHz: 52,
    peakHz: 86,
    settleHz: 64,
    riseTime: 0.18,
    holdEnd: 0.13,
    duration: 0.54,
    peakGain: 0.5,
    subRatio: 0.5,
    subGain: 0.7,
    harmRatio: 1.5,
    harmGain: 0.14,
    filterStartHz: 240,
    filterPeakHz: 440,
    filterSettleHz: 280,
    filterQ: 1.55,
    intakeStartHz: 480,
    intakePeakHz: 760,
    intakeSettleHz: 520,
    intakeQ: 0.85,
    intakeGain: 0.075,
    noiseDur: 0.38,
    pulseHz: 10.5,
    pulseDepth: 0.08,
  },
  dadaoGas: {
    startHz: 74,
    peakHz: 138,
    settleHz: 90,
    riseTime: 0.14,
    holdEnd: 0.1,
    duration: 0.47,
    peakGain: 0.42,
    subRatio: 0.5,
    subGain: 0.4,
    harmRatio: 1.5,
    harmGain: 0.24,
    filterStartHz: 520,
    filterPeakHz: 1050,
    filterSettleHz: 600,
    filterQ: 1.15,
    intakeStartHz: 820,
    intakePeakHz: 1450,
    intakeSettleHz: 920,
    intakeQ: 0.95,
    intakeGain: 0.12,
    noiseDur: 0.32,
    pulseHz: 0,
    pulseDepth: 0,
  },
};

export class OverlandAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private sharedNoiseBuffer: AudioBuffer | null = null;

  // Ambient wind
  private windSrc: AudioBufferSourceNode | null = null;
  private windFilter: BiquadFilterNode | null = null;
  private windGain: GainNode | null = null;

  // Vehicle engine oscillators & harmonics
  private engineOsc: OscillatorNode | null = null;
  private engineSub: OscillatorNode | null = null;
  private engineHarm: OscillatorNode | null = null;
  private engineFilter: BiquadFilterNode | null = null;
  private engineGain: GainNode | null = null;

  // Road surface tire & drift noise
  private tireSrc: AudioBufferSourceNode | null = null;
  private tireFilter: BiquadFilterNode | null = null;
  private tireGain: GainNode | null = null;

  // Campfire crackle loop
  private campSrc: AudioBufferSourceNode | null = null;
  private campfireGain: GainNode | null = null;

  private enabled = false;
  private paused = false;
  private ambientInitialized = false;
  private vehicleProfile: VehicleRigId = 'bronco';
  private dadaoPowertrain: DadaoPowertrainId = 'diesel-25t';
  private lastHornTime = 0;
  private lastSolidCollisionTime = 0;
  private lastBrushCollisionTime = 0;
  private lastEngineLaunchTime = -Infinity;

  public setVehicleProfile(id: VehicleRigId): void {
    this.vehicleProfile = id;
  }

  /** Tunes the Dadao engine synth between 蓝焰 MAX 2.5T 柴油 and 2.3T 汽油 */
  public setDadaoPowertrain(pt: DadaoPowertrainId): void {
    this.dadaoPowertrain = pt;
  }

  public setEnabled(on: boolean): void {
    this.enabled = on;
    if (on) {
      this.ensureContext();
      this.ensureAmbientLoops();
      if (this.ctx && !this.paused && this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
      if (this.masterGain && this.ctx) {
        this.masterGain.gain.setTargetAtTime(0.24, this.ctx.currentTime, 0.25);
      }
    } else if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(0.0, this.ctx.currentTime, 0.2);
    }
  }

  public setPaused(paused: boolean): void {
    this.paused = paused;
    if (!this.ctx) return;
    if (paused) {
      if (this.ctx.state === 'running') {
        void this.ctx.suspend();
      }
    } else if (this.enabled && this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
  }

  private ensureContext(): void {
    if (this.ctx) return;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    const ctx = new AudioCtx();
    this.ctx = ctx;

    const master = ctx.createGain();
    master.gain.value = 0;
    master.connect(ctx.destination);
    this.masterGain = master;
  }

  private ensureNoiseBuffer(ctx: AudioContext): AudioBuffer {
    if (this.sharedNoiseBuffer) return this.sharedNoiseBuffer;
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
    this.sharedNoiseBuffer = noiseBuffer;
    return noiseBuffer;
  }

  private ensureAmbientLoops(): void {
    if (this.ambientInitialized || !this.ctx || !this.masterGain) return;
    this.ambientInitialized = true;
    const ctx = this.ctx;
    const master = this.masterGain;

    // 1. Procedural pink-ish noise buffer shared by ambient wind, tire rumble & collision scrape
    const noiseBuffer = this.ensureNoiseBuffer(ctx);

    // Wind channel
    const windSrc = ctx.createBufferSource();
    windSrc.buffer = noiseBuffer;
    windSrc.loop = true;

    const windFilter = ctx.createBiquadFilter();
    windFilter.type = 'bandpass';
    windFilter.frequency.value = 340;
    windFilter.Q.value = 1.4;
    this.windFilter = windFilter;

    const windGain = ctx.createGain();
    windGain.gain.value = 0.2;
    this.windGain = windGain;

    windSrc.connect(windFilter);
    windFilter.connect(windGain);
    windGain.connect(master);
    windSrc.start();
    this.windSrc = windSrc;

    // 2. Road surface tire / sand / mud / snow / drift slide noise channel
    const tireSrc = ctx.createBufferSource();
    tireSrc.buffer = noiseBuffer;
    tireSrc.loop = true;

    const tireFilter = ctx.createBiquadFilter();
    tireFilter.type = 'bandpass';
    tireFilter.frequency.value = 620;
    tireFilter.Q.value = 0.85;
    this.tireFilter = tireFilter;

    const tireGain = ctx.createGain();
    tireGain.gain.value = 0.0;
    this.tireGain = tireGain;

    tireSrc.connect(tireFilter);
    tireFilter.connect(tireGain);
    tireGain.connect(master);
    tireSrc.start();
    this.tireSrc = tireSrc;

    // 3. Vehicle engine synth (fundamental + sub torque + throaty 5th harmonic)
    const engGain = ctx.createGain();
    engGain.gain.value = 0.06;

    const engFilter = ctx.createBiquadFilter();
    engFilter.type = 'lowpass';
    engFilter.frequency.value = 185;
    engFilter.Q.value = 1.1;

    const osc1 = ctx.createOscillator();
    osc1.type = 'sawtooth';
    osc1.frequency.value = 54;

    const osc2 = ctx.createOscillator();
    osc2.type = 'triangle';
    osc2.frequency.value = 27;

    const osc3 = ctx.createOscillator();
    osc3.type = 'sawtooth';
    osc3.frequency.value = 81;
    const harmGain = ctx.createGain();
    harmGain.gain.value = 0.32;

    osc1.connect(engFilter);
    osc2.connect(engFilter);
    osc3.connect(harmGain);
    harmGain.connect(engFilter);
    engFilter.connect(engGain);
    engGain.connect(master);

    osc1.start();
    osc2.start();
    osc3.start();

    this.engineOsc = osc1;
    this.engineSub = osc2;
    this.engineHarm = osc3;
    this.engineFilter = engFilter;
    this.engineGain = engGain;

    // 4. Procedural looping campfire crackle & warm flame bed (4-second buffer)
    const crackleLen = ctx.sampleRate * 4;
    const crackleBuffer = ctx.createBuffer(1, crackleLen, ctx.sampleRate);
    const cData = crackleBuffer.getChannelData(0);
    let lp = 0;
    let popEnv = 0;
    let popTone = 0;
    for (let i = 0; i < crackleLen; i++) {
      const w = Math.random() * 2 - 1;
      // Soft low fire breath rumble
      lp = lp * 0.992 + w * 0.008;
      // Sporadic sharp wood-crackle snaps
      if (Math.random() < 0.00055) {
        popEnv = 0.55 + Math.random() * 0.45;
        popTone = (Math.random() > 0.5 ? 1 : -1) * (0.4 + Math.random() * 0.6);
      }
      popEnv *= 0.984;
      const crackle = popEnv * (w * 0.75 + popTone * 0.25);
      // Soft mid-high ember hiss
      const hiss = Math.random() < 0.008 ? w * 0.14 : 0;
      cData[i] = Math.max(-1, Math.min(1, lp * 2.4 + crackle * 0.85 + hiss));
    }

    const campSrc = ctx.createBufferSource();
    campSrc.buffer = crackleBuffer;
    campSrc.loop = true;

    const campFilter = ctx.createBiquadFilter();
    campFilter.type = 'highpass';
    campFilter.frequency.value = 90;

    const campGain = ctx.createGain();
    campGain.gain.value = 0;
    this.campfireGain = campGain;

    campSrc.connect(campFilter);
    campFilter.connect(campGain);
    campGain.connect(master);
    campSrc.start();
    this.campSrc = campSrc;
  }

  public update(
    biomeProgress: number,
    speed: number,
    goatMode: GoatModeId,
    driftIntensity: number,
    campDeploy: number,
    snowFactor = 0,
  ): void {
    if (!this.enabled || !this.ctx) return;
    const t = this.ctx.currentTime;
    const goat = GOAT_MODE_MAP[goatMode];
    const absSpeed = Math.abs(speed);
    const speedNorm = Math.min(1.2, absSpeed / Math.max(1, goat.maxManualSpeed));
    const snow = Math.max(0, Math.min(1, snowFactor));

    // Desert wind is drier & mid-band (310Hz); forest breeze is airier (630Hz); alpine snow wind is crisp (780Hz)
    if (this.windFilter) {
      const baseWindHz = (310 + biomeProgress * 320) * (1 - snow) + 780 * snow;
      const targetFreq = baseWindHz + absSpeed * 9;
      this.windFilter.frequency.setTargetAtTime(targetFreq, t, 0.2);
    }
    if (this.windGain) {
      this.windGain.gain.setTargetAtTime(
        0.16 + snow * 0.04 + Math.min(0.14, absSpeed * 0.009),
        t,
        0.25,
      );
    }

    // Engine pitch, lowpass throatiness & camp idle shut-off (tuned per Bronco V6 vs Dadao 2.3T)
    if (
      this.engineOsc &&
      this.engineSub &&
      this.engineHarm &&
      this.engineFilter &&
      this.engineGain
    ) {
      const isDadao = this.vehicleProfile === 'dadao';
      const powertrain = DADAO_POWERTRAIN_MAP[this.dadaoPowertrain];
      const profilePitch = isDadao ? 0.91 * powertrain.enginePitchScale : 1.0;
      const baseIdleHz = 42 * profilePitch * (goatMode === 'rock' ? 0.86 : 1.0);
      const revHz =
        baseIdleHz + (absSpeed * 3.8 + speedNorm * 24) * goat.enginePitchScale * profilePitch;
      this.engineOsc.frequency.setTargetAtTime(revHz, t, 0.12);
      this.engineSub.frequency.setTargetAtTime(revHz * 0.5, t, 0.12);
      this.engineHarm.frequency.setTargetAtTime(revHz * 1.5, t, 0.12);

      const profileFilter = isDadao ? 0.92 * powertrain.engineFilterScale : 1.0;
      const cutoff =
        (goat.engineFilterHz + speedNorm * (goatMode === 'baja' ? 240 : 120) + driftIntensity * 90) *
        profileFilter;
      this.engineFilter.frequency.setTargetAtTime(cutoff, t, 0.14);

      const campSilence = campDeploy > 0.25 && absSpeed < 0.2 ? Math.max(0, 1 - campDeploy * 1.4) : 1;
      const targetEngGain =
        (0.032 + Math.min(0.08, absSpeed * 0.0055) + (goatMode === 'baja' ? 0.02 : 0)) *
        campSilence;
      this.engineGain.gain.setTargetAtTime(targetEngGain, t, 0.18);
    }

    // Road surface tire noise (desert gravel vs forest loam vs packed snow crunch + drift slide)
    if (this.tireFilter && this.tireGain) {
      const nonSnowFreq = goatMode === 'mud' ? 420 : 740 - biomeProgress * 220;
      const surfaceFreq =
        nonSnowFreq * (1 - snow) + 920 * snow + absSpeed * 22 + driftIntensity * 460;
      this.tireFilter.frequency.setTargetAtTime(surfaceFreq, t, 0.12);
      const tireLevel =
        absSpeed > 0.2
          ? Math.min(0.28, absSpeed * 0.011 * goat.tireNoiseScale + driftIntensity * 0.16)
          : 0;
      this.tireGain.gain.setTargetAtTime(tireLevel, t, 0.12);
    }

    // Campfire crackle fades in smoothly when Camp Mode is deployed
    if (this.campfireGain) {
      const campLevel = Math.max(0, (campDeploy - 0.15) / 0.85) * 0.38;
      this.campfireGain.gain.setTargetAtTime(campLevel, t, 0.22);
    }
  }

  /**
   * Procedural obstacle impact & brush rustle synthesis.
   * Strictly respects audio enabled, paused, and Web Audio gesture-unlock state.
   */
  public triggerCollision(kind: PropColliderKind, intensity: number): void {
    if (!this.enabled || this.paused || !this.ctx || !this.masterGain) return;
    if (this.ctx.state !== 'running') return;

    const nowMs = performance.now();
    const isBrush = kind === 'brush';
    if (isBrush) {
      if (nowMs - this.lastBrushCollisionTime < 160) return;
      this.lastBrushCollisionTime = nowMs;
    } else {
      if (nowMs - this.lastSolidCollisionTime < 110) return;
      this.lastSolidCollisionTime = nowMs;
    }

    const ctx = this.ctx;
    const master = this.masterGain;
    const t = ctx.currentTime;
    const mag = Math.max(0.15, Math.min(1.5, intensity));
    const noiseBuf = this.ensureNoiseBuffer(ctx);

    if (isBrush) {
      // Soft foliage / powder snowdrift rustle swish (zero chassis thud)
      const src = ctx.createBufferSource();
      src.buffer = noiseBuf;
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.Q.setValueAtTime(0.85, t);
      filter.frequency.setValueAtTime(1450, t);
      filter.frequency.exponentialRampToValueAtTime(2400, t + 0.07);
      filter.frequency.exponentialRampToValueAtTime(880, t + 0.24);

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.linearRampToValueAtTime(0.28 * mag, t + 0.035);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.25);

      src.connect(filter);
      filter.connect(gain);
      gain.connect(master);

      src.onended = () => {
        try {
          src.disconnect();
          filter.disconnect();
          gain.disconnect();
        } catch {
          // Ignore teardown race
        }
      };

      const startOffset = Math.random() * Math.max(0.1, noiseBuf.duration - 0.4);
      src.start(t, startOffset, 0.27);
      return;
    }

    // Solid obstacle contact: low chassis impact thud + material-specific crunch/scrape layer
    const thudOsc = ctx.createOscillator();
    const thudGain = ctx.createGain();

    const noiseSrc = ctx.createBufferSource();
    noiseSrc.buffer = noiseBuf;
    const noiseFilter = ctx.createBiquadFilter();
    noiseFilter.type = 'bandpass';
    const noiseGain = ctx.createGain();

    let thudStartHz = 112;
    let thudEndHz = 36;
    let thudDur = 0.2;
    let noiseFreqStart = 900;
    let noiseFreqEnd = 340;
    let noiseQ = 1.1;
    let noiseDur = 0.22;

    if (kind === 'rock' || kind === 'mesa') {
      thudOsc.type = 'triangle';
      thudStartHz = kind === 'mesa' ? 96 : 114;
      thudEndHz = 34;
      thudDur = 0.22;
      noiseFreqStart = 960;
      noiseFreqEnd = 320;
      noiseQ = 1.25;
      noiseDur = 0.24;
    } else if (kind === 'tree') {
      thudOsc.type = 'sine';
      thudStartHz = 98;
      thudEndHz = 42;
      thudDur = 0.18;
      noiseFreqStart = 1350;
      noiseFreqEnd = 520;
      noiseQ = 0.9;
      noiseDur = 0.26;
    } else {
      // cactus
      thudOsc.type = 'triangle';
      thudStartHz = 128;
      thudEndHz = 50;
      thudDur = 0.16;
      noiseFreqStart = 1720;
      noiseFreqEnd = 740;
      noiseQ = 1.05;
      noiseDur = 0.2;
    }

    thudOsc.frequency.setValueAtTime(thudStartHz, t);
    thudOsc.frequency.exponentialRampToValueAtTime(thudEndHz, t + thudDur);

    thudGain.gain.setValueAtTime(0.0001, t);
    thudGain.gain.linearRampToValueAtTime(0.65 * mag, t + 0.012);
    thudGain.gain.exponentialRampToValueAtTime(0.0001, t + thudDur + 0.02);

    noiseFilter.frequency.setValueAtTime(noiseFreqStart, t);
    noiseFilter.frequency.exponentialRampToValueAtTime(noiseFreqEnd, t + noiseDur);
    noiseFilter.Q.setValueAtTime(noiseQ, t);

    noiseGain.gain.setValueAtTime(0.0001, t);
    noiseGain.gain.linearRampToValueAtTime(0.42 * mag, t + 0.015);
    noiseGain.gain.exponentialRampToValueAtTime(0.0001, t + noiseDur);

    thudOsc.connect(thudGain);
    thudGain.connect(master);

    noiseSrc.connect(noiseFilter);
    noiseFilter.connect(noiseGain);
    noiseGain.connect(master);

    thudOsc.onended = () => {
      try {
        thudOsc.disconnect();
        thudGain.disconnect();
      } catch {
        // Ignore teardown race
      }
    };
    noiseSrc.onended = () => {
      try {
        noiseSrc.disconnect();
        noiseFilter.disconnect();
        noiseGain.disconnect();
      } catch {
        // Ignore teardown race
      }
    };

    thudOsc.start(t);
    thudOsc.stop(t + thudDur + 0.03);
    const startOffset = Math.random() * Math.max(0.1, noiseBuf.duration - 0.5);
    noiseSrc.start(t, startOffset, noiseDur + 0.02);
  }

  /**
   * Vehicle-tuned dual-tone horn:
   * - Ford Bronco: classic North American dual-note truck horn (398 Hz + 498 Hz).
   * - JMC Dadao: deeper authoritative off-road pickup dual-tone horn (330 Hz + 415 Hz).
   */
  public triggerHorn(vehicleId?: VehicleRigId): void {
    if (this.paused) return;
    const nowMs = performance.now();
    if (nowMs - this.lastHornTime < 180) return;
    this.lastHornTime = nowMs;

    // Only initialize AudioContext — never spin up continuous ambient loops while muted
    this.ensureContext();
    if (!this.ctx) return;
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }

    const ctx = this.ctx;
    const t = ctx.currentTime;
    const profile = vehicleId ?? this.vehicleProfile;
    const isDadao = profile === 'dadao';

    const hornGain = ctx.createGain();
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(isDadao ? 980 : 1180, t);
    filter.Q.setValueAtTime(isDadao ? 1.28 : 1.15, t);

    const freqs = isDadao ? [330, 415] : [398, 498];
    const sustainEnd = isDadao ? 0.32 : 0.28;
    const releaseEnd = isDadao ? 0.48 : 0.42;
    const oscs: OscillatorNode[] = [];

    for (let i = 0; i < freqs.length; i++) {
      const osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(freqs[i], t);
      osc.connect(filter);
      oscs.push(osc);
    }

    hornGain.gain.setValueAtTime(0.0001, t);
    hornGain.gain.linearRampToValueAtTime(isDadao ? 0.175 : 0.16, t + 0.018);
    hornGain.gain.setValueAtTime(isDadao ? 0.165 : 0.15, t + sustainEnd);
    hornGain.gain.exponentialRampToValueAtTime(0.0001, t + releaseEnd);

    filter.connect(hornGain);
    hornGain.connect(ctx.destination);

    oscs[oscs.length - 1].onended = () => {
      try {
        filter.disconnect();
        hornGain.disconnect();
      } catch {
        // Ignore if context already closed
      }
    };

    for (let i = 0; i < oscs.length; i++) {
      oscs[i].start(t);
      oscs[i].stop(t + releaseEnd + 0.02);
    }
  }

  /**
   * One-shot engine wake / launch blip tuned per powertrain:
   * - Bronco 2.7T V6 twin-turbo: 68 → 118 → 82 Hz low-end surge.
   * - Dadao 2.5T diesel (default): 52 → 86 → 64 Hz heavy low-RPM torque pulse.
   * - Dadao 2.3T gasoline: 74 → 138 → 90 Hz brisker rev.
   * Strictly respects muted, paused, and running-context guards; never creates loops or master gain.
   */
  public triggerEngineLaunch(vehicle: VehicleId, dadaoPowertrain?: DadaoPowertrainId): void {
    if (!this.enabled || this.paused || !this.ctx || !this.masterGain) return;
    if (this.ctx.state !== 'running') return;

    const nowMs = performance.now();
    if (nowMs - this.lastEngineLaunchTime < 350) return;
    this.lastEngineLaunchTime = nowMs;

    const pt = dadaoPowertrain ?? this.dadaoPowertrain;
    const profile =
      vehicle === 'dadao'
        ? pt === 'gas-23t'
          ? ENGINE_LAUNCH_PROFILES.dadaoGas
          : ENGINE_LAUNCH_PROFILES.dadaoDiesel
        : ENGINE_LAUNCH_PROFILES.bronco;

    const ctx = this.ctx;
    const master = this.masterGain;
    const t = ctx.currentTime;
    const endTime = t + profile.duration;
    const stopTime = endTime + 0.02;
    const noiseBuf = this.ensureNoiseBuffer(ctx);

    const launchFilter = ctx.createBiquadFilter();
    launchFilter.type = 'lowpass';
    launchFilter.Q.setValueAtTime(profile.filterQ, t);
    launchFilter.frequency.setValueAtTime(profile.filterStartHz, t);
    launchFilter.frequency.exponentialRampToValueAtTime(
      profile.filterPeakHz,
      t + profile.riseTime,
    );
    launchFilter.frequency.exponentialRampToValueAtTime(profile.filterSettleHz, endTime);

    const launchGain = ctx.createGain();
    launchGain.gain.setValueAtTime(0.0001, t);
    launchGain.gain.linearRampToValueAtTime(profile.peakGain, t + 0.03);
    launchGain.gain.setValueAtTime(profile.peakGain, t + profile.holdEnd);
    launchGain.gain.exponentialRampToValueAtTime(0.0001, endTime);

    const subMix = ctx.createGain();
    subMix.gain.setValueAtTime(profile.subGain, t);
    const harmMix = ctx.createGain();
    harmMix.gain.setValueAtTime(profile.harmGain, t);

    const schedulePitch = (param: AudioParam, ratio: number) => {
      param.setValueAtTime(profile.startHz * ratio, t);
      param.exponentialRampToValueAtTime(profile.peakHz * ratio, t + profile.riseTime);
      param.exponentialRampToValueAtTime(profile.settleHz * ratio, endTime);
    };

    const bodyOsc = ctx.createOscillator();
    bodyOsc.type = 'sawtooth';
    schedulePitch(bodyOsc.frequency, 1);

    const subOsc = ctx.createOscillator();
    subOsc.type = 'triangle';
    schedulePitch(subOsc.frequency, profile.subRatio);

    const harmOsc = ctx.createOscillator();
    harmOsc.type = 'sawtooth';
    schedulePitch(harmOsc.frequency, profile.harmRatio);

    bodyOsc.connect(launchFilter);
    subOsc.connect(subMix);
    subMix.connect(launchFilter);
    harmOsc.connect(harmMix);
    harmMix.connect(launchFilter);
    launchFilter.connect(launchGain);
    launchGain.connect(master);

    let pulseLfo: OscillatorNode | null = null;
    let pulseGain: GainNode | null = null;
    if (profile.pulseDepth > 0 && profile.pulseHz > 0) {
      pulseLfo = ctx.createOscillator();
      pulseLfo.type = 'sine';
      pulseLfo.frequency.setValueAtTime(profile.pulseHz, t);
      pulseGain = ctx.createGain();
      pulseGain.gain.setValueAtTime(profile.pulseDepth, t);
      pulseLfo.connect(pulseGain);
      pulseGain.connect(subMix.gain);
    }

    const noiseSrc = ctx.createBufferSource();
    noiseSrc.buffer = noiseBuf;
    const intakeFilter = ctx.createBiquadFilter();
    intakeFilter.type = 'bandpass';
    intakeFilter.Q.setValueAtTime(profile.intakeQ, t);
    intakeFilter.frequency.setValueAtTime(profile.intakeStartHz, t);
    intakeFilter.frequency.exponentialRampToValueAtTime(
      profile.intakePeakHz,
      t + profile.riseTime,
    );
    intakeFilter.frequency.exponentialRampToValueAtTime(
      profile.intakeSettleHz,
      t + profile.noiseDur,
    );
    const intakeGain = ctx.createGain();
    intakeGain.gain.setValueAtTime(0.0001, t);
    intakeGain.gain.linearRampToValueAtTime(profile.intakeGain, t + 0.03);
    intakeGain.gain.exponentialRampToValueAtTime(0.0001, t + profile.noiseDur);

    noiseSrc.connect(intakeFilter);
    intakeFilter.connect(intakeGain);
    intakeGain.connect(master);

    const nodes: AudioNode[] = [
      bodyOsc,
      subOsc,
      harmOsc,
      subMix,
      harmMix,
      launchFilter,
      launchGain,
      noiseSrc,
      intakeFilter,
      intakeGain,
    ];
    if (pulseLfo && pulseGain) nodes.push(pulseLfo, pulseGain);

    harmOsc.onended = () => {
      for (const node of nodes) {
        try {
          node.disconnect();
        } catch {
          // Ignore teardown race
        }
      }
    };

    bodyOsc.start(t);
    subOsc.start(t);
    harmOsc.start(t);
    bodyOsc.stop(stopTime);
    subOsc.stop(stopTime);
    harmOsc.stop(stopTime);

    if (pulseLfo) {
      pulseLfo.start(t);
      pulseLfo.stop(stopTime);
    }

    const startOffset = Math.random() * Math.max(0.1, noiseBuf.duration - 0.5);
    noiseSrc.start(t, startOffset, profile.noiseDur + 0.02);
  }

  public triggerTransferSweep(toForestOrTarget: boolean | BiomeTarget): void {
    if (!this.enabled || !this.ctx || !this.masterGain) return;
    const t = this.ctx.currentTime;

    const target: BiomeTarget =
      typeof toForestOrTarget === 'boolean'
        ? toForestOrTarget
          ? 'forest'
          : 'desert'
        : toForestOrTarget;

    // Ethereal resonant harmonic shimmer sweep tuned for Desert / Forest / Alpine Snow
    const osc = this.ctx.createOscillator();
    const osc2 = this.ctx.createOscillator();
    const filter = this.ctx.createBiquadFilter();
    const gain = this.ctx.createGain();

    osc.type = 'sine';
    osc2.type = 'triangle';
    const startFreq = target === 'snow' ? 246.94 : target === 'forest' ? 196 : 293.66;
    const endFreq = target === 'snow' ? 392.0 : target === 'forest' ? 293.66 : 196;
    osc.frequency.setValueAtTime(startFreq, t);
    osc.frequency.exponentialRampToValueAtTime(endFreq, t + 1.8);
    osc2.frequency.setValueAtTime(startFreq * 1.5, t);
    osc2.frequency.exponentialRampToValueAtTime(endFreq * 1.5, t + 1.8);

    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(target === 'snow' ? 480 : 320, t);
    filter.frequency.exponentialRampToValueAtTime(target === 'snow' ? 2100 : 1600, t + 0.9);
    filter.frequency.exponentialRampToValueAtTime(420, t + 2.2);

    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.linearRampToValueAtTime(0.16, t + 0.45);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 2.3);

    osc.connect(filter);
    osc2.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);

    osc2.onended = () => {
      try {
        osc.disconnect();
        osc2.disconnect();
        filter.disconnect();
        gain.disconnect();
      } catch {
        // Ignore teardown race
      }
    };

    osc.start(t);
    osc2.start(t);
    osc.stop(t + 2.35);
    osc2.stop(t + 2.35);
  }

  public dispose(): void {
    this.enabled = false;
    this.paused = false;
    this.ambientInitialized = false;

    const stopNode = (node: AudioScheduledSourceNode | null) => {
      if (!node) return;
      try {
        node.stop();
      } catch {
        // Ignore already-stopped nodes
      }
      try {
        node.disconnect();
      } catch {
        // Ignore disconnect errors
      }
    };

    stopNode(this.windSrc);
    stopNode(this.tireSrc);
    stopNode(this.campSrc);
    stopNode(this.engineOsc);
    stopNode(this.engineSub);
    stopNode(this.engineHarm);

    this.windSrc = null;
    this.windFilter = null;
    this.windGain = null;
    this.engineOsc = null;
    this.engineSub = null;
    this.engineHarm = null;
    this.engineFilter = null;
    this.engineGain = null;
    this.tireSrc = null;
    this.tireFilter = null;
    this.tireGain = null;
    this.campSrc = null;
    this.campfireGain = null;
    this.masterGain = null;
    this.sharedNoiseBuffer = null;

    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
    }
  }
}
