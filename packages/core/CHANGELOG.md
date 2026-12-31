# @memoriam/core

## 0.3.0

No changes in this release.

## 0.2.1

No changes in this release.

## 0.2.0

### Minor Changes

- 719ed5c: The app's shell: an installable PWA that starts offline, with its own name and icon, an offer to install it, a prompt when a new version is ready, and a notice when a newer version open in another tab takes over.
- 61d9fd7: Pasting or typing a passage can drop verse numbers, footnote markers, stray page numbers and a word split by a hyphen, once you have seen the text before and after and chosen to use it.
- f2ea01e: Read and write passage files: frontmatter with `source`, `chunker` and per-chunk `progress`, and a pass that rewrites only the progress lines.
- 7f6e9e1: Settings can download a daily practice reminder as a calendar file. Choose a time, add the file to your calendar, and it reminds you then each day. The file is made on your device, and nothing is sent anywhere.
  
  The web app's all-JavaScript size budget goes from 298 kB to 300 kB, because the daily practice reminder and its calendar file add about 1.3 kB.
- 1b8c1b6: Back up your library and bring passages in. Settings can now export the whole library, with your progress and practice records, as a ZIP of markdown files that opens anywhere. Import takes that ZIP back, on this device or another, or any markdown or text files. A passage you already have keeps its words and gains the progress made on the other copy. One whose words differ is added beside yours as a copy, so nothing is written over.
- 059d731: The lint, the compiler's settings and Prettier's are the shared kit's `@skysa/eslint-config`
  1.1.0. Every package's tsconfig extends the kit's settings through the root `tsconfig.base.json`,
  so a deployment that builds this repository as a git submodule, without installing its root
  `package.json`, adds `@skysa/eslint-config` at the version this repository pins to its own
  devDependencies.
- 28615af: A new streak starts with a freeze already held, so the first days have the same slack as a longer one. A streak you had already started keeps the freezes it had earned. You can still hold two.
- 6e12001: The practice engine: which words a pass hides at each level of the fade ladder, a keystroke-by-keystroke reducer for typing first letters (with slips, hints and hesitations), and the grade and next level a pass earns.
- c84e05d: Practice a passage: type the first letter of each word as its chunks fade, pass by pass, until each is learned. Every pass is saved into the passage's own file, and each day's practice into a yearly activity file.
- be58dd3: Rewards for keeping at it. Today shows your streak and the day's goal. A new Progress screen shows the streak and its freezes, a heat map of practice by the day, what you have learned, how well each passage is held, and badges, from a first passage learned to a passage held for a year. Missing a day is forgiving: a freeze earned by practice covers it, a long day soon after mends it, and a weekly rest day can be chosen in Settings. A passage's page marks the words you miss most.
- a9d90b1: Practice every day: Today shows what is due and how many new words there are to learn, and Start runs the day's session. Learned parts come back for review on a spaced schedule (FSRS); a part forgotten at review is learned again in the same session. Each new part is joined to the one before it, and each section learned in is run through at the end. Settings choose how well to remember, how many new words a day, the longest wait between reviews, and whether slips of the finger on a touch keyboard are forgiven.
- 847f440: Port skysa-notes' sync engine and its store contract, with a merge before a conflict copy: a
  passage practiced on two devices, or a year's activity added to on both, comes out as one file.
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
- 2f7b98e: The groundwork for sync: adapters for Dropbox, OneDrive and Google Drive, ported from skysa-notes, with the marker file that names a library's folder and the names conflict copies are given. Nothing in the app uses them yet.
- 48dc76e: The text engine: a passage is read into sections and words, and cut into chunks of about twenty words at the pauses a reader makes. Editing a passage's words carries what was learned to the chunks they now form, and the passage's page shows those chunks under its sections' names.
- 5ba0d3c: The library can be bound to a connection: every change is queued for the remote while it is,
  deleted passages wait as tombstones until their deletes are sent, and the sync engine runs over the
  app's own store. Nothing connects yet.

### Patch Changes

- bc5c39c: The app's refusals are checked against core's `API_ERROR_CODES`, every one a code the server
  answers with. The app no longer reads `not_entitled`, which this app's server never sends.
