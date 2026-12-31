import { createContext, type ReactNode, useContext } from 'react';
import { createPortal } from 'react-dom';

const ModalHostContext = createContext<HTMLElement | null>(null);

/**
 * Where a dialog drawn over everything is put: the element given here, or the
 * page's body where none is. The stale-tab gate gives its own, so what it makes
 * inert takes the dialogs with it, and its notice, drawn after, is over them.
 */
export const ModalHost = ModalHostContext.Provider;

/** Draws a dialog into the host above it (`ModalHost`), out of the screen's own boxes. */
export const InModalHost = ({ children }: Readonly<{ children: ReactNode }>) =>
	createPortal(children, useContext(ModalHostContext) ?? document.body);
