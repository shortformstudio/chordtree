import { Platform } from "react-native";

import {
  DEFAULT_SAMPLE_RATE,
  clickDataUri,
  noteDataUri,
  quantiseAttack,
  quantiseDelay,
  quantiseReverb,
  renderClick,
  renderWithReverb,
  type Instrument,
} from "./synth";

/**
 * One engine, two voices.
 * web    -> AudioBuffer playback
 * native -> pre-rendered wav data URIs through expo-audio (works in Expo Go)
 *
 * Reverb is mixed into the rendered buffer rather than a send path: the knob
 * picks a level, both backends render that exact level, and the tail rings out
 * on the same Schroeder algorithm wherever the app runs.
 */

export interface NoteExpression {
  attack?: number;
  delay?: number;
  volume?: number;
}

export interface AudioEngine {
  readonly kind: "web" | "expo-audio" | "silent";
  unlock(): Promise<void>;
  noteOn(midi: number, velocity?: number, expression?: NoteExpression): void;
  noteOff(midi: number): void;
  /** dry metronome tick — accent marks the downbeat of each measure */
  click(accent: boolean): void;
  releaseAll(): void;
  setInstrument(instrument: Instrument): void;
  setReverb(amount: number): void;
  /** knob position 0..1 → attack detent, baked into the next render */
  setAttack(amount: number): void;
  /** knob position 0..1 → delay detent, baked into the next render */
  setDelay(amount: number): void;
  /** knob position 0..1 → set-wide volume level */
  setVolume(amount: number): void;
}

/** Base release, widened by reverb and delay so tails have room to ring. */
const BASE_RELEASE_SEC = 0.24;
const MAX_WEB_BUFFERS = 96;
const MAX_WEB_VOICES = 24;
const MAX_EXPO_PLAYERS = 64;

interface WebAudioContextLike {
  currentTime: number;
  state: string;
  destination: unknown;
  sampleRate: number;
  resume(): Promise<void>;
  createGain(): { gain: AudioParamLike; connect(target: unknown): void };
  createBuffer(channels: number, length: number, sampleRate: number): {
    getChannelData(channel: number): Float32Array;
  };
  createBufferSource(): {
    buffer: unknown;
    connect(target: unknown): void;
    start(when?: number): void;
    stop(when?: number): void;
  };
}

interface AudioParamLike {
  value: number;
  setValueAtTime(value: number, startTime: number): void;
  linearRampToValueAtTime(value: number, endTime: number): void;
  exponentialRampToValueAtTime(value: number, endTime: number): void;
  cancelScheduledValues(startTime: number): void;
}

interface WebVoice {
  gain: AudioParamLike;
  source: { stop(when?: number): void };
}

class WebAudioEngine implements AudioEngine {
  readonly kind = "web" as const;

  private ctx: WebAudioContextLike | null = null;
  private master: { gain: AudioParamLike; connect(target: unknown): void } | null = null;
  private buffers = new Map<string, unknown>();
  private voices = new Map<number, WebVoice>();
  private instrument: Instrument = "rhodes";
  private reverb = 0;
  private attack = 0;
  private delay = 0;
  private volume = 0.8;

  async unlock(): Promise<void> {
    const ctx = this.ensureContext();
    if (!ctx) return;
    if (ctx.state === "suspended") {
      try {
        await ctx.resume();
      } catch {
        // autoplay policy — the next gesture retries
      }
    }
  }

  setInstrument(instrument: Instrument): void {
    this.instrument = instrument;
  }

  setReverb(amount: number): void {
    this.reverb = quantiseReverb(amount);
  }

  setAttack(amount: number): void {
    this.attack = quantiseAttack(amount);
  }

  setDelay(amount: number): void {
    this.delay = quantiseDelay(amount);
  }

  setVolume(amount: number): void {
    this.volume = Number.isFinite(amount) ? Math.min(1, Math.max(0, amount)) : 0.8;
  }

