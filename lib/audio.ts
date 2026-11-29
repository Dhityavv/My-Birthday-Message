"use client";

import type { MusicConfig } from "./types";

// Gentle F-major felt-piano Happy Birthday arrangement
const PIANO_MELODY: [number, number, number][] = [
  [261.63, 0.75, 174.61],
  [261.63, 0.25, 0],
  [293.66, 1.0, 0],
  [261.63, 1.0, 174.61],
  [349.23, 1.0, 0],
  [329.63, 2.0, 196.0],
  [261.63, 0.75, 196.0],
  [261.63, 0.25, 0],
  [293.66, 1.0, 0],
  [261.63, 1.0, 196.0],
  [392.0, 1.0, 0],
  [349.23, 2.0, 174.61],
  [261.63, 0.75, 174.61],
  [261.63, 0.25, 0],
  [523.25, 1.0, 220.0],
  [440.0, 1.0, 0],
  [349.23, 1.0, 233.08],
  [329.63, 1.0, 0],
  [293.66, 1.6, 0],
  [466.16, 0.75, 233.08],
  [466.16, 0.25, 0],
  [440.0, 1.0, 174.61],
  [349.23, 1.0, 0],
  [392.0, 1.0, 196.0],
  [349.23, 2.4, 174.61],
];

class BirthdayAudioEngine {
  private ctx: AudioContext | null = null;
  private pianoTimer: ReturnType<typeof setTimeout> | null = null;
  private melodyIdx = 0;
  private htmlAudio: HTMLAudioElement | null = null;
  private playing = false;
  private volume = 0.65;
  private currentConfig: MusicConfig = {
    title: "Piano Hangat Chapter 18",
    sourceType: "piano",
    audioUrl: null,
    updatedAt: "",
  };

  private ensureCtx(): AudioContext | null {
    if (typeof window === "undefined") return null;
    if (!this.ctx) {
      const Ctx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext })
          .webkitAudioContext;
      if (Ctx) this.ctx = new Ctx();
    }
    if (this.ctx && this.ctx.state === "suspended") {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  public playFeltNote(
    freq: number,
    duration: number,
    vol = 0.08,
    delay = 0
  ): void {
    const ctx = this.ensureCtx();
    if (!ctx || freq <= 0) return;

    const now = ctx.currentTime + delay;
    const filter = ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.setValueAtTime(1450, now);
    filter.frequency.exponentialRampToValueAtTime(480, now + duration);

    const gain = ctx.createGain();
    const scaledVol = Math.max(0.0005, vol * this.volume);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(scaledVol, now + 0.025);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    const osc1 = ctx.createOscillator();
    osc1.type = "triangle";
    osc1.frequency.setValueAtTime(freq, now);

    const osc2 = ctx.createOscillator();
    osc2.type = "sine";
    osc2.frequency.setValueAtTime(freq * 2, now);

    const gain2 = ctx.createGain();
    gain2.gain.setValueAtTime(0.2, now);

    osc1.connect(filter);
    osc2.connect(gain2);
    gain2.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);

    osc1.start(now);
    osc2.start(now);
    osc1.stop(now + duration + 0.05);
    osc2.stop(now + duration + 0.05);
  }

  public sfxSparkle(): void {
    this.playFeltNote(698.46, 0.34, 0.055, 0);
    this.playFeltNote(880.0, 0.38, 0.05, 0.06);
    this.playFeltNote(1046.5, 0.45, 0.045, 0.12);
  }

  public sfxSoftPop(): void {
    this.playFeltNote(460, 0.12, 0.075, 0);
    this.playFeltNote(620, 0.16, 0.05, 0.04);
  }

  public sfxPatPat(): void {
    this.playFeltNote(523.25, 0.18, 0.06, 0);
    this.playFeltNote(659.25, 0.22, 0.055, 0.07);
    this.playFeltNote(783.99, 0.3, 0.045, 0.14);
  }

  public sfxBlowWish(): void {
    [349.23, 440.0, 523.25, 698.46, 880.0].forEach((freq, i) => {
      this.playFeltNote(freq, 0.65, 0.065, i * 0.08);
    });
  }

  public sfxGiftArrived(): void {
    this.playFeltNote(587.33, 0.28, 0.07, 0);
    this.playFeltNote(783.99, 0.32, 0.07, 0.09);
    this.playFeltNote(1046.5, 0.5, 0.065, 0.18);
  }

  public setConfig(config: MusicConfig): void {
    const changed =
      config.sourceType !== this.currentConfig.sourceType ||
      config.audioUrl !== this.currentConfig.audioUrl;
    this.currentConfig = config;
    if (changed && this.playing) {
      this.stop();
      this.play();
    }
  }

  public setVolume(v: number): void {
    this.volume = Math.max(0, Math.min(1, v));
    if (this.htmlAudio) {
      this.htmlAudio.volume = this.volume;
    }
  }

  public isPlaying(): boolean {
    return this.playing;
  }

  private schedulePiano(): void {
    if (!this.playing || this.currentConfig.sourceType !== "piano") return;
    const [mel, beats, bass] =
      PIANO_MELODY[this.melodyIdx % PIANO_MELODY.length];
    const sec = beats * 0.44;
    this.playFeltNote(mel, sec * 1.15, 0.095);
    if (bass > 0) {
      this.playFeltNote(bass, sec * 1.8, 0.05);
    }
    this.melodyIdx = (this.melodyIdx + 1) % PIANO_MELODY.length;
    this.pianoTimer = setTimeout(() => this.schedulePiano(), sec * 1000);
  }

  public async play(): Promise<boolean> {
    this.ensureCtx();
    this.stopInternal();
    this.playing = true;

    if (
      this.currentConfig.sourceType !== "piano" &&
      this.currentConfig.audioUrl
    ) {
      try {
        const audio = new Audio(this.currentConfig.audioUrl);
        audio.loop = true;
        audio.volume = this.volume;
        audio.crossOrigin = "anonymous";
        this.htmlAudio = audio;
        await audio.play();
        return true;
      } catch {
        // Graceful fallback to gentle built-in piano if custom URL fails
        this.htmlAudio = null;
        this.melodyIdx = 0;
        this.schedulePiano();
        return true;
      }
    }

    this.melodyIdx = 0;
    this.schedulePiano();
    return true;
  }

  private stopInternal(): void {
    if (this.pianoTimer) {
      clearTimeout(this.pianoTimer);
      this.pianoTimer = null;
    }
    if (this.htmlAudio) {
      this.htmlAudio.pause();
      this.htmlAudio.currentTime = 0;
      this.htmlAudio = null;
    }
  }

  public stop(): void {
    this.playing = false;
    this.stopInternal();
  }

  public async toggle(): Promise<boolean> {
    if (this.playing) {
      this.stop();
      return false;
    }
    await this.play();
    return true;
  }
}

export const birthdayAudio = new BirthdayAudioEngine();
