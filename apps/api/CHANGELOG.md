# @memoriam/api

## 0.3.0

No changes in this release.

## 0.2.1

No changes in this release.

## 0.2.0

### Minor Changes

- d78fadf: Add `apps/api`, the Worker that connects storage: OAuth for Dropbox, OneDrive and Google Drive,
  per-connection credentials kept only as their SHA-256, provider tokens minted for the web app, and
  the list of devices holding a connection, any of which can be signed out. It is the shared kit's
  server, `@skysa/server` 1.1.0, behind this app's own entry, which runs no WebDAV and, by default, no
  change relay or entitlement policy. An operator's own entry imports `createApp`, `parseEnv`,
  `envWarnings`, `misconfigured` and the rate-limit seam from `@memoriam/api`, and a `wrangler.toml`
  of their own points `migrations_dir` at `node_modules/@skysa/server/migrations`. A database made by
  a Worker built from `main` before the server was the kit's is reset onto the kit's migrations, as
  `docs/self-hosting.md`, "A database from before the kit", says. In development, Vite now passes
  `/api` to `wrangler dev`.
- d32cbde: The kit's change relay, connect gate and connect codes, in memoriam. An operator can turn on the
  relay with `RELAY = "true"`: the Worker binds the kit's `ConnectionRelay` as `RELAY_HUB`, declared
  in `wrangler.toml`, and refuses to boot where `RELAY` is on and the binding is gone. A device that
  has sent its changes then says so, and the account's other devices sync within a second or two;
  polling goes on as before. `@memoriam/api` now offers the entitlement seam's types for an
  operator's own entry, and `@memoriam/api/relay` the relay's Durable Object. Where that entry's
  policy has a gate, Settings shows its message and link where the connect buttons are, with a field
  for the code it asks for, which the policy is asked about as it is used and which is sent with each
  connect while it is held. A connect the policy refuses is said by the kind of no it gave, and a
  library the policy stops minting tokens for says why, with the policy's reason and the gate's
  link, and offers to connect it again behind the gate. `docs/self-hosting.md` has "Restricting who
  can sync" and "Instant updates between devices". A deployment that set `RELAY` to `true`, which
  until now did nothing, needs the `RELAY_HUB` binding the stock `wrangler.toml` declares, or the
  Worker will not boot. `pnpm dev` passes the relay's socket to `wrangler dev`.

### Patch Changes

- c3c26f0: The provider stubs share one harness, and the contract suite registers every adapter from one table.
  
  `FetchLike` and `parseRetryAfter` move into `providers/http.ts`, and the three adapters send their requests through one transport there (`createTransport`), in place of three copies of the bearer header, the error body's reading and the retry note.
  
  The adapters share their contract glue in `providers/adapter.ts`: one options type, the marker written once, `read` over `readBytes`, the root's guard and entry, and `isSelf`.
  
  The Dropbox adapter refuses the root as the other adapters do: a passage or file written at `''`, or a move onto it, is a `NotFoundError` rather than Dropbox's own 400, and `createFolder('')` answers the app folder instead of failing.
  
  OneDrive and Drive share their cursor's envelope and its reading (`treeCursorBase`, `readTreeCursor`, `applyAll` in `idTree.ts`). The cursors keep their shape, so every stored one reads as before.
  
  An answer a provider should not have given (an item with no id, a file with no version, a page with neither link) is a `ProviderResponseError`, still retried and counted as before, and a rate limit reads the same from every provider: who, the status, and how long it asked us to wait.
  
  The Google Drive adapter is split into `providers/gdrive/` by concern (wire, root, upload, cursor, duplicates), with nothing it does changed.
  
  No adapter, nor the in-memory fake, deletes or moves the app's own folder, whether it is named by its path or by its id: each refuses with a `NotFoundError`. Google Drive would otherwise have trashed the folder and everything in it. A provider's success answer that is not a JSON object is a `ProviderResponseError` naming the provider, not a `SyntaxError` or a `TypeError`, and Dropbox's rate-limit error says what Dropbox called it, as the other two do.
  
  The Worker takes its `FetchLike` from core, so a fetch made for the OAuth modules fits the storage adapters too.
- cba85c9: The stale tab, the install prompt and the command registry tell their listeners through one emitter and store (`store/emitter.ts`), in place of a listener set written out in each.
  
  `hooks/useLatest.ts` holds the last value rendered in a ref, for the command and key hooks that follow.
  
  The store's transaction scopes are named once in `store/scopes.ts`: the writers' tables, the sync store's (`libraryTables`) and letting go of a connection (`connectionTables`).
  
  A connection's rows are read through one `rowsOf` (`store/rows.ts`).
  
  Whether a row is live or a tombstone is asked by name (`store/rowStates.ts`), not by its flag.
  
  The store names its key types (`FileKey`, `FolderKey`) and the connection a call is about (`ConnectionScope`) once, and the sync store reads a passage's or file's queued ops through the queue's own `opsFor` and `opsForFile`.
  
  `@memoriam/core` offers `cell()`, the one way to hold a value that changes where the lint rules refuse `let`, and core holds its own that way.
  
  The web's sync/ and the API hold their changing values in `cell()` too, and the lint rule covers them.
  
  The lint rule for `cell()` covers every package's source, and the rest of the web holds its changing values that way.
  
  The shared building blocks of `components/` are in `components/ui/`, and the app's frame (the bar, the palette, the error, stale-tab and update screens) in `components/shell/`.
  
  A command is not registered again for a new `run` on every render, so the palette is not told of a change that is none; it runs the latest `run`.
  
  The command palette closes on a press begun and let go on the page around it, as a dialog's way out, rather than on any press that starts there; it, the confirm and the name dialogs give the focus back through one `useFocusBack`.
  
  The store's hooks read the database they are drawn over (`useDb`, `DatabaseProvider` in `store/database.tsx`) rather than taking one as an argument.
  
  The screens read the database they are drawn over too, so a test can draw one over a database of its own.
