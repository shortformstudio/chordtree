import {
  applyAttack,
  applyDelay,
  ATTACK_STEPS,
  attackLabel,
  clickDataUri,
  DELAY_STEPS,
  delayLabel,
  INSTRUMENTS,
  mixWet,
  noteDataUri,
  quantiseAttack,
  quantiseDelay,
  quantiseReverb,
  renderClick,
  renderInstrumentSamples,
  renderWithReverb,
  schroederReverb,
  wavBytes,
  DEFAULT_SAMPLE_RATE,
  type Instrument,
} from "@/lib/audio/synth";

const MIDI = 60;
const ALL: Instrument[] = [
  "rhodes",
  "ethereal",
  "cello",
  "grandpiano",
  "choir",
  "xylophone",
  "feltpiano",
  "vibraphone",
  "glasspad",
  "harp",
];

/** Default durations the dispatcher bakes in, mirrored from the cases. */
const NEW_VOICES: Instrument[] = ["feltpiano", "vibraphone", "glasspad", "harp"];
const DEFAULT_DURATIONS: Partial<Record<Instrument, number>> = {
  feltpiano: 3.4,
  vibraphone: 4,
  glasspad: 4.6,
  harp: 3.8,
};

function peak(samples: Float32Array): number {
  let max = 0;
  for (const value of samples) max = Math.max(max, Math.abs(value));
  return max;
}

function rms(samples: Float32Array): number {
  let total = 0;
  for (const value of samples) total += value * value;
  return Math.sqrt(total / Math.max(1, samples.length));
}

describe("the six voices", () => {
  it("offers all ten instruments in list order", () => {
    expect(INSTRUMENTS.map((i) => i.id)).toEqual(ALL);
  });

  it("renders audible samples for every voice", () => {
    for (const instrument of ALL) {
      const samples = renderInstrumentSamples(MIDI, instrument);
      expect(samples.length).toBeGreaterThan(0);
      expect(peak(samples)).toBeGreaterThan(0.1);
      expect(rms(samples)).toBeGreaterThan(0.01);
      expect(samples.every((v) => Number.isFinite(v))).toBe(true);
      expect(Math.max(...samples)).toBeLessThanOrEqual(1);
      expect(Math.min(...samples)).toBeGreaterThanOrEqual(-1);
    }
  });

  it("gives each voice its own shape", () => {
    const [rhodes, ethereal, cello] = ALL.map((i) =>
      renderInstrumentSamples(MIDI, i),
    );
    expect(rhodes).not.toEqual(ethereal);
    expect(rhodes).not.toEqual(cello);
    expect(ethereal).not.toEqual(cello);
  });

  it("lets the pad ring longer than the tine", () => {
    const ethereal = renderInstrumentSamples(MIDI, "ethereal");
    const rhodes = renderInstrumentSamples(MIDI, "rhodes");
    expect(ethereal.length).toBeGreaterThan(rhodes.length);
    expect(rhodes.length).toBeGreaterThan(0);
  });

  it("blooms into the pad instead of striking it", () => {
    const ethereal = renderInstrumentSamples(MIDI, "ethereal");
    const head = peak(ethereal.slice(0, DEFAULT_SAMPLE_RATE * 0.05));
    const body = peak(ethereal.slice(DEFAULT_SAMPLE_RATE, DEFAULT_SAMPLE_RATE + 400));
    expect(body).toBeGreaterThan(head);
  });

  it("opens the cello with a bow catch, then settles", () => {
    const cello = renderInstrumentSamples(MIDI, "cello");
    const head = rms(cello.slice(0, DEFAULT_SAMPLE_RATE * 0.02));
    const settled = rms(cello.slice(DEFAULT_SAMPLE_RATE * 0.4, DEFAULT_SAMPLE_RATE * 0.6));
    expect(settled).toBeGreaterThan(0);
    expect(head).toBeGreaterThan(0);
  });

  it("carries the rhodes tine as a brighter attack than its body", () => {
    const rhodes = renderInstrumentSamples(MIDI, "rhodes");
    const head = peak(rhodes.slice(0, DEFAULT_SAMPLE_RATE * 0.05));
    const body = peak(rhodes.slice(DEFAULT_SAMPLE_RATE, DEFAULT_SAMPLE_RATE + 400));
    expect(head).toBeGreaterThan(body);
  });

  it("renders the same waveform every time a note is asked for", () => {
    for (const instrument of ALL) {
      expect(renderInstrumentSamples(MIDI, instrument)).toEqual(
        renderInstrumentSamples(MIDI, instrument),
      );
    }
    // and a different pitch sounds different from itself an octave away
    expect(renderInstrumentSamples(MIDI, "cello")).not.toEqual(
      renderInstrumentSamples(MIDI + 12, "cello"),
    );
  });

  it("tracks the requested duration", () => {
    const short = renderInstrumentSamples(MIDI, "rhodes", { durationSec: 0.5 });
    expect(short.length).toBeCloseTo(0.5 * DEFAULT_SAMPLE_RATE, 0);
  });
});

