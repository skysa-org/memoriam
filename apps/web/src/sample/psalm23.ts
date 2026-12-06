import { isHidden, ROOT } from '@skysa/storage';

import { LOCAL_CONNECTION_ID, type MemoriamDatabase, type NoteRecord } from '../store/db.js';
import { createPassage } from '../store/passages.js';
import { rowsOf } from '../store/rows.js';
import { isLive } from '../store/rowStates.js';
import { writerTables } from '../store/scopes.js';

/**
 * Psalm 23, King James Version (public domain). A blank line parts each verse,
 * so the first practice pass is the opening line (docs/ARCHITECTURE.md#content).
 */
const PSALM_23 = `The LORD is my shepherd; I shall not want.

He maketh me to lie down in green pastures: he leadeth me beside the still waters.

He restoreth my soul: he leadeth me in the paths of righteousness for his name's sake.

Yea, though I walk through the valley of the shadow of death, I will fear no evil: for thou art with me; thy rod and thy staff they comfort me.

Thou preparest a table before me in the presence of mine enemies: thou anointest my head with oil; my cup runneth over.

Surely goodness and mercy shall follow me all the days of my life: and I will dwell in the house of the LORD for ever.
`;

/** What `createPassage` is given: the same details any new passage has. */
const DETAILS = {
	title: 'Psalm 23',
	reference: 'Psalm 23 (KJV), public domain',
	collection: ROOT,
	text: PSALM_23,
} as const;

const hasPassage = (notes: readonly NoteRecord[]): boolean =>
	notes.some((note) => isLive(note) && !isHidden(note.path));

/**
 * Add Psalm 23 when the library has no passage, through `createPassage`.
 * A library that already has one is left alone, so a second tap adds nothing.
 */
export const addPsalm23 = (db: MemoriamDatabase): Promise<NoteRecord | undefined> =>
	db.transaction('rw', writerTables(db), async () => {
		const notes = await rowsOf(db.notes, LOCAL_CONNECTION_ID).toArray();
		if (hasPassage(notes)) return undefined;
		return createPassage(db, DETAILS);
	});
