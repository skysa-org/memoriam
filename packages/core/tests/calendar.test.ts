import { describe, expect, it } from 'vitest';

import type { DailyCalendar } from '../src/calendar.js';
import { dailyCalendar } from '../src/calendar.js';

/**
 * The calendar file a daily reminder downloads (RFC 5545). The checks below
 * read the text back: line endings, folding, escaping, and the event itself.
 */

const encoder = new TextEncoder();

const sample = (over: Partial<DailyCalendar> = {}): DailyCalendar => ({
	summary: 'Practise',
	description: 'Open the app.',
	url: 'https://memoriam.example/#/',
	uid: 'memoriam-practice-0800@memoriam',
	stamped: new Date(Date.UTC(2026, 11, 1, 22, 6, 3)),
	starts: '2026-12-02',
	hour: 8,
	minute: 0,
	...over,
});

interface Prop {
	readonly name: string;
	readonly value: string;
}

interface Component {
	readonly name: string;
	readonly props: readonly Prop[];
	readonly children: readonly Component[];
}

const unescapeText = (value: string): string =>
	[...value].reduce<Readonly<{ out: string; escaped: boolean }>>(
		(state, char) => {
			if (!state.escaped) {
				return char === '\\'
					? { out: state.out, escaped: true }
					: { out: state.out + char, escaped: false };
			}
			const next = char === 'n' || char === 'N' ? '\n' : char;
			return { out: state.out + next, escaped: false };
		},
		{ out: '', escaped: false }
	).out;

/** Physical lines, or why the file is not a calendar text. */
const physical = (text: string): readonly string[] | string => {
	if (!text.endsWith('\r\n')) return 'does not end with CRLF';
	const left = text.replaceAll('\r\n', '');
	if (left.includes('\n') || left.includes('\r')) return 'has a bare line break';
	const lines = text.slice(0, -2).split('\r\n');
	const long = lines.find((line) => encoder.encode(line).length > 75);
	return long === undefined ? lines : `a line is longer than 75 octets: ${long.slice(0, 40)}`;
};

const unfold = (lines: readonly string[]): readonly string[] | string => {
	const folded = lines.reduce<Readonly<{ out: readonly string[]; error?: string }>>(
		(state, line) => {
			if (state.error !== undefined) return state;
			if (line.startsWith(' ') || line.startsWith('\t')) {
				const previous = state.out.at(-1);
				return previous === undefined
					? { out: state.out, error: 'a folded line with nothing before it' }
					: { out: [...state.out.slice(0, -1), previous + line.slice(1)] };
			}
			return line === ''
				? { out: state.out, error: 'a blank line' }
				: { out: [...state.out, line] };
		},
		{ out: [] }
	);
	return folded.error ?? folded.out;
};

const PROP = /^([A-Z][A-Z0-9-]*):(.*)$/u;

const parseComponent = (
	lines: readonly string[],
	at: number
): Readonly<{ component: Component; next: number }> | string => {
	const begin = /^BEGIN:([A-Z]+)$/u.exec(lines[at] ?? '');
	if (begin === null) return `expected BEGIN at ${String(at)}`;
	const name = String(begin[1]);
	const walk = (
		index: number,
		props: readonly Prop[],
		children: readonly Component[]
	): Readonly<{ component: Component; next: number }> | string => {
		const line = lines[index];
		if (line === undefined) return `ended inside ${name}`;
		if (line === `END:${name}`)
			return { component: { name, props, children }, next: index + 1 };
		if (line.startsWith('BEGIN:')) {
			const child = parseComponent(lines, index);
			if (typeof child === 'string') return child;
			return walk(child.next, props, [...children, child.component]);
		}
		const prop = PROP.exec(line);
		if (prop === null) return `a line that is not a property: ${line.slice(0, 40)}`;
		return walk(
			index + 1,
			[...props, { name: String(prop[1]), value: String(prop[2]) }],
			children
		);
	};
	return walk(at + 1, [], []);
};

/** The calendar the text holds, or the first thing wrong with the text. */
const readCalendar = (text: string): Component => {
	const lines = physical(text);
	if (typeof lines === 'string') throw new Error(lines);
	const logical = unfold(lines);
	if (typeof logical === 'string') throw new Error(logical);
	const parsed = parseComponent(logical, 0);
	if (typeof parsed === 'string') throw new Error(parsed);
	if (parsed.next !== logical.length) throw new Error('trailing lines');
	if (parsed.component.name !== 'VCALENDAR') throw new Error('not a VCALENDAR');
	return parsed.component;
};

const only = (component: Component, name: string): string => {
	const found = component.props.filter((prop) => prop.name === name);
	expect(found, name).toHaveLength(1);
	return found[0]?.value ?? '';
};

const onlyChild = (component: Component, name: string): Component => {
	const found = component.children.filter((child) => child.name === name);
	expect(found.map((child) => child.name)).toEqual([name]);
	const child = found[0];
	if (child === undefined) throw new Error(`missing ${name}`);
	return child;
};

const written = (event: DailyCalendar): string => {
	const text = dailyCalendar(event);
	if (text === undefined) throw new Error('expected a calendar file');
	return text;
};

