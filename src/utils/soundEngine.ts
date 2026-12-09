// Web Audio API Sonification Engine for Algorithm Visualizer
// Dynamically synthesizes audio pitch mapped to array values and algorithm events.

import { stepBus } from '../core/events';

/** Timbre profiles selectable in the UI; `setProfile` accepts exactly these. */
export type SoundProfile = 'sine' | 'synth' | 'marimba' | 'arcade';

/** One pooled oscillator chain; the pool reuses these instead of allocating per note. */
type OscPoolNode = {
  osc: OscillatorNode;
  gain: GainNode;
  panner: StereoPannerNode;
  isActive: boolean;
};

/** Per-note context supplied by callers (algorithm name, position in the array). */
type PlayNoteOptions = {
  algorithm?: string;
  index?: number;
  arrayLength?: number;
};

/** Whether a note is a comparison or a swap; drives volume and waveform choice. */
type NoteKind = 'compare' | 'swap';

/** `window` as seen by browsers that prefix the audio constructor. */
type WebkitAudioContextWindow = typeof window & {
  webkitAudioContext?: typeof AudioContext;
};

class SoundEngine {
  audioCtx: AudioContext | null;
  isEnabled: boolean;
  volume: number;
  soundProfile: SoundProfile;
  poolSize: number;
  oscPool: OscPoolNode[];
  poolIndex: number;
  isPoolInitialized: boolean;

  constructor() {
    this.audioCtx = null;
    this.isEnabled = false;
    this.volume = 0.15;
    this.soundProfile = 'marimba'; // 'sine' | 'synth' | 'marimba' | 'arcade'
    
    // Audio Node Pooling
    this.poolSize = 15;
    this.oscPool = [];
    this.poolIndex = 0;
    this.isPoolInitialized = false;
  }

  init(): void {
    if (!this.audioCtx) {
      const AudioContextCtor =
        window.AudioContext || (window as WebkitAudioContextWindow).webkitAudioContext;
      if (AudioContextCtor) {
        this.audioCtx = new AudioContextCtor();
      }
    }
    if (this.audioCtx && this.audioCtx.state === 'suspended') {
      this.audioCtx.resume();
    }
    if (this.audioCtx && !this.isPoolInitialized && this.isEnabled) {
      this.initializePool();
    }
  }

  initializePool(): void {
    const audioCtx = this.audioCtx;
    if (!audioCtx) return;
    this.oscPool = [];
    for (let i = 0; i < this.poolSize; i++) {
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      const panner = audioCtx.createStereoPanner();
      
      osc.type = 'sine'; // Default type
      gain.gain.value = 0; // Silent initially
      
      osc.connect(gain);
      gain.connect(panner);
      panner.connect(audioCtx.destination);
      osc.start(); // Start them immediately, but they are silent
      
      this.oscPool.push({ osc, gain, panner, isActive: false });
    }
    this.isPoolInitialized = true;
  }

  enable(): void {
    this.isEnabled = true;
    this.init();
  }

  disable(): void {
    this.isEnabled = false;
  }

  toggle(): boolean {
    if (this.isEnabled) {
      this.disable();
    } else {
      this.enable();
    }
    return this.isEnabled;
  }

  setVolume(vol: number): void {
    this.volume = Math.max(0, Math.min(1, vol));
  }

  setProfile(profile: SoundProfile): void {
    this.soundProfile = profile;
    // Update all oscillators in pool to new waveform type
    if (this.isPoolInitialized) {
      const typeMap: Record<SoundProfile, OscillatorType> = {
        'arcade': 'square',
        'synth': 'sawtooth',
        'marimba': 'sine',
        'sine': 'sine'
      };
      const newType = typeMap[profile] || 'sine';
      this.oscPool.forEach(node => {
        node.osc.type = newType;
      });
    }
  }

  // Calculate frequency based on value proportion (200Hz to 1200Hz)
  calcFreq(val: number, minVal: number = 5, maxVal: number = 100, algorithm: string = ''): number {
    const norm = Math.max(0, Math.min(1, (val - minVal) / (maxVal - minVal || 1)));
    
    // Deep bass chords for Merge Sort
    if (algorithm === 'Merge Sort') {
      const baseFreq = 65; // C2 (deep bass)
      const octaves = 2;
      return baseFreq * Math.pow(2, norm * octaves);
    }
    
    // Pentatonic scale frequency mapping for pleasant harmony
    const baseFreq = 220; // A3
    const octaves = 2.5;
    return baseFreq * Math.pow(2, norm * octaves);
  }