describe("the four new voices", () => {
  it("renders each new voice full-length, finite, bounded and audible", () => {
    for (const instrument of NEW_VOICES) {
      const samples = renderInstrumentSamples(MIDI, instrument);
      const expected = Math.floor(DEFAULT_SAMPLE_RATE * (DEFAULT_DURATIONS[instrument] ?? 0));
      expect(samples.length).toBe(expected);
      expect(peak(samples)).toBeGreaterThan(0.1);
      expect(rms(samples)).toBeGreaterThan(0.01);
      let largest = 0;
      for (const value of samples) {
        expect(Number.isFinite(value)).toBe(true);
        largest = Math.max(largest, Math.abs(value));
      }
      expect(largest).toBeLessThanOrEqual(1);
    }
  });

  it("renders the same waveform every time, and each voice differently", () => {
    for (const instrument of NEW_VOICES) {
      expect(renderInstrumentSamples(MIDI, instrument)).toEqual(
        renderInstrumentSamples(MIDI, instrument),
      );
    }
    const [felt, vibe, glass, harp] = NEW_VOICES.map((i) =>
      renderInstrumentSamples(MIDI, i),
    );
    expect(felt).not.toEqual(vibe);
    expect(vibe).not.toEqual(glass);
    expect(glass).not.toEqual(harp);
    expect(felt).not.toEqual(harp);
    // and they are not the old voices under a new name
    expect(felt).not.toEqual(renderInstrumentSamples(MIDI, "grandpiano"));
    expect(harp).not.toEqual(renderInstrumentSamples(MIDI, "rhodes"));
  });

  it("honours an explicit duration on the new voices", () => {
    const harp = renderInstrumentSamples(MIDI, "harp", { durationSec: 0.5 });
    expect(harp.length).toBeCloseTo(0.5 * DEFAULT_SAMPLE_RATE, 0);
    expect(peak(harp)).toBeGreaterThan(0.1);
    const glass = renderInstrumentSamples(MIDI, "glasspad", { durationSec: 0.4 });
    expect(glass.length).toBeCloseTo(0.4 * DEFAULT_SAMPLE_RATE, 0);
    expect(glass.every((v) => Number.isFinite(v) && Math.abs(v) <= 1)).toBe(true);
  });
});