describe('dailyCalendar', () => {
	it('is a daily event in floating local time, with an alarm, and the text reads back', () => {
		const event = sample();
		const text = written(event);
		const calendar = readCalendar(text);
		const vevent = onlyChild(calendar, 'VEVENT');
		const alarm = onlyChild(vevent, 'VALARM');

		expect(only(calendar, 'VERSION')).toBe('2.0');
		expect(only(calendar, 'PRODID')).toBe('-//Skysa//Memoriam//EN');
		expect(only(vevent, 'UID')).toBe(event.uid);
		expect(only(vevent, 'DTSTAMP')).toBe('20261201T220603Z');
		expect(only(vevent, 'DTSTART')).toBe('20261202T080000');
		expect(only(vevent, 'DTSTART').endsWith('Z')).toBe(false);
		expect(text.includes('TZID')).toBe(false);
		expect(only(vevent, 'DURATION')).toBe('PT15M');
		expect(only(vevent, 'RRULE')).toBe('FREQ=DAILY');
		expect(unescapeText(only(vevent, 'SUMMARY'))).toBe(event.summary);
		expect(unescapeText(only(vevent, 'DESCRIPTION'))).toBe(event.description);
		expect(only(vevent, 'URL')).toBe(event.url);
		expect(only(alarm, 'ACTION')).toBe('DISPLAY');
		expect(only(alarm, 'TRIGGER')).toBe('PT0S');
		expect(unescapeText(only(alarm, 'DESCRIPTION'))).toBe(event.summary);
		expect(text.startsWith('BEGIN:VCALENDAR\r\n')).toBe(true);
		expect(text.endsWith('END:VCALENDAR\r\n')).toBe(true);
	});

	it('writes the same file for the same event', () => {
		const event = sample();
		expect(dailyCalendar(event)).toBe(dailyCalendar(event));
	});

	it('escapes commas, semicolons, backslashes and newlines, and folds the long line', () => {
		const summary = `${'a\\b,c;d'.repeat(12)}\nend`;
		const text = written(sample({ summary, description: undefined, url: undefined }));
		expect(text.includes('\r\n ')).toBe(true);
		const vevent = onlyChild(readCalendar(text), 'VEVENT');
		expect(unescapeText(only(vevent, 'SUMMARY'))).toBe(summary);
		expect(vevent.props.some((prop) => prop.name === 'DESCRIPTION')).toBe(false);
		expect(vevent.props.some((prop) => prop.name === 'URL')).toBe(false);
	});

	it('folds on octet boundaries, including a character of several bytes', () => {
		const exact = written(sample({ summary: 'a'.repeat(67) }));
		expect(exact.includes(`SUMMARY:${'a'.repeat(67)}\r\n`)).toBe(true);
		const over = written(sample({ summary: 'a'.repeat(68) }));
		expect(over.includes('\r\n ')).toBe(true);
		const summary = '😀'.repeat(30);
		const text = written(sample({ summary }));
		const vevent = onlyChild(readCalendar(text), 'VEVENT');
		expect(unescapeText(only(vevent, 'SUMMARY'))).toBe(summary);
	});

	it.each([
		{ boundary: 'an emoji followed by ASCII', summary: `${'a'.repeat(66)}😀b` },
		{
			boundary: 'mixed-width text on continuation lines',
			summary: `${'a'.repeat(67)}${'é漢😀a'.repeat(20)}`,
		},
	])('keeps the SUMMARY within 75 octets per line with $boundary', ({ summary }) => {
		const text = written(sample({ summary }));
		const vevent = onlyChild(readCalendar(text), 'VEVENT');
		expect(only(vevent, 'SUMMARY')).toBe(summary);
	});

	it('pads a time before ten, and accepts a leap day', () => {
		const early = onlyChild(readCalendar(written(sample({ hour: 7, minute: 5 }))), 'VEVENT');
		expect(only(early, 'DTSTART')).toBe('20261202T070500');
		const leap = onlyChild(
			readCalendar(written(sample({ starts: '2028-02-29', hour: 0, minute: 0 }))),
			'VEVENT'
		);
		expect(only(leap, 'DTSTART')).toBe('20280229T000000');
	});

	it('writes nothing when the day, the time or the text cannot be a calendar', () => {
		const refused = [
			sample({ hour: 24 }),
			sample({ hour: -1 }),
			sample({ hour: 1.5 }),
			sample({ minute: 60 }),
			sample({ minute: -1 }),
			sample({ starts: '2026-02-29' }),
			sample({ starts: '2026-13-01' }),
			sample({ starts: '26-12-01' }),
			sample({ uid: '' }),
			sample({ uid: 'a\nb' }),
			sample({ summary: '' }),
			sample({ summary: 'a\u0000b' }),
			sample({ url: 'javascript:alert(1)' }),
			sample({ url: 'https://example.com/a b' }),
			sample({ stamped: new Date(Number.NaN) }),
		];
		expect(refused.map(dailyCalendar)).toEqual(refused.map(() => undefined));
	});
});
