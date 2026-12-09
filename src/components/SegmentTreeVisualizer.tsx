import React, { useState, useEffect, useMemo, useRef, useCallback, type ChangeEvent } from 'react';
import { Play, Settings, MessageSquare, Shuffle } from 'lucide-react';
import { SPEED_PRESETS } from '../utils/animationHelpers';
import {
  generateRandomArrayForSegTree,
  buildSegmentTreeSync,
  layoutSegmentTree,
} from '../algorithms/trees/segment-tree/segment-tree-helpers';
import {
  SEG_TYPES,
  querySegmentTree,
  updateSegmentTree,
} from '../algorithms/trees/segment-tree/segment-tree';
import { usePlayback } from '../hooks/usePlayback';
import { collectSteps } from '../core/playback';
import type { TreeGenerator, TreeLogEntry, TreeStep } from '../core/steps';
import type { SegType, SegmentNode } from '../algorithms/trees/segment-tree/segment-tree';

/**
 * A segment-tree node as drawn: `layoutSegmentTree` assigns `x`/`y` to
 * every node it returns, so laid-out nodes carry coordinates as required
 * numbers, not the `SegmentNode` optionals.
 */
type LaidOutSegmentNode = SegmentNode & {
  x: number;
  y: number;
  left: LaidOutSegmentNode | null;
  right: LaidOutSegmentNode | null;
};

/**
 * The segment tree in laid-out form, as held in component state.
 * `svgWidth`/`svgHeight` are absent from the initial empty layout and
 * fall back at render.
 */
type SegmentTreeLayout = {
  nodes: LaidOutSegmentNode[];
  edges: { from: LaidOutSegmentNode; to: LaidOutSegmentNode }[];
  svgWidth?: number;
  svgHeight?: number;
};

/* ------------------------------------------------------------------ */
/*  SegmentTreeVisualizer                                             */
/* ------------------------------------------------------------------ */