  private release(delaySec = this.delay): number {
    return BASE_RELEASE_SEC + this.reverb * 0.75 + delaySec * 1.6;
  }

  private ensureContext(): WebAudioContextLike | null {
    if (this.ctx) return this.ctx;
    const g = globalThis as unknown as {
      AudioContext?: new () => WebAudioContextLike;
      webkitAudioContext?: new () => WebAudioContextLike;
    };
    const Ctor = g.AudioContext ?? g.webkitAudioContext;
    if (!Ctor) return null;

    const ctx = new Ctor();
    const master = ctx.createGain();
    master.gain.value = 0.5;
    master.connect(ctx.destination);

    this.ctx = ctx;
    this.master = master;
    return ctx;
  }

  private bufferFor(midi: number, attackSec = this.attack, delaySec = this.delay): unknown {
    const safeMidi = Number.isFinite(midi) ? Math.min(127, Math.max(0, Math.round(midi))) : 60;
    const key = `${this.instrument}|${safeMidi}|${this.reverb}|${attackSec}|${delaySec}`;
    const cached = this.buffers.get(key);
    if (cached) {
      this.buffers.delete(key);
      this.buffers.set(key, cached);
      return cached;
    }
    const ctx = this.ensureContext();
    if (!ctx) return null;

    const samples = renderWithReverb(safeMidi, this.instrument, this.reverb, {
      sampleRate: DEFAULT_SAMPLE_RATE,
      attackSec,
      delaySec,
    });
    const buffer = ctx.createBuffer(1, samples.length, DEFAULT_SAMPLE_RATE);
    buffer.getChannelData(0).set(samples);
    if (this.buffers.size >= MAX_WEB_BUFFERS) {
      const oldest = this.buffers.keys().next().value;
      if (oldest !== undefined) this.buffers.delete(oldest);
    }
    this.buffers.set(key, buffer);
    return buffer;
  }

  noteOn(midi: number, velocity = 0.85, expression?: NoteExpression): void {
    if (!Number.isFinite(midi)) return;
    const safeMidi = Math.min(127, Math.max(0, Math.round(midi)));
    const safeVel = Number.isFinite(velocity) ? velocity : 0.85;
    const effVol =
      expression?.volume !== undefined && Number.isFinite(expression.volume)
        ? Math.min(1, Math.max(0, expression.volume))
        : this.volume;
    if (effVol <= 0.005) return;

    const effAttack =
      expression?.attack !== undefined ? quantiseAttack(expression.attack) : this.attack;
    const effDelay =
      expression?.delay !== undefined ? quantiseDelay(expression.delay) : this.delay;

    const ctx = this.ensureContext();
    if (!ctx || !this.master) return;
    if (ctx.state === "suspended") void ctx.resume();

    this.noteOff(safeMidi);

    if (this.voices.size >= MAX_WEB_VOICES) {
      const oldestMidi = this.voices.keys().next().value;
      if (oldestMidi !== undefined) this.noteOff(oldestMidi);
    }

    const buffer = this.bufferFor(safeMidi, effAttack, effDelay);
    if (!buffer) return;

    const source = ctx.createBufferSource();
    source.buffer = buffer;

    const gain = ctx.createGain();
    const now = Number.isFinite(ctx.currentTime) ? ctx.currentTime : 0;
    const peak = Math.max(0.015, Math.min(0.95, safeVel * (0.08 + effVol * 0.72)));
    gain.gain.setValueAtTime(peak, now);

    source.connect(gain);
    gain.connect(this.master);
    source.start(now);

    this.voices.set(safeMidi, { gain: gain.gain, source });
  }

