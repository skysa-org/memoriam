# @memoriam/web

## 0.3.0

### Minor Changes

- 02bc994: During practice, `?` shows a hint, and a hint asked for from the keyboard leaves the focus where you were typing. The passage editor counts words and parts as you type, saves with `Mod+S`, and Cancel goes back to where you came from.
- d2aa24a: The Library has a filter, by title, source or collection, and a collection whose name matches shows even with nothing in it yet. A whole row on Progress opens its passage. The words you missed on a passage's page can be tapped or focused to hear how often, not only hovered.
- 5dcd7cf: Settings in the bar shows a dot when sync needs you, and Today says when there are conflicts to settle, as the Library and Settings did. Disconnecting says how many changes on this device have not been sent yet, and so does stopping sync on this device alone. Each storage provider is shown by its own mark, and the command palette's button is in the bar on a phone too.
- 2acd6cc: Dialogs are laid out alike, with a Close button, Cancel before the action, a visible label on a name's field, and room above a phone's keyboard. Notices, the update prompt and a new badge stack in one place instead of covering each other, and a notice stays while the pointer or the focus is on it. Exporting a backup says where it was saved. Rows and links are at least 44px tall on a touch screen, and an open dialog can no longer be used behind the out-of-date tab notice.

### Patch Changes

- @memoriam/core@0.3.0

## 0.2.1

### Patch Changes

- 6b50d7b: The operator's page can send you straight back to type your connect code: an address ending `?enter=code` opens Settings at the code's field, focused, instead of the top of the app.
- @memoriam/core@0.2.1

## 0.2.0

### Minor Changes

- 719ed5c: The app's shell: an installable PWA that starts offline, with its own name and icon, an offer to install it, a prompt when a new version is ready, and a notice when a newer version open in another tab takes over.
- 61d9fd7: Pasting or typing a passage can drop verse numbers, footnote markers, stray page numbers and a word split by a hyphen, once you have seen the text before and after and chosen to use it.
- 1c46e95: Connect a storage account from Settings, and choose between the versions of a passage changed in
  two places at once. Settings offers Dropbox, Google Drive or OneDrive, says how syncing stands,
  syncs on request and disconnects. A new screen shows each conflict side by side, with undo. The
  backup reminder stays quiet while the library syncs, and the CSP lets the app reach the providers.
- 7f6e9e1: Settings can download a daily practice reminder as a calendar file. Choose a time, add the file to your calendar, and it reminds you then each day. The file is made on your device, and nothing is sent anywhere.
  
  The web app's all-JavaScript size budget goes from 298 kB to 300 kB, because the daily practice reminder and its calendar file add about 1.3 kB.
- 0eafc16: A new design for every screen, on phones, tablets and wide windows, in light and dark: a side rail in
  a wider window, Today opening on what is next with the last week beside it, passages as cards, a
  passage's details beside its words, practice with the window to itself and a bar of how far through
  the session is, and settings in groups.
