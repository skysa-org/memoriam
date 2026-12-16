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

type Suppressions = Readonly<Record<string, Readonly<Record<string, Readonly<{ count: number }>>>>>;

type SwitchedOff = (code: string, filename: string) => readonly unknown[];

const suppressions: Suppressions = existsSync(SUPPRESSIONS)
	? (JSON.parse(readFileSync(SUPPRESSIONS, 'utf8')) as Suppressions)
	: {};

const entries = Object.values(suppressions).flatMap((rules) => Object.entries(rules));

const pinned = (
	JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')) as Readonly<{
		devDependencies: Readonly<Record<string, string>>;
	}>
).devDependencies[KIT];

const atLeast = (version: string | undefined, major: number, minor: number): boolean => {
	const [have = 0, next = 0] = (version ?? '').split('.').map(Number);
	return have > major || (have === major && next >= minor);
};

const kit = import(KIT) as Promise<Readonly<{ switchedOff?: SwitchedOff }>>;

const eslint = new ESLint({ cwd: ROOT });

const listed = execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard'], {
	cwd: ROOT,
	encoding: 'utf8',
})
	.split('\n')
	.filter((file) => /\.(?:[mc]?[jt]s|[jt]sx)$/u.test(file))
	.filter((file) => existsSync(join(ROOT, file)));

const codeFiles = async (): Promise<readonly string[]> => {
	const ignored = await Promise.all(listed.map((file) => eslint.isPathIgnored(join(ROOT, file))));
	return listed.filter((_, at) => !ignored[at]);
};

describe('the hardening baseline', () => {
	it('holds only the kit’s three hardening rules', () => {
		expect(entries.map(([rule]) => rule).filter((rule) => !RULES.includes(rule))).toEqual([]);
	});

	it('holds no more than the ceiling, which only goes down', () => {
		expect(entries.reduce((total, [, { count }]) => total + count, 0)).toBeLessThanOrEqual(
			CEILING
		);
	});

	it('is written by the lint and kept out of Prettier', () => {
		const ignore = readFileSync(join(ROOT, '.prettierignore'), 'utf8').split('\n');
		expect(ignore).toContain('eslint-suppressions.json');
	});
});

describe('switching the kit’s rules off', () => {
	it('is checked by the kit once the pin carries the hardening', async () => {
		const { switchedOff } = await kit;
		expect(typeof switchedOff === 'function').toBe(atLeast(pinned, 1, 2));
	});

	it('is done by no comment in any code file', async ({ skip }) => {
		const { switchedOff } = await kit;
		skip(switchedOff === undefined, 'the pinned kit does not export switchedOff yet');
		const check = switchedOff as SwitchedOff;
		const files = await codeFiles();
		expect(files.length).toBeGreaterThan(100);
		expect(
			files.flatMap((file) =>
				check(readFileSync(join(ROOT, file), 'utf8'), file).map((report) => ({
					file,
					report,
				}))
			)
		).toEqual([]);
	});
});
