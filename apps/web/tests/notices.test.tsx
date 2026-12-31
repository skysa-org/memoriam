import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import {
	NoticesProvider,
	TOAST_MS,
	type ToastTone,
	useNotices,
} from '../src/components/Notices.js';
import { InOverlays } from '../src/components/overlaySlot.js';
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

describe('a toast held by the pointer or the focus', () => {
	it('stays while the pointer rests on it, and starts its whole time again as it leaves', () => {
		const clock = fakeClock();
		show(clock, 'Saved.', 'success');
		advance(clock, TOAST_MS - 1);

		fireEvent.mouseEnter(screen.getByRole('status'));
		advance(clock, TOAST_MS * 3);
		expect(screen.getByRole('status')).toBeTruthy();

		fireEvent.mouseLeave(screen.getByRole('status'));
		advance(clock, TOAST_MS - 1);
		expect(screen.getByRole('status')).toBeTruthy();
		advance(clock, 1);
		expect(screen.queryByRole('status')).toBeNull();
	});

	it('stays while its Dismiss button holds the focus, and does not drop it on the page', () => {
		const clock = fakeClock();
		show(clock, 'Saved.', 'info');
		const dismiss = screen.getByRole('button', { name: 'Dismiss' });

		act(() => {
			dismiss.focus();
		});
		advance(clock, TOAST_MS * 3);
		expect(document.activeElement).toBe(dismiss);

		act(() => {
			dismiss.blur();
		});
		advance(clock, TOAST_MS);
		expect(screen.queryByRole('status')).toBeNull();
	});

	it('is not held by the mouseenter a touch sends', () => {
		const clock = fakeClock();
		show(clock, 'Saved.', 'success');
		const toast = screen.getByRole('status');

		fireEvent.touchStart(toast);
		fireEvent.mouseEnter(toast);
		advance(clock, TOAST_MS);
		expect(screen.queryByRole('status')).toBeNull();
	});
});

describe('what floats over the screens', () => {
	it('is one column: what else is up, the toasts among it', () => {
		const clock = fakeClock();
		render(
			<ClockProvider clock={clock}>
				<NoticesProvider
					overlays={
						<>
							<div className="celebration-region">Badge</div>
							<div className="update-prompt">Update</div>
						</>
					}
				>
					<Emitter message="Saved." tone="success" />
				</NoticesProvider>
			</ClockProvider>
		);
		fireEvent.click(screen.getByRole('button', { name: 'Emit' }));

		const columns = document.querySelectorAll('.overlays');
		expect(columns).toHaveLength(1);
		expect([...(columns[0]?.children ?? [])].map((child) => child.className)).toEqual([
			'toast-stack',
			'celebration-region',
			'update-prompt',
		]);
		expect(screen.getByRole('status').closest('.overlays')).toBe(columns[0]);
	});
});

describe('what is drawn into the column from outside it', () => {
	it('takes its place at the end of the column, and draws in place where there is none', () => {
		const { rerender } = render(
			<>
				<InOverlays>
					<div className="update-prompt">Waiting</div>
				</InOverlays>
				<NoticesProvider overlays={<div className="update-prompt">Update</div>}>
					<p>the app</p>
				</NoticesProvider>
			</>
		);
		const column = document.querySelector('.overlays');
		expect(column?.lastElementChild?.textContent).toBe('Waiting');

		rerender(
			<InOverlays>
				<div className="update-prompt">Waiting</div>
			</InOverlays>
		);
		expect(document.querySelector('.overlays')).toBeNull();
		expect(screen.getByText('Waiting').parentElement?.classList.contains('overlays')).toBe(
			false
		);
	});
});
