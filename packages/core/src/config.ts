import type { AppFolderSpec } from '@skysa/storage';

// docs/ARCHITECTURE.md#folder-names
const APP_FOLDER_NAME = 'memoriam';

const APP_NAME = 'memoriam';

/** Marker file written at the root of the library on first connect. */
export const MARKER_FILE = '.memoriam-app.json';

const MARKER_SCHEMA_VERSION = 1;

/**
 * The library's folder, as the providers are handed it (skysa-notes' record
 * 0018): its name, the tag Google Drive finds it by, and its marker. Every
 * part is a name a 0.1.0 library already has on a provider, so none of them
 * may change (`tests/folderSpec.test.ts`).
 */
export const MEMORIAM_FOLDER: AppFolderSpec = {
	name: APP_FOLDER_NAME,
	driveTag: 'memoriam',
	marker: { file: MARKER_FILE, app: APP_NAME, version: MARKER_SCHEMA_VERSION },
};

/** Extension of every passage, and of every file the app keeps. */
export const PASSAGE_EXTENSION = '.md';

/**
 * The app's own files, at the root of the library: a year's activity in each
 * (`activity-2026.md`). Hidden from the library's lists, but kept, exported and
 * synced like any passage.
 */
export const APP_DATA_FOLDER = '.memoriam';

/**
 * The chunker a new passage is pinned to (docs/ARCHITECTURE.md §3,
 * "`chunker: 1`"). Raised only when a new chunker is added; a passage already
 * pinned keeps the one it has, so its progress stays keyed as it was.
 */
export const CURRENT_CHUNKER = 1;
