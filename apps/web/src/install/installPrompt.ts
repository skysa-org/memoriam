import { createStore } from '@skysa/client';

// docs/ARCHITECTURE.md#install-paths
interface InstallPromptEvent extends Event {
	readonly prompt: () => Promise<unknown>;
	readonly userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

type InstallState =
	| Readonly<{ kind: 'none' }>
	| Readonly<{ kind: 'ready'; install: () => Promise<'accepted' | 'dismissed'> }>
	| Readonly<{ kind: 'installed' }>;

export interface InstallPrompt {
	readonly state: () => InstallState;
	readonly subscribe: (changed: () => void) => () => void;
}

const NONE: InstallState = { kind: 'none' };
const INSTALLED: InstallState = { kind: 'installed' };

const isInstallPrompt = (event: Event): event is InstallPromptEvent =>
	'prompt' in event && typeof event.prompt === 'function' && 'userChoice' in event;

export const createInstallPrompt = (target: EventTarget | undefined): InstallPrompt => {
	const current = createStore<InstallState>(NONE);
	const become = current.set;

	target?.addEventListener('beforeinstallprompt', (event) => {
		if (!isInstallPrompt(event)) return;
		event.preventDefault();
		const install = async () => {
			become(NONE);
			await event.prompt();
			const { outcome } = await event.userChoice;
			if (outcome === 'accepted') become(INSTALLED);
			return outcome;
		};
		become({ kind: 'ready', install });
	});
	target?.addEventListener('appinstalled', () => {
		become(INSTALLED);
	});

	return {
		state: current.get,
		subscribe: current.subscribe,
	};
};

/** The page's own, listening from the moment `main.tsx` imports it. */
export const installPrompt = createInstallPrompt(
	typeof window === 'undefined' ? undefined : window
);