  playNote(val: number, minVal: number = 5, maxVal: number = 100, duration: number = 0.08, type: NoteKind = 'compare', options: PlayNoteOptions = {}): void {
    if (!this.isEnabled) return;
    this.init();
    if (!this.audioCtx || !this.isPoolInitialized) return;

    try {
      const { algorithm = '', index = 0, arrayLength = 1 } = options;
      const freq = this.calcFreq(val, minVal, maxVal, algorithm);
      const now = this.audioCtx.currentTime;

      // Get next available oscillator from pool (Round Robin)
      const node = this.oscPool[this.poolIndex];
      this.poolIndex = (this.poolIndex + 1) % this.poolSize;

      // Granular Synthesis per Algorithm
      if (algorithm === 'Bubble Sort') {
        node.osc.type = 'sine'; // Bubbling liquid
        duration = duration * 1.5; // Longer resonance
      } else if (algorithm === 'Quick Sort') {
        node.osc.type = 'sawtooth'; // Sharp, laser-like
        duration = duration * 0.5; // Staccato
      } else if (algorithm === 'Merge Sort') {
        node.osc.type = 'square'; // Deep, resonating
        duration = duration * 2.0; 
      } else {
        // Handle standard waveform specifics per type
        if (this.soundProfile === 'arcade') {
          node.osc.type = type === 'swap' ? 'square' : 'triangle';
        } else if (this.soundProfile === 'synth') {
          node.osc.type = type === 'swap' ? 'sawtooth' : 'sine';
        } else if (this.soundProfile === 'marimba') {
          node.osc.type = 'sine';
        }
      }

      // 3D Spatial panning based on index position
      const panValue = (index / Math.max(1, arrayLength - 1)) * 2 - 1; // Maps 0..L to -1..1
      node.panner.pan.setValueAtTime(panValue, now);

      // Snap frequency
      node.osc.frequency.setValueAtTime(freq, now);

      // Envelope logic via Gain
      let peakVol = type === 'swap' ? this.volume * 1.2 : this.volume;
      if (algorithm === 'Quick Sort') peakVol *= 0.7; // Sawtooth is loud
      if (algorithm === 'Merge Sort') peakVol *= 1.5; // Boost bass

      node.gain.gain.cancelScheduledValues(now);
      node.gain.gain.setValueAtTime(0, now);
      node.gain.gain.linearRampToValueAtTime(peakVol, now + 0.01); // Quick Attack
      node.gain.gain.exponentialRampToValueAtTime(0.0001, now + duration); // Decay
      node.gain.gain.setValueAtTime(0, now + duration + 0.01); // Ensure it drops to pure 0
      
    } catch (e) {
      // Ignore audio context errors if muted/blocked by browser policy
    }
  }

  playSwap(val1: number, val2: number | undefined, minVal: number, maxVal: number, options: PlayNoteOptions = {}): void {
    this.playNote(val1, minVal, maxVal, 0.1, 'swap', options);
    if (val2 !== undefined) {
      setTimeout(() => this.playNote(val2, minVal, maxVal, 0.1, 'swap', options), 30);
    }
  }

  playCompare(val1: number, minVal: number, maxVal: number, options: PlayNoteOptions = {}): void {
    this.playNote(val1, minVal, maxVal, 0.06, 'compare', options);
  }

  playSuccess(): void {
    if (!this.isEnabled) return;
    this.init();
    const audioCtx = this.audioCtx;
    if (!audioCtx || !this.isPoolInitialized) return;

    // Victory arpeggio chord
    const notes = [261.63, 329.63, 392.00, 523.25]; // C E G C
    notes.forEach((freq, idx) => {
      setTimeout(() => {
        try {
          const now = audioCtx.currentTime;
          const node = this.oscPool[this.poolIndex];
          this.poolIndex = (this.poolIndex + 1) % this.poolSize;

          node.osc.type = 'triangle';
          node.osc.frequency.setValueAtTime(freq, now);

          node.gain.gain.cancelScheduledValues(now);
          node.gain.gain.setValueAtTime(0, now);
          node.gain.gain.linearRampToValueAtTime(this.volume * 1.5, now + 0.02);
          node.gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.35);
          node.gain.gain.setValueAtTime(0, now + 0.36);
        } catch (e) {}
      }, idx * 70);
    });
  }
}

export const soundEngine = new SoundEngine();

/**
 * Play a note for every sorting step.
 *
 * The sound engine is a *subscriber*, not something an algorithm or a
 * visualizer calls directly. The playback engine publishes each step to
 * the event bus, and this listener turns the steps that carry a
 * comparison or a swap into notes. Nothing in `src/algorithms` knows
 * that sound exists.
 *
 * @param options.source - which playback instance to listen to. Two
 * visualizers can run at once in compare mode, and they publish the same
 * family; without this filter both streams would play, and the notes
 * would overlap.
 * @returns a function that unsubscribes.
 */
export const subscribeToStepEvents = ({ source = 'sorting' }: { source?: string } = {}): (() => void) => {
  return stepBus.on('sorting', (event) => {
    // Only the audible instance plays. The other one still publishes, so
    // the bus stays honest about what ran.
    if (event.source !== source) return;

    const { step, meta } = event;
    if (!soundEngine.isEnabled) return;

    const { array, comparing, swapping } = step.view;
    if (!array || array.length === 0) return;

    const maxVal = Math.max(...array, 1);
    const algorithm = typeof meta.algorithm === 'string' ? meta.algorithm : '';
    const options = { algorithm, arrayLength: array.length };

    if (step.t === 'swap' && swapping.length > 0) {
      const [i, j] = swapping;
      soundEngine.playSwap(array[i], j === undefined ? undefined : array[j], 1, maxVal, {
        ...options,
        index: i,
      });
    } else if (step.t === 'compare' && comparing.length > 0) {
      const i = comparing[0];
      soundEngine.playCompare(array[i], 1, maxVal, { ...options, index: i });
    }
  });
};
