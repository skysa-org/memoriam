import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

/** US English everywhere (docs/ARCHITECTURE.md#us-english). */

const ROOT = join(import.meta.dirname, '..');

const STEMS = [
	'learnt|practis(?:e|ing)|spelt|burnt|dreamt|whilst|amongst',
	'(?:col|fav|flav|hon|hum|lab|neighb|rum|vap|endeav|harb|behavi)our',
	'(?:cancel|label|travel|model|signal|total|channel|fuel)l(?:ed|ing|er)',
	'(?:recogn|organ|normal|initial|serial|synchron|author|summar|capital|minim|maxim|optim)is(?:e|ing|ation)',
	'(?:custom|memo|memor|categor|priorit|final|local|token|sanit|util|general|canonical|random|visual|special|standard|apolog)is(?:e|ing|ation)',
	'(?:real|emphas|critic)is(?:ed|ing|ation)|analys(?:e[dr]?|ing)\\b',
	'centre|metre|litre|fibre|theatre|\\bgrey|licence|defence|offence|pretence',
	'catalogue|dialogue|\\bprogrammes?\\b|artefact|judgement|per cent|fulfil(?:s|ment)?\\b|\\bmould|sceptic|\\bcosy',
];

const BRITISH = new RegExp(STEMS.join('|'), 'giu');

/** Stored in users' files, the web platform's own, or quoted: see the record. */
const KEPT = /first-learnt|\blearnt(?=: (?:\$\{|\d{4}-))|aria-labelledby|I met a traveller/gu;

const ELSEWHERE: Readonly<Record<string, RegExp>> = {
	'packages/core/src/progress/codec.ts':
		/\blearnt: (?:aDay\(\)|learned\b|chunk\.learned)|'learnt'/gu,
	'packages/core/tests/progress/codec.test.ts': /learnt(?=: '2026-10-13')/gu,
	'CLAUDE.md': /`learnt:`/gu,
	'docs/ARCHITECTURE.md': /`learnt:`|"traveller"/gu,
};

const NOT_OURS =
	/^(?:CLA-|LICENSE|NOTICE|pnpm-lock)|routeTree\.gen|worker-configuration|\.(?:png|ico)$|^tests\/usEnglish/u;

const files = execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard'], {
	cwd: ROOT,
	encoding: 'utf8',
})
	.split('\n')
	.filter((file) => file !== '' && !NOT_OURS.test(file) && existsSync(join(ROOT, file)));

const without = (text: string, kept: RegExp | undefined): string =>
	kept === undefined ? text : text.replace(kept, '');

const britishIn = (file: string, text: string): readonly string[] =>
	without(without(text, KEPT), ELSEWHERE[file])
		.split('\n')
		.flatMap((line, at) =>
			[...line.matchAll(BRITISH)].map((match) => `${file}:${String(at + 1)}: ${match[0]}`)
		);

describe('US English', () => {
	it.each([
		'the colour of it',
		'isLearnt',
		'practisedToday',
		"cancelled = 'Practise'",
		'initialiser',
	])('sees the British spelling in %s', (text) => {
		expect(britishIn('a.ts', text)).toHaveLength(text.includes('cancelled') ? 2 : 1);
	});

	it.each([
		'otherwise promise',
		'practiced',
		'aria-labelledby',
		'analysis',
		'exercise',
		'first-learnt',
	])('lets %s be', (text) => {
		expect(britishIn('a.ts', text)).toEqual([]);
	});

	it('is what every file is written in', () => {
		expect(files.length).toBeGreaterThan(100);
		expect(
			files.flatMap((file) => britishIn(file, readFileSync(join(ROOT, file), 'utf8')))
		).toEqual([]);
	});

	it('is what every file is named in', () => {
		expect(files.flatMap((file) => britishIn('', file))).toEqual([]);
	});

	it('is the one locale', () => {
		expect(readFileSync(join(ROOT, 'apps/web/src/i18n/t.ts'), 'utf8')).toContain(
			"LOCALE = 'en-US'"
		);
		expect(readFileSync(join(ROOT, 'apps/web/index.html'), 'utf8')).toContain('lang="en-US"');
	});
});