- 1b8c1b6: Back up your library and bring passages in. Settings can now export the whole library, with your progress and practice records, as a ZIP of markdown files that opens anywhere. Import takes that ZIP back, on this device or another, or any markdown or text files. A passage you already have keeps its words and gains the progress made on the other copy. One whose words differ is added beside yours as a copy, so nothing is written over.
- 0433f1e: The Library: add, read, edit and delete passages, gather them into collections, and take a delete back from the notice it leaves.
- 28615af: A new streak starts with a freeze already held, so the first days have the same slack as a longer one. A streak you had already started keeps the freezes it had earned. You can still hold two.
- d0f5b61: Keeping your library safe, and getting around by keyboard. Once you have a passage, the app asks the browser to keep your library for good, and Settings says whether it has agreed. Today reminds you to export a backup when the last one is a week old and your library has changed since. You can put the reminder off. The offer to install the app now waits until there is a passage to keep. Press Ctrl+K (⌘K on a Mac) for a command palette: go to any screen, start today's practice, add a passage, export a backup, or practice or edit the passage you are reading.
- c84e05d: Practice a passage: type the first letter of each word as its chunks fade, pass by pass, until each is learned. Every pass is saved into the passage's own file, and each day's practice into a yearly activity file.
- 168dc2c: The PWA build is the shared kit's `@skysa/pwa` 1.1.0: the brand plugin, the manifest, the service
  worker's options and the size budget. What the app hands it of its own, its one route and its
  default brand, is `apps/web/pwaApp.ts`. The built app is the same but for two routes the kit adds
  to the service worker: same-origin `/api/` requests and the storage providers' are network-only,
  so none of its caches can ever answer one. `MEMORIAM_BRAND` works as before. A brand file that
  built before builds now, and one whose description has `&`, `<`, `>` or `"` in it reaches the
  page's description escaped once, where it was escaped twice and showed `&amp;`. One the build
  refuses is refused in the kit's words. The brand file's schema is unchanged, and is now the kit's:
  point your own brand file's `$schema` at `apps/web/node_modules/@skysa/pwa/brand.schema.json` in
  this repository, by a path from your brand file, if your editor used it.
- 0cf41e3: Quiet mode, in Settings, hides the streak and badges. They keep being counted, so turning it off shows them as they stand. Mastery and memory health stay.
- 40d67d4: Where a library must be connected again and the operator's gate asks for a code, Settings offers
  "Have a code? Enter it" beside Connect again, so a policy that let the account in by one code can
  be given another without disconnecting first. Connect again stays out from behind the gate, and
  the field and Connect again are never open together. Connect again now has a row of its own, and
  stays, with a code half typed beside it, through the syncs that focus and edits start meanwhile.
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
- be58dd3: Rewards for keeping at it. Today shows your streak and the day's goal. A new Progress screen shows the streak and its freezes, a heat map of practice by the day, what you have learned, how well each passage is held, and badges, from a first passage learned to a passage held for a year. Missing a day is forgiving: a freeze earned by practice covers it, a long day soon after mends it, and a weekly rest day can be chosen in Settings. A passage's page marks the words you miss most.
- 6eb9124: An empty library offers Psalm 23 (King James Version). One tap adds it and opens practice.
- a9d90b1: Practice every day: Today shows what is due and how many new words there are to learn, and Start runs the day's session. Learned parts come back for review on a spaced schedule (FSRS); a part forgotten at review is learned again in the same session. Each new part is joined to the one before it, and each section learned in is run through at the end. Settings choose how well to remember, how many new words a day, the longest wait between reviews, and whether slips of the finger on a touch keyboard are forgiven.
- e475f37: Add the sync client: credentials kept in a new `credentials` table, provider tokens minted by
  `apps/api`, the typed API client, provider requests with deadlines, and the sync scheduler,
  started at boot and idle while the library is bound to nothing. A pass's writes are pushed with
  the next sync or when the page is hidden, rather than two seconds after every pass.
- b307ebc: Sync is the shared kit's 1.1.0: the provider adapters, the marker and the naming rules
  (`@skysa/storage`), the engine (`@skysa/sync`), and the API client, the credentials, the tokens and
  the scheduler (`@skysa/client`). What the app hands them of its own is its folder
  (`MEMORIAM_FOLDER`), its passages (`PASSAGE_FORMAT`), the hidden paths it syncs (`syncsHidden`),
  the merge that keeps practice made on two devices, the sync lock's name, and its database through
  `apps/web/src/sync/dexiePorts.ts`. A library syncs as before: the same folder, marker and Google
  Drive tags, the same files and conflict names, the same lock and the same database on the device,
  so nothing on a provider or a device changes. Core no longer offers what moved: the apps take it
  from the kit, and `@memoriam/core/testing` is gone, since the test doubles are the kit's.
  
  One thing a device does differently: Reload asks the app's other tabs to pause syncing over the
  kit's channel, `skysa-update`, where builds before this one used `memoriam-update`. A tab still
  on one of those is not asked, and can hold the new build back for up to five minutes, as a tab of
  an older build always could.