- fe2a26c: `isPassageName` answers whether a name is a passage's, folded as `foldName` folds, in place of the copies of that check in the engine, the merge hook, the Drive adapter, conflict naming and titles.
  
  Reading a passage file parses its frontmatter once, not twice (`readPassageMetadata`).
  
  Core reads JSON from outside through one `parseJson` and `isJsonObject`/`asObject` (`src/json.ts`), in place of the hand-rolled try/catch parses in the marker and the three provider adapters.
  
  Core's naming rules move into `names/` (fold, bytes, extension, slug and conflict names), below `markdown/`, `providers/` and `sync/`, with lint rules that keep them there.
  
  Split core's frontmatter module into `markdown/frontmatter/` (split, read and write), with an index exporting the same names.
  
  `@memoriam/core` now offers only what the apps import, by name, and its test doubles (the in-memory provider, the provider stubs, the store contract) moved to `@memoriam/core/testing`. Nothing the app does changes.
- c3c26f0: The provider stubs share one harness, and the contract suite registers every adapter from one table.
  
  `FetchLike` and `parseRetryAfter` move into `providers/http.ts`, and the three adapters send their requests through one transport there (`createTransport`), in place of three copies of the bearer header, the error body's reading and the retry note.
  
  The adapters share their contract glue in `providers/adapter.ts`: one options type, the marker written once, `read` over `readBytes`, the root's guard and entry, and `isSelf`.
  
  The Dropbox adapter refuses the root as the other adapters do: a passage or file written at `''`, or a move onto it, is a `NotFoundError` rather than Dropbox's own 400, and `createFolder('')` answers the app folder instead of failing.
  
  OneDrive and Drive share their cursor's envelope and its reading (`treeCursorBase`, `readTreeCursor`, `applyAll` in `idTree.ts`). The cursors keep their shape, so every stored one reads as before.
  
  An answer a provider should not have given (an item with no id, a file with no version, a page with neither link) is a `ProviderResponseError`, still retried and counted as before, and a rate limit reads the same from every provider: who, the status, and how long it asked us to wait.
  
  The Google Drive adapter is split into `providers/gdrive/` by concern (wire, root, upload, cursor, duplicates), with nothing it does changed.
  
  No adapter, nor the in-memory fake, deletes or moves the app's own folder, whether it is named by its path or by its id: each refuses with a `NotFoundError`. Google Drive would otherwise have trashed the folder and everything in it. A provider's success answer that is not a JSON object is a `ProviderResponseError` naming the provider, not a `SyntaxError` or a `TypeError`, and Dropbox's rate-limit error says what Dropbox called it, as the other two do.
  
  The Worker takes its `FetchLike` from core, so a fetch made for the OAuth modules fits the storage adapters too.
- d64c83d: The sync engine's tests share a kit, and the engine is split by concern into `sync/pull/` and `sync/push/`, with nothing it does changed.
  
  A passage that has to step aside to a conflict name, and finds all hundred of its tries taken, now fails its operation, which is retried, as a collection already did. Before, it took the next name without checking it, which could put it on another passage's path.
  
  A sync whose sign-in expires during the full re-read that replaces a stale position in the change feed now refreshes the sign-in and goes back to that re-read, and one whose position turns out stale on the retry after a refresh now re-reads. Before, either one ended the sync to be tried again later.
- c50e0ed: `messageOf` comes from core, in place of the web app's copies of it.
  
  The sync store no longer offers `fileByPath`, which nothing called, and the scan's reconcile takes its upload flag, unreadable files and file base from every caller rather than defaulting them.
  
  The sync store's `applyPull` is `applyChanges`, since the push applies its own changes through it too.
  
  What a sync change is about (a passage, a collection, a file), whether it puts it at a path and whether it binds it to a remote file is read off its kind, in one table (`CHANGE_KINDS`), rather than off which fields it happens to carry.
  
  A queued change this version cannot read, such as one written by a newer version, is now kept and reported as stuck, rather than sent as a passage's edit.
  
  The engine tests make their provider, store and engine per test (`syncWorld`), and are split by concern into `tests/sync/engine/`.
- 8198f45: Practice hints are woken when they are due instead of by a clock that ticks four times a second.
- 32f147f: Drop U+0000 from a passage's words, title and source as it is saved or imported. A pasted or
  imported NUL made the passage's file unreadable to every device that synced it.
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
