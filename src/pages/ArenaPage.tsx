import { useState, useEffect, useRef } from 'react';
import { Play, Pause, RotateCcw, Swords, Trophy, CheckCircle2, Search as SearchIcon, Network, BarChart2 } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import SoundControls from '../components/SoundControls';
import { soundEngine } from '../utils/soundEngine';
import { triggerVictoryConfetti, getColorsFromTailwind } from '../utils/confettiHelper';
import RaceChart from '../components/RaceChart';
import { motion, AnimatePresence } from 'framer-motion';
import { toast } from '../components/Toast';
import PageShell from '../components/ui/PageShell';
import SegmentedTabs from '../components/ui/SegmentedTabs';
import { sortingAlgorithms } from '../algorithms/sorting';
import { searchingAlgorithms } from '../algorithms/searching';
import { pathfindingAlgorithms } from '../algorithms/pathfinding';
import { viz } from '../theme/vizTokens';
import type { CellRef, PathStep, SearchStep, SortStep } from '../core/steps';
import type { SortingAlgorithm } from '../algorithms/sorting';
import type { SearchingAlgorithm } from '../algorithms/searching';
import type { Grid, PathfindingAlgorithm } from '../algorithms/pathfinding';

type RaceCategory = 'sorting' | 'searching' | 'pathfinding';

type RaceStyle = {
  color: string;
  complexity: string;
};

type AnyAlgorithm = SortingAlgorithm | SearchingAlgorithm | PathfindingAlgorithm;

type RaceEntry = AnyAlgorithm & Partial<RaceStyle>;

type RaceCategoryTab = {
  id: RaceCategory;
  label: string;
  icon: LucideIcon;
};

type RaceHistoryPoint = {
  time: number;
  [key: string]: number;
};

/**
 * The fields of a step view the arena reads, across all three families.
 *
 * A step's view is one family's view at runtime; the arena only ever
 * reads the fields listed here and treats the rest as absent, so each
 * one is optional in this superset view.
 */
type RaceStepView = {
  array?: readonly number[];
  comparing?: readonly number[];
  swapping?: readonly number[];
  current?: number;
  found?: number;
  visited?: readonly CellRef[];
  path?: readonly CellRef[];
};

/** One step of a race, whichever of the three raced families produced it. */
type RaceStep = SortStep | SearchStep | PathStep;

type RaceGenerator = Generator<RaceStep, void, undefined>;

/** One racer's mutable state, whichever family it belongs to. */
type Runner = {
  array?: readonly number[];
  comparing?: readonly number[];
  swapped?: readonly number[];
  comps?: number;
  swaps?: number;
  finished: boolean;
  foundIndex?: number | null;
  visitedCount?: number;
  steps?: number;
  activeNode?: CellRef | null;
  visitedSet?: Set<string>;
  pathSet?: Set<string>;
  generator: RaceGenerator;
};

const RACE_HISTORY_CAP = 300;
const GRID_ROWS = 8;
const GRID_COLS = 12;

/**
 * How each algorithm looks in the arena.
 *
 * The colour and the complexity are presentation, so they live here; the
 * algorithm itself comes from the family registry, which means the arena
 * races exactly the implementations the pages run.
 */
const RACE_STYLE: Record<string, RaceStyle | undefined> = {
  'Bubble Sort': { color: 'from-rose-500 to-pink-600', complexity: 'O(N²)' },
  'Selection Sort': { color: 'from-amber-500 to-emerald-600', complexity: 'O(N²)' },
  'Insertion Sort': { color: 'from-sky-500 to-blue-600', complexity: 'O(N²)' },
  'Merge Sort': { color: 'from-violet-500 to-purple-600', complexity: 'O(N log N)' },
  'Quick Sort': { color: 'from-blue-500 to-indigo-600', complexity: 'O(N log N)' },
  'Heap Sort': { color: 'from-teal-500 to-emerald-600', complexity: 'O(N log N)' },
  'Linear Search': { color: 'from-rose-500 to-pink-600', complexity: 'O(N)' },
  'Binary Search': { color: 'from-amber-500 to-emerald-600', complexity: 'O(log N)' },
  'Jump Search': { color: 'from-cyan-500 to-sky-600', complexity: 'O(√N)' },
  'Breadth-First Search (BFS)': {
    color: 'from-indigo-500 to-purple-600',
    complexity: 'O(V + E)',
  },
  'Depth-First Search (DFS)': {
    color: 'from-fuchsia-500 to-pink-600',
    complexity: 'O(V + E)',
  },
  "Dijkstra's Algorithm": {
    color: 'from-indigo-500 to-purple-600',
    complexity: 'O((V + E) log V)',
  },
  'A* Search': { color: 'from-emerald-500 to-cyan-600', complexity: 'O(E)' },
};

