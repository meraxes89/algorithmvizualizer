import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ThemeProvider, useTheme } from './ThemeContext';

const Probe = () => {
  const { isDark, toggleTheme } = useTheme();
  return (
    <div>
      <span data-testid="is-dark">{String(isDark)}</span>
      <button type="button" onClick={() => toggleTheme()}>
        toggle
      </button>
      <button
        type="button"
        onClick={() => toggleTheme({ clientX: 10, clientY: 20 })}
      >
        toggle-with-event
      </button>
    </div>
  );
};

const renderProbe = () =>
  render(
    <ThemeProvider>
      <Probe />
    </ThemeProvider>
  );

const isDarkText = () => screen.getByTestId('is-dark').textContent;

describe('ThemeContext', () => {
  beforeEach(() => {
    localStorage.clear();
    document.documentElement.classList.remove('dark');
  });

  afterEach(() => {
    document.documentElement.classList.remove('dark');
    localStorage.clear();
  });

  it('starts light when neither the dark class nor stored theme is present', () => {
    renderProbe();

    expect(isDarkText()).toBe('false');
    expect(document.documentElement.classList.contains('dark')).toBe(false);
  });

  it('reads the initial dark state from the documentElement class', () => {
    document.documentElement.classList.add('dark');

    renderProbe();

    expect(isDarkText()).toBe('true');
    expect(document.documentElement.classList.contains('dark')).toBe(true);
  });

  it('falls back to the stored theme when no dark class is present', () => {
    localStorage.setItem('av-theme', 'dark');

    renderProbe();

    expect(isDarkText()).toBe('true');
    expect(document.documentElement.classList.contains('dark')).toBe(true);
  });

  it('flips isDark and toggles the dark class when toggled', () => {
    renderProbe();

    fireEvent.click(screen.getByRole('button', { name: 'toggle' }));

    expect(isDarkText()).toBe('true');
    expect(document.documentElement.classList.contains('dark')).toBe(true);
    expect(localStorage.getItem('av-theme')).toBe('dark');

    fireEvent.click(screen.getByRole('button', { name: 'toggle' }));

    expect(isDarkText()).toBe('false');
    expect(document.documentElement.classList.contains('dark')).toBe(false);
    expect(localStorage.getItem('av-theme')).toBe('light');
  });

  it('toggles with a fake coordinate event without throwing', () => {
    renderProbe();

    expect(() =>
      fireEvent.click(screen.getByRole('button', { name: 'toggle-with-event' }))
    ).not.toThrow();

    expect(isDarkText()).toBe('true');
    expect(document.documentElement.classList.contains('dark')).toBe(true);
  });

  it('throws when useTheme is used outside ThemeProvider', () => {
    const consoleSpy = vi
      .spyOn(console, 'error')
      .mockImplementation(() => undefined);

    expect(() => render(<Probe />)).toThrow(
      'useTheme must be used within ThemeProvider'
    );

    consoleSpy.mockRestore();
  });
});
