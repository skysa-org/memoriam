import type { NoteRecord } from './db.js';

/** A row anything but sync should see. `undefined`, which is no row, is not. */
export const isLive = (note: Pick<NoteRecord, 'deletedLocally'> | undefined): boolean =>
	note?.deletedLocally === 0;

/** A row deleted on this device, kept until the delete is sent. `undefined` is not one. */
export const isTombstone = (note: Pick<NoteRecord, 'deletedLocally'> | undefined): boolean =>
	note?.deletedLocally === 1;
