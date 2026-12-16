import { fireEvent, render } from '@testing-library/react';
import { StrictMode } from 'react';
import { describe, expect, it, vi } from 'vitest';

import {
	type Registrar,
	useRegistered,
	useRegisteredInLayout,
	useWindowEvent,
} from '../../src/framework/registered.js';

const registry = () => {
	const held: string[] = [];
	const registrar: Registrar<string> = {
		register: (entry) => {
			held.push(entry);
			return () => {
				held.splice(held.indexOf(entry), 1);
			};
		},
	};
	return { held, registrar, register: vi.spyOn(registrar, 'register') };
};

describe.each([
	['useRegistered', useRegistered],
	['useRegisteredInLayout', useRegisteredInLayout],
] as const)('%s', (_, useHook) => {
	const Entry = ({
		registrar,
		entry,
	}: {
		registrar: Registrar<string> | undefined;
		entry: string;
	}) => {
		useHook(registrar, entry);
		return null;
	};

	it('holds the entry once under StrictMode, and lets it go on unmount', () => {
		const { held, registrar } = registry();
		const { unmount } = render(
			<StrictMode>
				<Entry registrar={registrar} entry="one" />
			</StrictMode>
		);
		expect(held).toEqual(['one']);

		unmount();
		expect(held).toEqual([]);
	});

	it('swaps the entry when it changes, and not on a draw that keeps it', () => {
		const { held, registrar, register } = registry();
		const { rerender } = render(<Entry registrar={registrar} entry="one" />);
		rerender(<Entry registrar={registrar} entry="one" />);
		expect(register).toHaveBeenCalledOnce();

		rerender(<Entry registrar={registrar} entry="two" />);
		expect(held).toEqual(['two']);
	});

	it('moves to a new registrar, and holds nothing without one', () => {
		const first = registry();
		const second = registry();
		const { rerender } = render(<Entry registrar={first.registrar} entry="one" />);
		rerender(<Entry registrar={second.registrar} entry="one" />);
		expect(first.held).toEqual([]);
		expect(second.held).toEqual(['one']);

		rerender(<Entry registrar={undefined} entry="one" />);
		expect(second.held).toEqual([]);
	});
});

it('registers in the layout phase, before a passive effect of the same component', () => {
	const order: string[] = [];
	const passive: Registrar<string> = {
		register: (entry) => (order.push(entry), () => undefined),
	};
	const Both = () => {
		useRegistered(passive, 'passive');
		useRegisteredInLayout(passive, 'layout');
		return null;
	};
	render(<Both />);

	expect(order).toEqual(['layout', 'passive']);
});

describe('useWindowEvent', () => {
	const Listening = ({ onKey }: { onKey: (event: KeyboardEvent) => void }) => {
		useWindowEvent('keydown', onKey);
		return null;
	};

	it('calls the latest handler, through one listener, until unmounted', () => {
		const add = vi.spyOn(window, 'addEventListener');
		const first = vi.fn();
		const latest = vi.fn();
		const { rerender, unmount } = render(<Listening onKey={first} />);
		rerender(<Listening onKey={latest} />);

		fireEvent.keyDown(window, { key: 'k' });
		expect(first).not.toHaveBeenCalled();
		expect(latest).toHaveBeenCalledOnce();
		expect(latest.mock.calls[0]?.[0]).toMatchObject({ key: 'k' });
		expect(add.mock.calls.filter(([type]) => type === 'keydown')).toHaveLength(1);

		unmount();
		fireEvent.keyDown(window, { key: 'k' });
		expect(latest).toHaveBeenCalledOnce();
		add.mockRestore();
	});
});
