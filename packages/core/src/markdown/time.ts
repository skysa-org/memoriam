const STAMP =
	/^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::(\d{2})(?:[.,](\d+))?)?)?\s*(Z|UTC|GMT|[+-]\d{2}(?::?\d{2})?)?$/i;

const offsetOf = (zone: string): number | undefined => {
	if (!/^[+-]/.test(zone)) return 0;
	const digits = zone.slice(1).replace(':', '');
	const hours = Number(digits.slice(0, 2));
	const minutes = Number(digits.slice(2) || '0');
	if (hours > 23 || minutes > 59) return undefined;
	return (zone.startsWith('-') ? -1 : 1) * (hours * 60 + minutes);
};

interface Parts {
	year: number;
	month: number;
	day: number;
	hours: number;
	minutes: number;
	seconds: number;
	ms: number;
}

const hasDay = (parts: Parts): boolean => {
	const at = new Date(0);
	at.setUTCFullYear(parts.year, parts.month - 1, parts.day);
	return at.getUTCDate() === parts.day;
};

const instant = (parts: Parts, utc: boolean): number => {
	const at = new Date(0);
	if (utc) {
		at.setUTCFullYear(parts.year, parts.month - 1, parts.day);
		at.setUTCHours(parts.hours, parts.minutes, parts.seconds, parts.ms);
	} else {
		at.setFullYear(parts.year, parts.month - 1, parts.day);
		at.setHours(parts.hours, parts.minutes, parts.seconds, parts.ms);
	}
	return at.getTime();
};

const fromStamp = (match: RegExpExecArray): number | undefined => {
	const [, year, month, day, hours, minutes, seconds, fraction, zone] = match;
	const parts: Parts = {
		year: Number(year),
		month: Number(month),
		day: Number(day),
		hours: Number(hours ?? 0),
		minutes: Number(minutes ?? 0),
		seconds: Number(seconds ?? 0),
		ms: Number((fraction ?? '').slice(0, 3).padEnd(3, '0')),
	};
	if (parts.month < 1 || parts.month > 12 || parts.day < 1 || !hasDay(parts)) return undefined;
	if (parts.hours > 23 || parts.minutes > 59 || parts.seconds > 59) return undefined;
	if (zone === undefined) return instant(parts, hours === undefined);
	const offset = offsetOf(zone);
	return offset === undefined ? undefined : instant(parts, true) - offset * 60_000;
};

/**
 * The instant `text` names, or undefined when it names none
 * (docs/ARCHITECTURE.md#frontmatter-times).
 */
export const readTime = (text: string): number | undefined => {
	const trimmed = text.trim();
	const match = STAMP.exec(trimmed);
	const dateAndOffset = match?.[4] === undefined && /^[+-]/.test(match?.[8] ?? '');
	if (match !== null && !dateAndOffset) return fromStamp(match);
	const parsed = Date.parse(trimmed);
	return Number.isNaN(parsed) ? undefined : parsed;
};
