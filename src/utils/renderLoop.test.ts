import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createVisibilityRenderLoop } from './renderLoop';

type ObserverCallback = (
  entries: IntersectionObserverEntry[],
  observer: IntersectionObserver
) => void;

class FakeIntersectionObserver {
  static instances: FakeIntersectionObserver[] = [];

  callback: ObserverCallback;

  observe = vi.fn((_target: Element) => undefined);

  unobserve = vi.fn((_target: Element) => undefined);

  disconnect = vi.fn(() => undefined);

  takeRecords = vi.fn((): IntersectionObserverEntry[] => []);

  root: Element | Document | null = null;

  rootMargin = '';

  thresholds: number[] = [];

  constructor(callback: ObserverCallback) {
    this.callback = callback;
    FakeIntersectionObserver.instances.push(this);
  }

  fire(isIntersecting: boolean, target: Element): void {
    // Cast through unknown: only isIntersecting/target are read.
    const entry = {
      isIntersecting,
      target,
    } as unknown as IntersectionObserverEntry;
    this.callback(
      [entry],
      this as unknown as IntersectionObserver
    );
  }
}

describe('createVisibilityRenderLoop', () => {
  let frameQueue: Map<number, FrameRequestCallback>;
  let nextFrameId: number;
  let visibilityState: DocumentVisibilityState;
  let visibilityDescriptor: PropertyDescriptor | undefined;
  let cleanups: Array<() => void>;

  const requestAnimationFrameMock = vi.fn(
    (callback: FrameRequestCallback): number => {
      const id = nextFrameId;
      nextFrameId += 1;
      frameQueue.set(id, callback);
      return id;
    }
  );

  const cancelAnimationFrameMock = vi.fn((id: number): void => {
    frameQueue.delete(id);
  });

  const flushFrame = (): boolean => {
    const next = frameQueue.entries().next();
    if (next.done) return false;
    const [id, callback] = next.value;
    frameQueue.delete(id);
    callback(16);
    return true;
  };

  const flushFrames = (count: number): void => {
    for (let i = 0; i < count; i += 1) {
      flushFrame();
    }
  };

  const setVisibility = (state: DocumentVisibilityState): void => {
    visibilityState = state;
    document.dispatchEvent(new Event('visibilitychange'));
  };

  const createLoop = (
    container: Element | null,
    onFrame: () => void
  ): (() => void) => {
    const cleanup = createVisibilityRenderLoop({ container, onFrame });
    cleanups.push(cleanup);
    return cleanup;
  };

  beforeEach(() => {
    frameQueue = new Map();
    nextFrameId = 1;
    visibilityState = 'visible';
    cleanups = [];
    FakeIntersectionObserver.instances = [];

    visibilityDescriptor = Object.getOwnPropertyDescriptor(
      document,
      'visibilityState'
    );
    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      get: () => visibilityState,
    });

    // Cast: the fake implements only the surface renderLoop uses.
    vi.stubGlobal(
      'IntersectionObserver',
      FakeIntersectionObserver as unknown as typeof IntersectionObserver
    );
    vi.stubGlobal('requestAnimationFrame', requestAnimationFrameMock);
    vi.stubGlobal('cancelAnimationFrame', cancelAnimationFrameMock);
    requestAnimationFrameMock.mockClear();
    cancelAnimationFrameMock.mockClear();
  });

  afterEach(() => {
    cleanups.forEach((cleanup) => cleanup());
    cleanups = [];
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    if (visibilityDescriptor) {
      Object.defineProperty(
        document,
        'visibilityState',
        visibilityDescriptor
      );
    } else {
      delete (document as { visibilityState?: DocumentVisibilityState })
        .visibilityState;
    }
  });

  it('ticks onFrame per frame while intersecting and visible', () => {
    const container = document.createElement('div');
    const onFrame = vi.fn(() => undefined);

    createLoop(container, onFrame);

    expect(FakeIntersectionObserver.instances).toHaveLength(1);
    const observer = FakeIntersectionObserver.instances[0];
    expect(observer.observe).toHaveBeenCalledTimes(1);
    expect(observer.observe).toHaveBeenCalledWith(container);

    // start() ticks synchronously once at creation.
    expect(onFrame).toHaveBeenCalledTimes(1);

    flushFrames(3);
    expect(onFrame).toHaveBeenCalledTimes(4);

    // Intersection callbacks keep the running loop running (no dupes).
    observer.fire(true, container);
    flushFrames(2);
    expect(onFrame).toHaveBeenCalledTimes(6);
  });

  it('stops when the document becomes hidden and restarts when visible again', () => {
    const container = document.createElement('div');
    const onFrame = vi.fn(() => undefined);

    createLoop(container, onFrame);
    flushFrames(2);
    expect(onFrame).toHaveBeenCalledTimes(3);

    setVisibility('hidden');
    expect(cancelAnimationFrameMock).toHaveBeenCalled();
    expect(frameQueue.size).toBe(0);

    flushFrames(3);
    expect(onFrame).toHaveBeenCalledTimes(3);

    setVisibility('visible');
    // Restart ticks immediately, then per flushed frame.
    expect(onFrame).toHaveBeenCalledTimes(4);
    flushFrames(2);
    expect(onFrame).toHaveBeenCalledTimes(6);
  });

  it('stops when the container leaves the viewport and restarts when it returns', () => {
    const container = document.createElement('div');
    const onFrame = vi.fn(() => undefined);

    createLoop(container, onFrame);
    const observer = FakeIntersectionObserver.instances[0];

    observer.fire(false, container);
    expect(frameQueue.size).toBe(0);
    flushFrames(3);
    expect(onFrame).toHaveBeenCalledTimes(1);

    observer.fire(true, container);
    expect(onFrame).toHaveBeenCalledTimes(2);
    flushFrames(2);
    expect(onFrame).toHaveBeenCalledTimes(4);
  });

  it('cleanup cancels the frame, disconnects the observer and removes the listener', () => {
    const container = document.createElement('div');
    const onFrame = vi.fn(() => undefined);

    const cleanup = createLoop(container, onFrame);
    const observer = FakeIntersectionObserver.instances[0];
    flushFrames(1);
    expect(onFrame).toHaveBeenCalledTimes(2);

    cleanup();

    expect(observer.disconnect).toHaveBeenCalledTimes(1);
    expect(cancelAnimationFrameMock).toHaveBeenCalled();
    expect(frameQueue.size).toBe(0);

    // Listener removed and loop marked stopped: visibility changes
    // and late intersection callbacks must not restart it.
    setVisibility('hidden');
    setVisibility('visible');
    observer.fire(true, container);
    flushFrames(3);
    expect(onFrame).toHaveBeenCalledTimes(2);
  });

  it('with a null container still creates the observer, skips observe, and ticks when visible', () => {
    const onFrame = vi.fn(() => undefined);

    createLoop(null, onFrame);

    expect(FakeIntersectionObserver.instances).toHaveLength(1);
    const observer = FakeIntersectionObserver.instances[0];
    expect(observer.observe).not.toHaveBeenCalled();

    expect(onFrame).toHaveBeenCalledTimes(1);
    flushFrames(2);
    expect(onFrame).toHaveBeenCalledTimes(3);
  });

  it('with a null container and hidden document does not start until visible', () => {
    visibilityState = 'hidden';
    const onFrame = vi.fn(() => undefined);

    createLoop(null, onFrame);

    expect(FakeIntersectionObserver.instances).toHaveLength(1);
    expect(
      FakeIntersectionObserver.instances[0].observe
    ).not.toHaveBeenCalled();
    expect(onFrame).not.toHaveBeenCalled();
    expect(frameQueue.size).toBe(0);

    setVisibility('visible');
    expect(onFrame).toHaveBeenCalledTimes(1);
    flushFrames(1);
    expect(onFrame).toHaveBeenCalledTimes(2);
  });
});
