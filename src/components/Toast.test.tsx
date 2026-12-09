import { act, fireEvent, render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import ToastContainer, { toast } from './Toast';

// AnimatePresence retains exiting children until framer-motion's
// rAF-driven exit spring settles, which does not complete reliably
// under jsdom test timers. A passthrough fragment keeps the real
// motion.div rendering while making removal follow Toast's state.
vi.mock('framer-motion', async (importOriginal) => {
  const React = await import('react');
  const actual = await importOriginal<typeof import('framer-motion')>();
  const AnimatePresence = ({ children }: { children?: ReactNode }) =>
    React.createElement(React.Fragment, null, children);
  return { ...actual, AnimatePresence };
});

const AUTO_DISMISS_MS = 4000;

const pushToast = (fn: (message: string) => void, message: string) => {
  act(() => {
    fn(message);
  });
};

describe('ToastContainer', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.clearAllTimers();
    vi.useRealTimers();
  });

  it('renders the notifications region', () => {
    render(<ToastContainer />);

    expect(
      screen.getByRole('region', { name: 'Notifications' })
    ).toBeInTheDocument();
  });

  it('shows a success toast with status role and emerald styling', () => {
    render(<ToastContainer />);

    pushToast(toast.success, 'Saved successfully');

    const item = screen.getByRole('status');
    expect(screen.getByText('Saved successfully')).toBeInTheDocument();
    expect(item.className).toContain('bg-emerald-50/90');
  });

  it('shows an error toast with alert role and rose styling', () => {
    render(<ToastContainer />);

    pushToast(toast.error, 'Something broke');

    const item = screen.getByRole('alert');
    expect(screen.getByText('Something broke')).toBeInTheDocument();
    expect(item.className).toContain('bg-rose-50/90');
  });

  it('shows an info toast with status role and neutral styling', () => {
    render(<ToastContainer />);

    pushToast(toast.info, 'Heads up');

    const item = screen.getByRole('status');
    expect(screen.getByText('Heads up')).toBeInTheDocument();
    expect(item.className).toContain('bg-white/90');
  });

  it('auto-dismisses a toast after the timeout', () => {
    render(<ToastContainer />);

    pushToast(toast.info, 'Temporary note');
    expect(screen.getByText('Temporary note')).toBeInTheDocument();

    act(() => {
      vi.advanceTimersByTime(AUTO_DISMISS_MS - 1);
    });
    expect(screen.getByText('Temporary note')).toBeInTheDocument();

    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(screen.queryByText('Temporary note')).not.toBeInTheDocument();
  });

  it('stacks multiple toasts at once', () => {
    render(<ToastContainer />);

    pushToast(toast.success, 'first');
    pushToast(toast.error, 'second');
    pushToast(toast.info, 'third');

    expect(screen.getByText('first')).toBeInTheDocument();
    expect(screen.getByText('second')).toBeInTheDocument();
    expect(screen.getByText('third')).toBeInTheDocument();
    expect(screen.getAllByRole('status')).toHaveLength(2);
    expect(screen.getAllByRole('alert')).toHaveLength(1);
  });

  it('caps the stack at five toasts, dropping the oldest', () => {
    render(<ToastContainer />);

    for (let i = 1; i <= 6; i += 1) {
      pushToast(toast.info, `toast ${i}`);
    }

    expect(screen.queryByText('toast 1')).not.toBeInTheDocument();
    for (let i = 2; i <= 6; i += 1) {
      expect(screen.getByText(`toast ${i}`)).toBeInTheDocument();
    }
    expect(screen.getAllByRole('status')).toHaveLength(5);
  });

  it('removes a toast when its dismiss button is clicked', () => {
    render(<ToastContainer />);

    pushToast(toast.success, 'Dismiss me');
    expect(screen.getByText('Dismiss me')).toBeInTheDocument();

    fireEvent.click(
      screen.getByRole('button', { name: 'Dismiss notification' })
    );

    expect(screen.queryByText('Dismiss me')).not.toBeInTheDocument();
  });
});
