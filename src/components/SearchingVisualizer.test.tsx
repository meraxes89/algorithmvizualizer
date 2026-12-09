import type { ComponentType } from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { binarySearch } from '../algorithms/searching/binary-search/binary-search';

// What SearchingPage.jsx hands the visualizer: the generator bound in
// the page's searching registry plus the metadata panel for that
// algorithm (see src/algorithms/searching/*). On the paths exercised
// here the component itself reads only the name and the description
// from the panel; the rest is merely forwarded to the explanation and
// code viewers, which stay closed.
type SearchingVisualizerProps = {
  algorithm: typeof binarySearch;
  algorithmInfo: {
    name: string;
    description: string;
  };
};

const binarySearchInfo: SearchingVisualizerProps['algorithmInfo'] = {
  name: 'Binary Search',
  description: 'Halves the sorted window until the target is found.',
};

// The visualizer is still a legacy `.jsx` module. Routing the specifier
// through a parameter keeps it out of the typed surface (see src/env.d.ts)
// while vitest still loads and exercises the real component.
const loadVisualizer = (
  specifier: string
): Promise<{ default: ComponentType<SearchingVisualizerProps> }> =>
  import(specifier) as Promise<{ default: ComponentType<SearchingVisualizerProps> }>;

const renderVisualizer = async () => {
  const SearchingVisualizer = (await loadVisualizer('./SearchingVisualizer')).default;

  return render(
    <SearchingVisualizer algorithm={binarySearch} algorithmInfo={binarySearchInfo} />
  );
};

describe('SearchingVisualizer', () => {
  it('renders the header, run button, array controls and legend on mount', async () => {
    await renderVisualizer();

    expect(screen.getByRole('heading', { name: 'Binary Search' })).toBeInTheDocument();
    expect(screen.getByText(/Halves the sorted window/)).toBeInTheDocument();
    expect(screen.getByText('Size:')).toBeInTheDocument();

    expect(screen.getByRole('button', { name: /Search/ })).toBeInTheDocument();
    expect(screen.getByTitle('New Random Array')).toBeInTheDocument();

    expect(screen.getByText('Unsearched')).toBeInTheDocument();
    expect(screen.getByText('Range')).toBeInTheDocument();
    expect(screen.getByText('Checking')).toBeInTheDocument();
    expect(screen.getByText('Found')).toBeInTheDocument();
  });

  it('draws the array on mount and compiles a multi-step trace', async () => {
    await renderVisualizer();

    // The trace is computed up front, so all 30 bars are drawn at once.
    // The step-controls dock (with its step badge) is only mounted once
    // a run has started, so it is revealed by pressing Search below.
    expect(screen.queryByLabelText('Step position')).not.toBeInTheDocument();
    expect(
      screen.getByTestId('searching-bars').querySelectorAll('[data-index]')
    ).toHaveLength(30);

    fireEvent.click(screen.getByRole('button', { name: /Search/ }));

    expect(screen.getByText('Timeline')).toBeInTheDocument();
    expect(screen.getByText('001')).toBeInTheDocument();

    const stepPosition = screen.getByLabelText('Step position');
    expect(stepPosition).toHaveValue('0');
    // The slider's maximum is totalSteps - 1, so > 0 means the trace
    // holds more than one step.
    expect(Number(stepPosition.getAttribute('max'))).toBeGreaterThan(0);
  });

  it('starts playback and locks the HUD inputs while it plays', async () => {
    await renderVisualizer();

    expect(screen.getByLabelText('Target value')).not.toBeDisabled();
    expect(screen.getByLabelText('Array size')).not.toBeDisabled();
    expect(screen.getByTitle('New Random Array')).not.toBeDisabled();

    fireEvent.click(screen.getByRole('button', { name: /Search/ }));

    // The run is now owned by the playback engine: both the HUD button
    // and the step-controls dock offer Pause.
    expect(screen.getByRole('button', { name: 'Pause' })).toBeInTheDocument();
    expect(screen.getByTitle('Pause [Space]')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Search/ })).not.toBeInTheDocument();

    expect(screen.getByLabelText('Target value')).toBeDisabled();
    expect(screen.getByLabelText('Array size')).toBeDisabled();
    expect(screen.getByTitle('New Random Array')).toBeDisabled();
  });

  it('returns to the start from the step-controls reset button', async () => {
    await renderVisualizer();

    fireEvent.click(screen.getByRole('button', { name: /Search/ }));
    fireEvent.click(screen.getByTitle('Next [→]'));

    expect(screen.getByText('002')).toBeInTheDocument();
    expect(screen.getByLabelText('Step position')).toHaveValue('1');

    fireEvent.click(screen.getByTitle('Reset'));

    expect(screen.getByText('001')).toBeInTheDocument();
    expect(screen.getByLabelText('Step position')).toHaveValue('0');
    expect(screen.getByRole('button', { name: /Search/ })).toBeInTheDocument();
    expect(screen.getByTitle('Play [Space]')).toBeInTheDocument();
    expect(screen.queryByTitle('Pause [Space]')).not.toBeInTheDocument();
  });

  it('exposes labelled target and array-size controls', async () => {
    await renderVisualizer();

    const target = screen.getByLabelText('Target value');
    fireEvent.change(target, { target: { value: '42' } });
    expect(target).toHaveValue(42);

    const arraySize = screen.getByLabelText('Array size');
    expect(arraySize).toHaveValue('30');

    fireEvent.change(arraySize, { target: { value: '20' } });
    expect(arraySize).toHaveValue('20');
    expect(
      screen.getByTestId('searching-bars').querySelectorAll('[data-index]')
    ).toHaveLength(20);
  });
});
