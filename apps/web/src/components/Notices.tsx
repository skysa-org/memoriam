import { createContext, type ReactNode, useCallback, useContext, useMemo, useState } from 'react';

import { t } from '../i18n/t.js';
import { UndoNotice } from './UndoNotice.js';

// docs/ARCHITECTURE.md#notices-timing
interface Undoable {
	readonly message: string;
	readonly undo: () => Promise<unknown>;
}

export interface Notices {
	/** Offer the way back from what was just done, in place of any offered before. */
	readonly offerUndo: (undoable: Undoable) => void;
	/** Say what went wrong, until it is dismissed. */
	readonly tell: (problem: string) => void;
}

const NoticesContext = createContext<Notices | undefined>(undefined);

export const useNotices = (): Notices => {
	const notices = useContext(NoticesContext);
	if (notices === undefined) throw new Error('useNotices needs a NoticesProvider above it');
	return notices;
};

interface Offered extends Undoable {
	readonly key: number;
}

export const NoticesProvider = ({ children }: { children: ReactNode }) => {
	const [offered, setOffered] = useState<Offered | null>(null);
	const [problem, setProblem] = useState<string | null>(null);

	const notices = useMemo<Notices>(
		() => ({
			offerUndo: (undoable) => {
				setOffered({ ...undoable, key: Date.now() });
			},
			tell: setProblem,
		}),
		[]
	);

	const dismissOffered = useCallback(() => {
		setOffered(null);
	}, []);
	const dismissProblem = useCallback(() => {
		setProblem(null);
	}, []);

	return (
		<NoticesContext.Provider value={notices}>
			{children}
			<div className="toast-stack">
				{offered !== null && (
					<UndoNotice
						key={offered.key}
						message={offered.message}
						onUndo={() => {
							setOffered(null);
							offered.undo().catch(() => {
								setProblem(t('shell.undo.failed'));
							});
						}}
						onDismiss={dismissOffered}
					/>
				)}
				{problem !== null && (
					<div className="toast" data-toast-tone="error" role="alert">
						<span>{problem}</span>
						<button type="button" className="ghost" onClick={dismissProblem}>
							{t('common.dismiss')}
						</button>
					</div>
				)}
			</div>
		</NoticesContext.Provider>
	);
};
