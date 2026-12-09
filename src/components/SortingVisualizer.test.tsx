import type { ComponentType } from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { bubbleSort } from '../algorithms/sorting/bubble-sort/bubble-sort';
import { sortingMeta, type SortingMeta } from '../algorithms/sorting/meta';

// What SortingPage.jsx hands the visualizer: the generator bound in the
// page's sortingAlgorithms table plus the metadata panel for that
// algorithm (see src/algorithms/sorting/meta.ts). In compare mode the
// page also passes a playbackSource naming the race lane.
type SortingVisualizerProps = {
  algorithm: typeof bubbleSort;
  algorithmInfo: SortingMeta;
  playbackSource?: string;
};

const bubbleInfo: SortingMeta = sortingMeta.bubbleSort;

// The visualizer is still a legacy `.jsx` module. Routing the specifier
// through a parameter keeps it out of the typed surface (see src/env.d.ts)
// while vitest still loads and exercises the real component.
const loadVisualizer = (
  specifier: string
): Promise<{ default: ComponentType<SortingVisualizerProps> }> =>
  import(specifier) as Promise<{ default: ComponentType<SortingVisualizerProps> }>;

const renderVisualizer = async () => {
  const SortingVisualizer = (await loadVisualizer('./SortingVisualizer')).default;

  return render(<SortingVisualizer algorithm={bubbleSort} algorithmInfo={bubbleInfo} />);
};

describe('SortingVisualizer', () => {
  it('renders the bubble sort header, telemetry, controls and legend', async () => {
    await renderVisualizer();

    expect(screen.getByRole('heading', { name: 'Bubble Sort' })).toBeInTheDocument();
    expect(screen.getByText(/repeatedly steps through the list/i)).toBeInTheDocument();

    expect(screen.getByText('Size:')).toBeInTheDocument();
    expect(screen.getByText('Comparing:')).toBeInTheDocument();
    expect(screen.getByText('Swaps:')).toBeInTheDocument();

    expect(screen.getByRole('button', { name: /Sort/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Array/ })).toBeInTheDocument();
    expect(screen.getByTitle('Settings')).toBeInTheDocument();

    expect(screen.getByText('Unsorted')).toBeInTheDocument();
    expect(screen.getByText('Comparing')).toBeInTheDocument();
    expect(screen.getByText('Swapping')).toBeInTheDocument();
    expect(screen.getByText('Sorted')).toBeInTheDocument();
  });

  it('compiles the trace on mount and draws the seeded bars', async () => {
    await renderVisualizer();

    // The default array size is 40, and the trace is collected up front,
    // so the first step's view already draws forty bars.
    expect(screen.getByTestId('sorting-bars').childElementCount).toBe(40);

    // The step dock is gated on Sort being pressed, even though the
    // trace already exists.
    expect(screen.queryByLabelText('Step position')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Sort/ }));

    // Once playing, the timeline exposes the compiled trace length.
    const stepPosition = screen.getByLabelText('Step position') as HTMLInputElement;
    expect(Number(stepPosition.max)).toBeGreaterThan(0);
    expect(screen.getByText('Timeline')).toBeInTheDocument();
    expect(screen.getByTitle('Reset')).toBeInTheDocument();
  });

  it('switches into playback on Sort and locks the array-size slider', async () => {
    await renderVisualizer();

    fireEvent.click(screen.getByTitle('Settings'));
    expect(screen.getByLabelText('Array size')).toBeEnabled();

    fireEvent.click(screen.getByRole('button', { name: /Sort/ }));

    // Playback is owned by the engine: Sort hands over to Pause in the
    // step dock, and the size slider locks while the run plays.
    expect(screen.getByTitle('Pause [Space]')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Sort/ })).not.toBeInTheDocument();
    expect(screen.getByLabelText('Array size')).toBeDisabled();
  });

  it('resets playback to the first step', async () => {
    await renderVisualizer();

    fireEvent.click(screen.getByRole('button', { name: /Sort/ }));
    fireEvent.click(screen.getByTitle('Pause [Space]'));

    expect(screen.getByTitle('Play [Space]')).toBeInTheDocument();

    fireEvent.click(screen.getByTitle('Reset'));

    // Reset rewinds the engine to step 0 and stays paused; the dock
    // remains on screen because the run has started.
    const stepPosition = screen.getByLabelText('Step position') as HTMLInputElement;
    expect(stepPosition.value).toBe('0');
    expect(screen.getByTitle('Play [Space]')).toBeInTheDocument();
    expect(screen.queryByTitle('Pause [Space]')).not.toBeInTheDocument();
  });

  it('exposes the labelled array-size slider in Settings', async () => {
    await renderVisualizer();

    expect(screen.queryByLabelText('Array size')).not.toBeInTheDocument();

    fireEvent.click(screen.getByTitle('Settings'));

    const arraySize = screen.getByLabelText('Array size') as HTMLInputElement;
    expect(arraySize).toBeInTheDocument();
    expect(arraySize.value).toBe('40');
    expect(arraySize).toBeEnabled();
  });

  it('opens and closes the explanation panel', async () => {
    await renderVisualizer();

    expect(screen.queryByText('Algorithm Info')).not.toBeInTheDocument();

    fireEvent.click(screen.getByTitle('Algorithm Explanation'));
    expect(screen.getByText('Algorithm Info')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Close explanation' }));
    expect(screen.queryByText('Algorithm Info')).not.toBeInTheDocument();
  });
});
