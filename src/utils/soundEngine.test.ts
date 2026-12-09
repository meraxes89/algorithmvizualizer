import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { publishStep, stepBus } from '../core/events';
import type { SearchStep, SortStep } from '../core/steps';
import { soundEngine, subscribeToStepEvents } from './soundEngine';
import type { SoundProfile } from './soundEngine';

// ─── Fake Web Audio ──────────────────────────────────────────────────────────
// jsdom has no Web Audio implementation, so these recording fakes stand in
// for AudioContext / OscillatorNode / GainNode / StereoPannerNode. They keep
// every parameter call so tests can assert on the frequency, pan, and gain
// envelope the real SoundEngine schedules.

type ParamCall = { readonly value: number; readonly time: number };

class FakeAudioParam {
  value = 0;
  readonly setCalls: ParamCall[] = [];
  readonly cancelCalls: number[] = [];
  readonly linearRampCalls: ParamCall[] = [];
  readonly exponentialRampCalls: ParamCall[] = [];

  setValueAtTime(value: number, time: number): FakeAudioParam {
    this.setCalls.push({ value, time });
    this.value = value;
    return this;
  }

  cancelScheduledValues(time: number): void {
    this.cancelCalls.push(time);
  }

  linearRampToValueAtTime(value: number, time: number): FakeAudioParam {
    this.linearRampCalls.push({ value, time });
    this.value = value;
    return this;
  }

  exponentialRampToValueAtTime(value: number, time: number): FakeAudioParam {
    this.exponentialRampCalls.push({ value, time });
    this.value = value;
    return this;
  }
}

class FakeAudioDestination {
  readonly kind = 'destination' as const;
}

class FakeOscillatorNode {
  type: OscillatorType = 'sine';
  readonly frequency = new FakeAudioParam();
  readonly connectedTo: unknown[] = [];
  readonly startCalls: Array<number | undefined> = [];

  connect(destination: unknown): void {
    this.connectedTo.push(destination);
  }

  start(when?: number): void {
    this.startCalls.push(when);
  }
}

class FakeGainNode {
  readonly gain = new FakeAudioParam();
  readonly connectedTo: unknown[] = [];

  connect(destination: unknown): void {
    this.connectedTo.push(destination);
  }
}

class FakeStereoPannerNode {
  readonly pan = new FakeAudioParam();
  readonly connectedTo: unknown[] = [];

  connect(destination: unknown): void {
    this.connectedTo.push(destination);
  }
}

class FakeAudioContext {
  static instances: FakeAudioContext[] = [];

  currentTime = 0;
  state: AudioContextState = 'suspended';
  readonly destination = new FakeAudioDestination();
  readonly oscillators: FakeOscillatorNode[] = [];
  readonly gains: FakeGainNode[] = [];
  readonly panners: FakeStereoPannerNode[] = [];
  resumeCalls = 0;

  constructor() {
    FakeAudioContext.instances.push(this);
  }

  resume(): Promise<void> {
    this.resumeCalls += 1;
    this.state = 'running';
    return Promise.resolve();
  }

  createOscillator(): FakeOscillatorNode {
    const osc = new FakeOscillatorNode();
    this.oscillators.push(osc);
    return osc;
  }

  createGain(): FakeGainNode {
    const gain = new FakeGainNode();
    this.gains.push(gain);
    return gain;
  }

  createStereoPanner(): FakeStereoPannerNode {
    const panner = new FakeStereoPannerNode();
    this.panners.push(panner);
    return panner;
  }
}

// The engine's fields (audioCtx, oscPool, poolIndex, isPoolInitialized,
// isEnabled, volume, soundProfile) are declared public on the class, so
// resetting them here is using the public surface, not reaching past it.
// A fresh singleton per test via module reset would give the engine a
// different stepBus than the one this file publishes on.
const resetSoundEngine = (): void => {
  soundEngine.disable();
  soundEngine.audioCtx = null;
  soundEngine.oscPool = [];
  soundEngine.poolIndex = 0;
  soundEngine.isPoolInitialized = false;
  soundEngine.setVolume(0.15);
  soundEngine.setProfile('marimba');
  stepBus.clear();
};

