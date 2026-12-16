import { localDay } from '@memoriam/core';

import { noteExported } from '../store/backup.js';
import { LOCAL_CONNECTION_ID, type MemoriamDatabase } from '../store/db.js';
import { rowsOf } from '../store/rows.js';
import { isLive } from '../store/rowStates.js';
import { zipParts, type ZipWrite } from './zip.js';

/** The archive's parts, read in one transaction so the passages and collections agree. */
export const libraryArchive = (
	db: MemoriamDatabase,
	connectionId: string = LOCAL_CONNECTION_ID
): Promise<ZipWrite> =>
	db.transaction('r', db.notes, db.folders, async () => {
		const notes = await rowsOf(db.notes, connectionId).filter(isLive).toArray();
		const folders = await rowsOf(db.folders, connectionId).toArray();
		return zipParts(
			[...notes]
				.sort((a, b) => a.path.localeCompare(b.path) || a.id.localeCompare(b.id))
				.map((note) => ({
					path: note.path,
					content: note.source,
					modifiedAt: note.updatedAt,
				})),
			folders.map((folder) => ({ path: folder.path, modifiedAt: folder.createdAt }))
		);
	});

/** What an archive is called: the app, and the day on the user's own clock. */
export const archiveName = (now: Date): string => `memoriam-${localDay(now)}.zip`;

// docs/ARCHITECTURE.md#export-download
const DOWNLOAD_GRACE_MS = 60_000;

const save = (parts: readonly Uint8Array<ArrayBuffer>[], filename: string): void => {
	const url = URL.createObjectURL(new Blob([...parts], { type: 'application/zip' }));
	const link = document.createElement('a');
	try {
		link.setAttribute('href', url);
		link.setAttribute('download', filename);
		link.setAttribute('hidden', '');
		document.body.append(link);
		link.click();
	} finally {
		link.remove();
		setTimeout(() => {
			URL.revokeObjectURL(url);
		}, DOWNLOAD_GRACE_MS);
	}
};

export type Exported =
	| Readonly<{ ok: true; name: string }>
	| Readonly<{ ok: false; limit: Exclude<ZipWrite, { ok: true }>['limit'] }>;

/**
 * Export the library, and say what the file is called, or why there is none.
 * The day is noted, so the reminder to back up waits a while (`store/backup.ts`).
 */
export const exportLibrary = async (
	db: MemoriamDatabase,
	now: Date = new Date()
): Promise<Exported> => {
	const archive = await libraryArchive(db);
	if (!archive.ok) return archive;
	const name = archiveName(now);
	save(archive.parts, name);
	await noteExported(db, now);
	return { ok: true, name };
};