const SegmentTreeVisualizer = React.memo(() => {
  // Tree state
  const [baseArray, setBaseArray] = useState<number[]>([]);
  const [segRoot, setSegRoot] = useState<SegmentNode | null>(null);
  const [treeData, setTreeData] = useState<SegmentTreeLayout>({ nodes: [], edges: [] });
  const [treeType, setTreeType] = useState<SegType>(SEG_TYPES.SUM);

  // Animation state
  // The trace of the operation being played, and the engine playing it.
  const [trace, setTrace] = useState<TreeStep[]>([]);
  const { index, isPlaying } = usePlayback(trace, {
    autoplay: true,
    speed: SPEED_PRESETS.MEDIUM,
    source: 'trees',
    meta: { algorithm: 'Segment Tree' },
  });

  // Everything on screen comes from the current step's view.
  const view = trace[index]?.view;
  const activeNode = view?.active ?? null;
  const visitedNodes = view?.order ?? [];
  const contributingNodes = view?.contributing ?? [];
  const propagatingNodes = view?.propagating ?? [];
  const isRunning = isPlaying;

  const logs = useMemo(
    () => (view?.log ?? []).map((entry) => ({ ...entry, ts: 0 })),
    [view]
  );

  // UI Inputs
  const [arrayInput, setArrayInput] = useState('');
  const [queryL, setQueryL] = useState('');
  const [queryR, setQueryR] = useState('');
  const [updateIdx, setUpdateIdx] = useState('');
  const [updateVal, setUpdateVal] = useState('');
  
  // UI Panels
  const [speed, setSpeed] = useState<number>(SPEED_PRESETS.MEDIUM);
  const [showSettings, setShowSettings] = useState(false);
  const [showExplanation, setShowExplanation] = useState(true);


  const logEndRef = useRef<HTMLDivElement>(null);
  
  // Need a stable ref for operations that update UI
  const rootRef = useRef<SegmentNode | null>(null);

  const refreshLayout = useCallback((root: SegmentNode | null) => {
    if (!root) return;
    setTreeData(layoutSegmentTree(root) as SegmentTreeLayout);
  }, []);

  // Init
  useEffect(() => {
    handleRandomArray();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Auto-scroll logs
  useEffect(() => {
    logEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [logs]);

  /* ---------- helpers ---------- */

  const clearAnimation = () => {
    setTrace([]);
  };

  /* ---------- operations ---------- */

  const initTreeWithArray = (arr: readonly number[], type: SegType) => {
    setBaseArray([...arr]);
    setArrayInput(arr.join(', '));
    const root = buildSegmentTreeSync(arr, type);
    setSegRoot(root);
    rootRef.current = root;
    refreshLayout(root);
  };

  const handleRandomArray = () => {
    if (isRunning) return;
    clearAnimation();
    const arr = generateRandomArrayForSegTree(8, 1, 50);
    initTreeWithArray(arr, treeType);
    setTrace([]);
  };

  const handleTypeChange = (e: ChangeEvent<HTMLSelectElement>) => {
    if (isRunning) return;
    const newType = e.target.value as SegType;
    setTreeType(newType);
    clearAnimation();
    initTreeWithArray(baseArray, newType);
    setTrace([]);
  };

  const handleBuildUserArray = () => {
    if (isRunning) return;
    const parts = arrayInput.split(',').map(s => parseInt(s.trim(), 10)).filter(n => !isNaN(n));
    if (parts.length === 0) return;
    clearAnimation();
    initTreeWithArray(parts, treeType);
    setTrace([]);
  };

  const handleQuery = async () => {
    const l = parseInt(queryL, 10);
    const r = parseInt(queryR, 10);
    if (isNaN(l) || isNaN(r) || l > r || l < 0 || r >= baseArray.length || isRunning) {
      return;
    }

    setTrace(collectSteps(querySegmentTree(segRoot, treeType, l, r) as unknown as TreeGenerator));
  };

  const handleUpdate = () => {
    const idx = parseInt(updateIdx, 10);
    const val = parseInt(updateVal, 10);
    if (isNaN(idx) || isNaN(val) || idx < 0 || idx >= baseArray.length || isRunning) {
      return;
    }

    // Update the base array locally.
    const newArr = [...baseArray];
    newArr[idx] = val;
    setBaseArray(newArr);
    setArrayInput(newArr.join(', '));

    setTrace(collectSteps(updateSegmentTree(segRoot, treeType, idx, val) as unknown as TreeGenerator));
  };

  /* ---------- UI Node Styling ---------- */

  const getGradId = (node: LaidOutSegmentNode) => {
    if (activeNode === node.id) return 'seg-grad-active';
    if (contributingNodes.includes(node.id)) return 'seg-grad-contributing';
    if (propagatingNodes.includes(node.id)) return 'seg-grad-propagating';
    if (visitedNodes.includes(node.id)) return 'seg-grad-visited';
    return 'seg-grad-default';
  };

  const getStrokeColor = (node: LaidOutSegmentNode) => {
    if (activeNode === node.id) return 'var(--viz-node-active-soft)'; // active yellow
    if (contributingNodes.includes(node.id)) return 'var(--viz-node-found-soft)'; // green
    if (propagatingNodes.includes(node.id)) return 'var(--viz-node-default-soft)'; // light blue
    if (visitedNodes.includes(node.id)) return 'var(--viz-node-visited-soft)';
    return 'var(--viz-default)';
  };

  /* ---------- Log Styling ---------- */

  const logColor = (type: TreeLogEntry['type']) => {
    switch (type) {
      case 'start': return 'text-blue-600 dark:text-blue-300';
      case 'compare': return 'text-amber-800 dark:text-amber-300';
      case 'success': return 'text-emerald-800 dark:text-emerald-300';
      case 'error': return 'text-red-700 dark:text-red-400';
      case 'warn': return 'text-yellow-700 dark:text-yellow-300';
      case 'info':
      default: return 'text-slate-600 dark:text-slate-300';
    }
  };

  const logIcon = (type: TreeLogEntry['type']) => {
    switch (type) {
      case 'start': return '▶';
      case 'compare': return '⇄';
      case 'success': return '✓';
      case 'error': return '✗';
      case 'warn': return '⚠';
      case 'info':
      default: return 'ℹ';
    }
  };

  return (
    <div className="w-full h-full flex flex-col overflow-hidden">
      {/* Header */}
      <div className="bg-gradient-to-r from-blue-600 to-indigo-600 text-white px-5 py-3 rounded-t-lg shadow-lg flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold">Segment Tree</h2>
          <p className="text-xs mt-0.5">
            Range Queries &amp; Point Updates
          </p>
        </div>
        <div className="flex items-center gap-4">
          <select aria-label="Segment tree type"
             value={treeType}
             onChange={handleTypeChange}
             disabled={isRunning}
             className="bg-black/20 border border-white/30 text-white text-sm rounded-lg px-3 py-1.5 focus:outline-none focus:border-white transition-colors"
          >
            <option value={SEG_TYPES.SUM} className="text-slate-800">Sum Tree</option>
            <option value={SEG_TYPES.MIN} className="text-slate-800">Min Tree</option>
            <option value={SEG_TYPES.MAX} className="text-slate-800">Max Tree</option>
          </select>
          <div className="flex flex-wrap gap-2 text-xs">
            <div className="bg-black/20 px-2.5 py-1 rounded-full">
              <span className="font-semibold">Query:</span> O(log N)
            </div>
            <div className="bg-black/20 px-2.5 py-1 rounded-full">
              <span className="font-semibold">Update:</span> O(log N)
            </div>
          </div>
        </div>
      </div>

      {/* Controls Bar 1: Array Build */}
      <div className="bg-slate-50 px-4 py-2 flex flex-wrap items-center gap-3 border-b border-slate-200">
        <span className="text-slate-600 text-xs font-semibold uppercase tracking-wider w-16">Array</span>
        <input aria-label="Array values"
          type="text"
          value={arrayInput}
          onChange={(e) => setArrayInput(e.target.value)}
          placeholder="e.g. 5, 2, 9, 1, 7"
          disabled={isRunning}
          className="flex-1 max-w-sm px-3 py-1.5 bg-white text-slate-800 rounded border border-slate-200 focus:border-indigo-400 focus:outline-none text-sm placeholder-slate-500 disabled:opacity-50 shadow-sm"
        />
        <button
          onClick={handleBuildUserArray}
          disabled={isRunning}
          className="bg-indigo-500 hover:bg-indigo-600 disabled:bg-slate-200 disabled:text-slate-600 text-white px-3 py-1.5 rounded text-sm font-semibold transition-colors"
        >
          Build
        </button>
        <button
          onClick={handleRandomArray}
          disabled={isRunning}
          className="flex items-center gap-1.5 bg-purple-600 hover:bg-purple-700 disabled:bg-slate-200 disabled:text-slate-600 text-white px-3 py-1.5 rounded text-sm font-semibold transition-colors"
        >
          <Shuffle size={14} /> Random
        </button>
      </div>

      {/* Controls Bar 2: Operations */}
      <div className="bg-slate-50 border-b border-slate-200 p-3 flex flex-wrap items-center gap-4">
        
        {/* Point Update */}
        <div className="flex items-center gap-2 bg-white p-1.5 rounded-lg border border-slate-200 shadow-sm">
          <span className="text-slate-600 text-xs font-semibold px-2 border-r border-slate-200">Point Update</span>
          <input aria-label="Index to update"
            type="number"
            min={0}
            max={baseArray.length - 1}
            value={updateIdx}
            onChange={(e) => setUpdateIdx(e.target.value)}
            placeholder="Idx"
            disabled={isRunning}
            className="w-14 px-2 py-1 bg-slate-50 text-slate-800 rounded border border-slate-200 focus:border-blue-400 focus:outline-none text-sm placeholder-slate-500"
          />
          <input aria-label="Value to update"
            type="number"
            value={updateVal}
            onChange={(e) => setUpdateVal(e.target.value)}
            placeholder="Val"
            disabled={isRunning}
            className="w-16 px-2 py-1 bg-slate-50 text-slate-800 rounded border border-slate-200 focus:border-blue-400 focus:outline-none text-sm placeholder-slate-500"
          />
          <button
            onClick={handleUpdate}
            disabled={isRunning || updateIdx === '' || updateVal === ''}
            className="bg-blue-600 hover:bg-blue-700 disabled:bg-slate-200 disabled:text-slate-600 text-white px-3 py-1 rounded text-sm font-semibold transition-colors"
          >
            Update
          </button>
        </div>

        {/* Range Query */}
        <div className="flex items-center gap-2 bg-white p-1.5 rounded-lg border border-slate-200 shadow-sm">
          <span className="text-slate-600 text-xs font-semibold px-2 border-r border-slate-200">Range Query</span>
          <input aria-label="Query range start"
            type="number"
            min={0}
            max={baseArray.length - 1}
            value={queryL}
            onChange={(e) => setQueryL(e.target.value)}
            placeholder="L"
            disabled={isRunning}
            className="w-14 px-2 py-1 bg-slate-50 text-slate-800 rounded border border-slate-200 focus:border-emerald-400 focus:outline-none text-sm placeholder-slate-500"
          />
          <input aria-label="Query range end"
            type="number"
            min={0}
            max={baseArray.length - 1}
            value={queryR}
            onChange={(e) => setQueryR(e.target.value)}
            placeholder="R"
            disabled={isRunning}
            className="w-14 px-2 py-1 bg-slate-50 text-slate-800 rounded border border-slate-200 focus:border-emerald-400 focus:outline-none text-sm placeholder-slate-500"
          />
          <button
            onClick={handleQuery}
            disabled={isRunning || queryL === '' || queryR === ''}
            className="flex items-center gap-1 bg-emerald-700 hover:bg-emerald-700 disabled:bg-slate-200 disabled:text-slate-600 text-white px-3 py-1 rounded text-sm font-semibold transition-colors"
          >
            <Play size={14} /> Query
          </button>
        </div>

        <div className="flex-1" />

        <button
          onClick={() => setShowSettings(!showSettings)}
          className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-semibold transition-colors text-sm border shadow-sm ${
            showSettings ? 'bg-blue-100 border-blue-300 text-blue-700' : 'bg-white border-slate-200 hover:bg-slate-50 text-slate-600'
          }`}
        >
          <Settings size={14} /> Speed
        </button>

        <button
          onClick={() => setShowExplanation(!showExplanation)}
          className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-semibold transition-colors text-sm border shadow-sm ${
            showExplanation ? 'bg-blue-100 border-blue-300 text-blue-700' : 'bg-white border-slate-200 hover:bg-slate-50 text-slate-600'
          }`}
        >
          <MessageSquare size={14} /> Log
        </button>
      </div>

      {/* Speed settings */}
      {showSettings && (
        <div className="bg-slate-100 p-3 flex items-center gap-3 border-b border-slate-200">
          <span className="text-slate-700 text-sm font-semibold">Animation Speed</span>
          <div className="flex gap-2">
            {Object.entries(SPEED_PRESETS).map(([name, value]) => (
              <button
                key={name}
                onClick={() => setSpeed(value)}
                className={`px-3 py-1 rounded border text-sm transition-colors ${
                  speed === value ? 'bg-blue-600 text-white shadow-sm border-blue-600' : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                }`}
              >
                {name.replace('_', ' ')}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 flex overflow-hidden">
        
        {/* Visualizations Container */}
        <div className="flex-1 flex flex-col bg-slate-50 overflow-hidden relative">
          
          {/* Base Array Representation */}
          <div className="h-20 border-b border-slate-200 flex flex-col items-center justify-center p-2 bg-white">
            <div className="text-slate-600 text-[10px] font-semibold mb-1 tracking-wider uppercase">Base Array</div>
            <div className="flex items-center gap-1.5 overflow-x-auto w-full px-4 justify-center">
              {baseArray.length === 0 ? (
                 <span className="text-slate-600 text-sm">Empty</span>
              ) : (
                baseArray.map((val, idx) => {
                  // Determine if this array element is part of the current operation
                  let isTarget = false;
                  if (activeNode !== null) {
                    const node = treeData.nodes.find(n => n.id === activeNode);
                    if (node && idx >= node.l && idx <= node.r) isTarget = true;
                  }
                  
                  return (
                    <div key={`arr-${idx}`} className="flex flex-col items-center">
                      <div className={`w-10 h-10 flex items-center justify-center border-2 rounded ${isTarget ? 'bg-indigo-100 border-indigo-500 text-indigo-700 scale-110' : 'bg-slate-50 border-slate-200 text-slate-700'} font-mono font-bold transition-all duration-300`}>
                        {val}
                      </div>
                      <div className="text-slate-600 text-[10px] mt-1">{idx}</div>
                    </div>
                  );
                })
              )}
            </div>
          </div>

          {/* SVG Tree */}
          <div 
            className="flex-1 overflow-auto relative p-4"
            style={{ backgroundColor: 'var(--viz-canvas)', backgroundImage: 'radial-gradient(var(--viz-canvas-dot) 1px, transparent 1px)', backgroundSize: '24px 24px' }}
          >
             {baseArray.length === 0 ? (
               <div className="absolute inset-0 flex items-center justify-center text-slate-600 dark:text-slate-400 text-lg font-medium select-none">
                 Enter an array and click <span className="text-indigo-700 dark:text-indigo-400 mx-1">Build</span>
               </div>
             ) : (
                <div style={{ minWidth: treeData.svgWidth || 800, minHeight: treeData.svgHeight || 460 }} className="flex items-center justify-center h-full">
                  <svg viewBox={`0 0 ${treeData.svgWidth || 800} ${treeData.svgHeight || 460}`} preserveAspectRatio="xMidYMid meet" className="w-full h-full">
                    <defs>
                      <filter id="seg-shadow" x="-30%" y="-30%" width="160%" height="160%">
                      <feDropShadow dx="0" dy="2" stdDeviation="3" floodColor="var(--viz-shadow)" floodOpacity="0.4" />
                    </filter>
                    <radialGradient id="seg-grad-default" cx="35%" cy="30%" r="65%">
                      <stop offset="0%" stopColor="var(--viz-node-default-from)" />
                      <stop offset="100%" stopColor="var(--viz-node-default-to)" />
                    </radialGradient>
                    <radialGradient id="seg-grad-active" cx="35%" cy="30%" r="65%">
                      <stop offset="0%" stopColor="var(--viz-node-active-from)" />
                      <stop offset="100%" stopColor="var(--viz-node-active-to)" />
                    </radialGradient>
                    <radialGradient id="seg-grad-visited" cx="35%" cy="30%" r="65%">
                      <stop offset="0%" stopColor="var(--viz-node-visited-from)" />
                      <stop offset="100%" stopColor="var(--viz-node-visited-to)" />
                    </radialGradient>
                    <radialGradient id="seg-grad-contributing" cx="35%" cy="30%" r="65%">
                      <stop offset="0%" stopColor="var(--viz-node-found-from)" />
                      <stop offset="100%" stopColor="var(--viz-sorted)" />
                    </radialGradient>
                    <radialGradient id="seg-grad-propagating" cx="35%" cy="30%" r="65%">
                      <stop offset="0%" stopColor="var(--viz-node-default-from)" />
                      <stop offset="100%" stopColor="var(--viz-node-default-to)" />
                    </radialGradient>
                  </defs>

                  {/* Edges */}
                  {treeData.edges.map((edge, i) => {
                    const fromState = getGradId(edge.from);
                    const toState = getGradId(edge.to);
                    const isActivePath = fromState !== 'seg-grad-default' && toState !== 'seg-grad-default';
                    
                    return (
                      <line
                        key={`edge-${i}`}
                        x1={edge.from.x}
                        y1={edge.from.y}
                        x2={edge.to.x}
                        y2={edge.to.y}
                        stroke={isActivePath ? 'var(--viz-compare)' : 'var(--viz-edge)'}
                        strokeWidth={isActivePath ? 4 : 2}
                        className="transition-all duration-300"
                      />
                    );
                  })}

                  {/* Nodes */}
                  {treeData.nodes.map((node) => {
                    const gradId = getGradId(node);
                    const strokeClr = getStrokeColor(node);
                    const isHighlighted = gradId !== 'seg-grad-default';

                    return (
                      <g
                        key={`node-${node.id}`}
                        className="cursor-pointer"
                        style={{ transformOrigin: `${node.x}px ${node.y}px` }}
                      >
                        {/* Glow ring */}
                        <circle
                          cx={node.x}
                          cy={node.y}
                          r={35}
                          fill="none"
                          stroke={strokeClr}
                          strokeWidth={isHighlighted ? 3 : 1}
                          opacity={isHighlighted ? 0.6 : 0.1}
                          className="transition-all duration-300"
                        />

                        {/* Main shape - Rect for segment tree nodes to look different */}
                        <rect
                          x={node.x - 28}
                          y={node.y - 20}
                          width={56}
                          height={40}
                          rx={8}
                          fill={`url(#${gradId})`}
                          stroke={strokeClr}
                          strokeWidth={isHighlighted ? 2.5 : 1.5}
                          filter="url(#seg-shadow)"
                          className="transition-all duration-300"
                        />

                        {/* Value */}
                        <text
                          x={node.x}
                          y={node.y + 1}
                          textAnchor="middle"
                          dy=".38em"
                          fill="var(--viz-node-text)"
                          fontSize="16"
                          fontWeight="800"
                          fontFamily="monospace"
                          style={{ textShadow: '0 1px 3px rgba(0,0,0,0.6)' }}
                        >
                          {node.val}
                        </text>
                        
                        {/* Range Label underneath */}
                        <rect
                           x={node.x - 20}
                           y={node.y + 24}
                           width={40}
                           height={16}
                           rx={4}
                           fill="var(--viz-surface-2)"
                           opacity={0.9}
                        />
                        <text
                          x={node.x}
                          y={node.y + 35}
                          textAnchor="middle"
                          fill="var(--viz-ink-muted)"
                          fontSize="10"
                          fontWeight="700"
                          fontFamily="monospace"
                        >
                          [{node.l}-{node.r}]
                        </text>
                      </g>
                    );
                  })}
                </svg>
              </div>
             )}
          </div>
        </div>

        {/* Right Side: Log Panel */}
        {showExplanation && (
          <div className="w-80 bg-white border-l border-slate-200 flex flex-col">
            <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex items-center gap-2">
              <MessageSquare size={16} className="text-blue-500" />
              <span className="text-slate-800 font-semibold text-sm">Algorithm Log</span>
              <button
                onClick={() => setTrace([])}
                className="ml-auto text-xs text-slate-600 hover:text-slate-800 transition-colors"
              >
                Clear
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-3 space-y-1.5 text-xs font-mono">
              {logs.length === 0 && (
                <p className="text-slate-600 text-center mt-6">
                  Perform an operation to see step‑by‑step logs here.
                </p>
              )}
              {logs.map((entry, i) => (
                <div key={i} className={`flex gap-2 ${logColor(entry.type)}`}>
                  <span className="shrink-0 w-4 text-center">{logIcon(entry.type)}</span>
                  <span className="leading-relaxed">{entry.text}</span>
                </div>
              ))}
              <div ref={logEndRef} />
            </div>
          </div>
        )}
      </div>

      {/* Legend */}
      <div className="bg-slate-50 p-3 flex flex-wrap gap-4 justify-center text-sm rounded-b-lg border-t border-slate-200">
        <div className="flex items-center gap-2">
          <div className="w-4 h-4 rounded" style={{ backgroundColor: 'var(--viz-active)' }} />
          <span className="text-slate-600">Idle Node</span>
        </div>
        <div className="flex items-center gap-2">
          <div className="w-4 h-4 rounded" style={{ backgroundColor: 'var(--viz-path)' }} />
          <span className="text-slate-600">Active Path</span>
        </div>
        <div className="flex items-center gap-2">
          <div className="w-4 h-4 rounded" style={{ backgroundColor: 'var(--viz-sorted)' }} />
          <span className="text-slate-600">Contributing (Query)</span>
        </div>
        <div className="flex items-center gap-2">
          <div className="w-4 h-4 rounded" style={{ backgroundColor: 'var(--viz-active)' }} />
          <span className="text-slate-600">Propagating (Update)</span>
        </div>
      </div>
    </div>
  );
});

export default SegmentTreeVisualizer;