const onlyContext = (): FakeAudioContext => {
  const ctx = FakeAudioContext.instances[0];
  if (!ctx) {
    throw new Error('expected the engine to have created one fake AudioContext');
  }
  return ctx;
};

/** Independent re-derivation of the documented frequency mapping. */
const expectedFreq = (
  val: number,
  minVal: number,
  maxVal: number,
  algorithm = ''
): number => {
  const norm = Math.max(0, Math.min(1, (val - minVal) / (maxVal - minVal || 1)));
  if (algorithm === 'Merge Sort') {
    return 65 * Math.pow(2, norm * 2);
  }
  return 220 * Math.pow(2, norm * 2.5);
};

const expectParamCall = (call: ParamCall | undefined, value: number, time: number): void => {
  expect(call).toBeDefined();
  expect(call?.value).toBeCloseTo(value, 10);
  expect(call?.time).toBeCloseTo(time, 10);
};

describe('SoundEngine', () => {
  beforeEach(() => {
    vi.useRealTimers();
    resetSoundEngine();
    FakeAudioContext.instances = [];
    vi.stubGlobal('AudioContext', FakeAudioContext);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    resetSoundEngine();
  });

  it('is disabled by default and playNote creates no context', () => {
    expect(soundEngine.isEnabled).toBe(false);
    expect(soundEngine.audioCtx).toBeNull();
    expect(soundEngine.isPoolInitialized).toBe(false);

    soundEngine.playNote(50, 5, 100, 0.08, 'swap', { index: 0, arrayLength: 4 });

    expect(FakeAudioContext.instances).toHaveLength(0);
    expect(soundEngine.audioCtx).toBeNull();
  });

  it('enable() creates a context, resumes it, and starts a silent pool of 15', () => {
    soundEngine.enable();

    expect(soundEngine.isEnabled).toBe(true);
    expect(soundEngine.audioCtx).not.toBeNull();
    expect(soundEngine.isPoolInitialized).toBe(true);
    expect(soundEngine.oscPool).toHaveLength(15);

    const ctx = onlyContext();
    expect(FakeAudioContext.instances).toHaveLength(1);
    expect(ctx.resumeCalls).toBe(1);
    expect(ctx.state).toBe('running');
    expect(ctx.oscillators).toHaveLength(15);
    expect(ctx.gains).toHaveLength(15);
    expect(ctx.panners).toHaveLength(15);

    for (let i = 0; i < 15; i++) {
      const osc = ctx.oscillators[i];
      const gain = ctx.gains[i];
      const panner = ctx.panners[i];
      expect(osc?.type).toBe('sine');
      expect(osc?.startCalls).toHaveLength(1);
      expect(osc?.connectedTo[0]).toBe(gain);
      expect(gain?.gain.value).toBe(0);
      expect(gain?.connectedTo[0]).toBe(panner);
      expect(panner?.connectedTo[0]).toBe(ctx.destination);
    }

    // Enabling again must not build a second pool on a second context.
    soundEngine.enable();
    expect(FakeAudioContext.instances).toHaveLength(1);
    expect(ctx.oscillators).toHaveLength(15);
  });

  it('toggle() flips enabled state and silences notes while disabled', () => {
    expect(soundEngine.toggle()).toBe(true);
    expect(soundEngine.isEnabled).toBe(true);
    const ctx = onlyContext();

    soundEngine.playNote(50, 5, 100, 0.08, 'compare', { index: 0, arrayLength: 2 });
    expect(ctx.oscillators[0]?.frequency.setCalls).toHaveLength(1);

    expect(soundEngine.toggle()).toBe(false);
    expect(soundEngine.isEnabled).toBe(false);
    soundEngine.playNote(90, 5, 100, 0.08, 'compare', { index: 1, arrayLength: 2 });
    expect(ctx.oscillators[0]?.frequency.setCalls).toHaveLength(1);
    expect(ctx.oscillators[1]?.frequency.setCalls).toHaveLength(0);

    expect(soundEngine.toggle()).toBe(true);
    soundEngine.playNote(90, 5, 100, 0.08, 'compare', { index: 1, arrayLength: 2 });
    expect(ctx.oscillators[1]?.frequency.setCalls).toHaveLength(1);
  });

  it('setVolume() clamps to the 0..1 range', () => {
    soundEngine.setVolume(0.5);
    expect(soundEngine.volume).toBe(0.5);

    soundEngine.setVolume(-0.25);
    expect(soundEngine.volume).toBe(0);

    soundEngine.setVolume(1.75);
    expect(soundEngine.volume).toBe(1);

    soundEngine.setVolume(0);
    expect(soundEngine.volume).toBe(0);

    soundEngine.setVolume(1);
    expect(soundEngine.volume).toBe(1);
  });

  it('setProfile() retunes every pooled oscillator type', () => {
    soundEngine.enable();
    const ctx = onlyContext();

    const cases: ReadonlyArray<readonly [SoundProfile, OscillatorType]> = [
      ['sine', 'sine'],
      ['marimba', 'sine'],
      ['synth', 'sawtooth'],
      ['arcade', 'square'],
    ];

    for (const [profile, expectedType] of cases) {
      soundEngine.setProfile(profile);
      expect(soundEngine.soundProfile).toBe(profile);
      for (const osc of ctx.oscillators) {
        expect(osc.type).toBe(expectedType);
      }
    }
  });

  it('setProfile() before the pool exists only stores the profile', () => {
    soundEngine.setProfile('synth');

    expect(soundEngine.soundProfile).toBe('synth');
    expect(FakeAudioContext.instances).toHaveLength(0);
  });

  describe('calcFreq', () => {
    it('maps the bottom and top of the range to base and base * 2^octaves', () => {
      expect(soundEngine.calcFreq(5, 5, 100)).toBeCloseTo(220, 10);
      expect(soundEngine.calcFreq(100, 5, 100)).toBeCloseTo(220 * Math.pow(2, 2.5), 10);
      expect(soundEngine.calcFreq(52.5, 5, 100)).toBeCloseTo(220 * Math.pow(2, 1.25), 10);
    });

    it('uses a 65 Hz base with two octaves for Merge Sort', () => {
      expect(soundEngine.calcFreq(5, 5, 100, 'Merge Sort')).toBeCloseTo(65, 10);
      expect(soundEngine.calcFreq(100, 5, 100, 'Merge Sort')).toBeCloseTo(65 * Math.pow(2, 2), 10);
      expect(soundEngine.calcFreq(52.5, 5, 100, 'Merge Sort')).toBeCloseTo(
        65 * Math.pow(2, 1),
        10
      );
    });

    it('is monotonic in the value and clamps out-of-range values', () => {
      const values = [5, 25, 50, 75, 100];
      const freqs = values.map((value) => soundEngine.calcFreq(value, 5, 100));
      for (let i = 1; i < freqs.length; i++) {
        expect(freqs[i]).toBeGreaterThan(freqs[i - 1] ?? 0);
      }

      expect(soundEngine.calcFreq(-50, 5, 100)).toBeCloseTo(soundEngine.calcFreq(5, 5, 100), 10);
      expect(soundEngine.calcFreq(999, 5, 100)).toBeCloseTo(
        soundEngine.calcFreq(100, 5, 100),
        10
      );
    });

    it('respects custom min and max bounds', () => {
      // norm = (15 - 10) / (20 - 10) = 0.5
      expect(soundEngine.calcFreq(15, 10, 20)).toBeCloseTo(
        expectedFreq(15, 10, 20),
        10
      );
      expect(soundEngine.calcFreq(10, 10, 20, 'Merge Sort')).toBeCloseTo(
        expectedFreq(10, 10, 20, 'Merge Sort'),
        10
      );
    });
  });

  it('playNote no-ops without throwing when enabled but no AudioContext ctor exists', () => {
    vi.unstubAllGlobals();
    expect(window.AudioContext).toBeUndefined();

    soundEngine.enable();
    expect(soundEngine.isEnabled).toBe(true);
    expect(soundEngine.audioCtx).toBeNull();
    expect(soundEngine.isPoolInitialized).toBe(false);

    expect(() =>
      soundEngine.playNote(50, 5, 100, 0.08, 'swap', { index: 0, arrayLength: 2 })
    ).not.toThrow();
    expect(soundEngine.audioCtx).toBeNull();
    expect(FakeAudioContext.instances).toHaveLength(0);
  });

  it('a swap note schedules frequency, pan, and the gain envelope on the round-robin node', () => {
    soundEngine.enable();
    const ctx = onlyContext();
    ctx.currentTime = 4;
    soundEngine.setVolume(0.2);

    soundEngine.playNote(52.5, 5, 100, 0.08, 'swap', { index: 0, arrayLength: 11 });

    const osc = ctx.oscillators[0];
    const gain = ctx.gains[0];
    const panner = ctx.panners[0];
    expect(osc?.type).toBe('sine');
    expectParamCall(osc?.frequency.setCalls[0], expectedFreq(52.5, 5, 100), 4);
    expect(osc?.frequency.setCalls).toHaveLength(1);

    // index 0 of 11 pans hard left.
    expectParamCall(panner?.pan.setCalls[0], -1, 4);

    expect(gain?.gain.cancelCalls).toEqual([4]);
    expect(gain?.gain.setCalls).toHaveLength(2);
    expectParamCall(gain?.gain.setCalls[0], 0, 4);
    expectParamCall(gain?.gain.setCalls[1], 0, 4 + 0.08 + 0.01);
    // Swap peaks are 20% hotter than the configured volume.
    expectParamCall(gain?.gain.linearRampCalls[0], 0.2 * 1.2, 4 + 0.01);
    expectParamCall(gain?.gain.exponentialRampCalls[0], 0.0001, 4 + 0.08);

    // The next pooled node is untouched.
    expect(ctx.oscillators[1]?.frequency.setCalls).toHaveLength(0);
    expect(ctx.panners[1]?.pan.setCalls).toHaveLength(0);
    expect(ctx.gains[1]?.gain.linearRampCalls).toHaveLength(0);
  });

  it('pans from index/arrayLength and advances round-robin, wrapping after the pool', () => {
    soundEngine.enable();
    const ctx = onlyContext();

    soundEngine.playNote(5, 5, 100, 0.08, 'compare', { index: 0, arrayLength: 11 });
    soundEngine.playNote(52.5, 5, 100, 0.08, 'compare', { index: 5, arrayLength: 11 });
    soundEngine.playNote(100, 5, 100, 0.08, 'compare', { index: 10, arrayLength: 11 });

    expectParamCall(ctx.panners[0]?.pan.setCalls[0], -1, 0);
    expectParamCall(ctx.panners[1]?.pan.setCalls[0], 0, 0);
    expectParamCall(ctx.panners[2]?.pan.setCalls[0], 1, 0);
    expectParamCall(ctx.oscillators[0]?.frequency.setCalls[0], 220, 0);
    expectParamCall(
      ctx.oscillators[1]?.frequency.setCalls[0],
      expectedFreq(52.5, 5, 100),
      0
    );
    expectParamCall(
      ctx.oscillators[2]?.frequency.setCalls[0],
      expectedFreq(100, 5, 100),
      0
    );

    // Compare notes peak at the configured volume, not the swap boost.
    expectParamCall(ctx.gains[0]?.gain.linearRampCalls[0], 0.15, 0.01);

    // Filling the remaining 12 nodes and playing once more reuses node 0.
    for (let i = 3; i < 15; i++) {
      soundEngine.playNote(50, 5, 100, 0.06, 'compare', { index: i, arrayLength: 15 });
    }
    soundEngine.playNote(50, 5, 100, 0.06, 'compare', { index: 0, arrayLength: 15 });
    expect(ctx.oscillators[0]?.frequency.setCalls).toHaveLength(2);
    expect(ctx.oscillators[1]?.frequency.setCalls).toHaveLength(1);
  });

  it('applies per-algorithm waveform, duration, and peak adjustments', () => {
    soundEngine.enable();
    const ctx = onlyContext();
    ctx.currentTime = 10;
    soundEngine.setVolume(0.2);

    soundEngine.playNote(50, 5, 100, 0.08, 'compare', {
      algorithm: 'Bubble Sort',
      index: 0,
      arrayLength: 2,
    });
    soundEngine.playNote(50, 5, 100, 0.08, 'compare', {
      algorithm: 'Quick Sort',
      index: 1,
      arrayLength: 2,
    });
    soundEngine.playNote(50, 5, 100, 0.08, 'compare', {
      algorithm: 'Merge Sort',
      index: 1,
      arrayLength: 2,
    });

    // Bubble: sine, duration stretched by 1.5.
    expect(ctx.oscillators[0]?.type).toBe('sine');
    expectParamCall(ctx.gains[0]?.gain.exponentialRampCalls[0], 0.0001, 10 + 0.08 * 1.5);

    // Quick: sawtooth, half duration, peak damped to 70%.
    expect(ctx.oscillators[1]?.type).toBe('sawtooth');
    expectParamCall(ctx.gains[1]?.gain.linearRampCalls[0], 0.2 * 0.7, 10 + 0.01);
    expectParamCall(ctx.gains[1]?.gain.exponentialRampCalls[0], 0.0001, 10 + 0.08 * 0.5);

    // Merge: square, double duration, peak boosted by 1.5.
    expect(ctx.oscillators[2]?.type).toBe('square');
    expectParamCall(ctx.gains[2]?.gain.linearRampCalls[0], 0.2 * 1.5, 10 + 0.01);
    expectParamCall(ctx.gains[2]?.gain.exponentialRampCalls[0], 0.0001, 10 + 0.08 * 2);
  });

  it('picks waveforms from the sound profile for swap vs compare notes', () => {
    soundEngine.enable();
    const ctx = onlyContext();

    soundEngine.setProfile('arcade');
    soundEngine.playNote(50, 5, 100, 0.08, 'compare', { index: 0, arrayLength: 2 });
    soundEngine.playNote(50, 5, 100, 0.08, 'swap', { index: 1, arrayLength: 2 });
    expect(ctx.oscillators[0]?.type).toBe('triangle');
    expect(ctx.oscillators[1]?.type).toBe('square');

    soundEngine.setProfile('synth');
    soundEngine.playNote(50, 5, 100, 0.08, 'compare', { index: 0, arrayLength: 2 });
    soundEngine.playNote(50, 5, 100, 0.08, 'swap', { index: 1, arrayLength: 2 });
    expect(ctx.oscillators[2]?.type).toBe('sine');
    expect(ctx.oscillators[3]?.type).toBe('sawtooth');
  });

  it('playSwap schedules the second note 30ms later, unless val2 is undefined', () => {
    vi.useFakeTimers();
    soundEngine.enable();
    const ctx = onlyContext();
    ctx.currentTime = 1;

    soundEngine.playSwap(10, 90, 5, 100, { index: 1, arrayLength: 3 });

    expectParamCall(ctx.oscillators[0]?.frequency.setCalls[0], expectedFreq(10, 5, 100), 1);
    expect(ctx.oscillators[1]?.frequency.setCalls).toHaveLength(0);

    vi.advanceTimersByTime(29);
    expect(ctx.oscillators[1]?.frequency.setCalls).toHaveLength(0);

    vi.advanceTimersByTime(1);
    expectParamCall(ctx.oscillators[1]?.frequency.setCalls[0], expectedFreq(90, 5, 100), 1);
    // Both halves of the swap share the same pan (index 1 of 3 is centred).
    expectParamCall(ctx.panners[1]?.pan.setCalls[0], 0, 1);
    expectParamCall(ctx.gains[1]?.gain.linearRampCalls[0], 0.15 * 1.2, 1 + 0.01);

    soundEngine.playSwap(20, undefined, 5, 100, { index: 0, arrayLength: 3 });
    expect(ctx.oscillators[2]?.frequency.setCalls).toHaveLength(1);
    vi.advanceTimersByTime(1000);
    expect(ctx.oscillators[3]?.frequency.setCalls).toHaveLength(0);
  });

  it('playSuccess plays the C-E-G-C arpeggio 70ms apart', () => {
    vi.useFakeTimers();
    soundEngine.enable();
    const ctx = onlyContext();
    ctx.currentTime = 2;
    soundEngine.setVolume(0.2);

    soundEngine.playSuccess();
    for (const osc of ctx.oscillators) {
      expect(osc.frequency.setCalls).toHaveLength(0);
    }

    vi.advanceTimersByTime(0);
    expect(ctx.oscillators[0]?.type).toBe('triangle');
    expectParamCall(ctx.oscillators[0]?.frequency.setCalls[0], 261.63, 2);
    expectParamCall(ctx.gains[0]?.gain.linearRampCalls[0], 0.2 * 1.5, 2 + 0.02);
    expectParamCall(ctx.gains[0]?.gain.exponentialRampCalls[0], 0.0001, 2 + 0.35);
    expectParamCall(ctx.gains[0]?.gain.setCalls[1], 0, 2 + 0.36);

    vi.advanceTimersByTime(70);
    expectParamCall(ctx.oscillators[1]?.frequency.setCalls[0], 329.63, 2);
    vi.advanceTimersByTime(70);
    expectParamCall(ctx.oscillators[2]?.frequency.setCalls[0], 392.0, 2);
    vi.advanceTimersByTime(70);
    expectParamCall(ctx.oscillators[3]?.frequency.setCalls[0], 523.25, 2);

    // 280ms in, the fifth pooled node has not been touched.
    vi.advanceTimersByTime(70);
    expect(ctx.oscillators[4]?.frequency.setCalls).toHaveLength(0);
  });

  it('playSuccess does nothing while disabled', () => {
    vi.useFakeTimers();

    soundEngine.playSuccess();
    vi.advanceTimersByTime(1000);

    expect(FakeAudioContext.instances).toHaveLength(0);
    expect(soundEngine.audioCtx).toBeNull();
  });

  describe('subscribeToStepEvents', () => {
    const swapStep: SortStep = {
      family: 'sorting',
      t: 'swap',
      view: { array: [10, 90, 30], comparing: [], swapping: [0, 1], sorted: [] },
    };
    const compareStep: SortStep = {
      family: 'sorting',
      t: 'compare',
      view: { array: [10, 90, 30], comparing: [2], swapping: [], sorted: [] },
    };

    it('plays a swap step from the matching source as two notes', () => {
      vi.useFakeTimers();
      soundEngine.enable();
      const ctx = onlyContext();
      ctx.currentTime = 1;

      const unsubscribe = subscribeToStepEvents();
      try {
        publishStep('sorting', swapStep, 0, 1, 'sorting', { algorithm: 'Bubble Sort' });

        // First half sounds immediately: array[0] = 10, min 1, max 90.
        expectParamCall(
          ctx.oscillators[0]?.frequency.setCalls[0],
          expectedFreq(10, 1, 90, 'Bubble Sort'),
          1
        );
        expectParamCall(ctx.panners[0]?.pan.setCalls[0], -1, 1);

        vi.advanceTimersByTime(30);
        expectParamCall(
          ctx.oscillators[1]?.frequency.setCalls[0],
          expectedFreq(90, 1, 90, 'Bubble Sort'),
          1
        );
      } finally {
        unsubscribe();
      }
    });

    it('plays a compare step from the matching source', () => {
      soundEngine.enable();
      const ctx = onlyContext();

      const unsubscribe = subscribeToStepEvents();
      try {
        publishStep('sorting', compareStep, 0, 1, 'sorting', { algorithm: '' });

        expectParamCall(
          ctx.oscillators[0]?.frequency.setCalls[0],
          expectedFreq(30, 1, 90),
          0
        );
        // comparing[0] = 2 of a 3-element array pans hard right.
        expectParamCall(ctx.panners[0]?.pan.setCalls[0], 1, 0);
        expectParamCall(ctx.gains[0]?.gain.linearRampCalls[0], 0.15, 0.01);
        expect(ctx.oscillators[1]?.frequency.setCalls).toHaveLength(0);
      } finally {
        unsubscribe();
      }
    });

    it('ignores steps from a different source', () => {
      vi.useFakeTimers();
      soundEngine.enable();
      const ctx = onlyContext();

      const unsubscribe = subscribeToStepEvents();
      try {
        publishStep('sorting', swapStep, 0, 1, 'other-panel', { algorithm: 'Bubble Sort' });
        vi.advanceTimersByTime(1000);
      } finally {
        unsubscribe();
      }

      for (const osc of ctx.oscillators) {
        expect(osc.frequency.setCalls).toHaveLength(0);
      }
    });

    it('honours a custom source filter', () => {
      soundEngine.enable();
      const ctx = onlyContext();

      const unsubscribe = subscribeToStepEvents({ source: 'panel-b' });
      try {
        publishStep('sorting', compareStep, 0, 1, 'sorting', {});
        expect(ctx.oscillators[0]?.frequency.setCalls).toHaveLength(0);

        publishStep('sorting', compareStep, 1, 2, 'panel-b', {});
        expect(ctx.oscillators[0]?.frequency.setCalls).toHaveLength(1);
      } finally {
        unsubscribe();
      }
    });

    it('stops playing after unsubscribe', () => {
      soundEngine.enable();
      const ctx = onlyContext();

      const unsubscribe = subscribeToStepEvents();
      publishStep('sorting', compareStep, 0, 1, 'sorting', {});
      expect(ctx.oscillators[0]?.frequency.setCalls).toHaveLength(1);

      unsubscribe();
      publishStep('sorting', compareStep, 1, 2, 'sorting', {});

      expect(ctx.oscillators[0]?.frequency.setCalls).toHaveLength(1);
      expect(ctx.oscillators[1]?.frequency.setCalls).toHaveLength(0);
    });

    it('ignores steps from other families', () => {
      soundEngine.enable();
      const ctx = onlyContext();

      const searchStep: SearchStep = {
        family: 'searching',
        t: 'probe',
        index: 1,
        view: { array: [10, 20], current: 1, found: -1, range: null },
      };

      const unsubscribe = subscribeToStepEvents();
      try {
        publishStep('searching', searchStep, 0, 1, 'sorting', { algorithm: 'Bubble Sort' });
      } finally {
        unsubscribe();
      }

      for (const osc of ctx.oscillators) {
        expect(osc.frequency.setCalls).toHaveLength(0);
      }
    });

    it('ignores sorting steps when the engine is disabled', () => {
      const unsubscribe = subscribeToStepEvents();
      try {
        publishStep('sorting', swapStep, 0, 1, 'sorting', {});
      } finally {
        unsubscribe();
      }

      expect(FakeAudioContext.instances).toHaveLength(0);
    });

    it('ignores sorting steps that carry neither a compare nor a swap', () => {
      soundEngine.enable();
      const ctx = onlyContext();

      const doneStep: SortStep = {
        family: 'sorting',
        t: 'done',
        view: { array: [10, 20], comparing: [], swapping: [], sorted: [0, 1] },
      };

      const unsubscribe = subscribeToStepEvents();
      try {
        publishStep('sorting', doneStep, 0, 1, 'sorting', {});
      } finally {
        unsubscribe();
      }

      for (const osc of ctx.oscillators) {
        expect(osc.frequency.setCalls).toHaveLength(0);
      }
    });
  });
});
