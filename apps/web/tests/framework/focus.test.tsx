import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';

import {
	focusFirstOnMount,
	focusOnMount,
	scrollIntoViewOnMount,
	selectOnMount,
	useFocusable,
} from '../../src/framework/focus.js';

describe('the ref callbacks', () => {
	it('focusOnMount focuses its element as it is attached', () => {
		render(<button ref={focusOnMount}>Here</button>);

		expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Here' }));
	});

	it('focusFirstOnMount focuses the first enabled button or link inside', () => {
		render(
			<div ref={focusFirstOnMount}>
				<button disabled>Off</button>
				<button>On</button>
			</div>
		);

		expect(document.activeElement).toBe(screen.getByRole('button', { name: 'On' }));
	});

	it('focusFirstOnMount focuses the container where there is nothing to focus inside', () => {
		render(
			<div ref={focusFirstOnMount} tabIndex={-1} data-testid="container">
				Nothing to press.
			</div>
		);

		expect(document.activeElement).toBe(screen.getByTestId('container'));
	});

	it('selectOnMount selects the field’s text', () => {
		render(<input ref={selectOnMount} aria-label="Name" defaultValue="Psalm 23" />);
		const field = screen.getByRole<HTMLInputElement>('textbox', { name: 'Name' });

		expect([field.selectionStart, field.selectionEnd]).toEqual([0, 'Psalm 23'.length]);
	});

	it('scrollIntoViewOnMount brings its element into view, as near as it can', () => {
		const scroll = vi.spyOn(HTMLElement.prototype, 'scrollIntoView');
		render(<p ref={scrollIntoViewOnMount}>Row</p>);

		expect(scroll).toHaveBeenCalledExactlyOnceWith({ block: 'nearest' });
		scroll.mockRestore();
	});
});

describe('useFocusable', () => {
	const Field = ({ onMount }: { onMount?: 'focus' | 'select' }) => {
		const field = useFocusable<HTMLInputElement>({ onMount });
		const [, setDraws] = useState(0);
		return (
			<>
				<input ref={field.ref} aria-label="Name" defaultValue="Psalm 23" />
				<button
					type="button"
					onClick={() => {
						setDraws((draws) => draws + 1);
					}}
				>
					Draw again
				</button>
				<button type="button" onClick={field.focus}>
					Back to the field
				</button>
			</>
		);
	};

	it('focuses on attach when asked, and is not attached again by a later draw', async () => {
		const user = userEvent.setup();
		render(<Field onMount="focus" />);
		const field = screen.getByRole('textbox', { name: 'Name' });
		expect(document.activeElement).toBe(field);

		await user.click(screen.getByRole('button', { name: 'Draw again' }));

		expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Draw again' }));
	});

	it('is one ref for the life of the component', () => {
		const seen: unknown[] = [];
		const Probe = ({ value }: { value: number }) => {
			seen.push(useFocusable().ref);
			return <p>{value}</p>;
		};
		const { rerender } = render(<Probe value={1} />);
		rerender(<Probe value={2} />);

		expect(seen).toHaveLength(2);
		expect(seen[0]).toBe(seen[1]);
	});

	it('selects on attach when asked', () => {
		render(<Field onMount="select" />);
		const field = screen.getByRole<HTMLInputElement>('textbox', { name: 'Name' });

		expect([field.selectionStart, field.selectionEnd]).toEqual([0, 'Psalm 23'.length]);
	});

	it('leaves the focus alone on attach unless asked, and focuses from a handler', async () => {
		const user = userEvent.setup();
		render(<Field />);
		const field = screen.getByRole('textbox', { name: 'Name' });
		expect(document.activeElement).not.toBe(field);

		await user.click(screen.getByRole('button', { name: 'Back to the field' }));

		expect(document.activeElement).toBe(field);
	});
});
