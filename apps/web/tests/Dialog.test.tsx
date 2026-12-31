import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { CommandsProvider } from '../src/commands/context.js';
import { ConfirmDialog } from '../src/components/ui/ConfirmDialog.js';
import { Dialog, DialogActions, revealField } from '../src/components/ui/Dialog.js';
import { NameDialog } from '../src/components/ui/NameDialog.js';

/**
 * Every dialog's frame (`Dialog`, `DialogActions`), `ConfirmDialog` and
 * `NameDialog`: corner ×, press-outside dismissal, [Cancel] [Confirm] order,
 * visualViewport sizing, scrollable body, and visible label on `NameDialog`.
 */

const wrap = (ui: React.ReactElement) => render(<CommandsProvider>{ui}</CommandsProvider>);

afterEach(() => {
	cleanup();
	vi.unstubAllGlobals();
	vi.restoreAllMocks();
});

/** The buttons in the dialog's row, by what each says. */
const row = (): string[] =>
	[...document.querySelectorAll('.dialog-actions button')].map((button) => button.textContent);

/** The × in the corner, where there is one. */
const corner = () => document.querySelector<HTMLButtonElement>('.modal-head button');

const Asking = ({ onClose, busy }: { onClose?: () => void; busy?: boolean }) => (
	<Dialog title="Delete it?" text="It goes for good." onClose={onClose} busy={busy}>
		<DialogActions
			primary={
				<button type="button" className="button danger">
					Delete
				</button>
			}
		>
			<button type="button" className="button">
				Keep a copy
			</button>
		</DialogActions>
	</Dialog>
);

describe('Dialog', () => {
	it('has a × in its corner and Cancel first in the row while something is asked', async () => {
		const onClose = vi.fn();
		const user = userEvent.setup();
		wrap(<Asking onClose={onClose} />);

		expect(corner()?.getAttribute('aria-label')).toBe('Close');
		expect(row()).toEqual(['Cancel', 'Keep a copy', 'Delete']);

		await user.click(screen.getByRole('button', { name: 'Close' }));
		await user.click(screen.getByRole('button', { name: 'Cancel' }));
		expect(onClose).toHaveBeenCalledTimes(2);
	});

	it('uses the × alone when cancel is false, and omits an empty row', () => {
		wrap(
			<Dialog title="What it keeps" onClose={vi.fn()} cancel={false}>
				<p>Nothing but passages.</p>
				<DialogActions />
			</Dialog>
		);

		expect(corner()).not.toBeNull();
		expect(document.querySelector('.dialog-actions')).toBeNull();
		expect(document.querySelector('.dialog-foot')).toBeNull();
		expect(document.activeElement).toBe(corner());
	});

	it('omits × and Cancel when there is no onClose', () => {
		wrap(<Asking />);

		expect(corner()).toBeNull();
		expect(row()).toEqual(['Keep a copy', 'Delete']);
	});

	it('dismisses on a press on the backdrop, and not on one inside or dragged across', async () => {
		const onClose = vi.fn();
		const user = userEvent.setup();
		wrap(<Asking onClose={onClose} />);
		const backdrop = document.querySelector<HTMLElement>('.modal-backdrop');
		if (backdrop === null) throw new Error('no backdrop');

		await user.click(screen.getByText('It goes for good.'));
		expect(onClose).not.toHaveBeenCalled();

		fireEvent.pointerDown(screen.getByText('It goes for good.'));
		fireEvent.click(backdrop);
		expect(onClose).not.toHaveBeenCalled();

		await user.click(backdrop);
		expect(onClose).toHaveBeenCalledTimes(1);
	});

	it('waits while busy: disables × and ignores backdrop click and Escape', async () => {
		const onClose = vi.fn();
		const user = userEvent.setup();
		wrap(<Asking onClose={onClose} busy />);
		const backdrop = document.querySelector<HTMLElement>('.modal-backdrop');
		if (backdrop === null) throw new Error('no backdrop');

		expect(corner()?.disabled).toBe(true);
		await user.click(backdrop);
		await user.keyboard('{Escape}');
		expect(onClose).not.toHaveBeenCalled();
	});

	it('moves focus from × to the answer once a step draws it', async () => {
		const Finding = () => {
			const [known, setKnown] = useState(false);
			return (
				<Dialog title="Backup" onClose={vi.fn()} cancel={known}>
					{known ? (
						<DialogActions
							primary={
								<button type="button" className="button primary">
									Continue
								</button>
							}
						/>
					) : (
						<button
							type="button"
							className="find"
							tabIndex={-1}
							onClick={() => {
								setKnown(true);
							}}
						>
							Checking…
						</button>
					)}
				</Dialog>
			);
		};

		wrap(<Finding />);
		expect(document.activeElement).toBe(corner());

		act(() => {
			document.querySelector<HTMLButtonElement>('.find')?.click();
		});
		await vi.waitFor(() => {
			expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Continue' }));
		});
	});
});