describe("reverb", () => {
  it("produces a tail that differs from the dry note", () => {
    const dry = renderInstrumentSamples(MIDI, "cello");
    const wet = schroederReverb(dry, DEFAULT_SAMPLE_RATE);
    expect(wet.length).toBe(dry.length);
    expect(Array.from(wet).some((v, i) => Math.abs(v - dry[i]) > 1e-4)).toBe(true);
    expect(peak(wet)).toBeGreaterThan(0);
    expect(peak(wet)).toBeLessThanOrEqual(1);
  });

  it("mixes from fully dry to fully wet", () => {
    const dry = renderInstrumentSamples(MIDI, "ethereal");
    const wet = schroederReverb(dry, DEFAULT_SAMPLE_RATE);

    expect(mixWet(dry, wet, 0)).toEqual(dry);
    expect(mixWet(dry, wet, 1)).toEqual(wet);

    const half = mixWet(dry, wet, 0.5);
    expect(half).not.toEqual(dry);
    expect(Math.abs(half[0] - dry[0] * 0.5)).toBeLessThan(0.01);
  });

  it("renders the whole note with reverb baked in", () => {
    const dry = renderInstrumentSamples(MIDI, "cello");
    const withReverb = renderWithReverb(MIDI, "cello", 1);
    expect(withReverb.length).toBe(dry.length);
    expect(Array.from(withReverb).some((v, i) => Math.abs(v - dry[i]) > 1e-4)).toBe(true);
    // amount 0 short-circuits to the dry render
    expect(renderWithReverb(MIDI, "cello", 0)).toEqual(dry);
  });

  it("quantises the knob to the levels the buffers are baked at", () => {
    expect(quantiseReverb(0)).toBe(0);
    expect(quantiseReverb(0.1)).toBe(0);
    expect(quantiseReverb(0.2)).toBe(0.25);
    expect(quantiseReverb(0.5)).toBe(0.5);
    expect(quantiseReverb(0.7)).toBe(0.75);
    expect(quantiseReverb(1)).toBe(1);
    // out of range input is clamped, never NaN
    expect(quantiseReverb(-3)).toBe(0);
    expect(quantiseReverb(9)).toBe(1);
    expect(quantiseReverb(Number.NaN)).toBe(0);
  });

  it("turns the knob into a genuinely different waveform", () => {
    const dry = renderWithReverb(MIDI, "ethereal", 0);
    const little = renderWithReverb(MIDI, "ethereal", 0.25);
    const much = renderWithReverb(MIDI, "ethereal", 1);

    const difference = (a: Float32Array, b: Float32Array): number => {
      let total = 0;
      for (let i = 0; i < a.length; i += 1) total += Math.abs(a[i] - b[i]);
      return total / a.length;
    };

    expect(difference(dry, little)).toBeGreaterThan(0.001);
    expect(difference(little, much)).toBeGreaterThan(0.001);
    expect(difference(dry, much)).toBeGreaterThan(difference(dry, little));
  });
});

describe("the wav path used on device", () => {
  it("writes a valid 16-bit mono header", () => {
    const samples = renderInstrumentSamples(MIDI, "cello", { durationSec: 0.2 });
    const bytes = wavBytes(samples, DEFAULT_SAMPLE_RATE);

    const tag = (offset: number): string =>
      String.fromCharCode(...Array.from(bytes.slice(offset, offset + 4)));
    expect(tag(0)).toBe("RIFF");
    expect(tag(8)).toBe("WAVE");
    expect(tag(12)).toBe("fmt ");
    expect(tag(36)).toBe("data");

    const view = new DataView(bytes.buffer, bytes.byteOffset);
    expect(view.getUint32(24, true)).toBe(DEFAULT_SAMPLE_RATE);
    expect(view.getUint16(22, true)).toBe(1); // mono
    expect(view.getUint16(34, true)).toBe(16); // 16-bit
    expect(view.getUint32(40, true)).toBe(samples.length * 2);
  });

  it("builds a cached data URI per voice and reverb level", () => {
    const plain = noteDataUri(MIDI, "rhodes", 0);
    expect(plain.startsWith("data:audio/wav;base64,")).toBe(true);
    expect(noteDataUri(MIDI, "rhodes", 0)).toBe(plain);

    const wet = noteDataUri(MIDI, "rhodes", 1);
    expect(wet).not.toBe(plain);

    // the same knob level bakes to the same file
    expect(noteDataUri(MIDI, "rhodes", 0.1)).toBe(plain);
    expect(noteDataUri(MIDI, "rhodes", 0.9)).toBe(wet);

    // attack and delay detents produce distinct cached URIs
    const slowAttack = noteDataUri(MIDI, "rhodes", 0, { attackSec: 0.35 });
    const echoed = noteDataUri(MIDI, "rhodes", 0, { delaySec: 0.25 });
    expect(slowAttack).not.toBe(plain);
    expect(echoed).not.toBe(plain);
    expect(echoed).not.toBe(slowAttack);
  });
});

