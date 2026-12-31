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
		".toast[data-toast-tone='info']",
		".toast[data-toast-tone='success']",
		".toast[data-toast-tone='error']",
		...[1, 2, 3].map((heat) => `.passage-missed[data-heat='${String(heat)}']`),
		...[1, 2, 3, 4].map((level) => `.heatmap-cell[data-level='${String(level)}']`),
		'.heatmap-cell[data-kept]',
		'.week-dot[data-practiced]',
		'.week-dot[data-kept]',
		'.app:has(> .practice) > .nav-bar',
		'.library-filter',
		'.stats-passage-row',
		'.conflict-reference',
		'.app:has(> .practice) ~ .overlays',
	])('draws %s', (selector) => {
		expect(withoutComments(allStyles())).toContain(selector);
	});

	it.each(['.palette-row', '.field-check', '.celebration-text a'])(
		'gives %s at least --control height for touch targets',
		(selector) => {
			const blocks = withoutComments(allStyles())
				.split('}')
				.filter((block) =>
					(block.split('{')[0] ?? '')
						.split(',')
						.map((listed) => listed.trim())
						.includes(selector)
				)
				.map((block) => block.split('{')[1] ?? '')
				.join(' ');
			expect(blocks).toContain('min-height: var(--control)');
		}
	);

	it('places what floats over the screens as one column, so no offset has to match another’s height', () => {
		const rules = (selector: string): string =>
			withoutComments(allStyles())
				.split('}')
				.filter((block) =>
					(block.split('{')[0] ?? '')
						.split(',')
						.map((listed) => listed.trim())
						.some((listed) => listed === selector || listed.endsWith(` ${selector}`))
				)
				.map((block) => block.split('{')[1] ?? '')
				.join(' ');

		expect(rules('.overlays')).toContain('position: fixed');
		expect(rules('.overlays')).toContain('flex-direction: column');
		expect(rules('.overlays')).toContain('gap:');
		expect(rules('.overlays > .update-prompt')).toContain('position: static');
		expect(
			['.toast-stack', '.celebration-region'].filter((selector) =>
				/position:|inset/.test(rules(selector))
			)
		).toEqual([]);
	});

	it.each(['.overlays > .toast-stack', '.overlays > .celebration-region'])(
		'lets a press in the gaps of %s through to the page, and what is in it take one',
		(wrapper) => {
			const sheet = withoutComments(allStyles());
			const declared = (selector: string): string =>
				sheet
					.split('}')
					.filter((block) =>
						(block.split('{')[0] ?? '')
							.split(',')
							.map((listed) => listed.trim())
							.includes(selector)
					)
					.map((block) => block.split('{')[1] ?? '')
					.join(' ');

			expect(declared(wrapper)).toContain('pointer-events: none');
			expect(declared('.toast-stack > *')).toContain('pointer-events: auto');
			expect(declared('.celebration')).toContain('pointer-events: auto');
		}
	);

	it('gives a danger button the same weight as a primary one', () => {
		const buttons = withoutComments(readFileSync(join(STYLES_FOLDER, 'buttons.css'), 'utf8'));
		expect(buttons).toMatch(
			/\.button\.danger \{[^}]*border-color: var\(--bad\);[^}]*font-weight: 600;/
		);
	});

	it('guards active button scale under prefers-reduced-motion: reduce', () => {
		const buttons = withoutComments(readFileSync(join(STYLES_FOLDER, 'buttons.css'), 'utf8'));
		expect(buttons).toMatch(
			/@media \(prefers-reduced-motion: reduce\)[\s\S]*?\.button:not\(:disabled\):active[\s\S]*?scale:\s*none/
		);
	});

	// A file left out draws nothing, and the tests that read the sheet would not
	// see its rules either.
	it('imports every file in its folder, once', () => {
		const files = readdirSync(STYLES_FOLDER).filter((file) => file !== 'index.css');

		expect([...importedStyles()].sort()).toEqual(files.sort());
	});

	// A name nobody declares is no error to a browser: the rule just goes away,
	// and the corner goes square or the color goes without a word.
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

	// Said by the tokens alone, so a color changed there is held to it whatever
	// it is drawn on: WCAG AA for words, in both themes.
	it.each(['light', 'dark'] as const)('keeps words readable on every surface, %s', (theme) => {
		const [light = '', dark = ''] = tokensCss().split(
			/@media \(prefers-color-scheme: dark\) \{\s*:root/
		);
		const hexes = (css: string) =>
			[...css.matchAll(/--([\w-]+):\s*(#[0-9a-f]{6});/gi)].map(
				(match) => [match[1] ?? '', match[2] ?? ''] as const
			);
		const { brand, onBrand } = loadBrand(DEFAULT_BRAND).colors[theme];
		const color = new Map([
			...hexes(light),
			...(theme === 'dark' ? hexes(dark) : []),
			['brand', brand] as const,
			['on-brand', onBrand] as const,
		]);
		const luminance = (name: string): number => {
			const [r = 0, g = 0, b = 0] = [1, 3, 5].map((at) => {
				const part = parseInt((color.get(name) ?? '').slice(at, at + 2), 16) / 255;
				return part <= 0.04045 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4;
			});
			return 0.2126 * r + 0.7152 * g + 0.0722 * b;
		};
		const contrast = (one: string, two: string): number => {
			const [low = 0, high = 0] = [luminance(one), luminance(two)].sort((a, b) => a - b);
			return (high + 0.05) / (low + 0.05);
		};
		const pairs = [
			...['fg', 'muted', 'brand', 'bad', 'ok'].flatMap((words) =>
				['bg', 'surface-raised'].map((on) => [words, on] as const)
			),
			['fg', 'surface'] as const,
			['muted', 'surface'] as const,
			['on-brand', 'brand'] as const,
		];

		expect(pairs.filter(([words, on]) => !(contrast(words, on) >= 4.5))).toEqual([]);
	});

	// The browser's own bars and the splash screen meet the page without a seam.
	it("paints the browser's bars the page's own color", () => {
		const { light, dark, background } = loadBrand(DEFAULT_BRAND).colors;
		const pages = [...tokensCss().matchAll(/--bg:\s*(#[0-9a-f]{6})/gi)].map(
			(match) => match[1]
		);

		expect([light.theme, dark.theme, background].map((each) => each.toLowerCase())).toEqual([
			pages[0],
			pages[1],
			pages[0],
		]);
	});

	// The defaults stand in for the brand's stylesheet, so they are the default
	// brand's own colors, and change with it.
	it("defaults the brand's colors to the default brand's", () => {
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