/** Who races in each category. */
const RACE_LINEUP: Record<RaceCategory, readonly string[]> = {
  sorting: ['Quick Sort', 'Merge Sort', 'Heap Sort', 'Bubble Sort'],
  searching: ['Binary Search', 'Linear Search', 'Jump Search'],
  pathfinding: [
    "Dijkstra's Algorithm",
    'A* Search',
    'Breadth-First Search (BFS)',
    'Depth-First Search (DFS)',
  ],
};

const familyOf = (category: RaceCategory): readonly AnyAlgorithm[] => {
  if (category === 'sorting') return sortingAlgorithms;
  if (category === 'searching') return searchingAlgorithms;
  return pathfindingAlgorithms;
};

/** The racers of a category, with their arena styling. */
const raceEntries = (category: RaceCategory): [string, RaceEntry][] =>
  familyOf(category)
    .filter((entry) => RACE_LINEUP[category].includes(entry.name))
    .map((entry): [string, RaceEntry] => [entry.id, { ...entry, ...(RACE_STYLE[entry.name] ?? {}) }]);

/**
 * The grid the pathfinding racers search.
 *
 * Every racer gets the same grid, and the cells carry a cost, so
 * Dijkstra really is a weighted search here rather than a uniform-cost
 * one in a different costume.
 */
const buildRaceGrid = (rows: number, cols: number): Grid =>
  Array.from({ length: rows }, (_, row) =>
    Array.from({ length: cols }, (_, col) => ({
      row,
      col,
      isWall: false,
      weight: 1 + ((row * 7 + col * 13) % 9),
    }))
  );

const RACE_START: CellRef = { row: 1, col: 1 };
const RACE_END: CellRef = { row: GRID_ROWS - 2, col: GRID_COLS - 2 };

const strokeColorFor = (color: string | undefined = '') =>
  color.includes('blue') || color.includes('indigo') ? viz.default :
  color.includes('purple') ? viz.pivot :
  color.includes('emerald') ? viz.sorted :
  color.includes('amber') || color.includes('orange') ? viz.compare :
  color.includes('cyan') ? viz.visited :
  color.includes('rose') ? viz.swap : viz.muted;

/**
 * Fold a contract step into the arena's runner state.
 *
 * The arena counts its own operations, because the count is what the
 * race is measured in and it is not part of the step contract.
 */
const applyRaceStep = (runner: Runner, step: RaceStep | void): Partial<Runner> => {
  if (!step) return {};

  const view: RaceStepView = step.view;

  if (step.family === 'sorting') {
    return {
      array: view.array ?? runner.array,
      comparing: view.comparing ?? [],
      swapped: view.swapping ?? [],
      comps: (runner.comps ?? 0) + (step.t === 'compare' ? 1 : 0),
      swaps: (runner.swaps ?? 0) + (step.t === 'swap' ? 1 : 0),
    };
  }

  if (step.family === 'searching') {
    return {
      array: view.array ?? runner.array,
      comparing: view.current !== undefined && view.current >= 0 ? [view.current] : [],
      foundIndex: view.found !== undefined && view.found >= 0 ? view.found : null,
      comps: (runner.comps ?? 0) + (step.t === 'probe' ? 1 : 0),
    };
  }

  const visited = view.visited ?? [];
  const path = view.path ?? [];

  return {
    visitedSet: new Set(visited.map((cell) => `${cell.row},${cell.col}`)),
    pathSet: new Set(path.map((cell) => `${cell.row},${cell.col}`)),
    activeNode: visited.length > 0 ? visited[visited.length - 1] : null,
    visitedCount: visited.length,
    steps: visited.length,
  };
};

