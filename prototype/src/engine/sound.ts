// Procedural Heavy-Industrial Sci-Fi Web Audio Synthesizer
// Zero external asset dependencies; works offline and instantly in browser.

class SoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private enabled = true;
  private ambientEnabled = false;
  private ambientNodes: { osc: OscillatorNode; gain: GainNode; lead: OscillatorNode; leadGain: GainNode } | null = null;
  private musicTimer: ReturnType<typeof setInterval> | null = null;
  private themeAudio: HTMLAudioElement | null = null;
  private themePlaying = false;
  private ambientScene: 'map' | 'hangar' | 'battle' | 'diplomacy' = 'map';

  private ensureContext(): AudioContext | null {
    if (!this.enabled) return null;
    if (!this.ctx && typeof window !== 'undefined') {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private output(ctx: AudioContext): GainNode {
    if (!this.masterGain) {
      this.masterGain = ctx.createGain();
      this.masterGain.gain.value = 0.82;
      this.masterGain.connect(ctx.destination);
    }
    return this.masterGain;
  }

  public isEnabled(): boolean {
    return this.enabled;
  }

  public isAmbientEnabled(): boolean {
    return this.ambientEnabled;
  }

  public setMasterVolume(value: number) {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const next = Math.max(0, Math.min(1, value));
    this.output(ctx).gain.setTargetAtTime(next, ctx.currentTime, 0.025);
    if (this.themeAudio) this.themeAudio.volume = next * 0.2;
  }

  public setEnabled(val: boolean) {
    this.enabled = val;
    if (!val) {
      this.stopAmbient();
      this.stopTheme();
    }
  }

  public toggleMusic(): boolean {
    if (this.themePlaying || this.ambientEnabled) {
      this.stopTheme();
      this.stopAmbient();
      return false;
    }
    this.startAmbient();
    this.startTheme();
    return true;
  }

  public toggleAmbient(): boolean {
    if (this.ambientEnabled) {
      this.stopAmbient();
      return false;
    } else {
      this.startAmbient();
      return true;
    }
  }

  public setAmbientScene(scene: 'map' | 'hangar' | 'battle' | 'diplomacy') {
    this.ambientScene = scene;
    if (this.ambientNodes && this.ctx) {
      const frequency = scene === 'battle' ? 72 : scene === 'hangar' ? 58 : scene === 'diplomacy' ? 40 : 46;
      this.ambientNodes.osc.frequency.setTargetAtTime(frequency, this.ctx.currentTime, 0.18);
      const motif = this.sceneMotif(scene)[0];
      this.ambientNodes.lead.frequency.setTargetAtTime(motif, this.ctx.currentTime, 0.12);
    }
  }

  private sceneMotif(scene: 'map' | 'hangar' | 'battle' | 'diplomacy'): number[] {
    if (scene === 'battle') return [146.8, 174.6, 220, 174.6];
    if (scene === 'hangar') return [196, 246.9, 293.7, 246.9];
    if (scene === 'diplomacy') return [130.8, 155.6, 196, 155.6];
    return [110, 138.6, 164.8, 138.6];
  }

  private startAmbient() {
    const ctx = this.ensureContext();
    if (!ctx || this.ambientNodes) return;
    const osc = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();
    const lead = ctx.createOscillator();
    const leadGain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.value = this.ambientScene === 'battle' ? 72 : this.ambientScene === 'hangar' ? 58 : this.ambientScene === 'diplomacy' ? 40 : 46;
    filter.type = 'lowpass';
    filter.frequency.value = 115;
    gain.gain.value = 0.032;
    lead.type = 'triangle';
    lead.frequency.value = this.sceneMotif(this.ambientScene)[0];
    leadGain.gain.value = 0.018;
    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.output(ctx));
    lead.connect(leadGain);
    leadGain.connect(this.output(ctx));
    osc.start();
    lead.start();
    const motif = this.sceneMotif(this.ambientScene);
    let motifIndex = 0;
    this.musicTimer = setInterval(() => {
      if (!this.ctx || !this.ambientNodes) return;
      motifIndex = (motifIndex + 1) % motif.length;
      this.ambientNodes.lead.frequency.setTargetAtTime(motif[motifIndex], this.ctx.currentTime, 0.08);
    }, 720);
    this.ambientNodes = { osc, gain, lead, leadGain };
    this.ambientEnabled = true;
  }

  private stopAmbient() {
    if (this.musicTimer) {
      clearInterval(this.musicTimer);
      this.musicTimer = null;
    }
    if (this.ambientNodes) {
      try {
        this.ambientNodes.osc.stop();
        this.ambientNodes.lead.stop();
        this.ambientNodes.osc.disconnect();
        this.ambientNodes.lead.disconnect();
      } catch {
        // ignore
      }
      this.ambientNodes = null;
    }
    this.ambientEnabled = false;
  }

  private startTheme() {
    if (!this.enabled || typeof window === 'undefined' || this.themeAudio) return;
    const audio = new Audio('/audio/mars_campaign_theme.wav');
    audio.loop = true;
    audio.preload = 'auto';
    audio.volume = this.masterGain ? this.masterGain.gain.value * 0.2 : 0.16;
    audio.play().catch(() => {
      // Browser autoplay policy may defer playback until the next user gesture.
    });
    this.themeAudio = audio;
    this.themePlaying = true;
  }

  private stopTheme() {
    if (!this.themeAudio) return;
    this.themeAudio.pause();
    this.themeAudio.currentTime = 0;
    this.themeAudio.src = '';
    this.themeAudio = null;
    this.themePlaying = false;
  }

  private noiseBuffer(ctx: AudioContext, durationSec: number): AudioBuffer {
    const length = Math.floor(ctx.sampleRate * durationSec);
    const buf = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    return buf;
  }

  // Crisp military mechanical toggle click
  public playClick() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(620, now);
    osc.frequency.exponentialRampToValueAtTime(180, now + 0.045);
    gain.gain.setValueAtTime(0.06, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.05);
    osc.connect(gain);
    gain.connect(this.output(ctx));
    osc.start(now);
    osc.stop(now + 0.055);
  }

  // Short UI confirmation with a warmer second harmonic.
  public playConfirm() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    [440, 660].forEach((freq, index) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const start = now + index * 0.065;
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.055, start);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.16);
      osc.connect(gain);
      gain.connect(this.output(ctx));
      osc.start(start);
      osc.stop(start + 0.17);
    });
  }

  // Narrative stinger for chapter and event moments. Uses a short industrial chord
  // so story beats remain audible even when the optional theme is disabled.
  public playEventStinger(kind: 'event' | 'victory' | 'warning' = 'event') {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const notes = kind === 'victory' ? [261.6, 329.6, 392] : kind === 'warning' ? [110, 146.8, 103.8] : [196, 246.9, 293.7];
    notes.forEach((freq, index) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = kind === 'warning' ? 'sawtooth' : 'triangle';
      osc.frequency.setValueAtTime(freq, now + index * 0.06);
      gain.gain.setValueAtTime(0.001, now + index * 0.06);
      gain.gain.exponentialRampToValueAtTime(0.045, now + index * 0.06 + 0.025);
      gain.gain.exponentialRampToValueAtTime(0.001, now + index * 0.06 + 0.42);
      osc.connect(gain);
      gain.connect(this.output(ctx));
      osc.start(now + index * 0.06);
      osc.stop(now + index * 0.06 + 0.45);
    });
  }

  // Low, dry rejection cue for unavailable actions.
  public playDenied() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(190, now);
    osc.frequency.exponentialRampToValueAtTime(92, now + 0.18);
    gain.gain.setValueAtTime(0.07, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.2);
    osc.connect(gain);
    gain.connect(this.output(ctx));
    osc.start(now);
    osc.stop(now + 0.21);
  }

  // Metallic scanning shimmer used for salvage and loot collection.
  public playSalvage() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    [520, 780, 1040].forEach((freq, index) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const start = now + index * 0.055;
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.035, start);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.28);
      osc.connect(gain);
      gain.connect(this.output(ctx));
      osc.start(start);
      osc.stop(start + 0.3);
    });
  }

  // Pressurized repair cycle with a small mechanical release.
  public playRepair() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(120, now);
    osc.frequency.exponentialRampToValueAtTime(360, now + 0.32);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.095, now + 0.08);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.4);
    osc.connect(gain);
    gain.connect(this.output(ctx));
    osc.start(now);
    osc.stop(now + 0.41);
    this.playEquip();
  }

  // Flag capture cue that combines a low command pulse with a bright resolve.
  public playCapture() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const bass = ctx.createOscillator();
    const bassGain = ctx.createGain();
    bass.type = 'sawtooth';
    bass.frequency.setValueAtTime(110, now);
    bass.frequency.exponentialRampToValueAtTime(55, now + 0.34);
    bassGain.gain.setValueAtTime(0.13, now);
    bassGain.gain.exponentialRampToValueAtTime(0.001, now + 0.38);
    bass.connect(bassGain);
    bassGain.connect(this.output(ctx));
    bass.start(now);
    bass.stop(now + 0.4);
    this.playConfirm();
  }

  public playMenuOpen() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(260, now);
    osc.frequency.exponentialRampToValueAtTime(520, now + 0.12);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.08, now + 0.025);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
    osc.connect(gain);
    gain.connect(this.output(ctx));
    osc.start(now);
    osc.stop(now + 0.19);
  }

  // Heavy hydraulic lock & steel clank when equipping mecha parts
  public playEquip() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    // Hydraulic hiss
    const noise = ctx.createBufferSource();
    noise.buffer = this.noiseBuffer(ctx, 0.14);
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(1800, now);
    filter.frequency.exponentialRampToValueAtTime(550, now + 0.12);
    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(0.08, now);
    nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.13);
    noise.connect(filter);
    filter.connect(nGain);
    nGain.connect(this.output(ctx));
    noise.start(now);

    // Metallic clank
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(280, now + 0.06);
    osc.frequency.exponentialRampToValueAtTime(92, now + 0.19);
    gain.gain.setValueAtTime(0.18, now + 0.06);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.21);
    osc.connect(gain);
    gain.connect(this.output(ctx));
    osc.start(now + 0.06);
    osc.stop(now + 0.22);
  }

  // Turn advance industrial steam + radar ping
  public playTurnAdvance() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(520, now);
    osc.frequency.setValueAtTime(780, now + 0.08);
    gain.gain.setValueAtTime(0.07, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
    osc.connect(gain);
    gain.connect(this.output(ctx));
    osc.start(now);
    osc.stop(now + 0.23);
  }

  // Thruster vernier burst when moving a mecha or fleet
  public playMove() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const noise = ctx.createBufferSource();
    noise.buffer = this.noiseBuffer(ctx, 0.22);
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(420, now);
    filter.frequency.exponentialRampToValueAtTime(1100, now + 0.08);
    filter.frequency.exponentialRampToValueAtTime(260, now + 0.2);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.12, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
    noise.connect(filter);
    filter.connect(gain);
    gain.connect(this.output(ctx));
    noise.start(now);
  }

  // Heavy kinetic cannon / smoothbore / railgun thump
  public playKineticFire() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(175, now);
    osc.frequency.exponentialRampToValueAtTime(36, now + 0.22);
    gain.gain.setValueAtTime(0.24, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.25);
    osc.connect(gain);
    gain.connect(this.output(ctx));
    osc.start(now);
    osc.stop(now + 0.26);

    const noise = ctx.createBufferSource();
    noise.buffer = this.noiseBuffer(ctx, 0.18);
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(1600, now);
    filter.frequency.exponentialRampToValueAtTime(220, now + 0.18);
    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(0.22, now);
    nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
    noise.connect(filter);
    filter.connect(nGain);
    nGain.connect(this.output(ctx));
    noise.start(now);
  }

  // Multi-missile salvo whooshes
  public playMissileFire() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    for (let i = 0; i < 3; i++) {
      const t = now + i * 0.065;
      const noise = ctx.createBufferSource();
      noise.buffer = this.noiseBuffer(ctx, 0.15);
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(900 + i * 200, t);
      filter.frequency.exponentialRampToValueAtTime(2400, t + 0.12);
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.11, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.15);
      noise.connect(filter);
      filter.connect(gain);
      gain.connect(this.output(ctx));
      noise.start(t);
    }
  }

  // Massive steel mace / pilebunker armor-crushing impact
  public playBluntHit() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    // Deep punch
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(210, now);
    osc.frequency.exponentialRampToValueAtTime(28, now + 0.28);
    gain.gain.setValueAtTime(0.32, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.3);
    osc.connect(gain);
    gain.connect(this.output(ctx));
    osc.start(now);
    osc.stop(now + 0.31);

    // Metallic ring overtone
    const ring = ctx.createOscillator();
    const rGain = ctx.createGain();
    ring.type = 'square';
    ring.frequency.setValueAtTime(840, now);
    ring.frequency.exponentialRampToValueAtTime(310, now + 0.16);
    rGain.gain.setValueAtTime(0.11, now);
    rGain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
    ring.connect(rGain);
    rGain.connect(this.output(ctx));
    ring.start(now);
    ring.stop(now + 0.19);
  }

  // Relic beam particle discharge
  public playBeamFire() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(1280, now);
    osc.frequency.exponentialRampToValueAtTime(220, now + 0.38);
    gain.gain.setValueAtTime(0.16, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.4);
    osc.connect(gain);
    gain.connect(this.output(ctx));
    osc.start(now);
    osc.stop(now + 0.41);
  }

  // Unit destruction / slam explosion
  public playExplosion() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const noise = ctx.createBufferSource();
    noise.buffer = this.noiseBuffer(ctx, 0.52);
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(850, now);
    filter.frequency.exponentialRampToValueAtTime(65, now + 0.5);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.32, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.52);
    noise.connect(filter);
    filter.connect(gain);
    gain.connect(this.output(ctx));
    noise.start(now);
  }

  // Twin-reactor neural overclock spool-up whine
  public playOverclock() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc1 = ctx.createOscillator();
    const osc2 = ctx.createOscillator();
    const gain = ctx.createGain();
    osc1.type = 'sawtooth';
    osc2.type = 'sine';
    osc1.frequency.setValueAtTime(110, now);
    osc1.frequency.exponentialRampToValueAtTime(880, now + 0.42);
    osc2.frequency.setValueAtTime(165, now);
    osc2.frequency.exponentialRampToValueAtTime(1320, now + 0.42);
    gain.gain.setValueAtTime(0.02, now);
    gain.gain.linearRampToValueAtTime(0.16, now + 0.32);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.52);
    osc1.connect(gain);
    osc2.connect(gain);
    gain.connect(this.output(ctx));
    osc1.start(now);
    osc2.start(now);
    osc1.stop(now + 0.53);
    osc2.stop(now + 0.53);
  }

  // Victory / Defeat / Alert fanfare
  public playVictory() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const notes = [261.6, 329.6, 392.0, 523.2];
    notes.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, now + i * 0.09);
      gain.gain.setValueAtTime(0.14, now + i * 0.09);
      gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.09 + 0.38);
      osc.connect(gain);
      gain.connect(this.output(ctx));
      osc.start(now + i * 0.09);
      osc.stop(now + i * 0.09 + 0.4);
    });
  }

  public playAlert() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    [0, 0.14].forEach((offset) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'square';
      osc.frequency.setValueAtTime(740, now + offset);
      gain.gain.setValueAtTime(0.08, now + offset);
      gain.gain.exponentialRampToValueAtTime(0.001, now + offset + 0.1);
      osc.connect(gain);
      gain.connect(this.output(ctx));
      osc.start(now + offset);
      osc.stop(now + offset + 0.11);
    });
  }
}

export const sound = new SoundEngine();