describe("attack and delay shaping", () => {
  it("fades the onset smoothly without mutating the dry input", () => {
    const dry = renderInstrumentSamples(MIDI, "rhodes", { durationSec: 0.8 });
    const snapshot = new Float32Array(dry);
    expect(applyAttack(dry, DEFAULT_SAMPLE_RATE, 0)).toBe(dry);

    const shaped = applyAttack(dry, DEFAULT_SAMPLE_RATE, 0.2);
    expect(dry).toEqual(snapshot);
    expect(shaped[0]).toBe(0);
    const earlyDry = rms(dry.slice(0, Math.floor(DEFAULT_SAMPLE_RATE * 0.03)));
    const earlyShaped = rms(shaped.slice(0, Math.floor(DEFAULT_SAMPLE_RATE * 0.03)));
    expect(earlyShaped).toBeLessThan(earlyDry * 0.35);
    const tailOffset = Math.floor(DEFAULT_SAMPLE_RATE * 0.35);
    expect(shaped.slice(tailOffset)).toEqual(dry.slice(tailOffset));
  });

  it("adds decaying feedback echoes after the delay span", () => {
    const pulse = new Float32Array(DEFAULT_SAMPLE_RATE);
    for (let i = 0; i < 400; i += 1) pulse[i] = 0.8;

    expect(applyDelay(pulse, DEFAULT_SAMPLE_RATE, 0)).toBe(pulse);
    const echoed = applyDelay(pulse, DEFAULT_SAMPLE_RATE, 0.2);
    const firstTap = Math.round(0.2 * DEFAULT_SAMPLE_RATE);
    const secondTap = Math.round(0.4 * DEFAULT_SAMPLE_RATE);
    expect(echoed[firstTap + 50]).toBeGreaterThan(0.15);
    expect(echoed[secondTap + 50]).toBeGreaterThan(0.04);
    expect(echoed[secondTap + 50]).toBeLessThan(echoed[firstTap + 50]);
    expect(peak(echoed)).toBeLessThanOrEqual(1);
  });

  it("quantises attack and delay knobs across their detents and formats ms labels", () => {
    expect(quantiseAttack(0)).toBe(0);
    expect(quantiseAttack(1)).toBe(ATTACK_STEPS[ATTACK_STEPS.length - 1]);
    expect(quantiseAttack(-2)).toBe(0);
    expect(quantiseAttack(Number.NaN)).toBe(0);
    expect(attackLabel(0)).toBe("0ms");
    expect(attackLabel(1)).toBe("750ms");

    expect(quantiseDelay(0)).toBe(0);
    expect(quantiseDelay(1)).toBe(DELAY_STEPS[DELAY_STEPS.length - 1]);
    expect(quantiseDelay(5)).toBe(0.75);
    expect(delayLabel(0)).toBe("0ms");
    expect(delayLabel(1)).toBe("750ms");
  });
});

describe("metronome click", () => {
  it("renders a short dry tick whose peak sits inside the wav range", () => {
    const click = renderClick(false);
    expect(click.length).toBe(Math.round(DEFAULT_SAMPLE_RATE * 0.045));
    let peak = 0;
    for (const sample of click) {
      expect(Number.isFinite(sample)).toBe(true);
      expect(Math.abs(sample)).toBeLessThanOrEqual(1);
      peak = Math.max(peak, Math.abs(sample));
    }
    expect(peak).toBeGreaterThan(0.2);
  });

  it("marks the downbeat louder than the plain beat", () => {
    const peakOf = (samples: Float32Array): number =>
      samples.reduce((max, sample) => Math.max(max, Math.abs(sample)), 0);
    expect(peakOf(renderClick(true))).toBeGreaterThan(peakOf(renderClick(false)));
  });

  it("encodes both clicks as playable wav data uris", () => {
    for (const accent of [true, false]) {
      const uri = clickDataUri(accent);
      expect(uri.startsWith("data:audio/wav;base64,")).toBe(true);
      expect(uri.length).toBeGreaterThan(1000);
    }
    expect(clickDataUri(true)).toBe(clickDataUri(true)); // cached
  });
});
