import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { UNDO_WINDOW_MS, UndoNotice } from '../src/components/UndoNotice.js';
import { ClockProvider } from '../src/framework/time.js';
import { type FakeClock, fakeClock } from './support/fakeClock.js';

afterEach(() => {
	cleanup();
});

const shown = (clock: FakeClock, onDismiss: () => void) =>
	render(
		<ClockProvider clock={clock}>
			<UndoNotice
				message="“Psalm 23” deleted."
				onUndo={() => undefined}
				onDismiss={onDismiss}
			/>
		</ClockProvider>
	);

const advance = (clock: FakeClock, ms: number) => {
	act(() => {
		clock.advance(ms);
	});
};

describe('UndoNotice', () => {
	it('dismisses itself once the undo window has passed', () => {
		const clock = fakeClock();
		const onDismiss = vi.fn();
		shown(clock, onDismiss);

		advance(clock, UNDO_WINDOW_MS - 1);
		expect(onDismiss).not.toHaveBeenCalled();
		advance(clock, 1);
		expect(onDismiss).toHaveBeenCalledOnce();
	});

	it('stays while the pointer rests on it', () => {
		const clock = fakeClock();
		const onDismiss = vi.fn();
		shown(clock, onDismiss);

		fireEvent.mouseEnter(screen.getByRole('status'));
		advance(clock, UNDO_WINDOW_MS * 3);
		expect(onDismiss).not.toHaveBeenCalled();
	});

	it('stays while it holds the focus', () => {
		const clock = fakeClock();
		const onDismiss = vi.fn();
		shown(clock, onDismiss);

		act(() => {
			screen.getByRole('button', { name: 'Undo' }).focus();
		});
		advance(clock, UNDO_WINDOW_MS * 3);
		expect(onDismiss).not.toHaveBeenCalled();
	});

	it('starts the whole window again once the pointer leaves', () => {
		const clock = fakeClock();
		const onDismiss = vi.fn();
		shown(clock, onDismiss);
		advance(clock, UNDO_WINDOW_MS - 1);

		fireEvent.mouseEnter(screen.getByRole('status'));
		advance(clock, UNDO_WINDOW_MS);
		fireEvent.mouseLeave(screen.getByRole('status'));
		advance(clock, UNDO_WINDOW_MS - 1);
		expect(onDismiss).not.toHaveBeenCalled();
		advance(clock, 1);
		expect(onDismiss).toHaveBeenCalledOnce();
	});

	it('starts the whole window again once the focus leaves', () => {
		const clock = fakeClock();
		const onDismiss = vi.fn();
		shown(clock, onDismiss);
		const undo = screen.getByRole('button', { name: 'Undo' });

		act(() => {
			undo.focus();
		});
		advance(clock, UNDO_WINDOW_MS);
		act(() => {
			undo.blur();
		});
		advance(clock, UNDO_WINDOW_MS - 1);
		expect(onDismiss).not.toHaveBeenCalled();
		advance(clock, 1);
		expect(onDismiss).toHaveBeenCalledOnce();
	});
});
