import { ENTITLEMENT_CODES, type EntitlementCode } from '@skysa/protocol';
import { cell } from '@skysa/storage';

// docs/ARCHITECTURE.md#connect-return
const CONNECT_OUTCOMES = ['ok', 'denied', 'failed', 'partial', 'refused', 'expired'] as const;

export type ConnectOutcome = (typeof CONNECT_OUTCOMES)[number];

/** How a connect went, and for a refusal, the kind of no where the policy gave one. */
export type Returned = Readonly<{
	outcome: ConnectOutcome;
	code?: EntitlementCode;
	/** A refusal decided, as the app loaded, to be about the code typed into the gate. */
	aboutCode?: true;
}>;

const PARAM = 'connect';
const CODE = 'code';

const SETTINGS_HASH = '#/settings';

/**
 * The outcome an address carries, and the address without it, at Settings.
 * Nothing for an address that carries none. One that carries something else
 * — a hand-typed `?connect=yes` — is taken out all the same, and says nothing;
 * so is a `code` that is not one of the policy's kinds, which leaves the
 * refusal said without one.
 */
export const readConnectReturn = (
	href: string
): Readonly<{ returned: Returned | undefined; href: string }> | undefined => {
	const url = new URL(href);
	if (!url.searchParams.has(PARAM)) return undefined;
	const value = url.searchParams.get(PARAM);
	const code = ENTITLEMENT_CODES.find((kind) => kind === url.searchParams.get(CODE));
	const outcome = CONNECT_OUTCOMES.find((each) => each === value);
	const rest = new URLSearchParams(
		[...url.searchParams].filter(([key]) => key !== PARAM && key !== CODE)
	).toString();
	return {
		returned:
			outcome === undefined
				? undefined
				: { outcome, ...(outcome === 'refused' && code !== undefined ? { code } : {}) },
		href: `${url.origin}${url.pathname}${rest === '' ? '' : `?${rest}`}${SETTINGS_HASH}`,
	};
};

export interface ConnectReturn {
	/**
	 * Read the outcome out of the address and take it out, in place: no entry is
	 * added to the history. Before the router is made.
	 */
	readonly take: (
		location: Pick<Location, 'href'>,
		history: Pick<History, 'replaceState'>,
		aboutCode?: (code: EntitlementCode | undefined) => boolean
	) => void;
	/** The outcome waiting to be shown, if any. */
	readonly peek: () => Returned | undefined;
	/** It has been shown. */
	readonly forget: () => void;
}

export const createConnectReturn = (): ConnectReturn => {
	const held = cell<Returned | undefined>(undefined);
	return {
		take: (location, history, aboutCode = () => false) => {
			const read = readConnectReturn(location.href);
			if (read === undefined) return;
			history.replaceState(null, '', read.href);
			const { returned } = read;
			if (returned === undefined) return;
			held.current =
				returned.outcome === 'refused' && aboutCode(returned.code)
					? { ...returned, aboutCode: true }
					: returned;
		},
		peek: () => held.current,
		forget: () => {
			held.current = undefined;
		},
	};
};

/** The page's own. */
export const connectReturn = createConnectReturn();
