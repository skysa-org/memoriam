import { cell } from '@skysa/storage';
import { act, render } from '@testing-library/react';
import type { ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { browserClock } from '../../src/framework/clock.js';
import { ClockProvider, useAlarm, useClock, useDue, useTimeout } from '../../src/framework/time.js';
import { type FakeClock, fakeClock } from '../support/fakeClock.js';

const within = (clock: FakeClock) => {
	const Wrapper = ({ children }: { children: ReactNode }) => (
		<ClockProvider clock={clock}>{children}</ClockProvider>
	);
	return Wrapper;
};

const advance = (clock: FakeClock, ms: number) => {
	act(() => {
		clock.advance(ms);
	});
};

describe('useClock', () => {
	it('is the browser’s clock without a provider, and the provider’s under one', () => {
		const seen: unknown[] = [];
		const Probe = () => {
			seen.push(useClock());
			return null;
		};
		const clock = fakeClock();
		render(<Probe />);
		render(<Probe />, { wrapper: within(clock) });

		expect(seen).toEqual([browserClock, clock]);
	});
});

describe('useTimeout', () => {
	const Waiting = ({ ms, onElapsed }: { ms: number | undefined; onElapsed: () => void }) => {
		useTimeout(ms, onElapsed);
		return null;
	};

	it('calls back once the time has passed, and only once', () => {
		const clock = fakeClock();
		const onElapsed = vi.fn();
		render(<Waiting ms={100} onElapsed={onElapsed} />, { wrapper: within(clock) });

		advance(clock, 99);
		expect(onElapsed).not.toHaveBeenCalled();
		advance(clock, 1);
		expect(onElapsed).toHaveBeenCalledOnce();
		advance(clock, 1_000);
		expect(onElapsed).toHaveBeenCalledOnce();
	});

	it('is disarmed by undefined', () => {
		const clock = fakeClock();
		const onElapsed = vi.fn();
		const { rerender } = render(<Waiting ms={100} onElapsed={onElapsed} />, {
			wrapper: within(clock),
		});
		rerender(<Waiting ms={undefined} onElapsed={onElapsed} />);

		advance(clock, 1_000);

		expect(onElapsed).not.toHaveBeenCalled();
	});

	it('arms again from now when the time changes', () => {
		const clock = fakeClock();
		const onElapsed = vi.fn();
		const { rerender } = render(<Waiting ms={100} onElapsed={onElapsed} />, {
			wrapper: within(clock),
		});
		advance(clock, 50);
		rerender(<Waiting ms={200} onElapsed={onElapsed} />);

		advance(clock, 199);
		expect(onElapsed).not.toHaveBeenCalled();
		advance(clock, 1);
		expect(onElapsed).toHaveBeenCalledOnce();
	});

	it('does not arm again when only the callback changes, and calls the latest', () => {
		const clock = fakeClock();
		const first = vi.fn();
		const latest = vi.fn();
		const { rerender } = render(<Waiting ms={100} onElapsed={first} />, {
			wrapper: within(clock),
		});
		advance(clock, 50);
		rerender(<Waiting ms={100} onElapsed={latest} />);

		advance(clock, 50);

		expect(first).not.toHaveBeenCalled();
		expect(latest).toHaveBeenCalledOnce();
	});

	it('is cancelled by unmounting', () => {
		const clock = fakeClock();
		const onElapsed = vi.fn();
		const { unmount } = render(<Waiting ms={100} onElapsed={onElapsed} />, {
			wrapper: within(clock),
		});
		unmount();

		advance(clock, 1_000);

		expect(onElapsed).not.toHaveBeenCalled();
	});
});

describe('useAlarm', () => {
	const Alarmed = ({
		at,
		onDue,
		read,
	}: {
		at: number | undefined;
		onDue: (now: number) => void;
		read?: 'wall' | 'monotonic';
	}) => {
		useAlarm(at, onDue, read);
		return null;
	};

	it('calls back with the wall reading once it reaches the time', () => {
		const clock = fakeClock(10_000);
		const onDue = vi.fn();
		render(<Alarmed at={10_300} onDue={onDue} />, { wrapper: within(clock) });

		advance(clock, 299);
		expect(onDue).not.toHaveBeenCalled();
		advance(clock, 1);
		expect(onDue).toHaveBeenCalledExactlyOnceWith(10_300);
	});

	it('reads the monotonic clock when asked', () => {
		const clock = fakeClock(10_000);
		const onDue = vi.fn();
		render(<Alarmed at={300} onDue={onDue} read="monotonic" />, { wrapper: within(clock) });

		advance(clock, 300);

		expect(onDue).toHaveBeenCalledExactlyOnceWith(300);
	});

	it('calls the latest callback, and none once unmounted or disarmed', () => {
		const clock = fakeClock();
		const first = vi.fn();
		const latest = vi.fn();
		const { rerender, unmount } = render(<Alarmed at={100} onDue={first} />, {
			wrapper: within(clock),
		});
		rerender(<Alarmed at={100} onDue={latest} />);
		advance(clock, 100);
		expect(first).not.toHaveBeenCalled();
		expect(latest).toHaveBeenCalledOnce();

		rerender(<Alarmed at={undefined} onDue={latest} />);
		rerender(<Alarmed at={300} onDue={latest} />);
		unmount();
		advance(clock, 1_000);
		expect(latest).toHaveBeenCalledOnce();
	});
});

describe('useDue', () => {
	const Due = ({ at, read }: { at: number | undefined; read?: 'wall' | 'monotonic' }) => (
		<p>{useDue(at, read) ? 'due' : 'waiting'}</p>
	);

	it('becomes true, drawn again, once the wall reading reaches the time', () => {
		const clock = fakeClock(10_000);
		const { container } = render(<Due at={10_100} />, { wrapper: within(clock) });
		expect(container.textContent).toBe('waiting');

		advance(clock, 99);
		expect(container.textContent).toBe('waiting');
		advance(clock, 1);
		expect(container.textContent).toBe('due');
	});

	it('reads the monotonic clock when asked', () => {
		const clock = fakeClock(10_000);
		const { container } = render(<Due at={100} read="monotonic" />, {
			wrapper: within(clock),
		});
		expect(container.textContent).toBe('waiting');

		advance(clock, 100);

		expect(container.textContent).toBe('due');
	});

	it('is true at once for a time already past, and false for none', () => {
		const clock = fakeClock(10_000);
		const { container, rerender } = render(<Due at={5_000} />, { wrapper: within(clock) });
		expect(container.textContent).toBe('due');

		rerender(<Due at={undefined} />);
		expect(container.textContent).toBe('waiting');
	});

	it('stays true when the wall clock steps back after the time was reached', () => {
		const clock = fakeClock(10_000);
		const offset = cell(0);
		const stepped = { ...clock, wall: () => clock.wall() + offset.current };
		const due = (
			<ClockProvider clock={stepped}>
				<Due at={10_100} />
			</ClockProvider>
		);
		const { container, rerender } = render(due);
		advance(clock, 100);
		expect(container.textContent).toBe('due');

		offset.current = -1_000;
		rerender(
			<ClockProvider clock={stepped}>
				<Due at={10_100} />
			</ClockProvider>
		);

		expect(stepped.wall()).toBeLessThan(10_100);
		expect(container.textContent).toBe('due');
	});

	it('starts again from waiting when the time changes to a later one', () => {
		const clock = fakeClock(10_000);
		const { container, rerender } = render(<Due at={10_100} />, { wrapper: within(clock) });
		advance(clock, 100);
		expect(container.textContent).toBe('due');

		rerender(<Due at={10_300} />);
		expect(container.textContent).toBe('waiting');

		advance(clock, 200);
		expect(container.textContent).toBe('due');
	});
});