describe('Dialog viewport and scrolling', () => {
	const at = (element: Element, top: number, bottom: number) => {
		vi.spyOn(element, 'getBoundingClientRect').mockReturnValue({
			top,
			bottom,
			height: bottom - top,
			left: 0,
			right: 300,
			width: 300,
			x: 0,
			y: top,
			toJSON: () => ({}),
		});
	};

	const scrolledBy = (body: HTMLElement) => {
		const by: number[] = [];
		Object.defineProperty(body, 'scrollBy', {
			configurable: true,
			value: ({ top }: { top: number }) => by.push(top),
		});
		return by;
	};

	const Form = () => (
		<Dialog title="A form" onClose={vi.fn()} onSubmit={vi.fn()}>
			<input aria-label="Name" />
			<input aria-label="Place" />
			<DialogActions
				primary={
					<button type="submit" className="button primary">
						Save
					</button>
				}
			/>
		</Dialog>
	);

	const parts = () => {
		const body = document.querySelector<HTMLElement>('.modal-body');
		const foot = document.querySelector<HTMLElement>('.dialog-foot');
		if (body === null || foot === null) throw new Error('no middle');
		Object.defineProperty(foot, 'offsetHeight', { configurable: true, value: 60 });
		return { body, foot };
	};

	it('reveals the focused field over the foot row when the window shrinks', () => {
		const frames: FrameRequestCallback[] = [];
		vi.stubGlobal('requestAnimationFrame', (frame: FrameRequestCallback) => frames.push(frame));
		wrap(<Form />);
		const { body } = parts();
		const place = screen.getByLabelText('Place');
		place.focus();
		const by = scrolledBy(body);

		at(body, 100, 300);
		at(place, 260, 290);
		fireEvent(window, new Event('resize'));
		expect(by).toEqual([]);
		frames.forEach((frame) => {
			frame(0);
		});

		expect(by).toEqual([62]);
	});

	it('reveals a field above the top and leaves one already in sight untouched', () => {
		wrap(<Form />);
		const { body } = parts();
		const name = screen.getByLabelText('Name');
		const by = scrolledBy(body);
		at(body, 100, 300);

		at(name, 150, 180);
		revealField(body, name);
		expect(by).toEqual([]);

		at(name, 60, 90);
		revealField(body, name);
		expect(by).toEqual([-52]);
	});

	it('tracks visualViewport offset and height on the backdrop', () => {
		const listeners = new Map<string, Set<EventListener>>();
		const viewport = {
			offsetTop: 20,
			height: 420,
			addEventListener: (type: string, fn: EventListener) => {
				const set = listeners.get(type) ?? new Set();
				set.add(fn);
				listeners.set(type, set);
			},
			removeEventListener: (type: string, fn: EventListener) => {
				listeners.get(type)?.delete(fn);
			},
		};
		vi.stubGlobal('visualViewport', viewport);

		wrap(<Form />);
		const backdrop = document.querySelector<HTMLElement>('.modal-backdrop');
		expect(backdrop?.style.getPropertyValue('--viewport-top')).toBe('20px');
		expect(backdrop?.style.getPropertyValue('--viewport-height')).toBe('420px');

		viewport.offsetTop = 0;
		viewport.height = 300;
		listeners.get('resize')?.forEach((fn) => {
			fn(new Event('resize'));
		});
		expect(backdrop?.style.getPropertyValue('--viewport-top')).toBe('0px');
		expect(backdrop?.style.getPropertyValue('--viewport-height')).toBe('300px');
	});

	it('sets data-more and data-scrolled as the body scrolls', () => {
		wrap(<Form />);
		const { body } = parts();
		const dialog = document.querySelector('.modal');
		Object.defineProperty(body, 'clientHeight', { configurable: true, value: 200 });
		Object.defineProperty(body, 'scrollHeight', { configurable: true, value: 500 });

		fireEvent.scroll(body);
		expect(dialog?.hasAttribute('data-more')).toBe(true);
		expect(dialog?.hasAttribute('data-scrolled')).toBe(false);

		Object.defineProperty(body, 'scrollTop', { configurable: true, value: 300 });
		fireEvent.scroll(body);
		expect(dialog?.hasAttribute('data-more')).toBe(false);
		expect(dialog?.hasAttribute('data-scrolled')).toBe(true);
	});
});

