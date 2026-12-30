import { type ApiClient, connectCodeHeldUntil, watchConnectCode } from '@skysa/client';
import { type ConnectGate, MAX_CONNECT_CODE } from '@skysa/protocol';
import { cell } from '@skysa/storage';
import { type ReactNode, useId, useMemo, useState, useSyncExternalStore } from 'react';

import { focusFirstOnMount, focusOnMount, useFocusable } from '../framework/focus.js';
import { useDue } from '../framework/time.js';
import { formatMoment } from '../i18n/dates.js';
import { t } from '../i18n/t.js';
import { askAbout } from '../sync/connectCode.js';

// docs/ARCHITECTURE.md#gate-screen
type Client = Pick<ApiClient, 'checkConnectCode'>;

const storedUntil = (): number | undefined => connectCodeHeldUntil(Number.NEGATIVE_INFINITY);

const useHeldUntil = (): number | undefined => {
	const stored = useSyncExternalStore(watchConnectCode, storedUntil);
	const ended = useDue(stored);
	return ended ? undefined : stored;
};

const CodeForm = ({
	label,
	client,
	onAccepted,
	onCancel,
	focused,
}: Readonly<{
	label: string;
	client: Client;
	onAccepted: () => void;
	onCancel: (() => void) | undefined;
	focused: boolean;
}>) => {
	const id = useId();
	const { ref: attachField } = useFocusable<HTMLInputElement>({
		onMount: focused ? 'focus' : undefined,
	});
	const [code, setCode] = useState('');
	const [checking, setChecking] = useState(false);
	const [problem, setProblem] = useState<string | undefined>(undefined);
	const blank = code.trim() === '';
	return (
		<form
			className="field-row"
			onSubmit={(event) => {
				event.preventDefault();
				if (blank || checking) return;
				setChecking(true);
				setProblem(undefined);
				void askAbout(client, code).then((said) => {
					setChecking(false);
					setProblem(said);
					if (said === undefined) {
						setCode('');
						onAccepted();
					}
				});
			}}
		>
			<label htmlFor={id}>{label}</label>
			<input
				id={id}
				ref={attachField}
				className="field"
				value={code}
				readOnly={checking}
				maxLength={MAX_CONNECT_CODE}
				autoComplete="one-time-code"
				autoCapitalize="off"
				autoCorrect="off"
				spellCheck={false}
				aria-invalid={problem === undefined ? undefined : true}
				aria-describedby={`${id}-said`}
				onChange={(event) => {
					setCode(event.target.value);
					setProblem(undefined);
				}}
			/>
			<div className="form-actions">
				<button type="submit" className="button" disabled={blank}>
					{checking ? t('sync.gate.code.checking') : t('sync.gate.code.use')}
				</button>
				{onCancel !== undefined && (
					<button
						type="button"
						className="button ghost"
						disabled={checking}
						onClick={onCancel}
					>
						{t('common.cancel')}
					</button>
				)}
			</div>
			<p
				id={`${id}-said`}
				className={problem === undefined ? undefined : 'field-problem'}
				role="status"
			>
				{problem}
			</p>
		</form>
	);
};

type FocusTo = Readonly<{ to: 'buttons' | 'field' | 'opener' }>;

type FocusRef<T extends HTMLElement> = (element: T | null) => void;

const once = <T extends HTMLElement>(move: FocusRef<T>): FocusRef<T> => {
	const moved = cell(false);
	return (element) => {
		if (element === null || moved.current) return;
		moved.current = true;
		move(element);
	};
};

const useStepFocus = (
	focus: FocusTo | undefined
): Readonly<{
	buttons: FocusRef<HTMLDivElement> | undefined;
	opener: FocusRef<HTMLButtonElement> | undefined;
}> =>
	useMemo(
		() => ({
			buttons: focus?.to === 'buttons' ? once(focusFirstOnMount) : undefined,
			opener: focus?.to === 'opener' ? once(focusOnMount) : undefined,
		}),
		[focus]
	);

const CodeLine = ({
	label,
	until,
	opener,
	onClick,
}: Readonly<{
	label: string;
	until: number | undefined;
	opener?: FocusRef<HTMLButtonElement> | undefined;
	onClick: () => void;
}>) => (
	<p className="field-hint">
		{until !== undefined && (
			<>{t('sync.gate.code.accepted', { label, time: formatMoment(until) })} </>
		)}
		<button
			ref={opener}
			type="button"
			className="button ghost"
			aria-label={
				until === undefined ? undefined : t('sync.gate.code.changeLabel', { label })
			}
			onClick={onClick}
		>
			{until === undefined ? t('sync.gate.code.enter') : t('sync.gate.code.change')}
		</button>
	</p>
);

