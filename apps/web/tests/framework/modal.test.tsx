import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useRef } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { focusOnMount } from '../../src/framework/focus.js';
import { type ModalOptions, useModal } from '../../src/framework/modal.js';

afterEach(() => {
	vi.restoreAllMocks();
});

const Dialog = (options: ModalOptions & { withField?: boolean; withDisabled?: boolean }) => {
	const { dialogRef, backdropProps } = useModal(options);
	return (
		<div data-testid="backdrop" role="presentation" {...backdropProps}>
			<div ref={dialogRef} role="dialog" aria-label="Asking">
				It goes for good.
				{options.withField === true && <input ref={focusOnMount} aria-label="Name" />}
				<button type="button">Answer</button>
				{options.withDisabled === true && (
					<button type="button" disabled>
						Not now
					</button>
				)}
				<button type="button">Cancel</button>
			</div>
		</div>
	);
};

const button = (name: string): HTMLButtonElement => {
	const made = document.createElement('button');
	made.textContent = name;
	document.body.append(made);
	return made;
};

describe('the focus given back as a dialog goes', () => {
	it('is not handed to what had it once that has left the page', () => {
		const opener = button('Open');
		opener.focus();
		const { unmount } = render(<Dialog />);

		opener.remove();
		const focus = vi.spyOn(opener, 'focus');
		unmount();

		expect(focus).not.toHaveBeenCalled();
	});

	it('goes back to what had it as the dialog was first drawn, past the dialog’s own field', () => {
		const opener = button('Open');
		opener.focus();
		const { unmount } = render(<Dialog withField />);
		expect(document.activeElement).toBe(screen.getByRole('textbox', { name: 'Name' }));

		unmount();

		expect(document.activeElement).toBe(opener);
		opener.remove();
	});

	it('goes to the element it is given, read as the dialog is first drawn', () => {
		const opener = button('Open');
		const named = button('Named');
		opener.focus();
		const Holder = () => {
			const to = useRef<HTMLElement>(named);
			return <Dialog returnFocus={to} />;
		};
		const { unmount } = render(<Holder />);

		unmount();

		expect(document.activeElement).toBe(named);
		opener.remove();
		named.remove();
	});

	it('only if lost: is not given back where something else took it', () => {
		const opener = button('Open');
		const elsewhere = button('Elsewhere');
		opener.focus();
		const { unmount } = render(<Dialog onlyIfLost />);
		elsewhere.focus();

		unmount();

		expect(document.activeElement).toBe(elsewhere);
		opener.remove();
		elsewhere.remove();
	});

	it('only if lost: is given back where the focus fell to the page', () => {
		const opener = button('Open');
		opener.focus();
		const { unmount } = render(<Dialog onlyIfLost withField />);

		unmount();

		expect(document.activeElement).toBe(opener);
		opener.remove();
	});
});

describe('a press outside', () => {
	it('is one begun and let go on the page around it', async () => {
		const onPressOutside = vi.fn();
		render(<Dialog onPressOutside={onPressOutside} />);

		await userEvent.click(screen.getByTestId('backdrop'));

		expect(onPressOutside).toHaveBeenCalledOnce();
	});

	it('is not one begun outside and let go in the dialog, nor the other way', async () => {
		const onPressOutside = vi.fn();
		const user = userEvent.setup();
		render(<Dialog onPressOutside={onPressOutside} />);
		const backdrop = screen.getByTestId('backdrop');
		const dialog = screen.getByRole('dialog');

		await user.pointer([
			{ keys: '[MouseLeft>]', target: backdrop },
			{ target: dialog },
			{ keys: '[/MouseLeft]' },
		]);
		await user.pointer([
			{ keys: '[MouseLeft>]', target: dialog },
			{ target: backdrop },
			{ keys: '[/MouseLeft]' },
		]);

		expect(onPressOutside).not.toHaveBeenCalled();
	});

	it('is one still when the page draws again while it is held', () => {
		const first = vi.fn();
		const onPressOutside = vi.fn();
		const { rerender } = render(<Dialog onPressOutside={first} />);
		const backdrop = screen.getByTestId('backdrop');

		fireEvent.pointerDown(backdrop);
		rerender(<Dialog onPressOutside={onPressOutside} />);
		fireEvent.pointerUp(backdrop);
		fireEvent.click(backdrop);

		expect(onPressOutside).toHaveBeenCalledOnce();
		expect(first).not.toHaveBeenCalled();
	});
});

