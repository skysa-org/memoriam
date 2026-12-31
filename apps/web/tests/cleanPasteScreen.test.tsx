import { cleanPaste } from '@memoriam/core';
import { createMemoryHistory, RouterProvider } from '@tanstack/react-router';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { createAppRouter } from '../src/router.js';

/**
 * Cleaning a paste or the words already in the field. The field keeps what the
 * user gave it until they accept the preview (docs/ARCHITECTURE.md §2, "A paste").
 */

const open = () => {
	const router = createAppRouter(createMemoryHistory({ initialEntries: ['/new'] }));
	render(<RouterProvider router={router} />);
	return router;
};

const textbox = () => screen.getByRole<HTMLTextAreaElement>('textbox', { name: 'Text' });

const VERSES =
	'1 The LORD is my shepherd; I shall not want.\n2 He leadeth me beside the still waters.[a]';

describe('cleaning a passage', () => {
	it('holds a paste until the cleaned text is accepted', async () => {
		const user = userEvent.setup();
		open();
		const field = await screen.findByRole('textbox', { name: 'Text' });
		await user.click(field);
		await user.paste(VERSES);

		const dialog = await screen.findByRole('dialog', { name: 'Clean this text?' });
		expect(dialog.getAttribute('aria-describedby')).toBeTruthy();
		expect(dialog.textContent).toContain('Nothing is changed until you choose.');
		expect(textbox().value).toBe('');
		expect(screen.getByRole<HTMLTextAreaElement>('textbox', { name: 'As it is' }).value).toBe(
			VERSES
		);
		expect(screen.getByRole<HTMLTextAreaElement>('textbox', { name: 'Cleaned' }).value).toBe(
			cleanPaste(VERSES)
		);
		// The cleaned version is what a screen reader lands on.
		expect(document.activeElement).toBe(screen.getByRole('textbox', { name: 'Cleaned' }));

		const keep = screen.getByRole('button', { name: 'Keep the original' });
		const useCleaned = screen.getByRole('button', { name: 'Use the cleaned text' });
		expect([...document.querySelectorAll('.modal-actions button')]).toEqual([keep, useCleaned]);

		await user.tab();
		expect(document.activeElement).toBe(keep);
		await user.tab();
		expect(document.activeElement).toBe(useCleaned);
		await user.keyboard('{Enter}');

		expect(screen.queryByRole('dialog')).toBeNull();
		expect(textbox().value).toBe(cleanPaste(VERSES));
		expect(
			screen.queryByRole('button', { name: 'Clean verse numbers and markers' })
		).toBeNull();
	});

	it('keeps the original paste, from Escape, backdrop press, close button, and Keep button', async () => {
		const user = userEvent.setup();
		open();
		const field = await screen.findByRole('textbox', { name: 'Text' });
		await user.click(field);
		await user.paste('1 In the beginning.');
		await screen.findByRole('dialog', { name: 'Clean this text?' });
		expect(textbox().value).toBe('');

		await user.keyboard('{Escape}');

		expect(screen.queryByRole('dialog')).toBeNull();
		expect(textbox().value).toBe('1 In the beginning.');

		await user.paste('2 He said so.');
		await screen.findByRole('dialog', { name: 'Clean this text?' });
		await user.click(document.querySelector('.modal-backdrop') as HTMLElement);
		expect(screen.queryByRole('dialog')).toBeNull();
		expect(textbox().value).toBe('1 In the beginning.2 He said so.');

		await user.paste('3 And it was.');
		await user.click(await screen.findByRole('button', { name: 'Close' }));
		expect(screen.queryByRole('dialog')).toBeNull();
		expect(textbox().value).toBe('1 In the beginning.2 He said so.3 And it was.');

		await user.paste('4 Amen.');
		await user.click(await screen.findByRole('button', { name: 'Keep the original' }));
		expect(textbox().value).toBe('1 In the beginning.2 He said so.3 And it was.4 Amen.');
	});

	it('lets a paste that needs nothing straight through', async () => {
		const user = userEvent.setup();
		open();
		const field = await screen.findByRole('textbox', { name: 'Text' });
		await user.click(field);
		await user.paste('In 1863, Lincoln spoke of 1776.');

		expect(screen.queryByRole('dialog')).toBeNull();
		expect(textbox().value).toBe('In 1863, Lincoln spoke of 1776.');
		expect(
			screen.queryByRole('button', { name: 'Clean verse numbers and markers' })
		).toBeNull();
	});

	it('offers to clean words that were typed, and leaves them until the offer is accepted', async () => {
		const user = userEvent.setup();
		open();
		const field = await screen.findByRole('textbox', { name: 'Text' });
		await user.click(field);
		await user.type(field, '1 The Lord.');

		expect(textbox().value).toBe('1 The Lord.');
		await user.click(screen.getByRole('button', { name: 'Clean verse numbers and markers' }));
		const cleaned = screen.getByRole<HTMLTextAreaElement>('textbox', { name: 'Cleaned' });
		expect(cleaned.value).toBe('The Lord.');
		expect(textbox().value).toBe('1 The Lord.');

		await user.click(screen.getByRole('button', { name: 'Keep the original' }));
		expect(textbox().value).toBe('1 The Lord.');

		await user.click(screen.getByRole('button', { name: 'Clean verse numbers and markers' }));
		await user.click(screen.getByRole('button', { name: 'Use the cleaned text' }));
		expect(textbox().value).toBe('The Lord.');
		expect(document.activeElement).toBe(field);
	});

	it('inserts a second cleaned paste at the cursor after a paste with Windows line endings', async () => {
		const user = userEvent.setup();
		open();
		const field = await screen.findByRole<HTMLTextAreaElement>('textbox', { name: 'Text' });
		await user.click(field);
		await user.paste('1 The Lord.\r\n2 He leads.\r3 He restores.');
		await user.click(await screen.findByRole('button', { name: 'Use the cleaned text' }));
		expect(field.value).toBe('The Lord.\nHe leads.\nHe restores.');

		const cursor = field.value.indexOf('He leads.');
		field.setSelectionRange(cursor, cursor);
		await user.paste('4 Still waters.\n');
		await user.click(await screen.findByRole('button', { name: 'Use the cleaned text' }));
		expect(field.value).toBe('The Lord.\nStill waters.\nHe leads.\nHe restores.');
	});

	it('replaces only the selection a paste was aimed at', async () => {
		const user = userEvent.setup();
		open();
		const field = await screen.findByRole('textbox', { name: 'Text' });
		await user.click(field);
		await user.type(field, 'AAAA');
		textbox().setSelectionRange(1, 3);
		await user.paste('1 Hi.');
		await user.click(await screen.findByRole('button', { name: 'Use the cleaned text' }));
		expect(textbox().value).toBe('AHi.A');
	});

	it('keeps a year that was pasted beside a verse number, and shows it in the preview', async () => {
		const user = userEvent.setup();
		open();
		const field = await screen.findByRole('textbox', { name: 'Text' });
		await user.click(field);
		const pasted = 'In 1863, he spoke. 2 He said that 1776 was the year.';
		await user.paste(pasted);

		const cleaned = await screen.findByRole<HTMLTextAreaElement>('textbox', {
			name: 'Cleaned',
		});
		expect(cleaned.value).toContain('1863');
		expect(cleaned.value).toContain('1776');
		expect(cleaned.value).not.toContain(' 2 ');
		expect(textbox().value).toBe('');
	});
});