  /** Base release for normal noteOff, widened by reverb and delay; fast fade for transport pause. */
  private fadeOutVoice(midi: number, releaseSec: number): void {
    const safeMidi = Math.min(127, Math.max(0, Math.round(midi)));
    const ctx = this.ctx;
    const voice = this.voices.get(safeMidi);
    if (!ctx || !voice) return;
    const now = Number.isFinite(ctx.currentTime) ? ctx.currentTime : 0;
    try {
      voice.gain.cancelScheduledValues(now);
      const currentGain = Number.isFinite(voice.gain.value) ? voice.gain.value : 0.25;
      voice.gain.setValueAtTime(Math.max(0.0001, currentGain), now);
      voice.gain.exponentialRampToValueAtTime(0.0001, now + releaseSec);
    } catch {
      // already released
    }
    try {
      voice.source.stop(now + releaseSec + 0.02);
    } catch {
      // already stopped
    }
    this.voices.delete(safeMidi);
  }

  noteOff(midi: number): void {
    if (!Number.isFinite(midi)) return;
    this.fadeOutVoice(midi, this.release());
  }

  click(accent: boolean): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.master) return;
    if (ctx.state === "suspended") void ctx.resume();

    const key = `click|${accent ? 1 : 0}`;
    let buffer = this.buffers.get(key);
    if (!buffer) {
      const samples = renderClick(accent);
      const created = ctx.createBuffer(1, samples.length, DEFAULT_SAMPLE_RATE);
      created.getChannelData(0).set(samples);
      buffer = created;
      if (this.buffers.size >= MAX_WEB_BUFFERS) {
        const oldest = this.buffers.keys().next().value;
        if (oldest !== undefined) this.buffers.delete(oldest);
      }
      this.buffers.set(key, buffer);
    }

    const source = ctx.createBufferSource();
    source.buffer = buffer;
    const gain = ctx.createGain();
    gain.gain.value = 0.9;
    source.connect(gain);
    gain.connect(this.master);
    const now = Number.isFinite(ctx.currentTime) ? ctx.currentTime : 0;
    source.start(now);
  }

  releaseAll(): void {
    for (const midi of [...this.voices.keys()]) this.fadeOutVoice(midi, 0.03);
  }
}

interface ExpoPlayer {
  play(): void;
  pause(): void;
  seekTo(seconds: number): void;
}

interface ExpoAudioModule {
  createAudioPlayer(source: { uri: string }): ExpoPlayer;
  setAudioModeAsync(mode: Record<string, unknown>): Promise<void>;
}

class ExpoAudioEngine implements AudioEngine {
  readonly kind = "expo-audio" as const;

  private module: ExpoAudioModule | null = null;
  private players = new Map<string, ExpoPlayer>();
  private live = new Map<number, string>();
  private unlocked = false;
  private instrument: Instrument = "rhodes";
  private reverb = 0;
  private attack = 0;
  private delay = 0;
  private volume = 0.8;

  private audio(): ExpoAudioModule | null {
    if (this.module) return this.module;
    try {
      // required lazily so the web bundle never pulls the native module
      this.module = require("expo-audio") as ExpoAudioModule;
      return this.module;
    } catch {
      return null;
    }
  }

  async unlock(): Promise<void> {
    if (this.unlocked) return;
    const audio = this.audio();
    if (!audio) return;
    this.unlocked = true;
    try {
      await audio.setAudioModeAsync({
        playsInSilentMode: true,
        allowsRecording: false,
        shouldPlayInBackground: false,
        interruptionMode: "mixWithOthers",
      });
    } catch {
      // older hosts ignore unknown keys
    }
  }

  setInstrument(instrument: Instrument): void {
    this.instrument = instrument;
  }

  setReverb(amount: number): void {
    this.reverb = quantiseReverb(amount);
  }

  setAttack(amount: number): void {
    this.attack = quantiseAttack(amount);
  }

  setDelay(amount: number): void {
    this.delay = quantiseDelay(amount);
  }

  setVolume(amount: number): void {
    this.volume = Number.isFinite(amount) ? Math.min(1, Math.max(0, amount)) : 0.8;
  }

  private keyFor(midi: number, attackSec = this.attack, delaySec = this.delay, vol = this.volume): string {
    const qVol = Math.round(vol * 10) / 10;
    return `${midi}|${this.instrument}|${this.reverb}|${attackSec}|${delaySec}|${qVol}`;
  }

