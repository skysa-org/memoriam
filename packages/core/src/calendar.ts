/** What the event says, and when. `starts` is a day, `YYYY-MM-DD`. */
export interface DailyCalendar {
	readonly summary: string;
	readonly description?: string;
	readonly url?: string;
	readonly uid: string;
	/** When the file was made. Written as DTSTAMP, in UTC. */
	readonly stamped: Date;
	readonly starts: string;
	readonly hour: number;
	readonly minute: number;
}

const FOLD_AT = 75;
const encoder = new TextEncoder();

const pad = (value: number): string => String(value).padStart(2, '0');

const DAY = /^(\d{4})-(\d{2})-(\d{2})$/u;

const isDay = (day: string): boolean => {
	const match = DAY.exec(day);
	if (match === null) return false;
	const year = Number(match[1]);
	const month = Number(match[2]);
	const date = Number(match[3]);
	const parsed = new Date(Date.UTC(year, month - 1, date));
	return (
		parsed.getUTCFullYear() === year &&
		parsed.getUTCMonth() === month - 1 &&
		parsed.getUTCDate() === date
	);
};

const isHour = (hour: number): boolean => Number.isInteger(hour) && hour >= 0 && hour <= 23;

const isMinute = (minute: number): boolean =>
	Number.isInteger(minute) && minute >= 0 && minute <= 59;

const hasControl = (value: string): boolean =>
	[...value].some((char) => {
		const code = char.codePointAt(0) ?? 0;
		return (code < 32 && code !== 10 && code !== 13) || code === 127;
	});

const isText = (value: string): boolean => !hasControl(value);

const isUrl = (value: string): boolean => /^https?:\/\/\S+$/u.test(value);

// docs/ARCHITECTURE.md#calendar-file
const escapeText = (value: string): string =>
	value
		.replaceAll('\\', '\\\\')
		.replaceAll('\r\n', '\\n')
		.replaceAll('\n', '\\n')
		.replaceAll('\r', '\\n')
		.replaceAll(';', '\\;')
		.replaceAll(',', '\\,');

const utcStamp = (date: Date): string =>
	`${String(date.getUTCFullYear()).padStart(4, '0')}${pad(date.getUTCMonth() + 1)}${pad(date.getUTCDate())}T${pad(date.getUTCHours())}${pad(date.getUTCMinutes())}${pad(date.getUTCSeconds())}Z`;

const floating = (day: string, hour: number, minute: number): string =>
	`${day.replaceAll('-', '')}T${pad(hour)}${pad(minute)}00`;

const fitting = (sizes: readonly number[], from: number, limit: number): number => {
	const size = sizes[from];
	return size === undefined || size > limit ? 0 : 1 + fitting(sizes, from + 1, limit - size);
};

// docs/ARCHITECTURE.md#calendar-file
const fold = (line: string): string => {
	const points = [...line];
	const sizes = points.map((point) => encoder.encode(point).length);
	const from = (start: number, limit: number): string => {
		if (start >= points.length) return '';
		const count = Math.max(fitting(sizes, start, limit), 1);
		const chunk = points.slice(start, start + count).join('');
		const next = start + count;
		return next >= points.length ? chunk : `${chunk}\r\n ${from(next, FOLD_AT - 1)}`;
	};
	return from(0, FOLD_AT);
};

const textLine = (name: string, value: string): string => fold(`${name}:${escapeText(value)}`);

const rawLine = (name: string, value: string): string => fold(`${name}:${value}`);

const canWrite = (event: DailyCalendar): boolean =>
	event.summary !== '' &&
	isText(event.summary) &&
	(event.description === undefined || isText(event.description)) &&
	(event.url === undefined || event.url === '' || isUrl(event.url)) &&
	event.uid !== '' &&
	isText(event.uid) &&
	!event.uid.includes('\n') &&
	!event.uid.includes('\r') &&
	!Number.isNaN(event.stamped.getTime()) &&
	isDay(event.starts) &&
	isHour(event.hour) &&
	isMinute(event.minute);

/**
 * The event as a calendar file: one daily VEVENT, with an alarm at its start
 * (docs/ARCHITECTURE.md#practice-reminder).
 * `undefined` when the day, the time or the text cannot be written safely, so
 * a broken file is never offered for download.
 */
export const dailyCalendar = (event: DailyCalendar): string | undefined => {
	if (!canWrite(event)) return undefined;
	const described =
		event.description !== undefined && event.description !== ''
			? [textLine('DESCRIPTION', event.description)]
			: [];
	const linked = event.url !== undefined && event.url !== '' ? [rawLine('URL', event.url)] : [];
	const lines = [
		'BEGIN:VCALENDAR',
		'VERSION:2.0',
		textLine('PRODID', '-//Skysa//Memoriam//EN'),
		'BEGIN:VEVENT',
		textLine('UID', event.uid),
		rawLine('DTSTAMP', utcStamp(event.stamped)),
		rawLine('DTSTART', floating(event.starts, event.hour, event.minute)),
		'DURATION:PT15M',
		'RRULE:FREQ=DAILY',
		textLine('SUMMARY', event.summary),
		...described,
		...linked,
		'BEGIN:VALARM',
		'ACTION:DISPLAY',
		textLine('DESCRIPTION', event.summary),
		'TRIGGER:PT0S',
		'END:VALARM',
		'END:VEVENT',
		'END:VCALENDAR',
	];
	return `${lines.join('\r\n')}\r\n`;
};
