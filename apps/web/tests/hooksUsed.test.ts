import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

/**
 * A hook only a test imports is invisible to knip, so it stays after the
 * screen that needed it is gone (memoriam#38).
 */

const SRC = join(dirname(fileURLToPath(import.meta.url)), '../src');

const sources = readdirSync(SRC, { recursive: true, encoding: 'utf8' })
	.filter((file) => /\.tsx?$/u.test(file))
	.map((file) => ({ file, text: readFileSync(join(SRC, file), 'utf8') }));

const textOf = (file: string): string => sources.find((source) => source.file === file)?.text ?? '';

/** Exported from `file`, and named nowhere else under `src`. */
const keptForTestsOnly = (file: string, name: string): boolean => {
	const there = new RegExp(`export const ${name}\\b`, 'u').test(textOf(file));
	const called = sources.some(
		(source) => source.file !== file && new RegExp(`\\b${name}\\b`, 'u').test(source.text)
	);
	return there && !called;
};

describe('hooks a screen calls', () => {
	it('does not keep useEscapeKey once nothing calls it', () => {
		expect(keptForTestsOnly('components/ui/useEscapeKey.ts', 'useEscapeKey')).toBe(false);
	});

	it('does not keep usePressOutside’s busy parameter once nothing passes one', () => {
		const file = 'components/ui/usePressOutside.ts';
		const declaresBusy = /\bbusy\b/u.test(textOf(file));
		const passesBusy = sources.some(
			(source) => source.file !== file && /usePressOutside\([^)]*,[^)]*,/u.test(source.text)
		);
		expect(declaresBusy && !passesBusy).toBe(false);
	});
});