  private playerFor(midi: number, expression?: NoteExpression): ExpoPlayer | null {
    if (!Number.isFinite(midi)) return null;
    const safeMidi = Math.min(127, Math.max(0, Math.round(midi)));
    const effVol =
      expression?.volume !== undefined && Number.isFinite(expression.volume)
        ? Math.min(1, Math.max(0, expression.volume))
        : this.volume;
    if (effVol <= 0.005) return null;
    const effAttack =
      expression?.attack !== undefined ? quantiseAttack(expression.attack) : this.attack;
    const effDelay =
      expression?.delay !== undefined ? quantiseDelay(expression.delay) : this.delay;

    const key = this.keyFor(safeMidi, effAttack, effDelay, effVol);
    const existing = this.players.get(key);
    if (existing) {
      this.players.delete(key);
      this.players.set(key, existing);
      this.live.set(safeMidi, key);
      return existing;
    }
    const audio = this.audio();
    if (!audio) return null;
    try {
      const player = audio.createAudioPlayer({
        uri: noteDataUri(safeMidi, this.instrument, this.reverb, {
          attackSec: effAttack,
          delaySec: effDelay,
          velocity: Math.max(0.05, Math.min(1, effVol)),
        }),
      });
      if (this.players.size >= MAX_EXPO_PLAYERS) {
        const activeKeys = new Set(this.live.values());
        for (const candidate of this.players.keys()) {
          if (!activeKeys.has(candidate)) {
            this.players.delete(candidate);
            break;
          }
        }
      }
      this.players.set(key, player);
      this.live.set(safeMidi, key);
      return player;
    } catch {
      return null;
    }
  }

  noteOn(midi: number, _velocity?: number, expression?: NoteExpression): void {
    if (!this.unlocked) void this.unlock();
    const player = this.playerFor(midi, expression);
    if (!player) return;
    try {
      player.seekTo(0);
      player.play();
    } catch {
      // player still warming up
    }
  }

  noteOff(midi: number): void {
    const key = this.live.get(midi);
    if (!key) return;
    const player = this.players.get(key);
    if (!player) return;
    try {
      player.pause();
    } catch {
      // already stopped
    }
    this.live.delete(midi);
  }

  click(accent: boolean): void {
    if (!this.unlocked) void this.unlock();
    const audio = this.audio();
    if (!audio) return;
    const key = `click|${accent ? 1 : 0}`;
    let player = this.players.get(key);
    if (!player) {
      try {
        player = audio.createAudioPlayer({ uri: clickDataUri(accent) });
      } catch {
        return;
      }
      if (this.players.size >= MAX_EXPO_PLAYERS) {
        const activeKeys = new Set(this.live.values());
        for (const candidate of this.players.keys()) {
          if (!activeKeys.has(candidate) && !candidate.startsWith("click|")) {
            this.players.delete(candidate);
            break;
          }
        }
      }
      this.players.set(key, player);
    }
    try {
      player.seekTo(0);
      player.play();
    } catch {
      // player still warming up
    }
  }

  releaseAll(): void {
    for (const [midi, key] of [...this.live]) {
      const player = this.players.get(key);
      try {
        player?.pause();
      } catch {
        // ignore
      }
      this.live.delete(midi);
    }
  }
}

class SilentEngine implements AudioEngine {
  readonly kind = "silent" as const;
  async unlock(): Promise<void> {}
  noteOn(): void {}
  noteOff(): void {}
  click(): void {}
  releaseAll(): void {}
  setInstrument(): void {}
  setReverb(): void {}
  setAttack(): void {}
  setDelay(): void {}
  setVolume(): void {}
}

export function createAudioEngine(): AudioEngine {
  if (Platform.OS === "web") {
    const g = globalThis as unknown as { AudioContext?: unknown; webkitAudioContext?: unknown };
    if (g.AudioContext || g.webkitAudioContext) return new WebAudioEngine();
    return new SilentEngine();
  }
  return new ExpoAudioEngine();
}
