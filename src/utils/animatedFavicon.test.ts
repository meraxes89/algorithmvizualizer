import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  startFaviconAnimation,
  stopFaviconAnimation,
} from './animatedFavicon';

// The module caches its canvas/ctx after the first init, so every test
// must share this single recording fake ctx.
class FakeRenderingContext {
  fillStyleAssignments: string[] = [];

  #fillStyle = '';

  get fillStyle(): string {
    return this.#fillStyle;
  }

  set fillStyle(value: string) {
    this.#fillStyle = value;
    this.fillStyleAssignments.push(value);
  }

  clearRect = vi.fn((_x: number, _y: number, _w: number, _h: number) => {
    return undefined;
  });

  fillRect = vi.fn(
    (_x: number, _y: number, _w: number, _h: number) => {
      return undefined;
    }
  );
}

const fakeCtx = new FakeRenderingContext();

const resetFakeCtx = () => {
  fakeCtx.clearRect.mockClear();
  fakeCtx.fillRect.mockClear();
  fakeCtx.fillStyleAssignments = [];
};

const fillHeights = (): number[] =>
  fakeCtx.fillRect.mock.calls.map((call) => call[3]);

describe('animatedFavicon', () => {
  beforeEach(() => {
    // Cast through unknown: jsdom has no 2d context, so a partial
    // recording fake stands in for CanvasRenderingContext2D.
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(
      () => fakeCtx as unknown as CanvasRenderingContext2D
    );
    vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockReturnValue(
      'data:fake'
    );
    vi.useFakeTimers();
    document.head.innerHTML = '';
    resetFakeCtx();
  });

  afterEach(() => {
    // Stop first (still using the fake ctx) so module state resets,
    // then restore timers/mocks and prototypes.
    stopFaviconAnimation();
    vi.clearAllTimers();
    vi.useRealTimers();
    vi.restoreAllMocks();
    resetFakeCtx();
  });

  it('draws the initial sorting bars and sets the favicon link href', () => {
    startFaviconAnimation();

    expect(fakeCtx.clearRect).toHaveBeenCalledTimes(1);
    expect(fakeCtx.clearRect).toHaveBeenCalledWith(0, 0, 32, 32);
    // Initial array [5, 2, 4, 1, 3]: heights are (val / 5) * 28.
    expect(fillHeights()).toEqual(
      [5, 2, 4, 1, 3].map((val) => (val / 5) * 28)
    );
    expect(fakeCtx.fillStyleAssignments).toHaveLength(5);

    const link = document.querySelector<HTMLLinkElement>(
      "link[rel~='icon']"
    );
    expect(link).not.toBeNull();
    expect(link?.href).toContain('data:fake');
    expect(HTMLCanvasElement.prototype.toDataURL).toHaveBeenCalledWith(
      'image/png'
    );
  });

  it('steps through the sorting steps every 300ms and restarts the cycle', () => {
    startFaviconAnimation();
    expect(fakeCtx.fillRect).toHaveBeenCalledTimes(5);

    // Seven steps: each draws five bars.
    vi.advanceTimersByTime(300 * 7);
    expect(fakeCtx.fillRect).toHaveBeenCalledTimes(5 + 7 * 5);
    // Last step is the sorted array [1, 2, 3, 4, 5].
    expect(fillHeights().slice(-5)).toEqual(
      [1, 2, 3, 4, 5].map((val) => (val / 5) * 28)
    );

    // Next tick is the restart branch: it resets the array/step
    // without drawing.
    vi.advanceTimersByTime(300);
    expect(fakeCtx.fillRect).toHaveBeenCalledTimes(5 + 7 * 5);

    // The following tick draws the first step again.
    vi.advanceTimersByTime(300);
    expect(fakeCtx.fillRect).toHaveBeenCalledTimes(5 + 8 * 5);
    expect(fillHeights().slice(-5)).toEqual(
      [2, 5, 4, 1, 3].map((val) => (val / 5) * 28)
    );
  });

  it('treats a second start while sorting as a no-op (single interval)', () => {
    startFaviconAnimation();
    const drawsAfterFirstStart = fakeCtx.fillRect.mock.calls.length;

    startFaviconAnimation();

    expect(fakeCtx.fillRect).toHaveBeenCalledTimes(drawsAfterFirstStart);
    expect(vi.getTimerCount()).toBe(1);

    vi.advanceTimersByTime(300);
    // Exactly one interval tick drew: five more bars, not ten.
    expect(fakeCtx.fillRect).toHaveBeenCalledTimes(drawsAfterFirstStart + 5);
  });

  it('stop clears the interval, redraws the initial array, and allows restart', () => {
    startFaviconAnimation();
    vi.advanceTimersByTime(600);
    const fillsBeforeStop = fakeCtx.fillRect.mock.calls.length;
    expect(fillsBeforeStop).toBeGreaterThan(5);

    stopFaviconAnimation();

    expect(vi.getTimerCount()).toBe(0);
    // Stop redraws [1, 2, 3, 4, 5] once.
    expect(fakeCtx.fillRect).toHaveBeenCalledTimes(fillsBeforeStop + 5);
    expect(fillHeights().slice(-5)).toEqual(
      [1, 2, 3, 4, 5].map((val) => (val / 5) * 28)
    );

    const fillsAfterStop = fakeCtx.fillRect.mock.calls.length;
    vi.advanceTimersByTime(900);
    expect(fakeCtx.fillRect).toHaveBeenCalledTimes(fillsAfterStop);

    // Restart works after stop.
    startFaviconAnimation();
    expect(fakeCtx.fillRect).toHaveBeenCalledTimes(fillsAfterStop + 5);
    expect(fillHeights().slice(-5)).toEqual(
      [5, 2, 4, 1, 3].map((val) => (val / 5) * 28)
    );
    expect(vi.getTimerCount()).toBe(1);

    vi.advanceTimersByTime(300);
    expect(fakeCtx.fillRect).toHaveBeenCalledTimes(fillsAfterStop + 10);
  });
});
