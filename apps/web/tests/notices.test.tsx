import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import {
	NoticesProvider,
	TOAST_MS,
	type ToastTone,
	useNotices,
} from '../src/components/Notices.js';
import { ClockProvider } from '../src/framework/time.js';
import { type FakeClock, fakeClock } from './support/fakeClock.js';

afterEach(() => {
	cleanup();
});

const Emitter = ({ message, tone }: Readonly<{ message: string; tone?: ToastTone }>) => {
	const notices = useNotices();
	return (
		<button
			type="button"
			onClick={() => {
				notices.tell(message, tone);
			}}
		>
			Emit
		</button>
	);
};

const show = (clock: FakeClock, message: string, tone?: ToastTone) => {
	render(
		<ClockProvider clock={clock}>
			<NoticesProvider>
				<Emitter message={message} {...(tone === undefined ? {} : { tone })} />
			</NoticesProvider>
		</ClockProvider>
	);
	fireEvent.click(screen.getByRole('button', { name: 'Emit' }));
};

const advance = (clock: FakeClock, ms: number) => {
	act(() => {
		clock.advance(ms);
	});
};

describe('NoticesProvider toasts', () => {
	it('defaults to error tone with alert role and stays until dismissed', () => {
		const clock = fakeClock();
		show(clock, 'Something went wrong.');

		const toast = screen.getByRole('alert');
		expect(toast.dataset.toastTone).toBe('error');
		expect(toast.textContent).toContain('Something went wrong.');

		advance(clock, TOAST_MS * 3);
		expect(screen.getByRole('alert')).toBeTruthy();

		fireEvent.click(screen.getByRole('button', { name: 'Dismiss' }));
		expect(screen.queryByRole('alert')).toBeNull();
	});

	it.each(['info', 'success'] as const)(
		'uses status role and auto-dismisses %s toasts after TOAST_MS',
		(tone) => {
			const clock = fakeClock();
			show(clock, 'Saved.', tone);

			const toast = screen.getByRole('status');
			expect(toast.dataset.toastTone).toBe(tone);
			expect(toast.textContent).toContain('Saved.');

			advance(clock, TOAST_MS - 1);
			expect(screen.getByRole('status')).toBeTruthy();

			advance(clock, 1);
			expect(screen.queryByRole('status')).toBeNull();
		}
	);
});
