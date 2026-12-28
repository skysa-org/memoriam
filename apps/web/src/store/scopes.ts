import type { Table } from 'dexie';

import type { MemoriamDatabase } from './db.js';

// docs/ARCHITECTURE.md#dexie-transactions
type Tables = Table[];

/**
 * The tables every writer of the library changes together: a row, the op that
 * sends it, and the binding that says whether one is owed (`store/queue.ts`).
 */
export const writerTables = (db: MemoriamDatabase): Tables => [
	db.notes,
	db.folders,
	db.opQueue,
	db.syncState,
	db.files,
];

/** The writers' tables, and the bytes sync keeps of the files beside the passages. */
export const libraryTables = (db: MemoriamDatabase): Tables => [...writerTables(db), db.fileBytes];

/**
 * Everything the library holds for a connection on this device: what it is let
 * go of the connection with. The prefs too, for the count of binds and unbinds
 * a decision made from a server's answer checks (`unbindLibrary`).
 */
export const connectionTables = (db: MemoriamDatabase): Tables => [...libraryTables(db), db.prefs];