- 48dc76e: The text engine: a passage is read into sections and words, and cut into chunks of about twenty words at the pauses a reader makes. Editing a passage's words carries what was learned to the chunks they now form, and the passage's page shows those chunks under its sections' names.
- a490bd0: Practice begins as soon as you type: the first letter starts the first pass and counts in it, so there is no need to press Start on a keyboard.
- 5ba0d3c: The library can be bound to a connection: every change is queued for the remote while it is,
  deleted passages wait as tombstones until their deletes are sent, and the sync engine runs over the
  app's own store. Nothing connects yet.

### Patch Changes

- e42f512: The shared kit is pinned at 1.2.1 in every package, and its three hardening rules are switched on:
  `skysa/no-effects`, `skysa/no-timers` and `skysa/no-comments`, through the `hardening` option of
  `@skysa/eslint-config`. The web app's local copy of the kit's primitives is gone: `setTimer`,
  `sleep`, `afterThis` and `useLatest` come from `@skysa/client`. The kit's client 1.2.0 also brings
  its own changes to the sync scheduler (a credential refusal now stands through the runs that follow
  it) and to the connect code (one past its end is let go of just after it is read).
- bc5c39c: The app's refusals are checked against core's `API_ERROR_CODES`, every one a code the server
  answers with. The app no longer reads `not_entitled`, which this app's server never sends.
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
- c50e0ed: `messageOf` comes from core, in place of the web app's copies of it.
  
  The sync store no longer offers `fileByPath`, which nothing called, and the scan's reconcile takes its upload flag, unreadable files and file base from every caller rather than defaulting them.
  
  The sync store's `applyPull` is `applyChanges`, since the push applies its own changes through it too.
  
  What a sync change is about (a passage, a collection, a file), whether it puts it at a path and whether it binds it to a remote file is read off its kind, in one table (`CHANGE_KINDS`), rather than off which fields it happens to carry.
  
  A queued change this version cannot read, such as one written by a newer version, is now kept and reported as stuck, rather than sent as a passage's edit.
  
  The engine tests make their provider, store and engine per test (`syncWorld`), and are split by concern into `tests/sync/engine/`.
- e250d84: A connect code whose hold has ended no longer comes back when the device's clock is set back.
- f38a5ac: Settings shows whether the browser keeps the library as soon as that changes, and the connection is claimed once per page load.
- 8198f45: Practice hints are woken when they are due instead of by a clock that ticks four times a second.
- 8198f45: A finished pass is saved by the keystroke that completes it.
- e265356: A code the gate holds leaves the screen at the moment its hold ends.
- 625468a: Each day of the practice heat map can be read from the keyboard and by touch. Tab to the map, then
  use the arrow keys to move by a day or a week; the day's date and what was typed, or how the streak
  was kept, is written under the map.
- 32f147f: Drop U+0000 from a passage's words, title and source as it is saved or imported. A pasted or
  imported NUL made the passage's file unreadable to every device that synced it.
- ee0b67a: During practice, a counted miss or a hint is announced. Words are named only after they are revealed. Forgiven touch slips have no announcement. A miss is announced even if the same input event includes the correct key.
- e4c3b0b: Connect again follows the scheduler's refusal (`credential_required`, `credential_revoked` or `reauthorize_required`). It also appears when the scheduler reports `authorization required` without a refusal after a freshly issued token is refused.
- 714b434: Settings no longer keeps a policy's refusal on screen after the account has to be connected again.
- f283713: The stylesheet is a file for each part of the app (`src/styles/`), imported in the order it cascades, and builds the same CSS as the single file did.
  
  Corners, shadows, sizes of words and what is over what are named steps in `src/styles/tokens.css`, as spacing was, and the brand's colors have defaults there for a page without the brand's stylesheet.
  
  The bare buttons of the notices, the install banner, the other-tab dialog and the error screen are drawn by one rule.
  
  An error toast now draws its red bar down its side, which the toast's own border had covered. A toast's tone, how often a word was missed, and a day's level in the heatmap are said by `data-*` attributes rather than class names built in code.
  
  The app's words sit on one scale of sizes: a few move by less than a pixel, and none by more than one. The field for a passage's words is a pixel larger, the size the passage is shown at.
  
  The padding, margins and gaps a step was near sit on the steps, and the command palette's shortcut keys are a fraction of a pixel roomier.
