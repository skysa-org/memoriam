import { afterEach, expect, it, vi } from 'vitest';

import { DOWNLOAD_GRACE_MS, saveFile } from '../../src/framework/download.js';
import { fakeClock } from '../support/fakeClock.js';

afterEach(() => {
	vi.restoreAllMocks();
});

it('clicks a hidden link to the file, removes it, and revokes the URL only after the grace', () => {
	const clock = fakeClock();
	vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:file');
	const revoke = vi.spyOn(URL, 'revokeObjectURL').mockReturnValue(undefined);
	const onPage: (HTMLAnchorElement | null)[] = [];
	const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {
		onPage.push(document.querySelector('a[download]'));
	});

	saveFile(new Blob(['text']), 'memoriam.zip', clock);

	const link = click.mock.contexts[0] as HTMLAnchorElement | undefined;
	expect(click).toHaveBeenCalledOnce();
	expect(link?.getAttribute('href')).toBe('blob:file');
	expect(link?.getAttribute('download')).toBe('memoriam.zip');
	expect(link?.hidden).toBe(true);
	expect(onPage).toEqual([link]);
	expect(link?.isConnected).toBe(false);

	clock.advance(DOWNLOAD_GRACE_MS - 1);
	expect(revoke).not.toHaveBeenCalled();
	clock.advance(1);
	expect(revoke).toHaveBeenCalledExactlyOnceWith('blob:file');
});
