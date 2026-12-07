/**
 * Lightweight procedural Web Audio synthesizer for Worms Zone Arena.
 * Zero audio file fetches, instant response, respectful of mobile audio unlock.
 */
class SoundEngine {
  private ctx: AudioContext | null = null;
  private soundVol = 0.6;
  private musicVol = 0.4;
  private musicTimer: number | null = null;
  private musicStep = 0;
  private musicPlaying = false;
  private lastEatTime = 0;
  private eatCombo = 0;

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AC =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AC) return null;
      try {
        this.ctx = new AC();
      } catch {
        return null;
      }
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  unlock(): void {
    this.ensureContext();
  }

  setVolumes(music0to10: number, sound0to10: number): void {
    this.musicVol = Math.max(0, Math.min(1, music0to10 / 10));
    this.soundVol = Math.max(0, Math.min(1, sound0to10 / 10));
    if (this.musicVol <= 0.01) {
      this.stopMusic();
    } else if (this.musicPlaying && this.musicTimer === null) {
      this.startMusicLoop();
    }
  }

  startMusic(): void {
    this.musicPlaying = true;
    if (this.musicVol > 0.01 && this.musicTimer === null) {
      this.startMusicLoop();
    }
  }

  stopMusic(): void {
    if (this.musicTimer !== null) {
      window.clearInterval(this.musicTimer);
      this.musicTimer = null;
    }
  }

  private startMusicLoop(): void {
    if (typeof window === 'undefined') return;
    // Gentle upbeat marimba-like pentatonic groove
    const notes = [261.6, 329.6, 392.0, 523.2, 392.0, 329.6, 293.7, 440.0, 349.2, 440.0, 523.2, 392.0, 329.6, 293.7, 246.9, 293.7];
    const bass = [130.8, 130.8, 130.8, 130.8, 146.8, 146.8, 174.6, 174.6, 174.6, 174.6, 196.0, 196.0, 164.8, 164.8, 196.0, 196.0];
    this.musicTimer = window.setInterval(() => {
      if (!this.musicPlaying || this.musicVol <= 0.01 || !this.ctx || this.ctx.state !== 'running') {
        return;
      }
      const now = this.ctx.currentTime;
      const idx = this.musicStep % notes.length;
      this.musicStep++;

      // Soft lead pluck
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(notes[idx], now);
      const vol = this.musicVol * 0.045;
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.exponentialRampToValueAtTime(vol, now + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.22);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + 0.23);

      // Soft bass pulse every 2 steps
      if (idx % 2 === 0) {
        const bOsc = this.ctx.createOscillator();
        const bGain = this.ctx.createGain();
        bOsc.type = 'sine';
        bOsc.frequency.setValueAtTime(bass[idx], now);
        const bVol = this.musicVol * 0.055;
        bGain.gain.setValueAtTime(0.0001, now);
        bGain.gain.exponentialRampToValueAtTime(bVol, now + 0.02);
        bGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.36);
        bOsc.connect(bGain);
        bGain.connect(this.ctx.destination);
        bOsc.start(now);
        bOsc.stop(now + 0.38);
      }
    }, 240);
  }

  playClick(): void {
    if (this.soundVol <= 0.01) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(580, now);
    osc.frequency.exponentialRampToValueAtTime(840, now + 0.045);
    gain.gain.setValueAtTime(this.soundVol * 0.14, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.055);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.06);
  }

  playEat(big = false): void {
    if (this.soundVol <= 0.01) return;
    const nowMs = performance.now();
    // Rate-limit pop sound so vacuuming corpse piles stays pleasant and lightweight
    if (nowMs - this.lastEatTime < 48) return;
    if (nowMs - this.lastEatTime < 280) {
      this.eatCombo = Math.min(12, this.eatCombo + 1);
    } else {
      this.eatCombo = 0;
    }
    this.lastEatTime = nowMs;

    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    const baseFreq = (big ? 360 : 440) + this.eatCombo * 28;
    osc.type = 'sine';
    osc.frequency.setValueAtTime(baseFreq, now);
    osc.frequency.exponentialRampToValueAtTime(baseFreq * 1.48, now + 0.06);
    gain.gain.setValueAtTime(this.soundVol * (big ? 0.14 : 0.09), now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.075);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.08);
  }

  playCoin(): void {
    if (this.soundVol <= 0.01) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const freqs = [987.77, 1318.51];
    freqs.forEach((f, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      const t = now + i * 0.055;
      osc.frequency.setValueAtTime(f, t);
      gain.gain.setValueAtTime(this.soundVol * 0.16, t);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.16);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.17);
    });
  }

  playPotion(): void {
    if (this.soundVol <= 0.01) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const freqs = [440, 554.37, 659.25, 880];
    freqs.forEach((f, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      const t = now + i * 0.045;
      osc.frequency.setValueAtTime(f, t);
      gain.gain.setValueAtTime(this.soundVol * 0.14, t);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.18);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.19);
    });
  }

  playKill(): void {
    if (this.soundVol <= 0.01) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const freqs = [523.25, 659.25, 783.99, 1046.5];
    freqs.forEach((f, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      const t = now + i * 0.06;
      osc.frequency.setValueAtTime(f, t);
      gain.gain.setValueAtTime(this.soundVol * 0.18, t);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.24);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.25);
    });
  }

  playChest(): void {
    if (this.soundVol <= 0.01) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const freqs = [587.3, 784, 987.8, 1174.7, 1568];
    freqs.forEach((f, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      const t = now + i * 0.05;
      osc.frequency.setValueAtTime(f, t);
      gain.gain.setValueAtTime(this.soundVol * 0.16, t);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.25);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.26);
    });
  }

  playDeath(): void {
    if (this.soundVol <= 0.01) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(220, now);
    osc.frequency.exponentialRampToValueAtTime(52, now + 0.42);
    gain.gain.setValueAtTime(this.soundVol * 0.2, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.45);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.46);
  }
}

export const soundEngine = new SoundEngine();
