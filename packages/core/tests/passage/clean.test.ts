import { describe, expect, it } from 'vitest';

import { cleanPaste } from '../../src/passage/clean.js';

/** Psalm 23, as a Bible site pastes it: a verse number at the head of each line. */
const PSALM = [
	'Psalm 23',
	'A Psalm of David.',
	'',
	'1 The LORD is my shepherd; I shall not want.',
	'2 He maketh me to lie down in green pastures: he leadeth me beside the still waters.',
	'3 He restoreth my soul: he leadeth me in the paths of righteousness for his name’s sake.',
	'4 Yea, though I walk through the valley of the shadow of death, I will fear no evil: for thou art with me; thy rod and thy staff they comfort me.',
	'5 Thou preparest a table before me in the presence of mine enemies: thou anointest my head with oil; my cup runneth over.',
	'6 Surely goodness and mercy shall follow me all the days of my life: and I will dwell in the house of the LORD for ever.',
].join('\n');

const PSALM_CLEAN = [
	'Psalm 23',
	'A Psalm of David.',
	'',
	'The LORD is my shepherd; I shall not want.',
	'He maketh me to lie down in green pastures: he leadeth me beside the still waters.',
	'He restoreth my soul: he leadeth me in the paths of righteousness for his name’s sake.',
	'Yea, though I walk through the valley of the shadow of death, I will fear no evil: for thou art with me; thy rod and thy staff they comfort me.',
	'Thou preparest a table before me in the presence of mine enemies: thou anointest my head with oil; my cup runneth over.',
	'Surely goodness and mercy shall follow me all the days of my life: and I will dwell in the house of the LORD for ever.',
].join('\n');

