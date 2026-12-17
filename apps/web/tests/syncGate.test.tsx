import { type ApiClient, dropConnectCode, holdConnectCode } from '@skysa/client';
import type { ConnectGate } from '@skysa/protocol';
import { cell } from '@skysa/storage';
import { act, cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { CodeBeside, SyncGate } from '../src/components/SyncGate.js';
import { ClockProvider } from '../src/framework/time.js';
import { type FakeClock, fakeClock } from './support/fakeClock.js';

const START = 1_700_000_000_000;

const LONGEST_DELAY_MS = 2 ** 31 - 1;

const LINE = /^Invite code accepted on this device until /;

type Client = Pick<ApiClient, 'checkConnectCode'>;

const accepting = (): Client => ({
	checkConnectCode: vi.fn<ApiClient['checkConnectCode']>(() =>
		Promise.resolve({ ok: true, value: { accepted: true, expiresIn: 600 } })
	),
});

const gate = (connectCode: ConnectGate['connectCode']): ConnectGate => ({
	message: 'Sync is for members of the reading group.',
	action: { label: 'Join the group', url: 'https://operator.example/join' },
	connectCode,
});

const gateUnder = (
	clock: FakeClock,
	connectCode: ConnectGate['connectCode'] = { label: 'Invite code' }
) => (
	<ClockProvider clock={clock}>
		<SyncGate gate={gate(connectCode)} client={accepting()}>
			<button type="button" disabled>
				Connect Drive
			</button>
			<button type="button">Connect Dropbox</button>
		</SyncGate>
	</ClockProvider>
);

const showGate = (clock: FakeClock, connectCode?: ConnectGate['connectCode']) =>
	render(gateUnder(clock, connectCode));

const advance = (clock: FakeClock, ms: number) => {
	act(() => {
		clock.advance(ms);
	});
};

afterEach(() => {
	cleanup();
	dropConnectCode();
	vi.restoreAllMocks();
});

describe('the code the gate holds', () => {
	it('leaves the screen at the moment its hold ends, not a moment later', () => {
		const errors = vi.spyOn(console, 'error');
		const clock = fakeClock(START);
		holdConnectCode('INVITE-7', 600, START);
		showGate(clock);

		expect(screen.getByText(LINE)).toBeTruthy();
		advance(clock, 600_000 - 1);
		expect(screen.getByText(LINE)).toBeTruthy();
		advance(clock, 1);
		expect(screen.queryByText(LINE)).toBeNull();
		expect(screen.getByRole('textbox', { name: 'Invite code' })).toBeTruthy();
		expect(errors).not.toHaveBeenCalled();
	});

	it('shows the field and no line for a hold that ended before the gate appeared', () => {
		const errors = vi.spyOn(console, 'error');
		const clock = fakeClock(START);
		holdConnectCode('INVITE-7', 600, START - 600_000);
		showGate(clock);

		expect(screen.queryByText(LINE)).toBeNull();
		expect(screen.getByRole('textbox', { name: 'Invite code' })).toBeTruthy();
		expect(errors).not.toHaveBeenCalled();
	});

	it('stays for a hold longer than a timer can count, to its end', () => {
		const clock = fakeClock(START);
		const seconds = 30 * 24 * 60 * 60;
		holdConnectCode('INVITE-7', seconds, START);
		showGate(clock);

		advance(clock, LONGEST_DELAY_MS);
		expect(screen.getByText(LINE)).toBeTruthy();
		advance(clock, seconds * 1000 - LONGEST_DELAY_MS - 1);
		expect(screen.getByText(LINE)).toBeTruthy();
		advance(clock, 1);
		expect(screen.queryByText(LINE)).toBeNull();
	});

	it('leaves the screen at once when another tab drops it', () => {
		const clock = fakeClock(START);
		holdConnectCode('INVITE-7', 600, START);
		showGate(clock);

		expect(screen.getByText(LINE)).toBeTruthy();
		act(() => {
			globalThis.localStorage.removeItem('skysa.connectCode');
			globalThis.dispatchEvent(new StorageEvent('storage', { key: 'skysa.connectCode' }));
		});
		expect(screen.queryByText(LINE)).toBeNull();
	});

	it('leaves the screen when it is dropped in the turn the line appears', () => {
		const clock = fakeClock(START);
		holdConnectCode('INVITE-7', 600, START);
		act(() => {
			showGate(clock);
			dropConnectCode();
		});
		expect(screen.queryByText(LINE)).toBeNull();
	});

	it('does not come back when the wall clock is set back after its hold ended', () => {
		const clock = fakeClock(START);
		const offset = cell(0);
		const stepped: FakeClock = { ...clock, wall: () => clock.wall() + offset.current };
		holdConnectCode('INVITE-7', 600, START);
		const { rerender } = showGate(stepped);

		advance(clock, 600_000);
		expect(screen.queryByText(LINE)).toBeNull();
		offset.current = -60_000;
		rerender(gateUnder(stepped));

		expect(stepped.wall()).toBeLessThan(START + 600_000);
		expect(screen.queryByText(LINE)).toBeNull();
		expect(screen.getByRole('textbox', { name: 'Invite code' })).toBeTruthy();
	});

	it('shows at once a code another tab takes', () => {
		const clock = fakeClock(START);
		showGate(clock);

		expect(screen.queryByText(LINE)).toBeNull();
		act(() => {
			holdConnectCode('INVITE-7', 600, START);
		});
		expect(screen.getByText(LINE)).toBeTruthy();
	});
});

describe('the focus through the gate’s steps', () => {
	it('goes to the field as it is opened, and to the first button it can press after a step', async () => {
		const clock = fakeClock(START);
		const user = userEvent.setup();
		showGate(clock);

		expect(document.activeElement).not.toBe(
			screen.getByRole('textbox', { name: 'Invite code' })
		);
		await user.click(screen.getByRole('button', { name: 'Already have access?' }));
		expect(document.activeElement).toBe(
			screen.getByRole('button', { name: 'Connect Dropbox' })
		);
		await user.click(screen.getByRole('button', { name: 'Have a code? Enter it' }));
		expect(document.activeElement).toBe(screen.getByRole('textbox', { name: 'Invite code' }));
	});

	it('goes to the first button after each code taken, twice in a row', async () => {
		const clock = fakeClock(START);
		holdConnectCode('INVITE-7', 600, START);
		const user = userEvent.setup();
		showGate(clock, { label: 'Invite code', required: true });

		await user.click(screen.getByRole('button', { name: 'Use another Invite code' }));
		await user.type(screen.getByRole('textbox', { name: 'Invite code' }), 'INVITE-8');
		await user.click(screen.getByRole('button', { name: 'Use code' }));
		const connect = await screen.findByRole('button', { name: 'Connect Dropbox' });
		expect(document.activeElement).toBe(connect);

		await user.click(screen.getByRole('button', { name: 'Use another Invite code' }));
		await user.type(screen.getByRole('textbox', { name: 'Invite code' }), 'INVITE-9');
		await user.click(screen.getByRole('button', { name: 'Use code' }));
		expect(document.activeElement).toBe(
			await screen.findByRole('button', { name: 'Connect Dropbox' })
		);
	});

	it('goes back to the opener on Cancel, twice in a row', async () => {
		const clock = fakeClock(START);
		holdConnectCode('INVITE-7', 600, START);
		const user = userEvent.setup();
		showGate(clock, { label: 'Invite code', required: true });

		const opener = () => screen.getByRole('button', { name: 'Use another Invite code' });
		await user.click(opener());
		expect(document.activeElement).toBe(screen.getByRole('textbox', { name: 'Invite code' }));
		await user.click(screen.getByRole('button', { name: 'Cancel' }));
		expect(document.activeElement).toBe(opener());
		await user.click(opener());
		expect(document.activeElement).toBe(screen.getByRole('textbox', { name: 'Invite code' }));
		await user.click(screen.getByRole('button', { name: 'Cancel' }));
		expect(document.activeElement).toBe(opener());
	});

	it('goes back to the opener beside Connect again on Cancel, twice in a row', async () => {
		const clock = fakeClock(START);
		const user = userEvent.setup();
		render(
			<ClockProvider clock={clock}>
				<CodeBeside asked={{ label: 'Invite code' }} client={accepting()}>
					<button type="button">Connect again</button>
				</CodeBeside>
			</ClockProvider>
		);

		const opener = () => screen.getByRole('button', { name: 'Have a code? Enter it' });
		await user.click(opener());
		expect(document.activeElement).toBe(screen.getByRole('textbox', { name: 'Invite code' }));
		await user.click(screen.getByRole('button', { name: 'Cancel' }));
		expect(document.activeElement).toBe(opener());
		await user.click(opener());
		expect(document.activeElement).toBe(screen.getByRole('textbox', { name: 'Invite code' }));
		await user.click(screen.getByRole('button', { name: 'Cancel' }));
		expect(document.activeElement).toBe(opener());
	});

	it('leaves the focus where it is as a code taken in another tab brings the buttons back', async () => {
		const clock = fakeClock(START);
		holdConnectCode('INVITE-7', 600, START);
		const user = userEvent.setup();
		showGate(clock, { label: 'Invite code', required: true });

		await user.click(screen.getByRole('button', { name: 'Use another Invite code' }));
		await user.type(screen.getByRole('textbox', { name: 'Invite code' }), 'INVITE-8');
		await user.click(screen.getByRole('button', { name: 'Use code' }));
		await screen.findByRole('button', { name: 'Connect Dropbox' });
		const link = screen.getByRole('link', { name: 'Join the group' });
		link.focus();
		act(() => {
			dropConnectCode();
		});
		expect(screen.queryByRole('button', { name: 'Connect Dropbox' })).toBeNull();
		act(() => {
			holdConnectCode('INVITE-9', 600, START);
		});
		expect(screen.getByRole('button', { name: 'Connect Dropbox' })).toBeTruthy();
		expect(document.activeElement).toBe(link);
	});
});
