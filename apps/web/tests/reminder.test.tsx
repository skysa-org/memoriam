import { createMemoryHistory, RouterProvider } from '@tanstack/react-router';
import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { createAppRouter } from '../src/router.js';

/**
 * The daily reminder on Settings: a time, and a calendar file built here.
 * Nothing is uploaded.
 */

const open = () => {
	const router = createAppRouter(createMemoryHistory({ initialEntries: ['/settings'] }));
	render(<RouterProvider router={router} />);
};

const captureDownload = () => {
	const blobs: Blob[] = [];
	vi.spyOn(URL, 'createObjectURL').mockImplementation((blob) => {
		blobs.push(blob as Blob);
		return 'blob:reminder';
	});
	vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined);
	const clicked = vi
		.spyOn(HTMLAnchorElement.prototype, 'click')
		.mockImplementation(() => undefined);
	return { blobs, clicked };
};

afterEach(() => {
	vi.restoreAllMocks();
});

describe('PracticeReminder', () => {
	it('downloads a daily event for the chosen time, from the keyboard', async () => {
		const { blobs, clicked } = captureDownload();
		const user = userEvent.setup();
		open();
		const time = await screen.findByLabelText('Remind me daily at');
		fireEvent.change(time, { target: { value: '07:15' } });
		time.focus();
		await user.keyboard('{Enter}');

		const status = await screen.findByText(
			'Saved as memoriam-practice.ics. Add it to your calendar, and it reminds you at this time each day.'
		);
		expect(status.closest('[role="status"]')).toBeTruthy();
		expect(clicked).toHaveBeenCalledOnce();
		expect(blobs[0]?.type).toBe('text/calendar;charset=utf-8');
		const text = await (blobs[0] ?? new Blob()).text();
		expect(text).toMatch(/DTSTART:\d{8}T071500\r\n/u);
		expect(text).not.toMatch(/DTSTART:[^\r\n]*Z/u);
		expect(text).toContain('RRULE:FREQ=DAILY\r\n');
		expect(text).toContain('SUMMARY:Practise Memoriam\r\n');
		expect(text).toContain(`URL:${window.location.origin}/#/`);
		expect(text).toContain('UID:memoriam-practice-0715@memoriam');
		expect(text).not.toContain('TZID');
	});

	it('says to choose a time, and downloads nothing, when the field is empty', async () => {
		const { blobs, clicked } = captureDownload();
		const user = userEvent.setup();
		open();
		const time = await screen.findByLabelText('Remind me daily at');
		fireEvent.change(time, { target: { value: '' } });
		await user.click(screen.getByRole('button', { name: 'Download the calendar file' }));
		const status = await screen.findByText('Choose a time of day first.');
		expect(status.closest('[role="status"]')).toBeTruthy();
		expect(blobs).toEqual([]);
		expect(clicked).not.toHaveBeenCalled();
		expect(time.getAttribute('aria-invalid')).toBe('true');
	});
});