- 60fd5d4: A round reads a collection's passages by the path index, rather than every passage with its words, each time the engine asks what lies beneath a collection.
  
  A sync held up behind another tab's or window's sync of the library says so in Settings after five seconds, rather than "Syncing…" for as long as the other one takes.
  
  Settings says what a sync is doing: checking for changes, or looking for passages, while it reads the provider's pages, and how many passages it has found, received or sent once there are twenty or more. A round of changes from another device reports before its first page, rather than nothing until all its pages are read.
  
  A sync under way can be paused from Settings (Pause syncing): its requests stop, a batch it was writing is kept whole, and nothing syncs on this device until Resume syncing, a re-scan, or the app is opened again. A long sync draws a bar under its status line, with the file it is on.
  
  Reload, when a new version is offered, pauses syncing in every tab before it asks the new version to take over, so a sync's requests no longer hold the update back for minutes. The prompt says it is updating meanwhile, and what else to do if it takes long.
  
  Google Drive lists the folders new to a round four at a time, rather than one after another, so a round after collections moved on another device reaches its passages sooner.
  
  On Google Drive, a collection moved, renamed or deleted on one device no longer stays behind as an empty collection on the others, nor comes back after a re-scan: the folder it leaves is marked as left (`StorageProvider.leaveFolder`) and hidden while it holds nothing the app can see, with nothing in it touched.
  
  Google Drive reads the whole library again when its change feed runs longer than that would take, rather than paging through other apps' hidden changes for minutes, and confirms the app's folder once a round rather than before every page. A passage deleted here is never taken over by another device's file at its name, which a re-scan could do, and its delete then sent for that file.
  
  No adapter, nor the fake, leaves the app's own folder (`leaveFolder`), by its path or its id: it would hide the folder from the app that owns it.
  
  Settings says a connection needs connecting again, and offers Connect again, for every problem that answers (the server or the provider wanting the account asked again, or a credential that reaches nothing), not only one, and draws that sentence in the color of an error.
- 0eafc16: The app speaks US English throughout ("Practice", "learned"), and its one locale is `en-US`. Files
  are written as before: nothing in a passage or an activity file is renamed.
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
- Updated dependencies [bc5c39c]
- Updated dependencies [719ed5c]
- Updated dependencies [61d9fd7]
- Updated dependencies [fe2a26c]
- Updated dependencies [f2ea01e]
- Updated dependencies [c3c26f0]
- Updated dependencies [7f6e9e1]
- Updated dependencies [d64c83d]
- Updated dependencies [c50e0ed]
- Updated dependencies [1b8c1b6]
- Updated dependencies [8198f45]
- Updated dependencies [059d731]
- Updated dependencies [32f147f]
- Updated dependencies [28615af]
- Updated dependencies [6e12001]
- Updated dependencies [c84e05d]
- Updated dependencies [be58dd3]
- Updated dependencies [a9d90b1]
- Updated dependencies [847f440]
- Updated dependencies [60fd5d4]
- Updated dependencies [b307ebc]
- Updated dependencies [2f7b98e]
- Updated dependencies [48dc76e]
- Updated dependencies [0eafc16]
- Updated dependencies [cba85c9]
- Updated dependencies [5ba0d3c]
  - @memoriam/core@0.2.0
