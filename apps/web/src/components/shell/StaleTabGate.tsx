import { type ReactNode, useCallback, useState, useSyncExternalStore } from 'react';

import { focusOnMount } from '../../framework/focus.js';
import { t } from '../../i18n/t.js';
import { subscribeTabState, tabState } from '../../store/staleTab.js';
import { InOverlays } from '../overlaySlot.js';
import { ModalHost } from '../ui/modalHost.js';

/**
 * The app, and in front of it the two things `store/staleTab.ts` can have to
 * say. Separate from `UpdatePrompt`, which offers a new build the user may
 * decline: neither of these can be put off, because in both the store under the
 * app is not there to read or write.
 *
 * Out of date blocks rather than asks. The connection is closed for good, so
 * every save from here on fails, and a screen that still took typing would be
 * taking work it cannot keep. The app underneath is made inert rather than
 * unmounted, so what was on screen can still be read behind the notice.
 *
 * Inert also stops selection, and that is the one thing the block must not cost.
 * Held edits were flushed before the connection closed (`beforeClosing`), but a
 * flush can fail — a passage being edited may not have been saved. So the
 * notice can be put aside for that: the app comes back, selectable, under a
 * bar that goes on saying it cannot save.
 */
export const StaleTabGate = ({
	children,
	reload = () => {
		window.location.reload();
	},
}: {
	children: ReactNode;
	reload?: () => void;
}) => {
	const state = useSyncExternalStore(subscribeTabState, tabState);
	const [copying, setCopying] = useState(false);
	const [dialogs] = useState(() => document.createElement('div'));
	const holdDialogs = useCallback(
		(gate: HTMLElement | null) => {
			gate?.append(dialogs);
			return () => {
				dialogs.remove();
			};
		},
		[dialogs]
	);
	const blocked = state === 'stale' && !copying;

	return (
		<>
			<div ref={holdDialogs} className="tab-gate" inert={blocked}>
				<ModalHost value={dialogs}>{children}</ModalHost>
			</div>
			{state === 'stale' && copying && (
				<InOverlays>
					<div className="update-prompt tab-stale-bar" role="alert">
						<span>{t('shell.staleTab.cannotSave')}</span>
						<button type="button" onClick={reload}>
							{t('common.reload')}
						</button>
					</div>
				</InOverlays>
			)}
			{blocked && (
				<div className="tab-notice-backdrop">
					<div
						className="tab-notice"
						role="alertdialog"
						aria-modal="true"
						aria-labelledby="tab-notice-title"
						aria-describedby="tab-notice-text"
					>
						<h2 id="tab-notice-title">{t('shell.staleTab.title')}</h2>
						<p id="tab-notice-text">{t('shell.staleTab.text')}</p>
						<div className="tab-notice-actions">
							<button ref={focusOnMount} type="button" onClick={reload}>
								{t('common.reload')}
							</button>
							<button
								type="button"
								onClick={() => {
									setCopying(true);
								}}
							>
								{t('shell.staleTab.copyFirst')}
							</button>
						</div>
					</div>
				</div>
			)}
			{state === 'waiting' && (
				<InOverlays>
					<div className="update-prompt" role="status">
						<span>{t('shell.staleTab.waiting')}</span>
					</div>
				</InOverlays>
			)}
		</>
	);
};
