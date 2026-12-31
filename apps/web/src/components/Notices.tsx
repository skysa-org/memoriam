import { createContext, type ReactNode, useCallback, useContext, useMemo, useState } from 'react';

import { useTimeout } from '../framework/time.js';
import { t } from '../i18n/t.js';
import { useHold } from './hold.js';
import { overlaySlotRef } from './overlaySlot.js';
import { UndoNotice } from './UndoNotice.js';

// docs/ARCHITECTURE.md#notices-timing
export const TOAST_MS = 5_000;

export type ToastTone = 'info' | 'success' | 'error';

interface Undoable {
	readonly message: string;
	readonly undo: () => Promise<unknown>;
}

export interface Notices {
	/** Offer the way back from what was just done, in place of any offered before. */
	readonly offerUndo: (undoable: Undoable) => void;
	/** Say what happened, until it is dismissed or, for info and success, its time passes. */
	readonly tell: (message: string, tone?: ToastTone) => void;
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

interface ToastMessage {
	readonly key: number;
	readonly message: string;
	readonly tone: ToastTone;
}

const Toast = ({
	message,
	tone,
	onDismiss,
}: Readonly<{
	message: string;
	tone: ToastTone;
	onDismiss: () => void;
}>) => {
	const { held, holdProps } = useHold();
	useTimeout(tone === 'error' || held ? undefined : TOAST_MS, onDismiss);
	return (
		<div
			className="toast"
			data-toast-tone={tone}
			role={tone === 'error' ? 'alert' : 'status'}
			{...holdProps}
		>
			<span>{message}</span>
			<button type="button" className="ghost" onClick={onDismiss}>
				{t('common.dismiss')}
			</button>
		</div>
	);
};

export interface NoticesProviderProps {
	readonly children: ReactNode;
	/** What else floats over the screens, drawn in the same column as the toasts. */
	readonly overlays?: ReactNode;
}

export const NoticesProvider = ({ children, overlays }: NoticesProviderProps) => {
	const [offered, setOffered] = useState<Offered | null>(null);
	const [toast, setToast] = useState<ToastMessage | null>(null);

	const notices = useMemo<Notices>(
		() => ({
			offerUndo: (undoable) => {
				setOffered({ ...undoable, key: Date.now() });
			},
			tell: (message, tone = 'error') => {
				setToast((previous) => ({ key: (previous?.key ?? 0) + 1, message, tone }));
			},
		}),
		[]
	);

	const dismissOffered = useCallback(() => {
		setOffered(null);
	}, []);
	const dismissToast = useCallback(() => {
		setToast(null);
	}, []);

	return (
		<NoticesContext.Provider value={notices}>
			{children}
			<div ref={overlaySlotRef} className="overlays">
				<div className="toast-stack">
					{offered !== null && (
						<UndoNotice
							key={offered.key}
							message={offered.message}
							onUndo={() => {
								setOffered(null);
								offered.undo().catch(() => {
									setToast((previous) => ({
										key: (previous?.key ?? 0) + 1,
										message: t('shell.undo.failed'),
										tone: 'error',
									}));
								});
							}}
							onDismiss={dismissOffered}
						/>
					)}
					{toast !== null && (
						<Toast
							key={toast.key}
							message={toast.message}
							tone={toast.tone}
							onDismiss={dismissToast}
						/>
					)}
				</div>
				{overlays}
			</div>
		</NoticesContext.Provider>
	);
};
