import { cell } from '@skysa/storage';

import { createApp, envWarnings, misconfigured, parseEnv } from './index.js';
import { durableObjectRelay } from './relay.js';

export { ConnectionRelay } from './relay.js';

type AppOrError = ReturnType<typeof createApp> | Error;

const cache = cell<AppOrError | undefined>(undefined);

type WorkerEnv = Omit<Env, 'RELAY_HUB'> & { RELAY_HUB?: Env['RELAY_HUB'] };

const build = (env: WorkerEnv): AppOrError => {
	try {
		envWarnings(env).forEach((warning) => {
			console.warn(`Environment: ${warning}`);
		});
		const config = parseEnv(env);
		const hub = config.relay ? env.RELAY_HUB : undefined;
		if (config.relay && hub === undefined) {
			throw new Error(
				'Invalid environment:\n  RELAY: true, but the RELAY_HUB Durable Object binding ' +
					'is missing from wrangler.toml (docs/self-hosting.md)'
			);
		}
		return createApp({
			config,
			...(hub === undefined ? {} : { relay: durableObjectRelay(hub) }),
		});
	} catch (err) {
		return err instanceof Error ? err : new Error(String(err));
	}
};

const appFor = (env: WorkerEnv): AppOrError => {
	const cached = cache.current;
	if (cached !== undefined) return cached;

	const built = build(env);
	cache.current = built;
	return built;
};

/**
 * The default Worker entry: the only module in `apps/api` that reads the environment.
 * An operator who needs different behavior writes their own entry that imports
 * `createApp` and passes its own seams (docs/ARCHITECTURE.md#worker-entry).
 */
export default {
	fetch: (
		request: Request,
		env: WorkerEnv,
		ctx: ExecutionContext
	): Response | Promise<Response> => {
		const app = appFor(env);

		if (app instanceof Error) return misconfigured(app);
		return app.fetch(request, env, ctx);
	},
} satisfies ExportedHandler<WorkerEnv>;
