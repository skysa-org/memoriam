import { createContext, Fragment, type ReactNode, useContext } from 'react';

import { db as appDb, type MemoriamDatabase } from './db.js';

// docs/ARCHITECTURE.md#local-store-and-the-app
const DatabaseContext = createContext<MemoriamDatabase>(appDb);

/**
 * What it holds is drawn afresh for another database, by its name (one name,
 * one database): a hook's answers were read from the one before, and none of
 * them is checked against which database it came from.
 */
export const DatabaseProvider = ({
	db,
	children,
}: {
	db: MemoriamDatabase;
	children: ReactNode;
}) => (
	<DatabaseContext.Provider value={db}>
		<Fragment key={db.name}>{children}</Fragment>
	</DatabaseContext.Provider>
);

/** The database the component is drawn over: the app's, outside a provider. */
export const useDb = (): MemoriamDatabase => useContext(DatabaseContext);
