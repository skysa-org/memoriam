/**
 * A paste with the furniture of a printed page taken out
 * (docs/ARCHITECTURE.md §2, "A paste"): verse numbers, bracketed footnote
 * markers, a page number on its own line, and a word split by a hyphen at a
 * line break. A year, or any other number inside a sentence, stays. The same
 * text always cleans the same way; the editor shows it and changes nothing
 * until the user accepts.
 */

/** A word the line broke in two. The hyphen and the break go; a capital stays broken. */
const HYPHEN_BREAK = /(\p{L})[-\u00AD][ \t\u00A0]*(?:\r\n|\n|\r)[ \t\u00A0]*(\p{Ll})/gu;

const SOFT_HYPHEN = /\u00AD/g;

/**
 * Numeric and caret markers, daggers, and letter labels attached to the
 * surrounding text. A bracketed word on its own can be part of the passage.
 */
const MARKER = /\[(?:\^?\d{1,3}|(?:\^|(?<=\S\[))(?:[A-Za-z]|[a-z]{2}))\](?![(:])|[†‡]+/g;

/** A superscript footnote before punctuation. A lone ² or ³ is an exponent and stays. */
const SUP_FOOT =
	/(?:[\u2070\u00B9\u2074-\u2079]|[\u2070\u00B9\u00B2\u00B3\u2074-\u2079]{2,})(?=[.,;:!?])/gu;

const OPEN = '["\u201C\u2018\u00AB\u00BF\u00A1]*';
const LETTER = '[\\p{Lu}\\p{Lo}]';
const SPACE = '[ \\t\\u00A0]';
const VERSE = '(?:\\d{1,3}:)?\\d{1,3}';

/** A superscript verse number at the start of a line, kept indent and all. */
const LEADING_SUP = new RegExp(
	`^(${SPACE}*)[\\u2070\\u00B9\\u00B2\\u00B3\\u2074-\\u2079]+${SPACE}*(?=${OPEN}${LETTER})`,
	'u'
);

/** `(1)` at the start of a line, when the verse itself follows. */
const LEADING_PAREN = new RegExp(`^(${SPACE}*)\\(\\d{1,3}\\)${SPACE}+(?=${OPEN}${LETTER})`, 'u');

/**
 * `1`, `1.`, `1)` or `23:1` at the start of a line. One to three digits, so a
 * year is not one, and only when a word in capitals (or a caseless script)
 * follows, so `40 days` is not one either.
 */
const LEADING_VERSE = new RegExp(
	`^(${SPACE}*)(?:${VERSE})(?:[.)]${SPACE}+|${SPACE}+|(?=${OPEN}${LETTER}))(?=${OPEN}${LETTER})`,
	'u'
);

/** The same number after a sentence, skipping decimal points between digits. */
const INLINE_VERSE = new RegExp(
	`(?!(?<=\\d)\\.\\d)([.!?])(["\u201D\u2019')\\]]*?)${SPACE}*(?:${VERSE})(?:[.)](?=${SPACE})|${SPACE}+|(?=${OPEN}${LETTER}))(?=${SPACE}*${OPEN}${LETTER})`,
	'gu'
);

/**
 * A line that is nothing but a page number: `14`, `- 14 -`, or `Page 14`.
 * A year on a line of its own is not one.
 */
const PAGE_LINE = new RegExp(
	`^(?:${SPACE}*(?:[-–—]${SPACE}*)?\\d{1,3}[.)]?${SPACE}*(?:[-–—]${SPACE}*)?|${SPACE}*page${SPACE}+\\d{1,4}\\.?${SPACE}*|${SPACE}*[-–—]${SPACE}*\\d{1,4}${SPACE}*[-–—]${SPACE}*)$`,
	'iu'
);

const ENDING = /(\r\n|\n|\r)/;

/** Spaces a removed marker leaves behind. Indent, and a space the line began with, stay. */
const tidySpaces = (before: string, after: string): string => {
	const tidied = after
		.replace(/(\S)[ \t\u00A0]{2,}(?=\S)/gu, '$1 ')
		.replace(/[ \t\u00A0]+([.,;:!?])/gu, '$1');
	return /^[ \t\u00A0]/u.test(before) ? tidied : tidied.replace(/^[ \t\u00A0]+/u, '');
};

const stripMarkers = (line: string): string => {
	const next = line.replace(MARKER, '').replace(SUP_FOOT, '');
	return next === line ? line : tidySpaces(line, next);
};

const cleanLine = (line: string): string =>
	stripMarkers(line)
		.replace(LEADING_SUP, '$1')
		.replace(LEADING_PAREN, '$1')
		.replace(LEADING_VERSE, '$1')
		.replace(INLINE_VERSE, '$1$2 ');

/**
 * `undefined` drops the line: a page number, or a line that was only a marker.
 * A blank line stays, because it is a stanza.
 */
const keptLine = (line: string): string | undefined => {
	if (PAGE_LINE.test(line)) return undefined;
	const cleaned = cleanLine(line);
	return line.trim() !== '' && cleaned.trim() === '' ? undefined : cleaned;
};

export const cleanPaste = (text: string): string => {
	const joined = text.replace(HYPHEN_BREAK, '$1$2').replace(SOFT_HYPHEN, '');
	const parts = joined.split(ENDING);
	return parts
		.reduce<readonly string[]>((acc, part, index) => {
			if (index % 2 === 1) return acc;
			const kept = keptLine(part);
			return kept === undefined ? acc : [...acc, kept, parts[index + 1] ?? ''];
		}, [])
		.join('');
};