describe('cleanPaste', () => {
	it('strips the verse numbers from a chapter and leaves its title', () => {
		expect(cleanPaste(PSALM)).toBe(PSALM_CLEAN);
	});

	it('strips a chapter and verse, a dotted number, a parenthesis and a quoted verse', () => {
		expect(cleanPaste('23:1 The LORD is my shepherd.')).toBe('The LORD is my shepherd.');
		expect(cleanPaste('1. The LORD is my shepherd.')).toBe('The LORD is my shepherd.');
		expect(cleanPaste('1) The LORD is my shepherd.')).toBe('The LORD is my shepherd.');
		expect(cleanPaste('(1) The LORD is my shepherd.')).toBe('The LORD is my shepherd.');
		expect(cleanPaste('1 “The LORD is my shepherd.”')).toBe('“The LORD is my shepherd.”');
		expect(cleanPaste('1The LORD is my shepherd.')).toBe('The LORD is my shepherd.');
	});

	it('strips a verse number after a sentence, including one glued to the stop', () => {
		const pasted =
			'1 The LORD is my shepherd; I shall not want. 2 He maketh me to lie down. 3 He restoreth my soul.';
		expect(cleanPaste(pasted)).toBe(
			'The LORD is my shepherd; I shall not want. He maketh me to lie down. He restoreth my soul.'
		);
		expect(cleanPaste('I shall not want.2 He maketh me to lie down.')).toBe(
			'I shall not want. He maketh me to lie down.'
		);
		expect(cleanPaste('I shall not want.” 2 He maketh me to lie down.')).toBe(
			'I shall not want.” He maketh me to lie down.'
		);
	});

	it('strips a verse number in Greek or Hebrew, where the next letter may have no case', () => {
		expect(cleanPaste('1 Ἐν ἀρχῇ ἦν ὁ λόγος.')).toBe('Ἐν ἀρχῇ ἦν ὁ λόγος.');
		expect(cleanPaste('1 בראשית ברא אלהים')).toBe('בראשית ברא אלהים');
	});

	it('strips a superscript verse number at the start of a line', () => {
		expect(cleanPaste('¹ The LORD is my shepherd.')).toBe('The LORD is my shepherd.');
	});

	it('strips bracketed footnote markers and daggers, and leaves the word', () => {
		expect(cleanPaste('beside the still waters.[a]')).toBe('beside the still waters.');
		expect(cleanPaste('beside the still waters.[1][b]')).toBe('beside the still waters.');
		expect(cleanPaste('God [is] love.[aa]')).toBe('God [is] love.');
		expect(cleanPaste('the still waters [^1] and the soul')).toBe(
			'the still waters and the soul'
		);
		expect(cleanPaste('thy rod and thy staff† they comfort me')).toBe(
			'thy rod and thy staff they comfort me'
		);
		expect(cleanPaste('waters¹. He leadeth me')).toBe('waters. He leadeth me');
	});

	it('does not take a link, a footnote definition or a bracketed year for a marker', () => {
		expect(cleanPaste('See the note [a](https://example.com/a).')).toBe(
			'See the note [a](https://example.com/a).'
		);
		expect(cleanPaste('[1]: beside the still waters.')).toBe('[1]: beside the still waters.');
		expect(cleanPaste('The year [1863] was the third.')).toBe('The year [1863] was the third.');
		expect(cleanPaste('It was [OK] in the end.')).toBe('It was [OK] in the end.');
	});

	it('drops a page number on its own line and keeps the lines around it', () => {
		expect(cleanPaste('my cup runneth over.\n- 14 -\nSurely goodness')).toBe(
			'my cup runneth over.\nSurely goodness'
		);
		expect(cleanPaste('my cup runneth over.\nPage 15\nSurely goodness')).toBe(
			'my cup runneth over.\nSurely goodness'
		);
		expect(cleanPaste('14\nThe LORD is my shepherd.')).toBe('The LORD is my shepherd.');
	});

	it('rejoins a word split by a hyphen at a line break, and a word split twice', () => {
		expect(cleanPaste('Getting and spend-\ning, we lay waste our powers;')).toBe(
			'Getting and spending, we lay waste our powers;'
		);
		expect(cleanPaste('re-\nmem-\nber')).toBe('remember');
		expect(cleanPaste('shep\u00ADherd')).toBe('shepherd');
		expect(cleanPaste(`shep\u00AD\nherd`)).toBe('shepherd');
	});

	it('keeps a compound’s own hyphen, a hyphen before a capital, and a break that is a stanza', () => {
		expect(cleanPaste('a well-known shepherd')).toBe('a well-known shepherd');
		// A line-end hyphen before a lowercase word is read as wrapping, so the
		// hyphen goes. The preview is what keeps `well-known` when that is what was meant.
		expect(cleanPaste('well-\nknown')).toBe('wellknown');
		expect(cleanPaste('Anglo-\nSaxon')).toBe('Anglo-\nSaxon');
		expect(cleanPaste('spend-\n\ning')).toBe('spend-\n\ning');
		expect(cleanPaste('the sea—\nand the sky')).toBe('the sea—\nand the sky');
	});

	it('keeps a year and every other number that is part of the sentence', () => {
		const speech = [
			'In 1863, Lincoln said that 87 years earlier, in 1776, a nation was conceived.',
			'Four score and 7 years ago.',
			'He scored 2. Then he left.',
			'I counted them. 3 were missing.',
			'There were 40 days and 40 nights.',
			'About 3.14, or 1,000 of them.',
			'See Psalm 23 and John 3:16.',
			'1st John begins, and 2nd place went to him.',
			'1863',
			'1865 brought peace.',
		].join('\n');
		expect(cleanPaste(speech)).toBe(speech);
		expect(
			cleanPaste('In 1863, he spoke. 2 He said that 87 years ago, in 1776, they conceived.')
		).toBe('In 1863, he spoke. He said that 87 years ago, in 1776, they conceived.');
	});

	it.each([
		'It runs at 3.14 GHz.',
		'It cost 1.5 Million.',
		'God [is] love.',
		'And [he] went out.',
	])('keeps the words and numbers in %s', (sentence) => {
		expect(cleanPaste(sentence)).toBe(sentence);
	});

	it('keeps a number at the start of a line when the next word is not a verse', () => {
		expect(cleanPaste('3.14 is only a number.\n1,000 people came.\n40 days passed.')).toBe(
			'3.14 is only a number.\n1,000 people came.\n40 days passed.'
		);
	});

	it('leaves a passage that needs nothing, including its line endings', () => {
		const poem =
			'I met a traveller from an antique land,\r\nWho said—Two vast and trunkless legs of stone\r\n';
		expect(cleanPaste(poem)).toBe(poem);
		expect(cleanPaste('')).toBe('');
	});

	it('cleans a CRLF chapter without giving the file a new line ending', () => {
		expect(cleanPaste('1 The LORD is my shepherd.\r\n2 He leadeth me.\r\n')).toBe(
			'The LORD is my shepherd.\r\nHe leadeth me.\r\n'
		);
	});

	it('is idempotent', () => {
		const mixed = `${PSALM}\nbeside the waters.[a]\nGetting and spend-\ning\n- 14 -\nIn 1863, he spoke.`;
		expect(cleanPaste(cleanPaste(mixed))).toBe(cleanPaste(mixed));
	});
});
