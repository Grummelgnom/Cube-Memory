import { LampState } from '../game/types';
import {
  COMPOSITION_BPM,
  DrumEvent,
  getStepDurationSeconds,
  getStepEvents,
  LAMP_STEMS,
  midiToFreq,
  NoteEvent,
  TOTAL_STEPS,
} from './composition';

interface ScheduledVisualPulse {
  time: number;
  lampIndex: number;
  intensity: number;
}

/**
 * Procedural Web Audio synthesizer & sample-accurate 15-stem loop sequencer.
 * Each of the 15 room lamps unlocks an independent drum or melodic loop locked
 * to a single 104 BPM 4-bar D-Natural-Minor clock.
 */
export class SoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private stemBus: GainNode | null = null;
  private echoSend: GainNode | null = null;
  private padGain: GainNode | null = null;
  private padOscs: { osc: OscillatorNode; gain: GainNode }[] = [];
  private noiseBuffer: AudioBuffer | null = null;
  private activeOpenHatGain: GainNode | null = null;

  private muted = false;
  private initialized = false;
  private currentProgress = 0;

  // Sequencer state
  private activeLamps = new Set<number>();
  private schedulerTimer: number | null = null;
  private nextStepTime = 0;
  private currentStep = 0;
  private readonly stepDuration = getStepDurationSeconds(COMPOSITION_BPM);

  // Beat-synchronized 3D lamp levels (0..1 per lamp index)
  private lampBeatLevels = new Float32Array(LAMP_STEMS.length);
  private pendingVisualPulses: ScheduledVisualPulse[] = [];

  public isMuted(): boolean {
    return this.muted;
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(muted ? 0 : 0.46, this.ctx.currentTime, 0.04);
    }
  }

  public unlock(): void {
    if (typeof window === 'undefined') return;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;

      this.ctx = new AudioCtx();

      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.muted ? 0 : 0.46;
      this.masterGain.connect(this.ctx.destination);

      // Master glue compressor keeps all 15 simultaneous loops punchy and clip-free
      const compressor = this.ctx.createDynamicsCompressor();
      compressor.threshold.value = -14;
      compressor.knee.value = 18;
      compressor.ratio.value = 3.5;
      compressor.attack.value = 0.006;
      compressor.release.value = 0.16;
      compressor.connect(this.masterGain);

      this.stemBus = this.ctx.createGain();
      this.stemBus.gain.value = 0.78;
      this.stemBus.connect(compressor);

      // Dotted-8th stereo-feel echo bus locked to BPM
      this.echoSend = this.ctx.createGain();
      this.echoSend.gain.value = 1;
      const delayNode = this.ctx.createDelay(1.0);
      delayNode.delayTime.value = this.stepDuration * 3;
      const delayFilter = this.ctx.createBiquadFilter();
      delayFilter.type = 'lowpass';
      delayFilter.frequency.value = 2600;
      const feedback = this.ctx.createGain();
      feedback.gain.value = 0.34;
      const wetGain = this.ctx.createGain();
      wetGain.gain.value = 0.38;

      this.echoSend.connect(delayNode);
      delayNode.connect(delayFilter);
      delayFilter.connect(feedback);
      feedback.connect(delayNode);
      delayFilter.connect(wetGain);
      wetGain.connect(compressor);

      this.noiseBuffer = this.createNoiseBuffer(this.ctx);
      this.setupDarkRoomDrone();

      this.nextStepTime = this.ctx.currentTime + 0.06;
      this.startScheduler();
      this.initialized = true;
      this.updateIlluminationProgress(this.currentProgress);
    }

    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().then(() => {
        if (this.ctx && this.nextStepTime < this.ctx.currentTime) {
          this.nextStepTime = this.ctx.currentTime + 0.05;
        }
      });
    }
  }

  private createNoiseBuffer(ctx: AudioContext): AudioBuffer {
    const length = Math.floor(ctx.sampleRate * 1.5);
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    return buffer;
  }

  private setupDarkRoomDrone(): void {
    if (!this.ctx || !this.masterGain) return;
    this.padGain = this.ctx.createGain();
    this.padGain.gain.value = 0.032;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 340;
    filter.Q.value = 0.7;

    this.padGain.connect(filter);
    filter.connect(this.masterGain);

    // Subtle D minor room ambience at 0/15 (stays gentle beneath the 15 stems)
    const freqs = [146.83, 220.0];
    freqs.forEach((baseFreq, idx) => {
      if (!this.ctx || !this.padGain) return;
      const osc = this.ctx.createOscillator();
      const layerGain = this.ctx.createGain();
      osc.type = idx === 0 ? 'sine' : 'triangle';
      osc.frequency.value = baseFreq;
      layerGain.gain.value = idx === 0 ? 0.45 : 0.14;
      osc.connect(layerGain);
      layerGain.connect(this.padGain);
      osc.start();
      this.padOscs.push({ osc, gain: layerGain });
    });
  }

  public syncLamps(lamps: LampState[]): void {
    this.activeLamps.clear();
    for (const lamp of lamps) {
      if (lamp.lit && lamp.index >= 0 && lamp.index < LAMP_STEMS.length) {
        this.activeLamps.add(lamp.index);
      }
    }
    if (lamps.length === 0) {
      this.pendingVisualPulses = [];
      this.lampBeatLevels.fill(0);
    }
  }

  public updateIlluminationProgress(ratio: number): void {
    this.currentProgress = Math.max(0, Math.min(1, ratio));
    if (!this.ctx || !this.initialized || !this.padGain) return;
    // Keep subtle room drone warm at 0/15, duck gently as full rhythm takes over
    const targetPad = 0.034 - this.currentProgress * 0.018;
    this.padGain.gain.setTargetAtTime(targetPad, this.ctx.currentTime, 0.5);
  }

  private startScheduler(): void {
    if (this.schedulerTimer !== null) return;
    const lookaheadMs = 25;
    const scheduleAheadSec = 0.14;

    this.schedulerTimer = window.setInterval(() => {
      if (!this.ctx || this.ctx.state !== 'running') return;

      // Catch up cleanly if tab was backgrounded
      if (this.nextStepTime < this.ctx.currentTime - 0.35) {
        this.nextStepTime = this.ctx.currentTime + 0.04;
      }

      while (this.nextStepTime < this.ctx.currentTime + scheduleAheadSec) {
        this.scheduleStep(this.currentStep, this.nextStepTime);
        this.nextStepTime += this.stepDuration;
        this.currentStep = (this.currentStep + 1) % TOTAL_STEPS;
      }
    }, lookaheadMs);
  }

  private scheduleStep(step: number, stepTime: number): void {
    if (!this.ctx || !this.stemBus || this.activeLamps.size === 0) return;

    for (const lampIndex of this.activeLamps) {
      const stem = LAMP_STEMS[lampIndex];
      if (!stem) continue;

      const events = getStepEvents(lampIndex, step);
      if (events.drums.length === 0 && events.notes.length === 0) continue;

      let maxIntensity = 0;

      for (const drum of events.drums) {
        const offsetSec = (drum.timingOffsetSteps ?? 0) * this.stepDuration;
        const triggerTime = stepTime + offsetSec;
        maxIntensity = Math.max(maxIntensity, drum.velocity);
        if (!this.muted) {
          this.triggerDrum(drum, stem.gain, triggerTime);
        }
      }

      for (const note of events.notes) {
        maxIntensity = Math.max(maxIntensity, note.velocity);
        if (!this.muted) {
          this.triggerSynth(note, stem.gain, stepTime);
        }
      }

      if (maxIntensity > 0) {
        this.pendingVisualPulses.push({
          time: stepTime,
          lampIndex,
          intensity: Math.min(1, maxIntensity),
        });
      }
    }
  }

  /**
   * Updates and returns decaying beat intensity (0..1) per lamp for 3D visual sync.
   * Called once per animation frame inside the WebGL tick loop.
   */
  public sampleBeatLevels(dt: number): Float32Array {
    const now = this.ctx ? this.ctx.currentTime : 0;
    if (this.pendingVisualPulses.length > 0 && this.ctx) {
      let writeIdx = 0;
      for (let i = 0; i < this.pendingVisualPulses.length; i++) {
        const pulse = this.pendingVisualPulses[i];
        if (pulse.time <= now + 0.015) {
          this.lampBeatLevels[pulse.lampIndex] = Math.max(
            this.lampBeatLevels[pulse.lampIndex],
            pulse.intensity,
          );
        } else {
          this.pendingVisualPulses[writeIdx++] = pulse;
        }
      }
      this.pendingVisualPulses.length = writeIdx;
    }

    const decay = Math.exp(-8.5 * dt);
    for (let i = 0; i < this.lampBeatLevels.length; i++) {
      this.lampBeatLevels[i] *= decay;
      if (this.lampBeatLevels[i] < 0.005) {
        this.lampBeatLevels[i] = 0;
      }
    }
    return this.lampBeatLevels;
  }

  private routeOutput(node: AudioNode, echoSendAmount = 0): void {
    if (!this.ctx || !this.stemBus) return;
    node.connect(this.stemBus);
    if (echoSendAmount > 0 && this.echoSend) {
      const send = this.ctx.createGain();
      send.gain.value = echoSendAmount;
      node.connect(send);
      send.connect(this.echoSend);
    }
  }

  private triggerDrum(ev: DrumEvent, stemGain: number, t: number): void {
    if (!this.ctx) return;
    const level = ev.velocity * stemGain;

    switch (ev.voice) {
      case 'kick': {
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(145, t);
        osc.frequency.exponentialRampToValueAtTime(47, t + 0.065);
        osc.frequency.exponentialRampToValueAtTime(40, t + 0.28);

        gain.gain.setValueAtTime(0.001, t);
        gain.gain.linearRampToValueAtTime(level * 0.85, t + 0.006);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.31);

        osc.connect(gain);
        this.routeOutput(gain);
        osc.start(t);
        osc.stop(t + 0.34);

        // Subtle beater transient
        const click = this.ctx.createOscillator();
        const clickGain = this.ctx.createGain();
        click.type = 'triangle';
        click.frequency.setValueAtTime(240, t);
        click.frequency.exponentialRampToValueAtTime(65, t + 0.018);
        clickGain.gain.setValueAtTime(level * 0.24, t);
        clickGain.gain.exponentialRampToValueAtTime(0.001, t + 0.022);
        click.connect(clickGain);
        this.routeOutput(clickGain);
        click.start(t);
        click.stop(t + 0.028);
        break;
      }

      case 'closedHat': {
        if (!this.noiseBuffer) break;
        // Choke ringing open hat cleanly
        if (this.activeOpenHatGain) {
          this.activeOpenHatGain.gain.cancelScheduledValues(t);
          this.activeOpenHatGain.gain.setTargetAtTime(0.0005, t, 0.008);
          this.activeOpenHatGain = null;
        }
        const src = this.ctx.createBufferSource();
        src.buffer = this.noiseBuffer;
        const hp = this.ctx.createBiquadFilter();
        hp.type = 'highpass';
        hp.frequency.value = 7600;
        const bp = this.ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.value = 10200;
        bp.Q.value = 0.8;

        const gain = this.ctx.createGain();
        gain.gain.setValueAtTime(0.001, t);
        gain.gain.linearRampToValueAtTime(level * 0.34, t + 0.003);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.055);

        src.connect(hp);
        hp.connect(bp);
        bp.connect(gain);
        this.routeOutput(gain);
        src.start(t);
        src.stop(t + 0.07);
        break;
      }

      case 'openHat': {
        if (!this.noiseBuffer) break;
        const src = this.ctx.createBufferSource();
        src.buffer = this.noiseBuffer;
        const hp = this.ctx.createBiquadFilter();
        hp.type = 'highpass';
        hp.frequency.value = 6800;

        const gain = this.ctx.createGain();
        gain.gain.setValueAtTime(0.001, t);
        gain.gain.linearRampToValueAtTime(level * 0.34, t + 0.005);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.28);

        src.connect(hp);
        hp.connect(gain);
        this.routeOutput(gain, 0.12);
        this.activeOpenHatGain = gain;
        src.start(t);
        src.stop(t + 0.3);
        break;
      }

      case 'shaker': {
        if (!this.noiseBuffer) break;
        const src = this.ctx.createBufferSource();
        src.buffer = this.noiseBuffer;
        const bp = this.ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.value = 5400;
        bp.Q.value = 2.0;

        const gain = this.ctx.createGain();
        gain.gain.setValueAtTime(0.001, t);
        gain.gain.linearRampToValueAtTime(level * 0.28, t + 0.014);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.072);

        src.connect(bp);
        bp.connect(gain);
        this.routeOutput(gain);
        src.start(t);
        src.stop(t + 0.085);
        break;
      }

      case 'snare': {
        const body = this.ctx.createOscillator();
        const bodyGain = this.ctx.createGain();
        body.type = 'triangle';
        body.frequency.setValueAtTime(198, t);
        body.frequency.exponentialRampToValueAtTime(126, t + 0.08);
        bodyGain.gain.setValueAtTime(level * 0.42, t);
        bodyGain.gain.exponentialRampToValueAtTime(0.001, t + 0.14);
        body.connect(bodyGain);
        this.routeOutput(bodyGain, ev.echoSend ?? 0);
        body.start(t);
        body.stop(t + 0.16);

        if (this.noiseBuffer) {
          const noise = this.ctx.createBufferSource();
          noise.buffer = this.noiseBuffer;
          const hp = this.ctx.createBiquadFilter();
          hp.type = 'highpass';
          hp.frequency.value = 1850;
          const nGain = this.ctx.createGain();
          nGain.gain.setValueAtTime(level * 0.38, t);
          nGain.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
          noise.connect(hp);
          hp.connect(nGain);
          this.routeOutput(nGain, ev.echoSend ?? 0);
          noise.start(t);
          noise.stop(t + 0.2);
        }
        break;
      }

      case 'clap': {
        if (!this.noiseBuffer) break;
        const offsets = [0, 0.01, 0.02];
        offsets.forEach((off, idx) => {
          if (!this.ctx || !this.noiseBuffer) return;
          const src = this.ctx.createBufferSource();
          src.buffer = this.noiseBuffer;
          const bp = this.ctx.createBiquadFilter();
          bp.type = 'bandpass';
          bp.frequency.value = 1480;
          bp.Q.value = 1.4;
          const gain = this.ctx.createGain();
          const burstStart = t + off;
          const isTail = idx === offsets.length - 1;
          gain.gain.setValueAtTime(0.001, burstStart);
          gain.gain.linearRampToValueAtTime(level * (isTail ? 0.34 : 0.24), burstStart + 0.003);
          gain.gain.exponentialRampToValueAtTime(0.001, burstStart + (isTail ? 0.19 : 0.026));
          src.connect(bp);
          bp.connect(gain);
          this.routeOutput(gain, ev.echoSend ?? 0);
          src.start(burstStart);
          src.stop(burstStart + (isTail ? 0.21 : 0.04));
        });
        break;
      }

      case 'rim': {
        const osc1 = this.ctx.createOscillator();
        const osc2 = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc1.type = 'sine';
        osc2.type = 'triangle';
        osc1.frequency.setValueAtTime(840, t);
        osc1.frequency.exponentialRampToValueAtTime(620, t + 0.032);
        osc2.frequency.setValueAtTime(1690, t);

        gain.gain.setValueAtTime(0.001, t);
        gain.gain.linearRampToValueAtTime(level * 0.32, t + 0.003);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.055);

        osc1.connect(gain);
        osc2.connect(gain);
        this.routeOutput(gain, ev.echoSend ?? 0.25);
        osc1.start(t);
        osc2.start(t);
        osc1.stop(t + 0.065);
        osc2.stop(t + 0.065);
        break;
      }

      case 'tomHigh':
      case 'tomMid':
      case 'tomLow': {
        const startFreq = ev.voice === 'tomHigh' ? 174 : ev.voice === 'tomMid' ? 132 : 96;
        const endFreq = ev.voice === 'tomHigh' ? 116 : ev.voice === 'tomMid' ? 88 : 62;
        const decay = ev.voice === 'tomHigh' ? 0.2 : ev.voice === 'tomMid' ? 0.25 : 0.32;

        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(startFreq, t);
        osc.frequency.exponentialRampToValueAtTime(endFreq, t + 0.11);

        gain.gain.setValueAtTime(0.001, t);
        gain.gain.linearRampToValueAtTime(level * 0.62, t + 0.008);
        gain.gain.exponentialRampToValueAtTime(0.001, t + decay);

        osc.connect(gain);
        this.routeOutput(gain, 0.12);
        osc.start(t);
        osc.stop(t + decay + 0.03);
        break;
      }

      case 'ride': {
        const bell1 = this.ctx.createOscillator();
        const bell2 = this.ctx.createOscillator();
        const bellGain = this.ctx.createGain();
        bell1.type = 'sine';
        bell2.type = 'triangle';
        bell1.frequency.value = 3180;
        bell2.frequency.value = 4910;
        bellGain.gain.setValueAtTime(0.001, t);
        bellGain.gain.linearRampToValueAtTime(level * 0.11, t + 0.004);
        bellGain.gain.exponentialRampToValueAtTime(0.001, t + 0.32);
        bell1.connect(bellGain);
        bell2.connect(bellGain);
        this.routeOutput(bellGain);
        bell1.start(t);
        bell2.start(t);
        bell1.stop(t + 0.35);
        bell2.stop(t + 0.35);

        if (this.noiseBuffer) {
          const wash = this.ctx.createBufferSource();
          wash.buffer = this.noiseBuffer;
          const hp = this.ctx.createBiquadFilter();
          hp.type = 'highpass';
          hp.frequency.value = 8200;
          const wGain = this.ctx.createGain();
          wGain.gain.setValueAtTime(0.001, t);
          wGain.gain.linearRampToValueAtTime(level * 0.16, t + 0.006);
          wGain.gain.exponentialRampToValueAtTime(0.001, t + 0.36);
          wash.connect(hp);
          hp.connect(wGain);
          this.routeOutput(wGain);
          wash.start(t);
          wash.stop(t + 0.38);
        }
        break;
      }

      case 'crash': {
        if (!this.noiseBuffer) break;
        const src = this.ctx.createBufferSource();
        src.buffer = this.noiseBuffer;
        const hp = this.ctx.createBiquadFilter();
        hp.type = 'highpass';
        hp.frequency.value = 4300;
        const gain = this.ctx.createGain();
        gain.gain.setValueAtTime(0.001, t);
        gain.gain.linearRampToValueAtTime(level * 0.28, t + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 1.45);
        src.connect(hp);
        hp.connect(gain);
        this.routeOutput(gain, ev.echoSend ?? 0.25);
        src.start(t);
        src.stop(t + 1.5);
        break;
      }
    }
  }

  private triggerSynth(ev: NoteEvent, stemGain: number, t: number): void {
    if (!this.ctx) return;
    const dur = Math.max(0.06, ev.durationSteps * this.stepDuration);
    const level = ev.velocity * stemGain;

    switch (ev.voice) {
      case 'sub': {
        const freq = midiToFreq(ev.midi[0]);
        const osc = this.ctx.createOscillator();
        const sub2 = this.ctx.createOscillator();
        const lp = this.ctx.createBiquadFilter();
        const gain = this.ctx.createGain();

        osc.type = 'sine';
        osc.frequency.value = freq;
        sub2.type = 'triangle';
        sub2.frequency.value = freq * 2;
        const sub2Gain = this.ctx.createGain();
        sub2Gain.gain.value = 0.16;

        lp.type = 'lowpass';
        lp.frequency.value = 210;

        gain.gain.setValueAtTime(0.001, t);
        gain.gain.linearRampToValueAtTime(level * 0.65, t + 0.018);
        gain.gain.setValueAtTime(level * 0.58, t + Math.max(0.03, dur - 0.06));
        gain.gain.exponentialRampToValueAtTime(0.001, t + dur + 0.05);

        osc.connect(lp);
        sub2.connect(sub2Gain);
        sub2Gain.connect(lp);
        lp.connect(gain);
        this.routeOutput(gain);

        osc.start(t);
        sub2.start(t);
        osc.stop(t + dur + 0.07);
        sub2.stop(t + dur + 0.07);
        break;
      }

      case 'arp': {
        // Glassy FM crystal pluck
        const freq = midiToFreq(ev.midi[0]);
        const carrier = this.ctx.createOscillator();
        const mod = this.ctx.createOscillator();
        const modGain = this.ctx.createGain();
        const gain = this.ctx.createGain();

        carrier.type = 'sine';
        carrier.frequency.value = freq;
        mod.type = 'sine';
        mod.frequency.value = freq * 2.0;

        modGain.gain.setValueAtTime(freq * 1.45, t);
        modGain.gain.exponentialRampToValueAtTime(1, t + 0.1);

        gain.gain.setValueAtTime(0.001, t);
        gain.gain.linearRampToValueAtTime(level * 0.28, t + 0.008);
        gain.gain.exponentialRampToValueAtTime(0.001, t + dur + 0.14);

        mod.connect(modGain);
        modGain.connect(carrier.frequency);
        carrier.connect(gain);
        this.routeOutput(gain, ev.echoSend ?? 0.4);

        mod.start(t);
        carrier.start(t);
        mod.stop(t + dur + 0.16);
        carrier.stop(t + dur + 0.16);
        break;
      }

      case 'rhodes': {
        const chordBus = this.ctx.createGain();
        chordBus.gain.setValueAtTime(0.001, t);
        chordBus.gain.linearRampToValueAtTime(level * 0.22, t + 0.02);
        chordBus.gain.exponentialRampToValueAtTime(0.001, t + dur + 0.18);

        const lp = this.ctx.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.setValueAtTime(2500, t);
        lp.frequency.exponentialRampToValueAtTime(950, t + dur);

        chordBus.connect(lp);
        this.routeOutput(lp, ev.echoSend ?? 0.2);

        ev.midi.forEach((m) => {
          if (!this.ctx) return;
          const f = midiToFreq(m);
          const osc = this.ctx.createOscillator();
          const tine = this.ctx.createOscillator();
          const tineGain = this.ctx.createGain();
          osc.type = 'sine';
          osc.frequency.value = f;
          tine.type = 'triangle';
          tine.frequency.value = f * 3;
          tineGain.gain.setValueAtTime(0.22, t);
          tineGain.gain.exponentialRampToValueAtTime(0.001, t + 0.06);

          osc.connect(chordBus);
          tine.connect(tineGain);
          tineGain.connect(chordBus);
          osc.start(t);
          tine.start(t);
          osc.stop(t + dur + 0.22);
          tine.stop(t + 0.08);
        });
        break;
      }

      case 'bass': {
        const freq = midiToFreq(ev.midi[0]);
        const saw = this.ctx.createOscillator();
        const tri = this.ctx.createOscillator();
        const hp = this.ctx.createBiquadFilter();
        const lp = this.ctx.createBiquadFilter();
        const gain = this.ctx.createGain();

        saw.type = 'sawtooth';
        saw.frequency.value = freq;
        tri.type = 'triangle';
        tri.frequency.value = freq;

        hp.type = 'highpass';
        hp.frequency.value = 85; // keeps sub bass lane clean

        lp.type = 'lowpass';
        lp.Q.value = 2.6;
        lp.frequency.setValueAtTime(1150, t);
        lp.frequency.exponentialRampToValueAtTime(260, t + Math.min(0.18, dur));

        gain.gain.setValueAtTime(0.001, t);
        gain.gain.linearRampToValueAtTime(level * 0.3, t + 0.01);
        gain.gain.exponentialRampToValueAtTime(0.001, t + dur + 0.04);

        saw.connect(hp);
        tri.connect(hp);
        hp.connect(lp);
        lp.connect(gain);
        this.routeOutput(gain);

        saw.start(t);
        tri.start(t);
        saw.stop(t + dur + 0.06);
        tri.stop(t + dur + 0.06);
        break;
      }

      case 'kalimba': {
        const freq = midiToFreq(ev.midi[0]);
        const body = this.ctx.createOscillator();
        const wood = this.ctx.createOscillator();
        const woodGain = this.ctx.createGain();
        const gain = this.ctx.createGain();

        body.type = 'sine';
        body.frequency.value = freq;
        wood.type = 'triangle';
        wood.frequency.value = freq * 2.82;

        woodGain.gain.setValueAtTime(0.32, t);
        woodGain.gain.exponentialRampToValueAtTime(0.001, t + 0.035);

        gain.gain.setValueAtTime(0.001, t);
        gain.gain.linearRampToValueAtTime(level * 0.34, t + 0.005);
        gain.gain.exponentialRampToValueAtTime(0.001, t + Math.max(0.24, dur));

        body.connect(gain);
        wood.connect(woodGain);
        woodGain.connect(gain);
        this.routeOutput(gain, ev.echoSend ?? 0.32);

        body.start(t);
        wood.start(t);
        body.stop(t + Math.max(0.28, dur + 0.05));
        wood.stop(t + 0.05);
        break;
      }

      case 'strings': {
        const padBus = this.ctx.createGain();
        padBus.gain.setValueAtTime(0.001, t);
        padBus.gain.linearRampToValueAtTime(level * 0.14, t + 0.28);
        padBus.gain.setValueAtTime(level * 0.14, t + Math.max(0.32, dur - 0.35));
        padBus.gain.exponentialRampToValueAtTime(0.001, t + dur + 0.12);

        const lp = this.ctx.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.setValueAtTime(620, t);
        lp.frequency.linearRampToValueAtTime(1550, t + dur * 0.55);
        lp.frequency.linearRampToValueAtTime(750, t + dur);

        padBus.connect(lp);
        this.routeOutput(lp, ev.echoSend ?? 0.22);

        ev.midi.forEach((m) => {
          if (!this.ctx) return;
          const f = midiToFreq(m);
          const oscA = this.ctx.createOscillator();
          const oscB = this.ctx.createOscillator();
          oscA.type = 'sawtooth';
          oscB.type = 'triangle';
          oscA.frequency.value = f * 0.9965;
          oscB.frequency.value = f * 1.0035;
          oscA.connect(padBus);
          oscB.connect(padBus);
          oscA.start(t);
          oscB.start(t);
          oscA.stop(t + dur + 0.16);
          oscB.stop(t + dur + 0.16);
        });
        break;
      }

      case 'lead': {
        const freq = midiToFreq(ev.midi[0]);
        const osc1 = this.ctx.createOscillator();
        const osc2 = this.ctx.createOscillator();
        const vibrato = this.ctx.createOscillator();
        const vibGain = this.ctx.createGain();
        const lp = this.ctx.createBiquadFilter();
        const gain = this.ctx.createGain();

        osc1.type = 'triangle';
        osc2.type = 'sawtooth';
        osc1.frequency.value = freq;
        osc2.frequency.value = freq * 1.003;

        vibrato.type = 'sine';
        vibrato.frequency.value = 5.2;
        vibGain.gain.setValueAtTime(0, t);
        vibGain.gain.linearRampToValueAtTime(freq * 0.009, t + Math.min(0.18, dur * 0.5));
        vibrato.connect(vibGain);
        vibGain.connect(osc1.frequency);
        vibGain.connect(osc2.frequency);

        lp.type = 'lowpass';
        lp.Q.value = 1.4;
        lp.frequency.setValueAtTime(2400, t);
        lp.frequency.exponentialRampToValueAtTime(1150, t + dur + 0.08);

        gain.gain.setValueAtTime(0.001, t);
        gain.gain.linearRampToValueAtTime(level * 0.26, t + 0.022);
        gain.gain.setValueAtTime(level * 0.22, t + Math.max(0.04, dur - 0.05));
        gain.gain.exponentialRampToValueAtTime(0.001, t + dur + 0.14);

        osc1.connect(lp);
        osc2.connect(lp);
        lp.connect(gain);
        this.routeOutput(gain, ev.echoSend ?? 0.42);

        vibrato.start(t);
        osc1.start(t);
        osc2.start(t);
        vibrato.stop(t + dur + 0.18);
        osc1.stop(t + dur + 0.18);
        osc2.stop(t + dur + 0.18);
        break;
      }
    }
  }

  public playCubeTap(colorIndex: number): void {
    this.unlock();
    if (!this.ctx || !this.masterGain || this.muted) return;

    const now = this.ctx.currentTime;
    // D Natural Minor crystal bell chimes matching the song's scale
    const scale = [293.66, 329.63, 349.23, 392.0, 440.0, 466.16, 523.25, 587.33];
    const freq = scale[Math.abs(colorIndex) % scale.length];

    const osc = this.ctx.createOscillator();
    const harmonic = this.ctx.createOscillator();
    const gain = this.ctx.createGain();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, now);
    harmonic.type = 'triangle';
    harmonic.frequency.setValueAtTime(freq * 2.0, now);

    const harmGain = this.ctx.createGain();
    harmGain.gain.setValueAtTime(0.16, now);
    harmGain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.22, now + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.34);

    osc.connect(gain);
    harmonic.connect(harmGain);
    harmGain.connect(gain);
    gain.connect(this.masterGain);

    osc.start(now);
    harmonic.start(now);
    osc.stop(now + 0.38);
    harmonic.stop(now + 0.38);
  }

  public playMismatch(): void {
    this.unlock();
    if (!this.ctx || !this.masterGain || this.muted) return;

    const now = this.ctx.currentTime;
    const notes = [329.63, 261.63];
    notes.forEach((freq, i) => {
      if (!this.ctx || !this.masterGain) return;
      const start = now + i * 0.1;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.001, start);
      gain.gain.linearRampToValueAtTime(0.11, start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.24);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(start);
      osc.stop(start + 0.28);
    });
  }

  public playMatch(colorIndex: number): void {
    this.unlock();
    if (!this.ctx || !this.masterGain || this.muted) return;

    const now = this.ctx.currentTime;
    // D Minor / F Major / G Minor / A Minor triads aligned with composition key
    const chords = [
      [293.66, 349.23, 440.0, 587.33],
      [233.08, 293.66, 349.23, 440.0],
      [196.0, 293.66, 349.23, 466.16],
      [220.0, 329.63, 392.0, 523.25],
    ];
    const chord = chords[Math.abs(colorIndex) % chords.length];

    chord.forEach((freq, idx) => {
      if (!this.ctx || !this.masterGain) return;
      const t = now + idx * 0.05;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = idx < 2 ? 'sine' : 'triangle';
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.15 - idx * 0.02, t + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.72);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(t);
      osc.stop(t + 0.78);
    });
  }

  public playVictory(): void {
    this.unlock();
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    // Bright D-Minor / Dorian celebratory ascending chime over the full 15-lamp groove
    const fanfare = [293.66, 349.23, 440.0, 523.25, 587.33, 880.0];
    fanfare.forEach((freq, idx) => {
      if (!this.ctx || !this.masterGain) return;
      const t = now + idx * 0.085;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.16, t + 0.025);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 1.2);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(t);
      osc.stop(t + 1.25);
    });
  }

  public dispose(): void {
    if (this.schedulerTimer !== null) {
      window.clearInterval(this.schedulerTimer);
      this.schedulerTimer = null;
    }
    this.pendingVisualPulses = [];
    this.activeLamps.clear();
    for (const l of this.padOscs) {
      try {
        l.osc.stop();
      } catch {
        // ignore already stopped
      }
    }
    this.padOscs = [];
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
    }
  }
}