const ArenaPage = () => {
  const [activeCategory, setActiveCategory] = useState<RaceCategory>('sorting'); // 'sorting' | 'searching' | 'pathfinding'
  const [arraySize, setArraySize] = useState(30);
  const [speed, setSpeed] = useState(40);
  const [isRunning, setIsRunning] = useState(false);
  const [winner, setWinner] = useState<string | null>(null);
  const [raceHistory, setRaceHistory] = useState<RaceHistoryPoint[]>([]);
  const [commentary, setCommentary] = useState("Waiting for the race to begin...");

  const runnersRef = useRef<Record<string, Runner>>({});
  const [runners, setRunners] = useState<Record<string, Runner>>({});
  const winnerRef = useRef<string | null>(null);
  const [searchTarget, setSearchTarget] = useState(45);

  const initCategory = (cat: RaceCategory = activeCategory) => {
    setIsRunning(false);
    setWinner(null);
    winnerRef.current = null;
    setRaceHistory([]);
    setCommentary(`Welcome to the ${cat} arena! Select your settings and start the race.`);

    const initial: Record<string, Runner> = {};

    const entries = raceEntries(cat);

    if (cat === 'sorting') {
      const arr = Array.from({ length: arraySize }, () => Math.floor(Math.random() * 85) + 15);
      entries.forEach(([key, entry]) => {
        initial[key] = {
          array: [...arr],
          comparing: [],
          swapped: [],
          comps: 0,
          swaps: 0,
          finished: false,
          generator: (entry as SortingAlgorithm).generator(arr)
        };
      });
    } else if (cat === 'searching') {
      const arr = Array.from({ length: arraySize }, () => Math.floor(Math.random() * 90) + 10).sort((a, b) => a - b);
      const target = arr[Math.floor(Math.random() * arr.length)];
      setSearchTarget(target);

      entries.forEach(([key, entry]) => {
        initial[key] = {
          array: [...arr],
          comparing: [],
          comps: 0,
          finished: false,
          foundIndex: null,
          generator: (entry as SearchingAlgorithm).generator(arr, target)
        };
      });
    } else if (cat === 'pathfinding') {
      const grid = buildRaceGrid(GRID_ROWS, GRID_COLS);

      entries.forEach(([key, entry]) => {
        initial[key] = {
          visitedCount: 0,
          activeNode: null,
          steps: 0,
          finished: false,
          generator: (entry as PathfindingAlgorithm).generator(grid, RACE_START, RACE_END)
        };
      });
    }

    runnersRef.current = initial;
    setRunners({ ...initial });
  };

  useEffect(() => {
    initCategory(activeCategory);
  }, [activeCategory, arraySize]);

  useEffect(() => {
    let intervalId: ReturnType<typeof setInterval> | null = null;
    if (isRunning) {
      intervalId = setInterval(() => {
        const current = runnersRef.current;
        let activeCount = 0;
        const newlyFinished: string[] = [];

        Object.keys(current).forEach(key => {
          const runner = current[key];
          if (runner.finished) return;

          const res = runner.generator.next();
          const step = res.value;
          const isDone = res.done || step?.t === 'done';

          if (isDone) {
            current[key] = {
              ...runner,
              ...applyRaceStep(runner, step),
              finished: true
            };
            newlyFinished.push(key);
          } else {
            activeCount++;
            current[key] = {
              ...runner,
              ...applyRaceStep(runner, step)
            };

            const view: RaceStepView = step?.view ?? {};
            const val1 = view.array
              ? view.array[(view.comparing?.[0] ?? view.current) || 0]
              : (runner.visitedCount || runner.comps || 50);
            const idx = (view.comparing?.[0] ?? view.current) || 0;
            const len = view.array?.length || 100;
            const algoName = raceEntries(activeCategory).find(([k]) => k === key)?.[1]?.name || '';

            soundEngine.playCompare(val1 || 50, 10, 100, {
              algorithm: algoName,
              index: idx,
              arrayLength: len
            });
          }
        });

        setRaceHistory(history => {
          const newPoint: RaceHistoryPoint = { time: history.length };
          Object.keys(current).forEach(key => {
            newPoint[key] = current[key].comps || current[key].steps || 0;
          });
          const next = [...history, newPoint];
          return next.length > RACE_HISTORY_CAP ? next.slice(next.length - RACE_HISTORY_CAP) : next;
        });

        if (activeCount > 0 && Math.random() > 0.8) {
          const activeKeys = Object.keys(current).filter(k => !current[k].finished);
          if (activeKeys.length > 0) {
            const leader = activeKeys.reduce((min, curr) =>
              (current[curr].comps || current[curr].steps || 0) < (current[min].comps || current[min].steps || 0) ? curr : min
            );
            const leaderName = getActiveDict()[leader]?.name;

            const phrases = [
              `${leaderName} is making quick work of this!`,
              `${leaderName} takes an early lead!`,
              `Look at ${leaderName} go! Very efficient.`,
              `${leaderName} is pulling ahead in operations!`,
              `It's a tight race, but ${leaderName} seems to be optimizing well!`
            ];
            setCommentary(phrases[Math.floor(Math.random() * phrases.length)]);
          }
        }

        if (newlyFinished.length > 0 && !winnerRef.current) {
          winnerRef.current = newlyFinished[0];
          const champ = getActiveDict()[winnerRef.current ?? ''];
          triggerVictoryConfetti(getColorsFromTailwind(champ?.color));
          setCommentary(`🎉 ${champ?.name} wins the race! What an incredible performance!`);
          toast.success(`${champ?.name} wins the race!`);
          setWinner(champ?.name ?? null);
        }

        if (activeCount === 0) {
          setIsRunning(false);
        }

        setRunners({ ...current });
      }, Math.max(33, 100 - speed));
    }
    return () => clearInterval(intervalId ?? undefined);
  }, [isRunning, speed]);

  const toggleRun = () => {
    if (Object.values(runnersRef.current).every(r => r.finished)) {
      initCategory(activeCategory);
    }
    setIsRunning(!isRunning);
  };

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).tagName === 'INPUT' || (e.target as HTMLElement).tagName === 'TEXTAREA') return;
      if (e.code === 'Space') {
        e.preventDefault();
        toggleRun();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isRunning, runners, activeCategory, toggleRun]);

  useEffect(() => {
    const handleVisibility = () => {
      if (document.visibilityState === 'hidden') setIsRunning(false);
    };
    document.addEventListener('visibilitychange', handleVisibility);
    return () => document.removeEventListener('visibilitychange', handleVisibility);
  }, []);

  const getActiveDict = (): Record<string, RaceEntry> => Object.fromEntries(raceEntries(activeCategory));

  const CATEGORY_TABS: RaceCategoryTab[] = [
    { id: 'sorting', label: 'Sorting Race', icon: BarChart2 },
    { id: 'searching', label: 'Search Race', icon: SearchIcon },
    { id: 'pathfinding', label: 'Pathfinding Race', icon: Network },
  ];

  return (
    <PageShell
      kicker={
        <>
          <Swords className="w-3 h-3" />
          <span>Battle Arena</span>
        </>
      }
      title="Algorithm Battle Arena"
      subtitle="Race algorithms side-by-side across sorting, searching and pathfinding."
      icon={Swords}
      layoutKey="ARENA"
      stage={false}
      actions={
        <>
          <SoundControls />
          <button
            onClick={() => initCategory(activeCategory)}
            disabled={isRunning}
            className="btn-secondary px-4 py-2 text-xs"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Reset Battle</span>
          </button>
          <button
            onClick={toggleRun}
            title="Start or pause the race [Space]"
            className={`inline-flex items-center gap-2 rounded-xl px-5 py-2 text-xs font-bold transition-all shadow-paper ${
              isRunning
                ? 'bg-amber-500 text-white hover:bg-amber-600'
                : 'bg-ink text-paper-1 hover:bg-accent'
            }`}
          >
            {isRunning ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4 fill-current" />}
            <span>{isRunning ? 'PAUSE [SPACE]' : 'START [SPACE]'}</span>
          </button>
        </>
      }
      tabs={
        <SegmentedTabs
          items={CATEGORY_TABS.map((tab) => ({ ...tab, disabled: isRunning }))}
          value={activeCategory}
          onChange={(item) => setActiveCategory(item.id)}
          label="Race category"
        />
      }
    >
      <div className="flex flex-col gap-6">
        <div className="grid grid-cols-1 gap-4 rounded-2xl border border-line-subtle bg-paper-2/60 p-4 sm:grid-cols-2 lg:grid-cols-3">
          {activeCategory !== 'pathfinding' && (
            <div className="flex items-center gap-3">
              <span className="w-24 text-xs font-semibold text-ink-2">Data Size: {arraySize}</span>
              <input aria-label="Data size"
                type="range"
                min="15"
                max="50"
                value={arraySize}
                disabled={isRunning}
                onChange={(e) => setArraySize(Number(e.target.value))}
                className="flex-1 cursor-pointer accent-accent"
              />
            </div>
          )}

          <div className="flex items-center gap-3">
            <span className="w-24 text-xs font-semibold text-ink-2">Speed: {speed}%</span>
            <input aria-label="Speed"
              type="range"
              min="1"
              max="95"
              value={speed}
              onChange={(e) => setSpeed(Number(e.target.value))}
              className="flex-1 cursor-pointer accent-accent"
            />
          </div>

          {activeCategory === 'searching' && (
            <div className="flex items-center justify-center gap-2 rounded-xl border border-accent/20 bg-accent-soft px-3 py-1 text-xs font-bold text-accent">
              <span>Target Value: {searchTarget}</span>
            </div>
          )}

          {winner && (
            <div className="flex items-center justify-center gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-1.5 text-xs font-bold text-amber-800 dark:text-amber-400">
              <Trophy className="w-4 h-4 text-amber-800 dark:text-amber-400" /> Winner: {winner}
            </div>
          )}
        </div>

        <AnimatePresence>
          <motion.div layout className="grid grid-cols-1 gap-6 md:grid-cols-2">
            {Object.keys(getActiveDict()).map((key, index) => {
              const runner: Partial<Runner> = runners[key] || {};
              const algInfo = getActiveDict()[key];
              const maxVal = Math.max(...(runner.array?.length ? runner.array : [0]), 100);

              return (
                <motion.div
                  initial={{ opacity: 0, x: index % 2 === 0 ? -50 : 50 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ type: 'spring', stiffness: 100, delay: index * 0.1 }}
                  key={key}
                  className={`relative flex flex-col rounded-3xl border p-5 transition-all ${
                    runner.finished && winner === algInfo.name
                      ? 'border-amber-500/60 bg-paper-2/70 ring-2 ring-amber-500/20'
                      : 'border-line-subtle bg-paper-2/60'
                  }`}
                >
                  <div className="mb-4 flex items-center justify-between">
                    <div className="flex items-center gap-2.5">
                      <div className={`h-3 w-3 rounded-full bg-gradient-to-r ${algInfo.color}`} />
                      <h2 className="text-sm font-bold text-ink">{algInfo.name}</h2>
                      <span className="rounded-full border border-line-subtle bg-paper-1 px-2 py-0.5 font-mono text-[10px] text-ink-3">
                        {algInfo.complexity}
                      </span>
                    </div>

                    {runner.finished && (
                      <span className="flex items-center gap-1 rounded-full border border-emerald-500/25 bg-emerald-500/10 px-2.5 py-0.5 text-[10px] font-bold text-emerald-800 dark:text-emerald-400">
                        <CheckCircle2 className="w-3 h-3" /> Finished
                      </span>
                    )}
                  </div>

                  {activeCategory === 'sorting' && (
                    <div className="mb-4 flex h-44 items-end justify-center gap-1 overflow-hidden rounded-2xl border border-line-subtle bg-paper-1/70 p-3">
                      {runner.array?.map((val, idx) => {
                        const isComparing = runner.comparing?.includes(idx);
                        const isSwapped = runner.swapped?.includes(idx);

                        let barColor = `bg-gradient-to-t ${algInfo.color}`;
                        if (isSwapped) barColor = 'bg-rose-500';
                        else if (isComparing) barColor = 'bg-amber-400';

                        const scaleY = val / maxVal;

                        return (
                          <div
                            key={idx}
                            style={{ transform: `scaleY(${scaleY})`, transformOrigin: 'bottom' }}
                            className={`h-full flex-1 rounded-t-sm transition-all duration-75 ${barColor}`}
                          />
                        );
                      })}
                    </div>
                  )}

                  {activeCategory === 'searching' && (
                    <div className="mb-4 flex h-44 items-end justify-center gap-1 overflow-hidden rounded-2xl border border-line-subtle bg-paper-1/70 p-3">
                      {runner.array?.map((val, idx) => {
                        const isComparing = runner.comparing?.includes(idx);
                        const isFound = runner.foundIndex === idx;

                        let barColor = 'bg-ink-3/40';
                        if (isFound) barColor = 'bg-emerald-500 ring-2 ring-emerald-400';
                        else if (isComparing) barColor = 'bg-amber-400';

                        const scaleY = val / maxVal;

                        return (
                          <div
                            key={idx}
                            style={{ transform: `scaleY(${scaleY})`, transformOrigin: 'bottom' }}
                            className={`h-full flex-1 rounded-t-sm transition-all duration-75 ${barColor}`}
                          />
                        );
                      })}
                    </div>
                  )}

                  {activeCategory === 'pathfinding' && (
                    <div className="mb-4 flex h-44 items-center justify-center overflow-hidden rounded-2xl border border-line-subtle bg-paper-1/70 p-2.5">
                      <div
                        className="grid h-full w-full gap-1"
                        style={{
                          gridTemplateRows: `repeat(${GRID_ROWS}, minmax(0, 1fr))`,
                          gridTemplateColumns: `repeat(${GRID_COLS}, minmax(0, 1fr))`,
                        }}
                      >
                        {Array.from({ length: GRID_ROWS }).map((_, r) =>
                          Array.from({ length: GRID_COLS }).map((_, c) => {
                            const cellKey = `${r},${c}`;
                            const isStart = r === 1 && c === 1;
                            const isTarget = r === GRID_ROWS - 2 && c === GRID_COLS - 2;
                            const isVisited = runner.visitedSet?.has(cellKey) ?? false;
                            const isPath = runner.pathSet?.has(cellKey) ?? false;
                            const isActive = runner.activeNode && runner.activeNode.row === r && runner.activeNode.col === c;

                            let cellStyle = 'border-line-subtle bg-line-subtle';
                            if (isStart) cellStyle = 'bg-emerald-500 ring-2 ring-emerald-400';
                            else if (isTarget) cellStyle = 'bg-rose-500 ring-2 ring-rose-400';
                            else if (isPath) cellStyle = 'bg-amber-400 dark:bg-amber-500';
                            else if (isActive) cellStyle = 'animate-pulse bg-amber-300 dark:bg-amber-400';
                            else if (isVisited) cellStyle = 'bg-accent/30';

                            return (
                              <div
                                key={cellKey}
                                className={`flex items-center justify-center rounded-sm border text-[9px] transition-all duration-100 ${cellStyle}`}
                              />
                            );
                          })
                        )}
                      </div>
                    </div>
                  )}

                  <div className="grid grid-cols-2 gap-3 rounded-xl border border-line-subtle bg-paper-1/70 p-3 text-xs">
                    <div className="flex flex-col">
                      <span className="text-[10px] font-semibold uppercase tracking-wider text-ink-3">
                        {activeCategory === 'pathfinding' ? 'Total Operations' : 'Comparisons'}
                      </span>
                      <span className="font-mono text-sm font-bold text-ink">
                        {runner.steps || runner.comps || 0}
                      </span>
                    </div>
                    <div className="flex flex-col">
                      <span className="text-[10px] font-semibold uppercase tracking-wider text-ink-3">
                        {activeCategory === 'sorting' ? 'Array Swaps' : activeCategory === 'searching' ? 'Status' : 'Exploration'}
                      </span>
                      <span className="font-mono text-sm font-bold text-ink">
                        {activeCategory === 'sorting'
                          ? runner.swaps || 0
                          : runner.foundIndex !== undefined && runner.foundIndex !== null
                            ? 'TARGET FOUND'
                            : runner.finished
                              ? 'DONE'
                              : 'RUNNING'}
                      </span>
                    </div>
                  </div>
                </motion.div>
              );
            })}
          </motion.div>
        </AnimatePresence>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
          <div className="glass-card flex h-[300px] flex-col p-5 lg:col-span-2">
            <h2 className="mb-4 flex items-center gap-2 text-sm font-bold text-ink">
              <BarChart2 className="w-4 h-4 text-accent" />
              Live Operations Race
            </h2>
            <div className="min-h-0 w-full flex-1">
              <RaceChart
                history={raceHistory}
                gridColor={viz.grid}
                series={Object.entries(getActiveDict()).map(([key, algInfo]) => ({
                  key,
                  name: algInfo.name,
                  color: strokeColorFor(algInfo.color),
                }))}
              />
            </div>
          </div>

          <div className="glass-card flex h-[300px] flex-col bg-accent-soft p-5">
            <h2 className="mb-2 text-sm font-bold text-ink">Live Commentary</h2>
            <div className="flex flex-1 flex-col items-center justify-center text-center">
              <motion.p
                key={commentary}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                className="font-display text-lg font-bold italic leading-relaxed text-ink-2 md:text-xl"
              >
                "{commentary}"
              </motion.p>
              {isRunning && (
                <div className="mt-6 flex items-center gap-1">
                  <div className="h-1.5 w-1.5 animate-pulse rounded-full bg-accent" />
                  <span className="text-[10px] font-bold uppercase tracking-widest text-accent">LIVE</span>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </PageShell>
  );
};
export default ArenaPage;
