import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { ESLint } from 'eslint';
import { describe, expect, it } from 'vitest';

const ROOT = join(import.meta.dirname, '..');

const KIT = '@skysa/eslint-config';

const SUPPRESSIONS = join(ROOT, 'eslint-suppressions.json');

const RULES: readonly string[] = ['skysa/no-effects', 'skysa/no-timers', 'skysa/no-comments'];

const CEILING = 0;

const CODE = /\.(?:ts|tsx|mts|cts|js|jsx|mjs|cjs)$/u;

type SwitchedOff = (code: string, filename: string) => readonly string[];

const kit = import(KIT) as Promise<Readonly<{ switchedOff: SwitchedOff }>>;

type Suppressions = Readonly<Record<string, Readonly<Record<string, Readonly<{ count: number }>>>>>;

const suppressions: Suppressions = existsSync(SUPPRESSIONS)
	? (JSON.parse(readFileSync(SUPPRESSIONS, 'utf8')) as Suppressions)
	: {};

const entries = Object.values(suppressions).flatMap((rules) => Object.entries(rules));

const at = (file: string): string => join(ROOT, file);

const eslint = new ESLint({ cwd: ROOT });

const listed = execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard'], {
	cwd: ROOT,
	encoding: 'utf8',
})
	.split('\n')
	.filter((file) => CODE.test(file))
	.filter((file) => existsSync(at(file)));

const codeFiles = async (): Promise<readonly string[]> => {
	const ignored = await Promise.all(listed.map((file) => eslint.isPathIgnored(at(file))));
	return listed.filter((_, index) => !ignored[index]);
};

describe('the hardening baseline', () => {
	it('holds only the kit’s three hardening rules', () => {
		expect(entries.map(([rule]) => rule).filter((rule) => !RULES.includes(rule))).toEqual([]);
	});

	it('holds exactly the ceiling, lowered in the change that prunes it', () => {
		expect(entries.reduce((total, [, { count }]) => total + count, 0)).toBe(CEILING);
	});

	it('holds only files that are there', () => {
		expect(Object.keys(suppressions).filter((file) => !existsSync(at(file)))).toEqual([]);
	});

	it('is written by the lint and kept out of Prettier', () => {
		const ignore = readFileSync(join(ROOT, '.prettierignore'), 'utf8').split('\n');
		expect(ignore).toContain('eslint-suppressions.json');
	});
});

describe('switching the kit’s rules off', () => {
	it('is told however the comment is laid out', async () => {
		const { switchedOff } = await kit;
		const off = (code: string): readonly string[] => switchedOff(code, at('apps/web/src/a.ts'));
		const line = ['/', '/ '].join('');
		const disable = ['eslint', 'disable'].join('-');
		expect(off(`${line}${disable}-next-line skysa/no-timers -- because`)).toHaveLength(1);
		expect(off(`${line}${disable}-next-line`)).toHaveLength(1);
		expect(off(`${line}${disable}-next-line -- no rule`)).toHaveLength(1);
		expect(off(`${line}${disable}-next-line no-console -- a reason`)).toEqual([]);
		expect(off(`/* ${disable} */`)).toHaveLength(1);
		expect(off(`/* ${'eslint'} skysa/no-comments: off */`)).toHaveLength(1);
		expect(
			off(`/* ${disable} some-rule,\n skysa/no-comments, skysa/no-timers */`)
		).toHaveLength(1);
		expect(off(`const a = '/* ${disable} */';`)).toEqual([]);
	});

	it('is done by no comment in any code file the lint reads', async () => {
		const { switchedOff } = await kit;
		const files = await codeFiles();
		expect(files.length).toBeGreaterThan(100);
		expect(
			files.flatMap((file) =>
				switchedOff(readFileSync(at(file), 'utf8'), at(file)).map(
					(report) => `${file}:${report}`
				)
			)
		).toEqual([]);
	});
});
