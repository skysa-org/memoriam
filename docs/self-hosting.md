# Self-hosting memoriam

Sync is optional, and needs a server only to connect storage. Everything here runs on your own
Cloudflare account: one Worker serves the app and `/api`, and a D1 database holds the connections.
`apps/api/wrangler.toml` carries placeholders, and `.dev.vars.example` lists every key.

The Worker connects an account through OAuth, keeps its refresh token encrypted, and mints access
tokens for the devices connected to it. It never sees a passage: those go straight from the browser
to the storage provider. It is the shared kit's server behind this app's own entry
(`docs/ARCHITECTURE.md` §10, "The server"). It runs no WebDAV. By default every account that
connects may sync, and a device finds another's changes the next time it syncs:
[Restricting who can sync](#restricting-who-can-sync) and
[Instant updates between devices](#instant-updates-between-devices-optional) say how to change
either.

Budget about fifteen minutes, plus however long the provider app registration takes. Dropbox is
minutes; Google is the longest.

> **Run every command below from the repository root.** `wrangler` is a dependency of `apps/api`
> and not of the root, which is why the commands reach it as
> `pnpm --filter @memoriam/api exec wrangler` rather than by changing directory. Running
> `pnpm run deploy` from inside `apps/api` gets that package's own `deploy`, which does not build
> the app first. `deploy` is also one of pnpm's own commands, so the `run` is required.

## What you need

- A **Cloudflare account**. Workers Free is enough for personal use; see [Cost](#cost) before
  running an instance for other people.
- **Node 22.22.2 or later and pnpm 10** (`corepack enable`).
- **An app registration at each storage provider you want to offer**, named "memoriam". Every
  OAuth provider needs its own, which is why `ENABLED_PROVIDERS` defaults to `dropbox` alone.
- A **domain** on Cloudflare, if you want something other than
  `<worker>.<subdomain>.workers.dev`.

## 1. Clone and configure

```bash
git clone <this repository's URL> memoriam
cd memoriam
pnpm install
cp .dev.vars.example apps/api/.dev.vars
```

Fill in `apps/api/.dev.vars`. `.dev.vars.example` documents every key, including the exact
redirect URI, scopes and account types each provider wants.

- **`ENABLED_PROVIDERS`** is any of `dropbox`, `onedrive` and `gdrive`, comma-separated. Listing a
  provider commits the deployment to having its credentials: the Worker **refuses to boot**
  without them, rather than starting up and failing at the first connect.
- **`SECRETS_KEY`** is 32 random bytes, base64: `openssl rand -base64 32`. A value that does not
  decode to exactly 32 bytes is refused at boot.

## 2. Register the provider apps

The full instructions for each are in [`.dev.vars.example`](../.dev.vars.example), next to the
keys they fill in. In summary:

| Provider | Where | The thing people get wrong |
|---|---|---|
| **Dropbox** | App Console → Scoped access, App folder | The app name is **permanent** and must be `memoriam` |
| **OneDrive** | Entra app registration | The display name must be `memoriam`, and the platform **Web**, not SPA: the exchange happens on the server, with the secret |
| **Google Drive** | Cloud console → OAuth client, Web application | Testing status caps you at 100 test users and expires refresh tokens after 7 days |

The names matter. Dropbox and OneDrive name the app folder in the user's storage after the app,
and memoriam looks for its library in a folder called `memoriam`.

Each redirect URI is `<APP_ORIGIN>/api/auth/connect/<provider>/callback`, so they all change when
you move from `http://localhost:5173` to your real domain. Register both if you want to keep
developing against the same app.

### Google Drive, in more detail

- **Use a Cloud project of its own.** Disconnecting revokes the grant at Google, and Google's
  revoke takes every scope the user granted to the whole project, from every client in it.
- **Consent screen.** App name "memoriam". Scopes `openid`, `email` and
  `https://www.googleapis.com/auth/drive.file`. `drive.file` reaches only files the app made, and
  is not a sensitive scope.
- **The Drive API** has to be enabled in the project.
- **Leaving Testing.** While the app is in Testing, only listed test users can connect, and every
  refresh token expires after 7 days: each device is asked to connect again once a week. Publish
  the app to production to lift both. With only non-sensitive scopes, publishing needs no
  verification; brand verification only puts the app's name and logo on the consent screen.

## 3. Run it locally first

```bash
pnpm db:migrate       # create and migrate the local D1 database
pnpm --filter @memoriam/web run build
pnpm dev              # Vite on :5173, wrangler dev on :8787
```

Vite passes `/api` to the Worker, so the app and the API share an origin, as they do in
production, where one Worker serves both. `wrangler dev` serves the built app as well, which is
why the web app is built first.

Connect an account and add a passage. If it syncs here, the only things left that can be wrong in
production are the origin, the secrets and the database.

## 4. Create the D1 database

```bash
pnpm --filter @memoriam/api exec wrangler login
pnpm --filter @memoriam/api exec wrangler d1 create memoriam
```

That prints a `database_id`. Put it in `apps/api/wrangler.toml`, replacing the placeholder:

```toml
[[d1_databases]]
binding = "DB"
database_name = "memoriam"
database_id = "paste-it-here"
```

This is the one edit to a tracked file that self-hosting requires. It is not a secret: it names a
database only your account can reach.

## 5. Set the secrets

`.dev.vars` is for local development, and is gitignored. A deployed Worker reads its secrets from
Cloudflare, so set each one:

```bash
w() { pnpm --filter @memoriam/api exec wrangler "$@"; }

w secret put APP_ORIGIN               # https://memoriam.example.com
w secret put SECRETS_KEY
w secret put DROPBOX_CLIENT_ID
w secret put DROPBOX_CLIENT_SECRET
# …and the pair for each other provider in ENABLED_PROVIDERS
```

**`APP_ORIGIN` has no default, and the Worker will not boot without it.** Every OAuth redirect URI
is derived from it, and a wrong guess would send users' consent somewhere that is not you.

`ENABLED_PROVIDERS` is not a secret, and lives in `[vars]` in `apps/api/wrangler.toml`. Edit it
there.

`SECRETS_KEY_ID` defaults to `k1`, and only needs setting when you rotate `SECRETS_KEY`, which is
what it is for. `MICROSOFT_TENANT` defaults to `common`, and only needs setting for a
single-tenant Entra registration. It is set as a secret like the rest, since `wrangler.toml` has
no `[vars]` entry for it.

Treat `SECRETS_KEY` like the database itself: it encrypts every stored refresh token, and whoever
holds both holds every account connected to the instance.

## 6. Deploy

```bash
pnpm --filter @memoriam/api exec wrangler d1 migrations apply memoriam --remote
pnpm run deploy
```

`pnpm run deploy` builds the core package, then the web app, then the Worker, then deploys. The
order matters, and so does being at the repository root.

Migrations are separate from deploys on purpose.
`pnpm --filter @memoriam/api run deploy:migrate` does both, in order, when you want them together.

For a custom domain, add a route in the Cloudflare dashboard (Workers → your Worker → Settings →
Domains & Routes). Then make `APP_ORIGIN` match it exactly, scheme and all, and add the matching
redirect URIs at each provider.

The app is served with `Strict-Transport-Security: max-age=63072000`: a browser that has loaded it
once will not reach that host over plain HTTP again for two years. It says nothing about your
other hosts, on purpose. If every subdomain under the one you serve from is yours to commit to
HTTPS, add `; includeSubDomains` to that line in `apps/web/public/_headers` before you deploy.
`apps/web/tests/csp.test.ts` holds the default, and will fail on your fork once you change it, so
change its assertion with it.

## 7. Check it

- `curl https://memoriam.example.com/api/config` answers the providers you enabled.
- Connecting an account goes to the provider and comes back to `?connect=ok`.
- A passage appears in the app folder in your storage within a few seconds.
- `wrangler tail` shows no errors. No passage ever appears in the logs, because none ever reaches
  the Worker.

## Cost

Workers Free is enough for one person. The Worker is only involved in connecting an account and in
minting access tokens, never in reading or writing a passage, so a browser costs it tens of
requests a day against a limit of 100,000. Static assets are free and unlimited on both plans.

Running an instance for other people, two things to know:

- **Free stops at 100,000 requests a day, until 00:00 UTC**, which would stop token refresh for
  every user at once. Workers Paid bills per request instead, lifts the CPU limit, and keeps logs
  for longer. `wrangler.toml` already sets `limits.cpu_ms = 50` to cap runaway cost; it is
  harmless on Free.
- **Back up D1**, with `wrangler d1 export` on a schedule. The database holds encrypted refresh
  tokens and connection metadata. It never holds a passage: those are in the user's own storage
  and their browser.

Check Cloudflare's own pricing pages before relying on any of this.

## Throttling

By default nothing is throttled. The three requests that make the Worker call a provider
(starting a connect, its callback, and minting a token) can be limited through a `RateLimiter` of
your own, passed to `createApp`:

```ts
import { createApp, parseEnv, type RateLimiter } from '@memoriam/api';
```

It is asked with a key such as `connect:<address>` or `token:<connection>`, and answers whether
the request may go ahead, with a `retryAfter` in seconds when it may not. That goes in a Worker
entry of your own: copy `apps/api/src/worker.ts`, pass `rateLimiter` to its `createApp`, and
point `main` in `wrangler.toml` at your copy.

## Restricting who can sync

By default every account that connects may sync. To choose which ones, give `createApp` an
`EntitlementProvider` of your own. It is asked when an account connects and each time a device mints
a token. It can say no with a `reason` in your words and a `code` from a fixed list: `not_allowed`,
`lapsed` or `limit_reached`.

The app words a refusal by its code in both places it can come. Your `reason` reaches only one of
them: Settings, for a library already syncing with an account that is refused a token later. An
account refused as it first connects sees only the code's wording, because that refusal comes back
in a URL, and a URL does not carry free text. The kit's
[ARCHITECTURE §6](https://github.com/skysa-org/skysa-kit/blob/main/docs/ARCHITECTURE.md#backend),
"Entitlement seam", has the details.

Give it a `gate` too, and Settings shows your message and one link where the connect buttons are,
before a provider's consent screen ends in a refusal, with an "Already have access?" button that
shows the buttons. Showing them grants nothing, because your policy still decides. A library already
syncing that your policy later refuses shows your link beside the refusal.

```ts
import type { EntitlementProvider } from '@memoriam/api';

const invited = new Set(['dbid:AAH4f99T0taONIb-OurWxbNQ6ywGRopQngc']);

export const entitlements: EntitlementProvider = {
	check: ({ accountId }) =>
		Promise.resolve(
			invited.has(accountId)
				? { allowed: true }
				: { allowed: false, code: 'not_allowed', reason: 'This server syncs invited accounts.' }
		),
	gate: {
		message: 'This server syncs invited accounts only.',
		action: { label: 'Ask for an invite', url: 'https://example.com/invite' },
	},
};
```

A gate can ask for a code as well, when your policy lets accounts in by something other than the
account itself: an invite, or a code your own page sends to someone who has paid. Give it
`connectCode: { label: 'Invite code' }` and Settings shows a field under that label where the gate
is. Add `required: true` and the connect buttons wait for a code your policy has accepted, with no
"Already have access?". A gate that asks for a code needs `checkCode` beside it, which the app asks
as the code is used, so a wrong one is said at once rather than after the provider's consent screen;
it answers how many seconds the app should keep the code (at most a year), or why not. That is
advice: whatever the app kept reaches your policy again at the callback, as
`check(subject, { connectCode })`, trimmed, at most 256 characters, and never blank, and that is
where it decides. `/token` does not pass it, so a policy that accepts a code has to remember the
account it let in:

```ts
export const entitlements: EntitlementProvider = {
	check: async ({ provider, accountId }, context) => {
		if (await admitted(provider, accountId)) return { allowed: true };
		if (context?.connectCode !== undefined && (await redeem(context.connectCode))) {
			await admit(provider, accountId);
			return { allowed: true };
		}
		return { allowed: false, code: 'not_allowed' };
	},
	checkCode: async (code) =>
		(await isOpen(code))
			? { accepted: true, expiresIn: 15 * 60 }
			: { accepted: false, reason: 'That invite code is not valid.' },
	gate: {
		message: 'This server syncs invited accounts only.',
		action: { label: 'Ask for an invite', url: 'https://example.com/invite' },
		connectCode: { label: 'Invite code' },
	},
};
```

`admitted`, `redeem`, `admit` and `isOpen` are yours: somewhere your Worker keeps what it has let
in. `checkCode` only reads; the callback is where an invite is spent. The app words a plain refusal
to a connect that carried a code as "Nothing was connected: the code you entered was not accepted."

An accepted answer may also carry `hold`: something the app keeps and sends in place of what was
typed, with connects and to `checkCode`, for `expiresIn`. An invite that becomes a pass for the
device it was typed on is one use: the invite is good once, briefly, and the pass, which your Worker
issues and can check without keeping, lets that device connect again later without another invite.
The app never shows a held value, and asks about it again as it loads, at most once an hour, keeping
what you answer (a fresh `hold` keeps a pass alive while the device is used) and letting it go if
you refuse it. Don't have a fresh `hold` end the one it replaces: two tabs loading together can
leave the earlier one held. A held value is a bearer: anyone who copies it out of the browser can
use it as that device would, until your policy stops taking it.

This goes in a Worker entry of your own. Copy `apps/api/src/worker.ts`, change its
`createApp({ … })` call to pass `entitlements` as well, and point `main` in `wrangler.toml` at your
copy. Beside the original in `apps/api/src`, its relative imports work as they are. Anywhere else,
import `createApp`, `parseEnv`, `envWarnings` and `misconfigured` from `@memoriam/api` instead,
`ConnectionRelay` and `durableObjectRelay` from `@memoriam/api/relay`, and `cell` from the kit's
`@skysa/storage`. Keep the copy's `export { ConnectionRelay }` whether or not you run the relay:
`wrangler.toml` binds that class, and a deploy whose entry does not export it is refused. The stock
entry never sets a gate.

Keep the copy's `try`/`catch`. `createApp` checks the gate and throws on any of these:

- a message that is blank or over 500 characters;
- a label that is blank or over 40 characters;
- a link that is not an `https:` URL, or is over 2048 characters;
- a code field whose label is blank or over 40 characters;
- a code field without `checkCode`.

The entry then logs the problem and answers `server_misconfigured`, rather than showing a broken
link to your users. The link is served in its normalized form, so `https:example.com` goes out as
`https://example.com/`.

## Instant updates between devices (optional)

Off by default. With it off, a device finds another device's practice and edits the next time it
syncs: within a minute while the app is open, and at once when it is brought back to the front. With
it on, it finds them within a second or two of their being sent. A device that has just sent its
changes says so over a WebSocket to the Worker, and the Worker tells the account's other devices,
which then sync. Practice is sent within a minute of a pass (`docs/ARCHITECTURE.md` §10, "Push
timing"), so the relay makes that minute the wait, rather than that minute and the other device's
next sync.

**What it costs you in privacy terms.** No passage and no file name passes through it: the message
is "something changed", nothing else. But the Worker does learn *when* each connected account is
practiced or edited, and from which device, which it otherwise would not: without it, it sees a
token refresh about once an hour. Nothing per message is logged by the app; Cloudflare's own request
logs record each socket being opened. Tell your users if that matters to them.

**What it costs in requests.** Each device opens a socket each time the app comes to the front: a
ticket request, the upgrade, and a Durable Object request. Roughly 80 Worker requests per active
user per day, plus a few hundred WebSocket messages billed at 20:1 as Durable Object requests. A
browser whose security policy refuses the socket (`apps/web/public/_headers` says which) asks for
a ticket again each time the app comes to the front, and up to once a minute while it is in view:
up to 60 Worker requests an hour for each open window
([skysa-org/skysa-kit#22](https://github.com/skysa-org/skysa-kit/issues/22)).

- On **Workers Paid** that is about $0.0007 per active user per month (Cloudflare's published
  prices, 2026-10).
- On **Workers Free** the cost is the daily cap instead. 80 requests per user per day against
  100,000, shared with token refresh, puts an instance with a thousand daily users most of the way
  to the cap, and at the cap, sync stops for everyone until 00:00 UTC. For more than a handful of
  people, turn this on only on Paid. Durable Objects themselves are available on Free.

**Turning it on.** The Durable Object it needs (`ConnectionRelay`, bound as `RELAY_HUB`) is already
declared in `wrangler.toml`, so there is nothing to create. Set `RELAY = "true"` in `[vars]` in
`wrangler.toml`, deploy, and check:

```sh
curl -s https://memoriam.example.com/api/config
# … "relay":true …
```

Apps open at the time pick it up the next time they load. Polling carries on as before: the relay
hears nothing about edits made in the folder by other tools, such as the provider's own app, and a
device whose socket has dropped still syncs. Locally, put `RELAY="true"` in `apps/api/.dev.vars`.

**Turning it off** is `RELAY = "false"` and a deploy. The class can stay declared; an object nothing
addresses costs nothing. To remove it entirely, delete the `[[durable_objects.bindings]]` block and
add a migration that deletes the class, then deploy:

```toml
[[migrations]]
tag = "v2"
deleted_classes = ["ConnectionRelay"]
```

The `[[migrations]]` block with `tag = "v1"` stays: Cloudflare applies migrations in order and
remembers which it has.

## Updating

```bash
git pull
pnpm install
pnpm --filter @memoriam/api exec wrangler d1 migrations apply memoriam --remote
pnpm run deploy
```

Deploy from a release tag rather than from `main`. Each release's notes say whether it carries a
migration. The security of your instance is the security of the commit you deployed: see
[`SECURITY.md`](../SECURITY.md).

The D1 migrations come with the server, in the shared kit's `@skysa/server`, which `pnpm install`
puts at `apps/api/node_modules/@skysa/server/migrations`. `apps/api/wrangler.toml` points
`migrations_dir` there. A `wrangler.toml` of your own points it at that folder, from wherever your
file is. A table of your own, for a rate limiter say, goes in a database of your own:
`wrangler d1 migrations create` against this one would write its migration into `node_modules`,
where the next install removes it.

### A database from before the kit

Before the server was the kit's, this repository kept a migration of its own, `0000_init`, which
made the same two tables the kit's migrations make, under the name of the kit's first. No release
carried it, but a Worker deployed from `main` in that time has it. Migrated as it is, such a
database fails at the kit's second migration and changes nothing, since wrangler takes the kit's
first for the one it applied. Reset it onto the kit's migrations instead: drop its two tables and
wrangler's record of what it applied, then apply them all.

Check first that it is such a database. The reset drops every connection, so it is for this
database alone, not for a migration that failed for another reason:

```bash
pnpm --filter @memoriam/api exec wrangler d1 execute memoriam --remote \
  --command "SELECT name FROM d1_migrations"
```

It is one when that lists `0000_init.sql` and nothing else, and `apply` above stopped at
`0001_connection_per_provider.sql` with `no such table: main.connections`. Then:

```bash
pnpm --filter @memoriam/api exec wrangler d1 execute memoriam --remote \
  --command "DROP TABLE IF EXISTS grants; DROP TABLE IF EXISTS storage_connections; DROP TABLE IF EXISTS d1_migrations;"
pnpm --filter @memoriam/api exec wrangler d1 migrations apply memoriam --remote
```

Run the two one after the other, at a quiet time. Between them the deployed Worker has no tables,
and answers every request with an error, a connect finishing its callback then included.

The database holds the connections to storage accounts and nothing else, so that is what goes. No
passage is in it, and the reset touches none of the passages in the storage accounts. Each device
finds its connection gone, as if it had been disconnected from another device, and lets its
library go, keeping every passage. Connecting again binds the library to the account once more,
and its first sync merges what the two hold.

What a device had not sent yet is forgotten as it lets go, though, as on any disconnect. An edit
survives, since the device keeps the passage and sends it when it connects again, but a delete or
a move does not: the account still has the passage where it was, and the first sync brings it back
there. So before the reset, let each device sync.

Two other things go with it. The refresh tokens it held are dropped, not revoked: each account's
earlier grant to the app stays listed at its provider until the account's owner removes it there.
And the record of which devices were revoked goes too, so a revoked device's credential could be
used to connect again; like any new device, it would have to go through the provider's consent for
an account it can sign in to.

A local database from before, made by `pnpm db:migrate`, is reset the same way with `--local` in
place of `--remote`, or by deleting `apps/api/.wrangler/state`.

## When it will not boot

The Worker refuses to start rather than starting up wrong. It answers every request with
`server_misconfigured`, and logs `Invalid environment:` followed by one line per problem: all of
them, not just the first. The ones that catch people:

| The line | What to do |
|---|---|
| `APP_ORIGIN: Invalid input: expected string, received undefined` | There is no default; set it. (`Invalid URL` instead means it is set but malformed: usually the scheme is missing.) |
| `SECRETS_KEY: SECRETS_KEY must be base64 of exactly 32 bytes` | Generate one: `openssl rand -base64 32` |
| `DROPBOX_CLIENT_SECRET: required because ENABLED_PROVIDERS includes "dropbox"` | Register that provider's app, or take it out of `ENABLED_PROVIDERS` |
| `RELAY: true, but the RELAY_HUB Durable Object binding is missing from wrangler.toml` | Put back the `[[durable_objects.bindings]]` block, or set `RELAY = "false"`. If you deleted the class ([Turning it off](#instant-updates-between-devices-optional)), add a migration that creates it again too: `tag = "v3"`, `new_sqlite_classes = ["ConnectionRelay"]` |

A setting that boots but does nothing is logged once, as `Environment:` and a line saying why, and
the Worker starts: `webdav` in `ENABLED_PROVIDERS` is one, since this app offers no WebDAV. `RELAY`
other than `true`, `false`, `1` or `0` is refused.
