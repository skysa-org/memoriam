import { browserClock, type Clock } from './clock.js';

/** How long a download's object URL is kept after the click, for the browser to start reading it. */
export const DOWNLOAD_GRACE_MS = 60_000;

/** Offers `blob` to the user as a file named `filename`. */
export const saveFile = (blob: Blob, filename: string, clock: Clock = browserClock): void => {
	const url = URL.createObjectURL(blob);
	const link = document.createElement('a');
	try {
		link.setAttribute('href', url);
		link.setAttribute('download', filename);
		link.setAttribute('hidden', '');
		document.body.append(link);
		link.click();
	} finally {
		link.remove();
		clock.setTimer(() => {
			URL.revokeObjectURL(url);
		}, DOWNLOAD_GRACE_MS);
	}
};
