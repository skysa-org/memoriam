// docs/ARCHITECTURE.md#zod-jitless
import './jitless.js';
import './styles/index.css';
// docs/ARCHITECTURE.md#install-paths
import './install/installPrompt.js';

import { api, makeWayWhenAsked, updateChannel } from '@skysa/client';
import { RouterProvider } from '@tanstack/react-router';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';

import { startBackground } from './background.js';
import { StaleTabGate } from './components/shell/StaleTabGate.js';
import { createAppRouter } from './router.js';
import { askAgain, codeWasRefused, dropRefusedCode } from './sync/connectCode.js';
import { connectReturn } from './sync/connectReturn.js';
import { syncScheduler } from './sync/runtime.js';

connectReturn.take(window.location, window.history, codeWasRefused);
void askAgain(api, { refused: connectReturn.peek()?.outcome === 'refused' });
dropRefusedCode(connectReturn.peek());

const router = createAppRouter();

// docs/ARCHITECTURE.md#boot-order
syncScheduler.start();
makeWayWhenAsked(syncScheduler, updateChannel());
startBackground();

const rootElement = document.getElementById('root');
if (!rootElement) throw new Error('#root is missing from index.html');

createRoot(rootElement).render(
	<StrictMode>
		<StaleTabGate>
			<RouterProvider router={router} />
		</StaleTabGate>
	</StrictMode>
);
