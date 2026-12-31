import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { loadBrand } from '@skysa/pwa';
import { describe, expect, it } from 'vitest';

import { DEFAULT_BRAND } from '../pwaApp.js';
import { allStyles, importedStyles, STYLES_FOLDER } from './support/styles.js';

/**
 * The stylesheet, `src/styles/` (docs/ARCHITECTURE.md §7, "The stylesheet").
 * Ported from skysa-notes' `tests/styles.test.ts`.
 */

const withoutComments = (css: string): string => css.replace(/\/\*[\s\S]*?\*\//g, '');

const tokensCss = (): string =>
	withoutComments(readFileSync(join(STYLES_FOLDER, 'tokens.css'), 'utf8'));

/** Written by the brand's stylesheet (the kit's `brandCss`). */
const SET_ELSEWHERE: ReadonlySet<string> = new Set(['--font-mono', '--font-sans']);

/** What `buttons.css` itself gives exactly this selector, not a rule that only starts like it. */
const buttonDeclarations = (selector: string): string =>
	withoutComments(readFileSync(join(STYLES_FOLDER, 'buttons.css'), 'utf8'))
		.split('}')
		.filter((block) =>
			(block.split('{')[0] ?? '')
				.split(',')
				.map((listed) => listed.trim())
				.includes(selector)
		)
		.map((block) => block.split('{')[1] ?? '')
		.join(' ');

describe('the stylesheet', () => {
	it.each([
		'.update-prompt button',
		'.toast button',
		'.tab-notice button',
		'.error-actions button',
		'.install-banner button.install-banner-install',
	])('draws %s as a button', (selector) => {
		const button = buttonDeclarations(selector);

		expect(
			[
				'border: 1px solid var(--border)',
				'border-radius: var(--radius-s)',
				'background: var(--bg)',
				'cursor: pointer',
			].filter((declaration) => !button.includes(declaration))
		).toEqual([]);
	});

	// The sizes drifted between the steps one literal at a time. A field's may be
	// a step held to the 16px floor, and a size in `em` follows the words
	// around it.
	it('takes the size of words from the scale', () => {
		const sizes = [...withoutComments(allStyles()).matchAll(/font-size:\s*([^;]+);/g)].map(
			(match) => match[1] ?? ''
		);
		const STEP = /^var\(--text-[\w-]+\)$/;
		const FLOORED = /^max\(var\(--text-[\w-]+\), var\(--text-field-floor\)\)$/;

		expect(sizes.length).toBeGreaterThan(0);
		expect(
			sizes.filter(
				(size) => !STEP.test(size) && !FLOORED.test(size) && !/[\d.]em$/.test(size)
			)
		).toEqual([]);
	});

	// The components say which by an attribute, and a browser is as quiet about a
	// selector nothing matches as about a variable nobody declared.
	it.each([
		".toast[data-toast-tone='error']",
		...[1, 2, 3].map((heat) => `.passage-missed[data-heat='${String(heat)}']`),
		...[1, 2, 3, 4].map((level) => `.heatmap-cell[data-level='${String(level)}']`),
		'.heatmap-cell[data-kept]',
	])('draws %s', (selector) => {
		expect(withoutComments(allStyles())).toContain(selector);
	});

	// A file left out draws nothing, and the tests that read the sheet would not
	// see its rules either.
	it('imports every file in its folder, once', () => {
		const files = readdirSync(STYLES_FOLDER).filter((file) => file !== 'index.css');

		expect([...importedStyles()].sort()).toEqual(files.sort());
		expect(importedStyles().at(-1)).toBe('touch.css');
	});

	it('sizes coarse-pointer controls to 44px in touch.css', () => {
		const touch = withoutComments(readFileSync(join(STYLES_FOLDER, 'touch.css'), 'utf8'));

		expect(touch).toContain('@media (pointer: coarse)');
		expect(touch).toContain('--tap: 2.75rem');
		expect(touch).toContain('.button');
		expect(touch).toContain('button.icon');
		expect(touch).toContain('a.icon-link');
		expect(touch).toContain('.field-check');
	});

	// A name nobody declares is no error to a browser: the rule just goes away,
	// and the corner goes square or the colour goes without a word.
	it('uses only variables that are declared', () => {
		const declaredIn = (css: string): Set<string | undefined> =>
			new Set([...css.matchAll(/(--[\w-]+)\s*:/g)].map((match) => match[1]));
		const css = withoutComments(allStyles());
		const declared = declaredIn(css);
		const used = [...css.matchAll(/var\(\s*(--[\w-]+)/g)].map((match) => match[1] ?? '');

		expect(used.length).toBeGreaterThan(0);
		expect(used.filter((name) => !declared.has(name) && !SET_ELSEWHERE.has(name))).toEqual([]);

		const tokens = declaredIn(tokensCss());
		const STEP = /^--(?:radius|shadow|text|z)-|^--(?:on-)?brand$/;
		expect(used.filter((name) => STEP.test(name) && !tokens.has(name))).toEqual([]);
	});

	// The defaults stand in for the brand's stylesheet, so they are the default
	// brand's own colours, and change with it.
	it("defaults the brand's colours to the default brand's", () => {
		const brand = loadBrand(DEFAULT_BRAND);
		const defaults = [...tokensCss().matchAll(/--(on-)?brand:\s*(#[0-9a-f]{6})/gi)].map(
			(match) =>
				`${match[1] === undefined ? 'brand' : 'onBrand'} ${(match[2] ?? '').toLowerCase()}`
		);
		const { light, dark } = brand.colors;

		expect(defaults).toEqual([
			`brand ${light.brand.toLowerCase()}`,
			`onBrand ${light.onBrand.toLowerCase()}`,
			`brand ${dark.brand.toLowerCase()}`,
			`onBrand ${dark.onBrand.toLowerCase()}`,
		]);
	});
});
