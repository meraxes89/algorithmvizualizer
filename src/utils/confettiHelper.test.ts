import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import confetti from 'canvas-confetti';
import { DEFAULT_CONFETTI, TAILWIND_COLORS } from '../theme/confettiPalette';
import { getColorsFromTailwind, triggerVictoryConfetti } from './confettiHelper';
import { soundEngine } from './soundEngine';

vi.mock('canvas-confetti', () => ({ default: vi.fn() }));

const mockConfetti = vi.mocked(confetti);

describe('getColorsFromTailwind', () => {
  // Expected values come from the palette table itself: raw hex literals
  // are reserved for the theme layer by the lint design-token rule.
  it('extracts the colour name from a tailwind class string', () => {
    expect(getColorsFromTailwind('red-500')).toEqual([TAILWIND_COLORS.red]);
    expect(getColorsFromTailwind('bg-blue-500')).toEqual([TAILWIND_COLORS.blue]);
    expect(getColorsFromTailwind('text-pink-300')).toEqual([TAILWIND_COLORS.pink]);
  });

  it('collects every recognised colour word in order', () => {
    expect(getColorsFromTailwind('slate-gray-zinc')).toEqual([
      TAILWIND_COLORS.slate,
      TAILWIND_COLORS.gray,
      TAILWIND_COLORS.zinc,
    ]);
    // Space-separated class lists: only hyphen-free words that match a
    // colour name are picked up ('400 border' is not a colour name).
    expect(getColorsFromTailwind('text-emerald-400 border-rose-500')).toEqual([
      TAILWIND_COLORS.emerald,
      TAILWIND_COLORS.rose,
    ]);
  });

  it('keeps repeated colour words as repeated entries', () => {
    expect(getColorsFromTailwind('red-red')).toEqual([
      TAILWIND_COLORS.red,
      TAILWIND_COLORS.red,
    ]);
  });

  it('falls back to the default palette for undefined, empty, and unknown input', () => {
    expect(getColorsFromTailwind(undefined)).toEqual(DEFAULT_CONFETTI);
    expect(getColorsFromTailwind('')).toEqual(DEFAULT_CONFETTI);
    expect(getColorsFromTailwind('foo-bar-baz')).toEqual(DEFAULT_CONFETTI);
    expect(getColorsFromTailwind('bg-500')).toEqual(DEFAULT_CONFETTI);
  });
});

describe('triggerVictoryConfetti', () => {
  // The helper bursts on a 250ms interval for 2.5s, reading Date.now() on
  // each tick to slim the particle count as the end approaches. A manual
  // clock keeps those expectations exact regardless of fake-timer Date
  // handling.
  let nowMs = 0;

  const advance = (ms: number): void => {
    // Step in 250ms slices so each interval tick reads the clock value
    // for its own moment, not the value at the end of a long jump.
    let remaining = ms;
    while (remaining > 0) {
      const step = Math.min(250, remaining);
      nowMs += step;
      vi.advanceTimersByTime(step);
      remaining -= step;
    }
  };

  beforeEach(() => {
    soundEngine.disable();
    mockConfetti.mockClear();
    vi.useFakeTimers();
    nowMs = 1_700_000_000_000;
    vi.spyOn(Date, 'now').mockImplementation(() => nowMs);
  });

  afterEach(() => {
    vi.clearAllTimers();
    vi.useRealTimers();
    vi.restoreAllMocks();
    mockConfetti.mockClear();
  });

  it('plays the victory sound and fires two bursts after the first interval tick', () => {
    const playSuccess = vi.spyOn(soundEngine, 'playSuccess');

    triggerVictoryConfetti();

    expect(playSuccess).toHaveBeenCalledTimes(1);
    expect(mockConfetti).not.toHaveBeenCalled();

    advance(249);
    expect(mockConfetti).not.toHaveBeenCalled();

    advance(1);
    expect(mockConfetti).toHaveBeenCalledTimes(2);

    // 250ms into a 2500ms run: 50 * (2250 / 2500) = 45 particles per burst.
    const first = mockConfetti.mock.calls[0]?.[0];
    expect(first?.startVelocity).toBe(30);
    expect(first?.spread).toBe(360);
    expect(first?.ticks).toBe(60);
    expect(first?.zIndex).toBe(2147483647);
    expect(first?.particleCount).toBeCloseTo(45, 10);
    expect(first?.colors).toEqual(DEFAULT_CONFETTI);

    const second = mockConfetti.mock.calls[1]?.[0];
    expect(second?.particleCount).toBeCloseTo(45, 10);
    expect(second?.colors).toEqual(DEFAULT_CONFETTI);
    expect(second?.spread).toBe(360);
  });

  it('originates the bursts from the left and right edges of the screen', () => {
    triggerVictoryConfetti();
    advance(250);

    const firstOrigin = mockConfetti.mock.calls[0]?.[0]?.origin;
    const secondOrigin = mockConfetti.mock.calls[1]?.[0]?.origin;

    expect(firstOrigin?.x).toBeGreaterThanOrEqual(0.1);
    expect(firstOrigin?.x).toBeLessThanOrEqual(0.3);

    expect(secondOrigin?.x).toBeGreaterThanOrEqual(0.7);
    expect(secondOrigin?.x).toBeLessThanOrEqual(0.9);

    for (const origin of [firstOrigin, secondOrigin]) {
      expect(origin?.y).toBeGreaterThanOrEqual(-0.2);
      expect(origin?.y).toBeLessThan(0.8);
    }
  });

  it('passes custom colours through to every burst', () => {
    const colors = ['custom colour a', 'custom colour b'];

    triggerVictoryConfetti(colors);
    advance(250);

    expect(mockConfetti).toHaveBeenCalledTimes(2);
    expect(mockConfetti.mock.calls[0]?.[0]?.colors).toBe(colors);
    expect(mockConfetti.mock.calls[1]?.[0]?.colors).toBe(colors);
  });

  it('thins the bursts as time runs out and stops after 2.5 seconds', () => {
    triggerVictoryConfetti();

    advance(250);
    expect(mockConfetti.mock.calls[0]?.[0]?.particleCount).toBeCloseTo(45, 10);

    // Halfway through: 50 * (1250 / 2500) = 25.
    advance(1000);
    const halfway = mockConfetti.mock.calls[mockConfetti.mock.calls.length - 2]?.[0];
    expect(halfway?.particleCount).toBeCloseTo(25, 10);

    // Ticks at 250..2250ms inclusive: 9 ticks, two bursts each.
    advance(1250);
    expect(mockConfetti).toHaveBeenCalledTimes(18);
    const last = mockConfetti.mock.calls[17]?.[0];
    expect(last?.particleCount).toBeCloseTo(5, 10);

    advance(5000);
    expect(mockConfetti).toHaveBeenCalledTimes(18);
  });
});