describe('the keys in a dialog', () => {
	it('Escape cancels, its default prevented', () => {
		const onCancel = vi.fn();
		render(<Dialog onCancel={onCancel} />);

		const kept = fireEvent.keyDown(screen.getByRole('button', { name: 'Answer' }), {
			key: 'Escape',
		});

		expect(onCancel).toHaveBeenCalledOnce();
		expect(kept).toBe(false);
	});

	it('Escape calls the cancel of the latest draw', () => {
		const first = vi.fn();
		const onCancel = vi.fn();
		const { rerender } = render(<Dialog onCancel={first} />);
		rerender(<Dialog onCancel={onCancel} />);

		fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });

		expect(first).not.toHaveBeenCalled();
		expect(onCancel).toHaveBeenCalledOnce();
	});

	it('Escape is left alone without a cancel', () => {
		render(<Dialog />);

		const kept = fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });

		expect(kept).toBe(true);
	});

	it('Tab and Shift+Tab go round the stops and no further', async () => {
		const user = userEvent.setup();
		render(<Dialog stops="button" />);
		const answer = screen.getByRole('button', { name: 'Answer' });
		const cancel = screen.getByRole('button', { name: 'Cancel' });
		cancel.focus();

		await user.tab();
		expect(document.activeElement).toBe(answer);
		await user.tab();
		expect(document.activeElement).toBe(cancel);
		await user.tab({ shift: true });
		expect(document.activeElement).toBe(answer);
		await user.tab({ shift: true });
		expect(document.activeElement).toBe(cancel);
	});

	it('Tab skips what the selector leaves out, the field included where named', async () => {
		const user = userEvent.setup();
		render(<Dialog stops="input, button:not(:disabled)" withField withDisabled />);
		const field = screen.getByRole('textbox', { name: 'Name' });
		const answer = screen.getByRole('button', { name: 'Answer' });
		const cancel = screen.getByRole('button', { name: 'Cancel' });
		expect(document.activeElement).toBe(field);

		await user.tab();
		expect(document.activeElement).toBe(answer);
		await user.tab();
		expect(document.activeElement).toBe(cancel);
		await user.tab();
		expect(document.activeElement).toBe(field);
		await user.tab({ shift: true });
		expect(document.activeElement).toBe(cancel);
	});

	it('Tab is left alone without stops', () => {
		render(<Dialog />);

		const kept = fireEvent.keyDown(screen.getByRole('button', { name: 'Answer' }), {
			key: 'Tab',
		});

		expect(kept).toBe(true);
	});
});

describe('the visual viewport', () => {
	it('fits the backdrop to visualViewport and updates on resize and scroll', () => {
		const target = new EventTarget();
		const viewport = Object.assign(target, { offsetTop: 12, height: 540 });
		const previous = window.visualViewport;
		Object.defineProperty(window, 'visualViewport', { configurable: true, value: viewport });
		try {
			const { unmount } = render(<Dialog />);
			const backdrop = screen.getByTestId('backdrop');

			expect(backdrop.style.getPropertyValue('--viewport-top')).toBe('12px');
			expect(backdrop.style.getPropertyValue('--viewport-height')).toBe('540px');

			viewport.offsetTop = 24;
			viewport.height = 380;
			target.dispatchEvent(new Event('resize'));
			expect(backdrop.style.getPropertyValue('--viewport-top')).toBe('24px');
			expect(backdrop.style.getPropertyValue('--viewport-height')).toBe('380px');

			viewport.offsetTop = 40;
			target.dispatchEvent(new Event('scroll'));
			expect(backdrop.style.getPropertyValue('--viewport-top')).toBe('40px');

			unmount();
			viewport.offsetTop = 99;
			target.dispatchEvent(new Event('scroll'));
			expect(backdrop.style.getPropertyValue('--viewport-top')).toBe('40px');
		} finally {
			Object.defineProperty(window, 'visualViewport', {
				configurable: true,
				value: previous,
			});
		}
	});
});
