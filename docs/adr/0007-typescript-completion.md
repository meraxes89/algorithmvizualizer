# ADR 0007 — TypeScript completion

- **Status:** Accepted
- **Date:** 2026-12-09
- **Phase:** improvement_v2, post-Phase 6 hardening
- **Supersedes:** ADR 0003 (incremental TypeScript — complete)

## Context

ADR 0003 deliberately migrated incrementally: strict TypeScript on the core, new files typed, legacy `.js`/`.jsx` grandfathered in `.eslint-legacy-allowlist.json` and outside `tsconfig`'s `include` until converted. That delivered the step contract, the playback engine, all eleven step families, and two strict component ports (`TowerOfHanoiVisualizer`, `GraphVisualizer`).

By December 2026 the remaining legacy surface was measured at **72 files / 14,630 lines** (60 `.jsx`, 12 `.js`) — every page, entry file and most visualizers. It was also the source of the migration's known blind spots: changes to `.jsx` visualizers got no compiler coverage (the `onFinish` regression and the AVL/Heap TDZ crashes both lived there), and the coverage gate excluded exactly the files contributors touch most.

Two further pieces landed just before completion and changed the risk calculus: branch protection on `main` (PR required, admins enforced, all four Checks jobs strict-required), and component smoke suites for every step family. A types-only port could therefore be verified per file by `tsc` and by tests written *before* each untested visualizer moved.

## Decision

Complete the migration: **every file under `src/` is TypeScript**, with no behaviour changes.

1. Port file by file (`git mv` + strict annotations only), bottom-up: foundation utilities, data/context/editor, UI primitives, educational and home components, visualizers (test-first where no suite existed: Sorting, Searching), pages, then entry. The three `.d.ts` boundary shims (`Toast`, `InteractiveGraphBuilder`, `confettiHelper`) are deleted as their files convert.
2. Zero escapes: no `any`, no `@ts-ignore`/`@ts-expect-error`/`@ts-nocheck` anywhere in `src/`. Type-driven edits are limited to annotations, erased casts at external boundaries (library prop renames, generator return-type mismatches, Monaco's types), and guards that are unreachable when the original code worked.
3. Behaviour is frozen, including latent bugs the compiler exposes (documented at each site): string-keyed node-state comparisons that never match in BST/AVL/Heap/Trie, legacy step-field reads in `TreeRecursionVisualizer`, the Arena pathfinding lineup names that never match the registry, and `TransformComponent` `wrapperClassName` props that react-zoom-pan-pinch v4 ignores. Fixing any of these is separate, test-pinned work.
4. End state: delete `.eslint-legacy-allowlist.json`; `local/no-legacy-js-file` rejects `.js`/`.jsx` under `src/` unconditionally; `tsconfig` sets `allowJs: false, checkJs: false` so the checked program proves there is no legacy surface left. One verified-dead file (`MemoryStackInspector`, zero importers) is deleted rather than ported.
5. Coverage: the gate's denominator is now the whole app. Thresholds are re-baselined one time (see Consequences) and ratchet up from there.

## Consequences

### Good

- `pnpm typecheck` covers every line of `src/`; the two-classes-of-code problem ADR 0003 accepted is gone.
- 139 new tests landed with the foundation ports (sound engine, editor executors, theme/toast, canvas/loop/disposal utilities), plus test-first Sorting/Searching suites — 515 tests total, up from 376.
- Absolute covered lines rose (3,379 → 4,315) and the logic directories still report 95%+ lines individually.

### Bad

- The coverage thresholds were re-baselined (statements 87→58, branches 78→46, functions 87→53, lines 87→60) because the denominator changed from the logic-only typed surface to the whole app, including pages and presentational layers that jsdom unit tests cannot meaningfully execute (they are covered by the CI Playwright axe/keyboard sweeps). Measured at completion: 60.4/48.8/55.7/62.6. This is a one-time, documented re-baseline in the same spirit as the Rolldown branch exception in `vitest.config.ts` — the thresholds must ratchet up as component suites expand, and the previous "never lower" rule now applies to the new numbers.
- Thirteen `react-hooks/exhaustive-deps` warnings remain. Each is a behaviour decision (adding a dependency changes when an effect re-runs), so they were preserved verbatim rather than fixed inside a types-only port. They are warnings, not errors; fixing them is follow-up work per file.
- Ports surfaced where library types diverge from runtime props (`react-zoom-pan-pinch` v4, Monaco completion items). Erased casts at those boundaries are marked in-code; each marks a place where the library's types and its runtime disagree.

### Neutral

- Node-side tooling (`vite.config.js`, `tailwind.config.js`, `tools/*.mjs`, the ESLint rule files) stays JavaScript. The `src/` boundary was always the migration's scope; converting tooling would need a tsx-runner story and is a separate decision.
- New tests for the foundation layer raised its coverage to ~98–100% lines, so the gate's centre of gravity moved from "did you test the core" to "did you test the interaction".

## Alternatives considered

**Keep the two-tier surface indefinitely (ADR 0003 as final state).**
Rejected: the blind spot it created is what shipped the `onFinish` and TDZ regressions, and the remaining 72 files were mostly the UI contributors actually touch.

**Exclude pages/entry/3D from the coverage gate and keep 87/78.**
Rejected: it would have kept the old numbers by hiding precisely the files the migration just brought into the light, and the visualizers (55% lines today) would still have missed 87% — so it buys a familiar number with blind spots.

**Fix every latent bug the compiler found, in the same pass.**
Rejected: each fix is a behaviour change that needs its own test and review. Bundling them into a 72-file rename would make the migration unreviewable and its failures unattributable. They are documented in-code and in the tracker as follow-ups.

**Convert tooling and configs to TypeScript as well.**
Rejected for scope: `tools/*.mjs` scripts run directly under Node with no loader; that migration is orthogonal and can be decided separately.

## References

- `tsconfig.json` — strict, `allowJs/checkJs: false`, `include` is already all of `src/`
- `tools/eslint-rules/no-legacy-js-file.js` — unconditional rule; `.eslint-legacy-allowlist.json` deleted
- `vitest.config.ts` — completion re-baseline with measured values
- `execution_tracker.md` — "TypeScript completion" section (per-phase record, latent-issue follow-ups)
- ADR 0003 — the incremental strategy this completes