/**
 * The operator's gate in front of `children`, the connect buttons; the buttons
 * as they are where there is none. `enterCode` opens it at the code's field,
 * focused, as the operator's page asked (`?enter=code`).
 */
export const SyncGate = ({
	gate,
	client,
	enterCode = false,
	children,
}: Readonly<{
	gate: ConnectGate | undefined;
	client: Client;
	enterCode?: boolean;
	children: ReactNode;
}>) => {
	const asked = gate?.connectCode;
	const until = useHeldUntil();
	const [shown, setShown] = useState(false);
	const [changing, setChanging] = useState(() => enterCode && until !== undefined);
	const [focus, setFocus] = useState<FocusTo | undefined>(() =>
		enterCode ? { to: 'field' } : undefined
	);
	const { buttons: buttonsMove, opener: openerMove } = useStepFocus(focus);
	if (gate === undefined) return children;
	const held = asked !== undefined && until !== undefined;
	const required = asked?.required === true;
	const fieldOpen = asked !== undefined && (changing || (!held && !shown));
	const showing = !fieldOpen && (held || shown);
	const step = (): ReactNode => {
		if (asked === undefined) return null;
		if (fieldOpen) {
			return (
				<CodeForm
					label={asked.label}
					client={client}
					onAccepted={() => {
						setChanging(false);
						setFocus({ to: 'buttons' });
					}}
					onCancel={
						changing
							? () => {
									setChanging(false);
									setFocus({ to: 'opener' });
								}
							: undefined
					}
					focused={focus?.to === 'field'}
				/>
			);
		}
		return (
			<CodeLine
				label={asked.label}
				until={until}
				opener={openerMove}
				onClick={() => {
					if (held) setChanging(true);
					setShown(false);
					setFocus({ to: 'field' });
				}}
			/>
		);
	};
	return (
		<>
			<p>{gate.message}</p>
			<p>
				<a href={gate.action.url} rel="noreferrer">
					{gate.action.label}
				</a>
			</p>
			{step()}
			{showing ? (
				<div ref={buttonsMove} tabIndex={-1}>
					{children}
				</div>
			) : (
				!required &&
				!changing && (
					<div className="form-actions">
						<button
							type="button"
							className="button ghost"
							onClick={() => {
								setShown(true);
								setFocus({ to: 'buttons' });
							}}
						>
							{t('sync.gate.alreadyHave')}
						</button>
					</div>
				)
			)}
		</>
	);
};

/**
 * The operator's code beside `children`, Connect again, where the library must
 * be connected again (docs/ARCHITECTURE.md §10, "Connecting"): offered, never
 * asked for first, even where the gate requires one, since connecting again
 * stays out from behind the gate. It is how a policy that let the account in
 * by one code is given another without disconnecting first. No message and no
 * link: the account was let in once. Closed until asked for, with Cancel back
 * to where it was opened from; Connect again is hidden while it is open, as
 * the gate hides its buttons, since a connect sends the code held. Connect
 * again comes first, so the line under it does not move it from under a
 * pointer as `/config` answers; where no code is asked for, or `/config` has
 * not answered, it is drawn alone, as the same button, so the focus stays.
 * `enterCode` opens the field, focused, as the operator's page asked.
 */
export const CodeBeside = ({
	asked,
	client,
	enterCode = false,
	children,
}: Readonly<{
	asked: ConnectGate['connectCode'];
	client: Client;
	enterCode?: boolean;
	children: ReactNode;
}>) => {
	const until = useHeldUntil();
	const [open, setOpen] = useState(enterCode);
	const [focus, setFocus] = useState<FocusTo | undefined>(() =>
		enterCode ? { to: 'field' } : undefined
	);
	const { buttons: buttonsMove, opener: openerMove } = useStepFocus(focus);
	const ask = () => {
		setOpen(true);
		setFocus({ to: 'field' });
	};
	const step = (code: NonNullable<ConnectGate['connectCode']>): ReactNode => {
		if (open) {
			return (
				<CodeForm
					label={code.label}
					client={client}
					onAccepted={() => {
						setOpen(false);
						setFocus({ to: 'buttons' });
					}}
					onCancel={() => {
						setOpen(false);
						setFocus({ to: 'opener' });
					}}
					focused={focus?.to === 'field'}
				/>
			);
		}
		return <CodeLine label={code.label} until={until} opener={openerMove} onClick={ask} />;
	};
	return (
		<>
			{!open && (
				<div ref={buttonsMove} tabIndex={-1}>
					{children}
				</div>
			)}
			{asked !== undefined && step(asked)}
		</>
	);
};
