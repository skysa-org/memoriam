import type { MemoriamDatabase } from './db.js';

// docs/ARCHITECTURE.md#store-fields
const DEVICE_KEY = 'device.id';

const BASE32 = '0123456789abcdefghjkmnpqrstvwxyz';

const freshId = (): string =>
	Array.from(crypto.getRandomValues(new Uint8Array(8)), (byte) => BASE32.charAt(byte % 32)).join(
		''
	);

/** One transaction, so two tabs asking at once still agree on the answer. */
export const deviceId = (db: MemoriamDatabase): Promise<string> =>
	db.transaction('rw', db.prefs, async () => {
		const found = await db.prefs.get(DEVICE_KEY);
		if (found !== undefined) return found.value;
		const id = freshId();
		await db.prefs.add({ key: DEVICE_KEY, value: id });
		return id;
	});
