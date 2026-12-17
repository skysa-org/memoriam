import { act, render } from '@testing-library/react';
import { useEffect, useLayoutEffect } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { afterThis, setTimer, sleep, useLatest } from '../../src/framework/kit.js';

describe('useLatest', () => {
	it('is one getter for the life of the component, across rerenders', () => {
		const seen: (() => number)[] = [];
		const Probe = ({ value }: { value: number }) => {
			seen.push(useLatest(value));
			return null;
		};
		const { rerender } = render(<Probe value={1} />);
		rerender(<Probe value={2} />);
		rerender(<Probe value={3} />);

		expect(seen).toHaveLength(3);
		expect(new Set(seen).size).toBe(1);
	});

	it('returns the value from the last commit', () => {
		const seen: (() => number)[] = [];
		const Probe = ({ value }: { value: number }) => {
			seen.push(useLatest(value));
			return null;
		};
		const { rerender } = render(<Probe value={1} />);
		expect(seen.at(-1)?.()).toBe(1);

		rerender(<Probe value={2} />);

		expect(seen[0]?.()).toBe(2);
	});

	it("is up to date in a layout effect and in a child's layout and passive effects, as soon as the commit is done", () => {
		const inLayout: number[] = [];
		const inChildLayout: number[] = [];
		const inChild: number[] = [];
		const Child = ({ latest }: Readonly<{ latest: () => number }>) => {
			useLayoutEffect(() => {
				inChildLayout.push(latest());
			});
			useEffect(() => {
				inChild.push(latest());
			});
			return null;
		};
		const Probe = ({ value }: Readonly<{ value: number }>) => {
			const latest = useLatest(value);
			useLayoutEffect(() => {
				inLayout.push(latest());
			});
			return <Child latest={latest} />;
		};
		const { rerender } = render(<Probe value={1} />);
		act(() => {
			rerender(<Probe value={2} />);
		});

		expect(inLayout).toEqual([1, 2]);
		expect(inChildLayout).toEqual([1, 2]);
		expect(inChild).toEqual([1, 2]);
	});

	it('is up to date for an effect declared after it', () => {
		const read: number[] = [];
		const Probe = ({ value }: { value: number }) => {
			const latest = useLatest(value);
			useEffect(() => {
				read.push(latest());
			});
			return null;
		};
		const { rerender } = render(<Probe value={1} />);
		act(() => {
			rerender(<Probe value={2} />);
		});

		expect(read).toEqual([1, 2]);
	});
});

describe('setTimer', () => {
	it('runs its callback once, after the delay', async () => {
		const ran = vi.fn();
		setTimer(ran, 5);
		expect(ran).not.toHaveBeenCalled();

		await sleep(30);

		expect(ran).toHaveBeenCalledOnce();
	});

	it('does not run a callback that was cancelled', async () => {
		const ran = vi.fn();
		const cancel = setTimer(ran, 5);
		cancel();

		await sleep(30);

		expect(ran).not.toHaveBeenCalled();
	});
});

describe('sleep', () => {
	it('resolves after its delay, not before', async () => {
		const order: string[] = [];
		setTimer(() => order.push('timer at 20'), 20);

		await sleep(1).then(() => order.push('slept 1'));

		expect(order).toEqual(['slept 1']);
	});
});

describe('afterThis', () => {
	it('runs after the current synchronous code and before a timer', async () => {
		const order: string[] = [];
		setTimer(() => order.push('timer'), 0);
		afterThis(() => order.push('after this'));
		order.push('now');

		await sleep(10);

		expect(order).toEqual(['now', 'after this', 'timer']);
	});
});
