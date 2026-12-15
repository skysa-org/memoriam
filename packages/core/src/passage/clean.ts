/**
 * A paste with the furniture of a printed page taken out
 * (docs/ARCHITECTURE.md §2, "A paste"): verse numbers, bracketed footnote
 * markers, a page number on its own line, and a word split by a hyphen at a
 * line break. A year, or any other number inside a sentence, stays. The same
 * text always cleans the same way; the editor shows it and changes nothing
 * until the user accepts.
 */

/** A word the line broke in two. The hyphen and the break go; a capital stays broken. */
const HYPHEN_BREAK = /(\p{L})[-\u00AD][ \t\u00A0]*(?:\r\n?|\n)[ \t\u00A0]*(\p{Ll})|\u00AD/gu;

/**
 * Numeric and caret markers, daggers, and letter labels attached to the
 * surrounding text. A bracketed word on its own can be part of the passage.
 */
const MARKER = /\[(?:\^?\d{1,3}|(?:\^|(?<=\S\[))(?:[A-Za-z]|[a-z]{2}))\](?![(:])|[†‡]+/g;

/** A superscript footnote before punctuation. A lone ² or ³ is an exponent and stays. */
const SUP_FOOT = /(?:[⁰¹⁴-⁹]|[⁰¹²³⁴-⁹]{2,})(?=[.,;:!?])/g;

/**
 * A superscript, `(1)`, `1`, `1.`, `1)` or `23:1` at the start of a line.
 * Keep its indent and require an uppercase or caseless letter after the number.
 */
const LEADING_VERSE =
	/^([ \t\u00A0]*)(?:[⁰¹²³⁴-⁹]+[ \t\u00A0]*|\(\d{1,3}\)[ \t\u00A0]+|(?:\d{1,3}:)?\d{1,3}(?:[.)][ \t\u00A0]+|[ \t\u00A0]*))(?=["“‘«¿¡]*[\p{Lu}\p{Lo}])/u;

/** The same number after a sentence, skipping decimal points between digits. */
const INLINE_VERSE =
	/(?!(?<=\d)\.\d)([.!?]["”’')\]]*)[ \t\u00A0]*(?:\d{1,3}:)?\d{1,3}(?:[.)](?=[ \t\u00A0])|[ \t\u00A0]*)(?=[ \t\u00A0]*["“‘«¿¡]*[\p{Lu}\p{Lo}])/gu;

/**
 * A line that is nothing but a page number: `14`, `- 14 -`, or `Page 14`.
 * A year on a line of its own is not one.
 */
const PAGE_LINE = /^(?:[-–—]?\s*\d{1,3}[.)]?\s*[-–—]?|page\s+\d{1,4}\.?|[-–—]\s*\d{4}\s*[-–—])$/i;

const LINE = /([^\r\n]*)(\r\n?|\n|$)/g;

const stripMarkers = (line: string): string => {
	const next = line.replace(MARKER, '').replace(SUP_FOOT, '');
	if (next === line) return line;
	const tidied = next
		.replace(/(\S)[ \t\u00A0]{2,}(?=\S)/gu, '$1 ')
		.replace(/[ \t\u00A0]+([.,;:!?])/gu, '$1');
	return /^[ \t\u00A0]/u.test(line) ? tidied : tidied.replace(/^[ \t\u00A0]+/u, '');
};

export const cleanPaste = (text: string): string =>
	text.replace(HYPHEN_BREAK, '$1$2').replace(LINE, (_match, line: string, ending: string) => {
		const content = line.trim();
		if (PAGE_LINE.test(content)) return '';
		const cleaned = stripMarkers(line)
			.replace(LEADING_VERSE, '$1')
			.replace(INLINE_VERSE, '$1 ');
		// A blank stanza break stays. A line that contained only a marker goes.
		return content && !cleaned.trim() ? '' : cleaned + ending;
	});