describe('ConfirmDialog', () => {
	it('places Cancel first and Confirm last, focuses Confirm, and dismisses via ×, Escape or backdrop', async () => {
		const onConfirm = vi.fn();
		const onCancel = vi.fn();
		const user = userEvent.setup();
		wrap(
			<ConfirmDialog
				title="Delete collection?"
				confirmLabel="Delete"
				tone="danger"
				onConfirm={onConfirm}
				onCancel={onCancel}
			>
				This cannot be undone.
			</ConfirmDialog>
		);

		expect(screen.getByRole('alertdialog', { name: 'Delete collection?' })).toBeTruthy();
		expect(row()).toEqual(['Cancel', 'Delete']);
		const confirm = screen.getByRole('button', { name: 'Delete' });
		expect(confirm.classList.contains('danger')).toBe(true);
		expect(document.activeElement).toBe(confirm);

		await user.click(confirm);
		expect(onConfirm).toHaveBeenCalledOnce();

		await user.click(screen.getByRole('button', { name: 'Close' }));
		await user.keyboard('{Escape}');
		const backdrop = document.querySelector<HTMLElement>('.modal-backdrop');
		if (backdrop !== null) await user.click(backdrop);
		expect(onCancel).toHaveBeenCalledTimes(3);
	});
});

describe('NameDialog', () => {
	it('renders a visible label for its input, selects the initial name, and trims on submit', async () => {
		const onConfirm = vi.fn();
		const onCancel = vi.fn();
		const user = userEvent.setup();
		wrap(
			<NameDialog
				title="Rename collection"
				text="Passages in this collection stay in it."
				label="Name"
				confirmLabel="Rename"
				initial="Psalms"
				onConfirm={onConfirm}
				onCancel={onCancel}
			/>
		);

		const input = screen.getByLabelText<HTMLInputElement>('Name');
		const visibleLabel = document.querySelector<HTMLLabelElement>('label');
		expect(visibleLabel?.textContent).toBe('Name');
		expect(visibleLabel?.htmlFor).toBe(input.id);
		expect(document.activeElement).toBe(input);
		expect(row()).toEqual(['Cancel', 'Rename']);

		await user.clear(input);
		expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Rename' }).disabled).toBe(
			true
		);

		await user.type(input, '  Proverbs  ');
		await user.keyboard('{Enter}');
		expect(onConfirm).toHaveBeenCalledWith('Proverbs');
	});

	it('shows a problem under the field and clears it when the name changes', async () => {
		const user = userEvent.setup();
		wrap(
			<NameDialog
				title="New collection"
				text="Group related passages."
				label="Name"
				confirmLabel="Create"
				initial="Psalms"
				problem="Already exists."
				onConfirm={vi.fn()}
				onCancel={vi.fn()}
			/>
		);

		expect(screen.getByRole('alert').textContent).toBe('Already exists.');
		const input = screen.getByLabelText('Name');
		expect(input.getAttribute('aria-invalid')).toBe('true');

		await user.type(input, ' 2');
		expect(screen.queryByRole('alert')).toBeNull();
		expect(input.getAttribute('aria-invalid')).toBeNull();
	});
});
