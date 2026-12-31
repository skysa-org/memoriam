import { act, fireEvent, render, screen } from '@testing-library/react';
import { createPortal } from 'react-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { NoticesProvider, useCelebrationRegion, useNotices } from '../src/components/Notices.js';
import { Toast } from '../src/components/ui/Toast.js';
import { UndoNotice } from '../src/components/UndoNotice.js';

afterEach(() => {
	vi.useRealTimers();
});

describe('Toast', () => {
	it('uses alert for error/warning and status for success, with a quiet × dismiss button', () => {
		const onDismiss = vi.fn();
		const { rerender } = render(
			<Toast message="Could not save." tone="error" onDismiss={onDismiss} />
		);

		const alert = screen.getByRole('alert');
		expect(alert.dataset.toastTone).toBe('error');
		const dismiss = screen.getByRole('button', { name: 'Dismiss' });
		expect(dismiss.classList.contains('toast-close')).toBe(true);
		expect(dismiss.classList.contains('icon-quiet')).toBe(true);
		expect(dismiss.textContent).toBe('');

		fireEvent.click(dismiss);
		expect(onDismiss).toHaveBeenCalledOnce();

		rerender(<Toast message="Watch out." tone="warning" onDismiss={onDismiss} />);
		expect(screen.getByRole('alert').dataset.toastTone).toBe('warning');

		rerender(<Toast message="Saved." tone="success" onDismiss={onDismiss} />);
		expect(screen.getByRole('status').dataset.toastTone).toBe('success');
	});

	it('dismisses on a press elsewhere and stays through a press inside a modal dialog', () => {
		const onDismiss = vi.fn();
		render(
			<>
				<Toast message="Could not delete." tone="error" onDismiss={onDismiss} />
				<div role="dialog" aria-modal="true">
					<button type="button">In a dialog</button>
				</div>
				<button type="button">Elsewhere</button>
			</>
		);

		fireEvent.pointerDown(screen.getByRole('alert'));
		fireEvent.pointerDown(screen.getByRole('button', { name: 'In a dialog' }));
		expect(onDismiss).not.toHaveBeenCalled();

		fireEvent.pointerDown(screen.getByRole('button', { name: 'Elsewhere' }));
		expect(onDismiss).toHaveBeenCalledOnce();
	});
});

describe('UndoNotice', () => {
	it('offers Undo beside a quiet × dismiss button and dismisses on press away', () => {
		const onUndo = vi.fn();
		const onDismiss = vi.fn();
		render(
			<>
				<UndoNotice message="“Psalm 23” deleted." onUndo={onUndo} onDismiss={onDismiss} />
				<div role="dialog" aria-modal="true">
					<button type="button">In a dialog</button>
				</div>
				<button type="button">Elsewhere</button>
			</>
		);

		const dismiss = screen.getByRole('button', { name: 'Dismiss' });
		expect(dismiss.classList.contains('toast-close')).toBe(true);
		expect(dismiss.classList.contains('icon-quiet')).toBe(true);
		expect(dismiss.textContent).toBe('');

		fireEvent.pointerDown(screen.getByRole('button', { name: 'In a dialog' }));
		expect(onDismiss).not.toHaveBeenCalled();

		fireEvent.pointerDown(screen.getByRole('button', { name: 'Elsewhere' }));
		expect(onDismiss).toHaveBeenCalledOnce();

		fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
		expect(onUndo).toHaveBeenCalledOnce();
	});

	it('auto-dismisses after the window unless hovered or focused', () => {
		vi.useFakeTimers();
		const onDismiss = vi.fn();
		render(<UndoNotice message="“Psalm 23” deleted." onUndo={vi.fn()} onDismiss={onDismiss} />);

		const card = screen.getByRole('status');
		fireEvent.mouseEnter(card);
		act(() => {
			vi.advanceTimersByTime(15_000);
		});
		expect(onDismiss).not.toHaveBeenCalled();

		fireEvent.mouseLeave(card);
		act(() => {
			vi.advanceTimersByTime(10_000);
		});
		expect(onDismiss).toHaveBeenCalledOnce();
	});
});

describe('NoticesProvider', () => {
	it('stacks celebrations, undo notices, and error toasts together inside .toast-stack', () => {
		const Trigger = () => {
			const notices = useNotices();
			const region = useCelebrationRegion();
			return (
				<>
					<button
						type="button"
						onClick={() => {
							notices.offerUndo({
								message: '“Psalm 23” deleted.',
								undo: () => Promise.resolve(),
							});
							notices.tell('Something went wrong.');
						}}
					>
						Trigger
					</button>
					{region !== null &&
						createPortal(<div className="celebration">Badge earned</div>, region)}
				</>
			);
		};

		render(
			<NoticesProvider>
				<Trigger />
			</NoticesProvider>
		);

		fireEvent.click(screen.getByRole('button', { name: 'Trigger' }));
		const stack = document.querySelector('.toast-stack');
		expect(stack?.querySelector('.celebration')).not.toBeNull();
		expect(stack?.querySelector('[role="status"]')?.textContent).toContain(
			'“Psalm 23” deleted.'
		);
		expect(stack?.querySelector('[role="alert"]')?.textContent).toContain(
			'Something went wrong.'
		);
	});
});
