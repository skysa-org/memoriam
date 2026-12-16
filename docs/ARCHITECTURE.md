# Memoriam: architecture

This is the design record, and the source of truth for what Memoriam is built from and why.
If a change departs from it, the same pull request amends it.
`docs/research.md` holds the evidence behind the practice and scheduling decisions; this file says how they are built.

Memoriam is built on the foundations of skysa-notes (same organisation, same licence).
It uses skysa-notes' stack, conventions and much of its shell code, ported selectively.
Where a section says "as skysa-notes", that project's `docs/ARCHITECTURE.md` has the longer reasoning; for sync and the Worker (§10) and the build (§8), which moved from it to the shared kit, the kit's has it.

Each section has an anchor that does not change with its number or its wording, such as `ARCHITECTURE.md#sync`, and its number as well (`#s10`).
Cite by anchor from now on; a citation such as `§10, "Push timing"` still works, and a test (`apps/web/tests/docs.test.ts`) checks that each one leads somewhere.
Code cites with one line of its own above the declaration it explains, such as `// docs/ARCHITECTURE.md#hardening`.

---

<a id="decisions"></a><a id="s1"></a>
## 1. Decisions

| Topic | Decision |
|---|---|
| What it is | A local-first PWA for learning passages of text by heart (poems, speeches, scripture, creeds, anything) and keeping them learnt |
| Core interaction | Show one short chunk. The user types the first letter of each word. Words are hidden progressively across levels until the chunk is recalled from nothing |
| Stack | As skysa-notes: a pnpm monorepo (`apps/web`, `packages/core` and `apps/api`), strict TypeScript, its functional ESLint rules (the shared kit's `@skysa/eslint-config` now, with its TypeScript and Prettier settings), Vite + React + TanStack Router + Dexie + vite-plugin-pwa, zod, Vitest, changesets |
| Storage | The markdown string is the only source of truth, held byte for byte in IndexedDB. Real `.md` files exist in zip exports, and on a storage provider where the library syncs |
| Progress | Stored in each passage's own frontmatter, in a `progress:` map with one entry per chunk (§3). Daily activity and badges live in hidden `.memoriam/activity-YYYY.md` files |
| Phasing | Phase 1: a complete app on one device, with export and import. Phase 2: optional sync to Dropbox, Google Drive or OneDrive, through the shared kit's engine and Worker (§10) |
| Grading | Fully automatic, from misses, hints and hesitations. The user does not grade themselves |
| A wrong key | Shows the correct word at once, in red. The user then types its letter, and it counts as one miss |
| Rewards | Moderate, and informational rather than controlling (`docs/research.md` §5): a forgiving streak, mastery and memory health per passage, a due queue, an activity heat map, milestone badges. Quiet mode hides the streak and badges; the counting of both continues |
| Licence | AGPL-3.0-only, with a CLA (§13) |
| Effects | React's effect hooks are called only inside the framework's narrow named hooks ([Hardening](#hardening)) |
| Timers | Every timer goes through one timer module, and code that needs time is handed a `setTimer` port ([Hardening](#hardening)) |
| Comments | Product code keeps only directives, a JSDoc on an export, a vendor-docs URL and a one-line citation of this file; the knowledge goes here, into test names and into names ([Hardening](#hardening)) |

<a id="content"></a><a id="s2"></a>
## 2. Content

**Any text.** A passage has a title, an optional source or reference ("Psalm 23, ESV", "Hamlet III.i"), optional tags, and a body.

**Structure is kept.** Line breaks and stanzas are kept, because they are part of what is learnt.

**Words.** A word is a run of letters, marks and digits.
An apostrophe between letters (`don’t`, `shepherd’s`) or a point or comma between digits (`3.14`, `1,000`) holds it together.
A hyphen parts two words: `well-known` is typed `w`, `k`.
Everything else (spaces, quotes, dashes, punctuation) is shown and never typed.
A word's key is its first letter or digit, lowercased, without accents, and folded (`ß` is `s`, `æ` is `a`, `ς` is `σ`, Hebrew final forms are their letters).

**A paste.** A verse number, a bracketed footnote marker, a page number on its own line, or a word split by a hyphen at a line break is not part of the passage.
`cleanPaste` takes those out.
A year, or any other number inside a sentence, stays, because that number is a word.
A hyphen at the end of a line, with the word continuing in lowercase on the next, is taken for a word the line broke in two, and the hyphen goes with the break.
The editor shows the text before and after, and changes the passage only when the user accepts.

**Words are found by a fixed regular expression over Unicode properties, not by `Intl.Segmenter`.**
Chunk keys are hashes of the words, and `chunker` promises that the same text is cut into the same chunks on every device, now and later.
`Intl.Segmenter` is each engine's ICU, and engines differ in version and tailoring: the same line could be split two ways on two devices, and each would orphan the other's progress.
A property escape answers the same wherever the character is assigned.

**Scripts.** Any script whose words are typed letter by letter works: Latin, Greek, Cyrillic, Hebrew, Arabic and others.
Chinese, Japanese, Korean, Thai, Lao, Khmer, Myanmar and Tibetan are typed through an input method that composes characters, and have no first letter to type.
Their words are shown as text between the words that are typed.
They are not supported in v1, and the editor says so when a passage has none of the words it can practise.

<a id="files"></a><a id="s3"></a>
## 3. Files

**Layout.** The library has the same layout whether it is a zip export (§7, "Export and import") or a provider's app folder:

```
Psalms/                       collections are folders
  Psalm 23.md                 one passage per file
Poems/
  Ozymandias.md
.memoriam/                    the app's own files: hidden, but exported and synced
  activity-2026.md
.memoriam-app.json            the marker, in a provider's folder
```

**A passage file:**

```markdown
---
id: 01JAB3K7Q2
title: Psalm 23
source: Psalm 23 (ESV)
tags: [scripture]
created: 2026-10-13T14:00:00Z
updated: 2026-10-13T14:00:00Z
chunker: 1
progress:
  k3fq9ma: { level: 5, due: 2026-10-20, learnt: 2026-10-13, stability: 6.21, difficulty: 4.1, reps: 3, lapses: 0, reviewed: 2026-10-13T14:03:02Z, misses: "0,0,2,0,1" }
  p8dz2ve: { level: 3, reviewed: 2026-10-13T14:05:00Z }
---

The Lord is my shepherd; I shall not want.
He makes me lie down in green pastures.
```

**The body is plain text, not markdown:**
- A blank line separates sections: stanzas or paragraphs.
- A line starting with `#` labels a section and is not practised.
- `*emphasis*`, `**emphasis**` and `_emphasis_` markers are kept in the file but are neither shown nor typed.
  A run of `*` or `_` with a space or the line's edge on both sides is not a marker, and is shown: the `* * *` that parts two stanzas.

**A chunk's entry** holds `level` (0 to 5); once learnt, `due` and `learnt`, the day it was first learnt, which a lapse does not change; after its first review, the FSRS fields `stability`, `difficulty`, `reps` and `lapses`; `reviewed`, when it was last practised; and `misses`, a count per word.
A field the app does not know is kept as it was.

**Chunk keys:**
- 7 characters of base32 from a synchronous 53-bit hash (cyrb53) of the chunk's normalised words.
  The alphabet is Crockford's, lowercased, so no `i`, `l`, `o` or `u` to misread.
- A key always starts with a letter, so YAML never reads it as a number.
- A repeated chunk, such as a refrain, gets an occurrence suffix: `k3fq9ma.2`.

**`chunker: 1`.** This pins the chunking algorithm a passage was first split with.
Every chunker version stays in the code as a frozen pure function.
A better chunker can then never change an existing passage's keys and orphan its progress.

**Chunker 1** cuts each section on its own, so a chunk never crosses a blank line or a label.
It picks the cheapest cutting of the section by dynamic programming:
- Each chunk costs `((words − 20) / 10)²`: twenty words is best, ten to thirty is good, and more than 45 is never allowed.
- Each cut costs by what it ends on.
  A line end that is also a sentence end costs nothing.
  A line end at a clause costs 0.5, and a bare line end or a sentence end mid-line costs 1.5.
  A clause mark mid-line (`,` `;` `:` a dash, a spaced hyphen) costs 3.
  A cut with no pause costs 8, and is there only for a line too long to be one chunk.
- Ties go to the shorter chunk.

Its output on four fixtures (Psalm 23, Sonnet 18, the Gettysburg Address, "Hope is the thing with feathers") is pinned in `packages/core/tests/passage/chunk.test.ts`.
A change there is a new chunker, not a fix.

**The `progress` map:**
- One flow-style line per chunk, in passage order.
- Floats are rounded to two places, and the rounded value in the file is the truth, so devices agree.
- `misses` counts misses per word, comma-separated.
- Read leniently, since any tool may have edited the file:
  - a field the app does not recognise as its own (a newer build's) is kept;
  - a field of the wrong shape (`level: 9`) is passed over, and the next pass rewrites it;
  - an entry that is not a mapping is kept as it is.

**Writes:**
- A completed pass rewrites only the `progress` block.
  Every other byte stays the same, including `updated`, comments, and keys the app does not know.
- Editing the text remaps progress in the same write.
  A new chunk inherits an old one's progress when it is at the same position and shares 60% or more of its words; misses are aligned word by word.
  Anything else starts fresh.
- An editor outside the app (Obsidian, a provider's web page) can leave keys that no longer match any chunk.
  Within each gap between keys that still match, those keys are paired with unmatched chunks by order, where the counts agree.
  Otherwise they are dropped on the next write.
- A passage cut by a chunker this build does not have keeps its `progress` as it is through an edit: its keys are not this build's to work out.
- If a passage's YAML cannot be edited safely (it fails to parse, or an anchor sits on a key the write would change), recording a pass refuses and says so.
  It never drops the pass silently.
  An edit to the words or details refuses the same way, rather than write new words over progress it could not carry to them.

**`activity-YYYY.md`.** Its frontmatter has two maps:
- `days`, keyed `YYYY-MM-DD~<deviceId>`, giving `{ words, passes, reviews, started, ms }`.
  `started` counts the words of chunks practised for the first time that day: what the cap on new words is measured against, summed over every device's line for the day;
- `badges`, giving the date each was earned.
  A badge already there keeps its date; across files and devices, the earliest date wins.

Each day key has exactly one writing device, so two devices' copies can be merged exactly (§10).

<a id="zip-writing"></a>
**Writing a ZIP** (`apps/web/src/archive/zip.ts`, pinned in `apps/web/tests/archive.test.ts`).
The archive is written by hand, stored and not compressed, as skysa-notes writes its own: DEFLATE would be a dependency or a few hundred lines, and a stored archive is a header, the bytes and a table of contents, little enough to get exactly right and check field by field.
The format is PKWARE's [APPNOTE.TXT](https://pkware.cachefly.net/webdocs/casestudies/APPNOTE.TXT): the local header, the central directory, the end record, and the flag bits.
- Every entry says it needs version 2.0 to be read, the lowest any reader asks for.
- Flag bit 11 says the name is UTF-8.
- A folder entry carries the MS-DOS directory attribute (`0x10`) as well as its trailing slash, for readers that go by the attribute.
- The local header and the central directory share the fields from the flags to the extra field's length, in the same order; stored, the compressed size is the size.
- The central directory gives no comment, disk 0 and no internal attributes.
- A field's all-ones value means ZIP64, "look elsewhere": so 65,535 entries or more, an archive of `0xFFFFFFFF` bytes or more, or a name over 65,535 bytes is refused (`limit`), never written as ZIP64.
- Times are MS-DOS stamps, in local time and two-second steps, and can say only 1980 to 2107; a time outside that, or none, is written as 1980-01-01 00:00.
- A name is made safe for the least careful tool that unpacks it ("zip slip"): relative, with no empty, `.` or `..` segment, and a backslash, which some Windows tools read as a separator, turned into `_`.
- Names are compared folded, as the disk most people unpack onto compares them; a later file at a name already taken, by a file or by a folder another file implies, is numbered `name (2).md`, the first number free, with the extension kept so the file still opens as what it is.
- The same files give the same bytes, and `crc32` gives the standard's check value, `0xCBF43926` for `123456789`.

<a id="zip-reading"></a>
**Reading a ZIP** (`apps/web/src/archive/readZip.ts`, ported from skysa-notes, pinned in `apps/web/tests/archive.test.ts` and `apps/web/tests/importLibrary.test.ts`).
It reads the archive an export writes and the one an operating system makes of a folder, and trusts nothing in either to be what it says.
- Two methods are read: stored (0), and deflate (8), which Finder, Windows and `zip` write, inflated by the browser's own `DecompressionStream('deflate-raw')`, so nothing is added to the bundle.
- The end record is found from the back: the last place its signature appears with a comment length that reaches exactly to the end.
  An archive comment may be up to 65,535 bytes, so the search goes that far back from the last 22 bytes.
  It is a loop where the rest of the app recurses, because recursion 65,535 steps deep would overflow the stack; so is the walk of the central directory, one step per entry.
  Both loops are a workaround, each under an `eslint-disable` of the no-loop rule; the fix is a search with no stack, such as `findLastIndex` over the candidate offsets, and a walk that folds over the entry count the end record declares.
- An archive split across disks, or a ZIP64 one, is refused: either is far past anything the app makes.
- A name is UTF-8 where it reads as UTF-8; otherwise it is decoded as `windows-1252`, the nearest `TextDecoder` has to code page 437, which older tools write and browsers cannot decode.
- An entry's data starts after the local header's own name and extra field, whose lengths can differ from the central directory's copy of them, so they are read from the local header.
- A name ending in `/`, or in `\` as Windows tools write it, is a folder.
- An encrypted entry (flag bit 0), another method, or an entry declaring more than 8 MiB (far past any passage, short of filling a tab) is listed as unreadable and not inflated.
- Compressed bytes go into the decompressor 16 KiB at a time, and deflate inflates at most about 1032 to 1, so at most some 17 MB come out before the count sees that an entry has passed the size it declared and stops it.
- Every entry's length and CRC-32 are compared, so a damaged archive is a file the user is told about, not a passage that quietly holds the wrong words.
- Entries are read one at a time, so at most one is being inflated at once.

<a id="import-details"></a>
**What an import reads** (`apps/web/src/archive/importLibrary.ts`, pinned in `apps/web/tests/importLibrary.test.ts`).
- What an operating system leaves in an archive of a folder (`__MACOSX/`, `.DS_Store`, `Thumbs.db`, `desktop.ini`) is dropped, and the app's own folder is found wherever in the archive the library's root is.
- Text is UTF-8, with its byte order mark dropped.
  A NUL is dropped too: nothing else refuses one, and a passage holding one would be unreadable on every device that pulled it.
- A row is matched only if it is live: a tombstone is a passage deleted, and its name is free.
  A tombstone's id is still its row's key, so a passage deleted here and brought back by a backup comes back under a new id.
- A passage's path in the library ends `.md`, whatever the file came as.
- What is added is queued collection by collection, so another device fills in one collection at a time.
- Settings' file field is emptied after each choice, so choosing the same file again is a change again (`components/Backup.tsx`).

<a id="export-download"></a>
**The download.** An export, and the practice reminder's calendar file, are handed to the disk through a hidden link clicked and taken away again.
The click only asks for the download, and some browsers have not begun reading when it returns, so the object URL is kept for a minute (`DOWNLOAD_GRACE_MS`, now `saveFile` in `framework/download.ts`) before it is revoked.

<a id="practice"></a><a id="s4"></a>
## 4. Practice

**The fade ladder.** Hiding adapts per chunk (`docs/research.md` §2.1):

| Level | What the user sees |
|---|---|
| L0 | Every word visible; type the first letters to copy it |
| L1 | About 25% of words hidden, shown as placeholders of their length |
| L2 | About 50% hidden, mostly the half shown on the pass before |
| L3 | About 75% hidden |
| L4 | Every word hidden, with placeholders |
| L5 | Bare: no placeholders, only a line of context before the chunk (or the title, for the first chunk) |

**Which words are hidden** (`practice/hide.ts`):
- Words take turns: those hidden least so far this session are hidden first, so every word is hidden within a few passes (five at L1, three at L2, two at L3).
- Among words hidden as often, one missed less over time (`progress.misses`) is likelier to be hidden: what is known loses its cue first.
- A missed word is shown on the next pass and hidden again on the pass after.
- No more than 2 hidden words in a row at L1, or 3 at L2.
  So two L2 passes are not always exact complements: a run of four shown words cannot all be hidden next time.
- The random choice is seeded (mulberry32), so a pass can be replayed exactly.

**Moving between levels:**

| A pass | Then |
|---|---|
| At least 90% correct, no hints | Up one level |
| 100% correct with no hesitations | Up two |
| 70–89% correct | The same level again, with the missed words shown once |
| Below 70% | Down one level |

A chunk is learnt after one clean pass at L5.
Practice of it stops for the session there.

**Learnt, in the file.** A chunk is learnt once its entry has a `due` day.
The learning pass that learns it sets `due` to the next day (`practice/learn.ts`), and its FSRS card starts from its first review (§5).
Until then, its entry holds only `level`, `reviewed` and `misses`.

**The typist's pace** is kept per device, since a phone and a keyboard differ: the median time per word of each clean pass, folded in a fifth at a time (`practice.pace` in `prefs`).
A hesitation and an Easy grade are measured against it.

**Typing.** One hidden `<input>` takes the keystrokes (`apps/web/src/practice/LetterCapture.tsx`).
It is focused as the practice screen opens, and again in the tap on Start, and kept focused, so a phone's keyboard stays up for the whole session.
The first letter typed begins the first pass and counts in it, so a keyboard needs no Start; a phone still taps Start, or the chunk, to bring its keyboard up.
Taps on the chunk and on its buttons do not take the focus from it.
- Keys are never read from `keydown`, where Android keyboards send every letter as 229.
  What was typed is what follows the part the input's old and new values share (`practice/capture.ts`).
- The value is emptied after each read, except while a keyboard is composing a word in it.
  Emptied then, the keyboard would put its word back.
- Enter, or the keyboard's Next key, starts the next pass.

A pure reducer (`practice/typing.ts`) turns each character plus a time into the next state:
- A correct first letter reveals the word.
- A wrong one shows the correct word in red.
  The user must then type its letter, and it is one miss however many keys follow.
- A slip onto an adjacent key, on a touch keyboard, is shown the same way but logged as a slip, not a miss.
  Neighbours are worked out from where a phone puts the keys; QWERTY is the only layout so far.
- 5 seconds idle on a word shows a faint outline of it, and 8 seconds the word itself.
  Either counts as a miss, and the word is still typed to go on.
  A hint can also be asked for.
- A key that is no letter or digit (a space, a full stop) is passed over.
- A hesitation is a wait before a word's first key, right or wrong, longer than max(2 s, 2.5× the user's median time per word).

**First letters.** A word's first letter is its first letter or digit, case-folded and with diacritics removed.
Ligatures (æ, œ) and ß are folded, final sigma and Hebrew final forms are normalised.
Punctuation and symbols are never typed.

**After a pass,** the user repairs only the lines that had misses, until each is clean once.

<a id="practice-screen-typing"></a>
**The practice screen** (`apps/web/src/practice/`, pinned in `apps/web/tests/sessionScreen.test.tsx` and `apps/web/tests/typingSession.test.ts`).
- One `input` event can carry several characters, a wrong letter and then the right one, or the last two letters of a pass.
  The events are applied in turn, at once, so one event can reveal a missed word and move past it before React draws; what is announced is worked out inside the batch, not from the next render ("announces a miss when one input event has the wrong letter then the right one", "writes once when the last two letters come in one input event").
- A tick of the hint clock can clear a word's effect while the same word is still being typed, and the announcement stays ("announces a miss, and keeps it while only a tick clears the effect").
- The hint clock ticks every 250 ms while a pass is under way.
- The common part of the old and new values is counted in code units, but only whole characters: a character outside the BMP is never cut in half (`practice/capture.ts`, pinned in `apps/web/tests/capture.test.ts`).
- Pressing a practice control does not move the focus out of the capture input, so a phone's keyboard stays up.
- At L5 a line is not drawn until its first word is reached.
- A practice screen is keyed by passage, so going from one to another starts afresh; each run through a whole passage is a fresh session, and a day's session works from the plan as it stood at Start, since each pass recorded changes the plan and the session itself says what follows.

<a id="word-heat"></a>
**Misses marked on a passage's page** (`components/ChunkedText.tsx`).
Each word's misses over all time, from `progress.misses`, are marked in three strengths: one miss, two or three, and four or more.
A passage cut by a chunker this build does not have is shown as written, with nothing marked.
A line with no word to type (`* * *`, a line in a script that has none) is shown where it is, with the chunk before it; most lines are one piece, and only a line too long for one chunk is cut where a chunk starts in it (`components/shownPassage.ts`, pinned in `apps/web/tests/shownPassage.test.ts`).

<a id="scheduling"></a><a id="s5"></a>
## 5. Scheduling

**One FSRS card per chunk.** ts-fsrs, FSRS-6:
- short-term steps off, because the fade ladder does first learning;
- fuzz on, so reviews do not bunch up;
- desired retention 0.90 by default, with presets of 0.85, 0.90 and 0.95;
- longest interval 365 days.

A chunk gets its card when it is learnt: learnt means its entry has a `due`.
Its first review is the next day.
An entry with a `due` and no `stability` is a card not yet reviewed, so a chunk learnt in one build is reviewed in another without a migration.
`due` is a local day; ts-fsrs is given that day's noon, and a review is never due sooner than tomorrow.

**Reviews:**
- A passage's due chunks come one after another, each a bare pass at L5 with the words before it as its context.
- Each chunk is graded on its own, and reviewed at most once a day.
- A lapse (Again) drops the chunk to `min(level, 3)` and relearns it in the same session, once the reviews still to come are done.
  A chunk with a `due` below L5 is relearning: it climbs the ladder again, and a clean pass at L5 ends it.
  It keeps the `due` the lapse gave it.

**Grades** (`docs/research.md` §3.7):

| Grade | When |
|---|---|
| Again | Any hint; more than ~15% of words missed (2 or more on a chunk under 10 words); or the chunk was abandoned |
| Hard | 1 miss (up to ~10%); or no misses but 2 or more hesitations |
| Good | No misses and at most 1 hesitation |
| Easy | Reviews only: no misses, no hesitations, and at least the user's usual pace |

**A day's session** (`packages/core/src/schedule/session.ts`, `apps/web/src/practice/tasks.ts`):
1. Due reviews, a passage's together, the passage with the lowest predicted recall first.
2. Relearning.
3. Chunks begun on an earlier day and not yet learnt.
4. New chunks, in passage order, while the words begun today (`started`, §3) stay within the cap: 50 a day by default.
   A day that has begun nothing yet may always begin one chunk, however long.
5. After each new chunk is learnt, a link pass: the last line of the chunk before it, then the new chunk, when the one before is learnt.
6. At the end, a run through each section learnt in, from its start to the last chunk learnt there, keeping to the last 150 words or so (a rolling window, from a chunk's start).
7. A summary.

Link passes and runs are bare, at L5, and not graded: they add to the day's activity and change no chunk's progress.

The session is planned once, when it starts.
Each pass is recorded as it ends, and the session adds its own tasks (links, relearning, runs) as it goes.

**A passage's own practice.** Practising from a passage's page plans that passage alone: what is due in it, then every chunk not yet learnt, whatever the day's cap.
Once all of it is learnt, it can be run through whole, section by section, in runs of no more than 150 words.

**Settings** are kept per device in `prefs`, like the typist's pace, each one of a few choices: desired retention (0.85, 0.90, 0.95), new words a day (20, 30, 50, 80, 120), the longest interval (90, 180, 365 days), and whether a slip on a touch keyboard is forgiven.
A value that is none of the choices reads as the default.
Quiet mode, off unless it is turned on, hides the streak and the badges and leaves the counting of both as it is (§6).

**No derived tables yet.** The day's plan is worked out in memory from the passages each time one changes (`apps/web/src/store/schedule.ts`): each is cut into chunks and its progress laid against them.
A library would have to be large for this to be slow.
If one is, a `cards` table can index every chunk's state for the due queue, derived from the frontmatter in the same transaction as any write that changes a passage, and always able to be dropped and rebuilt.

<a id="rewards"></a><a id="s6"></a>
## 6. Rewards

All of these are worked out afresh from the passages' progress and the activity files, each time either changes (`packages/core/src/rewards/`, `apps/web/src/store/rewards.ts`).
Nothing is stored separately, except the day each badge was earned, so they sync for free.

**Daily goal:** clear the reviews due, plus the day's new words.
Today shows each as a bar: the reviews done today out of those done and still due, and the words begun today out of those begun and the new words still planned.

**Streak** (`rewards/streak.ts`):
- A day counts once any pass is finished on it, on any device.
  Today is never missed: it is not over.
- A streak that begins on or after 2026-12-01 starts with one freeze already banked.
  A short streak is easy to lose, and slack at the start is what helps people keep going (`docs/research.md` §5).
  A streak that began before that day is left as it was: the freeze comes when the next streak begins, and the days already practised are not rewritten.
- Each 7 days practised in a row earns another freeze, and at most 2 are held.
  A freeze is spent by itself on a day missed.
- A day missed with no freeze to spend can be mended within the 2 days after it by a day of twice the usual practice: words typed at least double the median of the 28 practised days before the miss, and at least 40.
  Until the window closes, the streak stands and Today says how to keep it.
  Once it closes unmended, the streak is the days practised since.
- An optional weekly rest day neither counts nor breaks it.
- There is no guilt messaging: a repair is offered as a way to carry on, never as a loss.

**Mastery %:** the share of a passage's words in chunks learnt and not since forgotten (a chunk relearning after a lapse does not count).

**Memory health:** the mean predicted recall now (FSRS retrievability) of the chunks with a schedule, weighted by their words.
A chunk learnt and not yet reviewed counts as 1.

**Heat maps:**
- practice by the day, 26 weeks of it, each day's words placed in a quarter of the days practised in view; days the streak kept without practice (a freeze, a repair, a rest day) are outlined;
- misses per word within a passage, underlined on its page, the darker the more often.

**Badges** (`rewards/badges.ts`), each earned once:
- first passage learnt (every chunk learnt);
- first passage mastered (every chunk at a stability of 21 days or more);
- words learnt across the library: 100, 500, 1,000, 5,000;
- streaks of 7, 30, 100 and 365 days, dated the day each length was reached;
- a passage held for 30, 90 and 365 days: every chunk learnt, none relearning or overdue, counted from the day its last chunk was first learnt (`learnt`, §3).
  A passage that falls behind and catches up again is held from where it was: forgiving, like the streak;
- word perfect: a run through a whole passage without a miss, earned by the pass itself;
- a comeback, practising again after a week or more without, framed as a welcome.

Every other badge is derived from the state it describes.
The app writes each one derived and not yet recorded into this year's activity file, and says so in a small notice that goes by itself.

**Celebrations** are small: a check that pops when a chunk is learnt, and the badge notice.
Both keep still under `prefers-reduced-motion`.

**Progress screen:** the streak and freezes, the practice heat map, totals (words and passages learnt, minutes, passes), each passage's mastery and health, and every badge, earned or how to earn it.

**Quiet mode** (`rewards.quiet` in `prefs`, off by default) hides the streak, its flame and the badges on Today, on Progress, in the notice when a badge is earned, and on a word-perfect run.
The days are still counted, and a badge is still written down when it is earned, so turning it off shows them as they stand.
Mastery, memory health and the practice heat map stay.
A day the streak kept without practice is not marked on the heat map while quiet mode is on.

<a id="local-store-and-the-app"></a><a id="s7"></a>
## 7. Local store and the app

**IndexedDB through Dexie** (`apps/web/src/store/db.ts`):
- `notes`, keyed `[connectionId+id]`, and `folders` mirror the tables in skysa-notes' `docs/ARCHITECTURE.md` §7, "IndexedDB schema (Dexie)"; `prefs` mirrors the one of that name in skysa-notes' code.
  A "note" is any markdown file in the library: a passage, or a year's activity.
- Every row has `connectionId = 'local'`, connected or not (§10, "The web store").
- Each row also keeps its title and source read out of the file, so a list need not parse every file.
- Version 2 adds sync's tables: `syncState`, `opQueue`, `files` and `fileBytes`, and a passage's `remoteId`, `remoteVersion`, `syncedHash` and `deletedLocally`.
- Version 3 adds `credentials`: the credential each connection is reached with (§10, "The sync client").
- Writes set `dirty`, and queue what the remote is owed in the same transaction, while the library is connected (§10, "The web store").
- Deleting a passage or a collection removes its rows while the library is not connected, and leaves tombstones while it is.
  Either way an undo notice puts them back.
- A version only adds, and an upgrade carries forward what an older build wrote.
- A component reads and writes the database it is drawn over (`useDb`, `store/database.tsx`, from skysa-notes): the app's own, unless a `DatabaseProvider` above it names another, as a test does with one of its own.
  The screens and the store's hooks read it too, so nothing hands a database down as a prop.
  Only the sync runtime (`sync/runtime.ts`) is built over the app's own.

**Recording a pass.** `recordPass` (`apps/web/src/store/practice.ts`) is one transaction:
1. Read the row's current `source`, and cut it into chunks by its own `chunker`.
2. If the chunk practised is no longer one of them (the words were edited meanwhile), refuse and say so.
3. Fill gaps left by another tool (§3, "Writes"), then set the practised chunk's entry from what the file has for it now.
4. Write the `progress` block back, in passage order, and nothing else of the file.
5. Add the pass to today's line in `.memoriam/activity-YYYY.md` (row id `activity-YYYY`), made on the first pass of a year.
   If that file cannot be read, the pass is still recorded, and the user is told the day was not.

Two tabs practising at once therefore cannot overwrite each other: each changes only its own chunk's entry, in the file as it is when the write is made.

**Export and import** (`apps/web/src/archive/`, on the Settings screen).
Unless the library syncs, the only copy of it is the one in this browser, so a backup is a file the user keeps.
- **Export** writes a ZIP of every row at its path, byte for byte, the activity files included (§3, "Layout").
  An empty collection gets a folder entry of its own.
  Entries are stored, not deflated: passages are small, and a stored archive needs no compressor.
  Names are UTF-8.
  A name that a case-insensitive disk would take for another is numbered, `name (2).md`, though the library's own naming already keeps them apart.
  The archive is named `memoriam-YYYY-MM-DD.zip`, for the day on the user's clock.
- **Import** takes `.md`, `.markdown` and `.txt` files and ZIPs, several at once, in one transaction:
  - **Reading.** A ZIP's stored and deflated entries are read, the latter through the browser's own `DecompressionStream`.
    What an operating system adds (`__MACOSX/`, `.DS_Store`) is dropped.
    An export unpacked and compressed again as a folder is read from the folder that holds `.memoriam/`.
    A file that is not UTF-8, or an entry that is damaged or encrypted, is named to the user and left out.
  - **A passage the library has** is found by its `id`, or by its path when it has none.
    If `mergePassage` finds the same words and details, the progress is merged and `updatedAt` stays where it was, since practice is not an edit.
    If they differ, the incoming file is added as a copy in the same collection, with a new `id` and its title followed by "(imported)".
  - **A passage the library lacks** is added at its own path and with its own `id` where they are free, and under a free name and a new `id` where they are not.
  - **A year's activity** is merged into the library's with `mergeActivity`, or added where the library has none.
    One that cannot be read is named and left out.
    Other files under `.memoriam/` are left out.
  - **A `.txt` file** becomes a new passage, titled from the file's name.
  - The user is told, in sentences, how many passages were added, merged, already up to date or copied, whether practice records came in, and what was left out.

**The app's words.** Every word the user reads comes from the catalog: `t('…')` in `apps/web/src/i18n/t.ts`.
- Messages are whole sentences with `{placeholders}`, and `{ one, other }` plurals.
- Words are never pieced together in code.
- An ESLint rule (`INLINE_WORDS`) refuses literal words in JSX.

**The stylesheet** (`apps/web/src/styles/`, the method from skysa-notes #458).
It is a file for each part of the app, which `styles/index.css` imports in the order they cascade.
A later rule of the same specificity wins, so the order is part of what is drawn.
The split cut the single `styles.css` into slices in its own order, and the CSS it builds was byte for byte the same.
`tests/styles.test.ts` holds the folder to the imports.
- **Tokens.** `styles/tokens.css` names the steps everything is drawn in: spacing (`--space-*`), corners (`--radius-*`), how far something is lifted (`--shadow-*`), sizes of words (`--text-*`) and what is over what (`--z-*`).
  A test checks that every variable the sheet uses is declared, and that every step is declared in `tokens.css`.
- **Sizes of words are steps only.**
  A test refuses a `font-size` between the steps.
  A field's size is a step held to `--text-field-floor`, 16px, below which Safari on a phone zooms in when it is focused; a size in `em` follows the words around it.
- **Spacing is steps where a step is near.**
  Padding, margins and gaps within two pixels of a `--space-*` step were snapped onto it, except where the exact size is the point.
  Kept as they are: the practice caret's 1px margin, which sets it a hair off the letters either side; and, further from any step, the 1.25rem inside a dialog and the error screen, and the palette's 4rem from the top.
- **Brand defaults.** `--brand` and `--on-brand` have defaults there, the default brand's colours, under `:where(:root)`.
  It weighs nothing, so the brand's stylesheet wins whichever loads first, and a page without it still has its colours.
  A test keeps them equal to `brand/brand.json`.

**A newer build in another tab ends this one.**
As skysa-notes (`store/staleTab.ts`): the older tab flushes what it holds, closes its database for good, and says it is out of date.
A frozen tab lets go of the database (`store/frozenTab.ts`).
Only the app's own database is watched for either (`watchTab` in `store/db.ts`), not every one `createDatabase` makes.
The frozen-tab watch puts a listener on `document`, and a database made for a test, or beside the app's for a moment, would otherwise leave one behind for each.

**Where the app is.** The location lives in the URL hash: TanStack Router with hash history, a file route for each screen (`#/library`, `#/passage/<id>`).
The server is only ever asked for `/`, so the service worker's one fallback covers every screen offline, and no passage's id or name is sent to a server.

**Keyboard.** Commands are registered by the components that own them (`apps/web/src/commands/`), and the palette and the shortcuts read the same list.
Shortcuts need a modifier, so they never collide with typing during practice.
A command is registered again only when what the palette shows of it changes (its label, group, chord, or whether it can run), not for a new `run`, which most callers hand over on every render; the registered command calls the latest `run` (`useLatest`), so the palette is not told of a change on every render.
- `Mod+K` opens the palette (`components/shell/CommandPalette.tsx`, ported from skysa-notes).
  It is the only chord: the screens are a tap away in the bar, and the chords a browser keeps for itself (`Mod+N`, `Mod+T`) cannot be taken.
- `components/AppCommands.tsx` registers what can be done from anywhere: go to each screen, start today's practice, add a passage, export a backup.
  A passage's page adds practising and editing that passage while it is open.

<a id="chord-handling"></a>
**How a chord is heard** (`apps/web/src/commands/`, pinned in `apps/web/tests/commandPalette.test.tsx` and `apps/web/tests/chord.test.ts`).
A shortcut is two things that must agree, what the app listens for and what it tells the user it listens for, so a chord is written down once, as a thing to match against an event and a thing to print.
- One listener hears every chord: two listeners for the same chord would both fire, and the second's `preventDefault` comes too late to mean anything; here the first match wins and nothing after it runs.
- A disabled command still takes its chord, so pressing it does not fall through to the browser's own (`Mod+N` opening a window), a stranger answer than nothing ("is swallowed rather than passed on when the command cannot run").
- A keystroke something nearer has already handled is left alone: the listener checks `defaultPrevented`.
  The case that matters is CodeMirror's default keymap, in skysa-notes' editor: on a Mac its emacs bindings take `Ctrl+K` (kill to the end of the line) and `Ctrl+E` (to the end of the line), and a handled binding calls `preventDefault` but still lets the event bubble.
  Without the check the editor would delete the rest of the line and the palette open over it, with the undo out of reach ("leaves alone a keystroke something nearer has already handled").
- A key held down is heard once, not once per repeat: auto-repeat on skysa-notes' `Mod+E` would remount its editor several times a second, each remount flushing a pending edit ("fires once for a key held down, not once per repeat").
- While a dialog is up every chord is held, since a chord behind it would act on a screen the user cannot see, and the Enter after it would run a second command.
- The registry is read when a key is pressed, not subscribed to: the keyboard needs the commands as they are at that moment, and a subscription would draw the listening component again on every registration.
- `Mod` is Cmd or Ctrl, both accepted everywhere, not a platform sniff: on macOS `Ctrl+K` is free, and on Windows `Meta+K` is the system's, so accepting either costs nothing, and a browser that reports an unexpected platform still gets a working shortcut.
- A spec naming a modifier other than `Mod`, `Shift` or `Alt` throws: `Ctrl+K` read quietly as `K` would fire on every `k` typed outside a field and be printed as `K`, both halves agreeing and both wrong; specs are in the source, so the throw is seen the first time the app opens ("refuses a modifier it does not know").
- Only the label asks which platform it is on: `navigator.platform` is deprecated and `userAgentData` is Chromium's alone, so both are asked, with the user agent, and any of them will do.
  A wrong guess prints `Ctrl` to someone holding a Mac, a wrong label and never a broken shortcut.
- The arrows, Enter and the Apple modifiers (⌘ ⌥ ⇧) are symbols, the same in every language, and run together with no separator, as Apple writes them; the keys that are words come from the catalog, joined with `+`.

<a id="command-registry"></a>
**The registry** (`commands/registry.ts`, `commands/context.tsx`, pinned in `apps/web/tests/commandPalette.test.tsx`).
Commands are registered by whoever owns the action, not collected in one place: leaving a practice run needs the pass recorded first, and what is pending is known only inside the practice screen.
- The registry lives in a provider, not a module singleton: a test renders the app more than once in a file, and a registry outliving one render would carry one test's commands into the next.
- The provider makes it with `useState`'s initialiser, not `useMemo`: both give one value for the life of the component, but React documents `useMemo` as a cache it may drop, and a registry dropped would take every registration with it.
- Declaring a command with no provider above does nothing, since a screen drawn on its own is not wrong to offer what it can do; reading the list with none throws, since that is a mistake ("says so rather than silently registering nothing").
- Commands are kept by id, so registering the same command again replaces it rather than doubling it.
- A hold on the chords is an object of its own, counted, so releasing one twice never releases somebody else's.
- `list` returns the same array until something changes: `useSyncExternalStore` compares snapshots by identity, and a new array on every read would draw again for ever ("hands back the same list until something changes").
- In StrictMode's double mount the new registration lands before the old cleanup runs, so a cleanup removes a command only while it is still its own ("does not let a stale cleanup remove a live registration").
- The hold is taken in the layout phase, not a passive effect, which React flushes after the commit: a keystroke could fall in the gap.
  The gap is near unreachable, since React flushes pending passive effects when a discrete event reaches its root listener, but closing it costs nothing.

<a id="palette-behaviour"></a>
**The palette** (`components/shell/CommandPalette.tsx`, pinned in `apps/web/tests/commandPalette.test.tsx`).
It exists because a shortcut nobody can see is one nobody has: each row prints its chord, from the same registration the keyboard reads.
- A row matches when every typed word appears somewhere in its label or group, in any order ("passage new" finds "New passage"); it is not fuzzy, since a list this size is read rather than searched.
- Rows are sorted by group, then label: registration order is mount order, which changes as the user moves about, and rows that move cannot be learnt.
- The cursor starts on the first row that can run, since commands that cannot run are shown on purpose, and Enter on a disabled first row did nothing; it rests unset until the user moves, because the resting place depends on the filtered list.
- The highlight is an index, pulled back inside the list when a screen unmounting under the open palette takes its commands away, or Enter would run nothing.
- The highlight is an `aria-activedescendant`, not the focus, so nothing scrolls it into view by itself; the active row is scrolled into view as it moves.
- The keys are handled on the field, where the focus is from the moment the palette opens.
  The field is the only thing that takes the focus, so refusing Tab is the whole focus trap, and Escape stays reachable because it is bound there.
- The field is a `combobox` naming the active row, or a screen reader says nothing as the arrows move; it is `aria-expanded` only while there is a list, since pointing at a `ul` that is not drawn is worse than saying the box is closed.
- ARIA gives `option` presentational children, so a row holds nothing focusable: a `button` in a row is announced as plain text while still in the tab order, which is how the focus used to escape the dialog.
  A row acts on `mousedown`, with its default prevented, so the field keeps the focus and the keyboard still works.
- A press on the backdrop has its default prevented too, so one not let go there leaves the focus in the field.
- Choosing closes the palette, then runs the command; both happen in one handler, so the order does not decide where the focus ends up.
- The focus goes back as it closes only where nothing took it: whether a command ran is not the question, since most commands do not touch the focus.

<a id="dialog-focus"></a>
**Dialogs and the focus** (`components/ui/useFocusBack.ts` and `components/ui/usePressOutside.ts` at the start of the hardening, now `framework/modal.ts`; pinned in `apps/web/tests/framework/modal.test.tsx`: "is not handed to what had it once that has left the page", "goes back to what had it as the dialog was first drawn, past the dialog’s own field", "is not one begun outside and let go in the dialog, nor the other way" and "is one still when the page draws again while it is held", where `apps/web/tests/useFocusBack.test.tsx` and `apps/web/tests/usePressOutside.test.tsx` pinned them at the start of the hardening).
- Removing the focused element does not put the focus back where it came from: the browser drops it on the page's body, and a keyboard user who opened a dialog and pressed Escape has lost their place.
- So the focus goes back to the button that opened the dialog where it is named, and otherwise to whatever had the focus as the dialog was first drawn, read then, before a field inside takes it; it is not handed to an element that has left the page.
- A press on the page around a dialog closes it only if it began and was let go there: not a drag begun in the dialog (across a field's text, or a palette row) that ends outside, nor one begun outside that ends in it.
  A press let go on the dialog still sends its `click` to the element that holds both, so where it was let go is noted on `pointerup`.
  The handler is read as the press ends, since a draw between its start and its end would make a new one.
- A `dialog` element may lack `showModal` and `close` (jsdom has neither), so the clean-paste preview opens it by its `open` attribute there.
  Its second control takes the focus: Cleaned in the comparison, Cancel in the prompt to discard (`components/CleanPreview.tsx`).

<a id="notices-timing"></a>
**Notices** (`components/Notices.tsx`, `components/UndoNotice.tsx`, `components/BadgeKeeper.tsx`).
The notices are held above the screens, because the screen a delete was made on is often the one it takes away: a passage deleted from its own page is read about from the Library.
- A delete can be taken back for 10 seconds (`UNDO_WINDOW_MS`), long enough to notice and reach for the button.
- The clock stops while the notice holds the pointer or the focus, and the two are tracked apart, since either can end while the other goes on.
- A touch sends `mouseenter` and never `mouseleave`, which held the notice up for good; so a `mouseenter` within a second of a `touchstart` (`TOUCH_ECHO_MS`) is the touch's own, and a mouse on the same device later still holds it.
- A second delete is a new notice with a new clock, not the first one's running on.
- The badge notice stays 8 seconds (`SHOWN_MS`).
  The badges last tried are remembered, so a file that cannot be written is not tried again on every change.

<a id="screen-boundaries"></a>
**Errors and boundaries** (`routes/__root.tsx`, `routes/index.tsx`, `components/shell/`, pinned in `apps/web/tests/errorScreen.test.tsx`).
- The root route's boundary is the last there is: a route without one lands there, and so does anything the layout throws.
- Each screen has its own boundary under the root's layout, so the layout, and the update prompt in it, outlive a screen that throws.
- `throw` takes anything, and the error screen is the one place that must not throw over what it was handed ("does not throw over something that is not an Error").
- Try again draws the same screen again, which is enough when what failed has since passed: the other tab closed, the space freed.
- The stale-tab gate is outside the router, so no route's error screen can take its place: once the database has closed, every query under it fails.
  Its reload is injected for tests, since jsdom has no navigation.
- The router has nothing to wait on at boot: the app draws from local state before any network call.

<a id="passage-editor"></a>
**The editor** (`components/PassageEditor.tsx`, pinned in `apps/web/tests/libraryScreens.test.tsx` and `apps/web/tests/cleanPasteScreen.test.tsx`).
A passage is saved when the user says so, not as they type: it is practised from what was saved, and half an edit is not a passage anyone means to learn.
- What editing began from is kept, so a save of the same passage in another tab meanwhile is not taken for a change made here.
- Leaving with changes unsaved asks first, by Cancel, by the bar of screens, or by closing the tab.
  The blocker reads whether a save is leaving from a ref at the moment it is asked, which is after the save has begun to navigate, when state still says there are changes.
- A paste that cleaning would change is held, and nothing is written into the field until the user picks a version; a paste that needs nothing goes in as the browser would put it.
- A textarea's value has `\n` line endings and its selection offsets count in that value, so the paste is made `\n` too before it is spliced in.
- The collection chosen is always one of the options, even one the editor was opened into that is not among the known collections, so what is shown is what will be saved.

<a id="window-queries"></a>
**What the window is** (`components/ui/layout.ts`).
A media query is asked in code only when its answer changes what is drawn: a practice session on a touch screen, or the install banner in a browser tab.
A width or a pointer decided in code and again in the stylesheet is two answers that can disagree by a pixel, so what only changes how something looks is a media or container query in the stylesheet.
`matchMedia` hands back a new object on every call, and a new object would be a new subscription, so one is kept per query.
The query is read on the first render, so the first frame is already right.
A browser with no `matchMedia` (jsdom, in every test) answers no to every query.

<a id="icons-and-bars"></a>
**Icons, the bar and the run's progress.**
- The icons are drawn in the app (`components/Icon.tsx`), not installed: a package would be a dependency for a dozen conventional shapes.
  Each is a path on a 24-unit grid, stroked in `currentColor`, so a button's colour and the dark theme reach it with no second rule: Today a sun rising over the horizon, the Library books on a shelf, Progress a rising bar chart, a streak a flame, a hint a light bulb, a badge a rosette on two ribbons, a freeze a snowflake.
- The bar of screens (`components/shell/NavBar.tsx`) is across the bottom of a phone, within reach of a thumb, and across the top of a wider window.
  A passage's own screens and the editor belong to the Library, and the bar says so: it shows where a screen belongs, not only which one is open.
- A long run's progress (`components/ui/RunProgress.tsx`, as skysa-notes') is a bar, with the file it is on under it, lightly.
  A path too long for its line is cut in the middle, keeping its last 24 code points whole (`KEPT_END`): its start says where the file is and its end which file it is.
  CSS cuts only the end of a line, so the path is two spans and only the first gives way; it is split by code point, so a character outside the BMP is never cut in half.
  The file's line is not live, since it changes faster than anyone could listen and the sentence above says how far the run has got, and a space holds the line so the buttons do not jump.

<a id="catalog-shape"></a>
**The catalog's shape** (`i18n/catalog.ts`, `i18n/t.ts`, pinned in `apps/web/tests/i18n.test.tsx`).
A catalog is plain data, the shape a translation platform reads as JSON, grouped in namespaces by the part of the app that says each message.
It holds no functions, so a translator never writes code, and nothing is compiled at runtime, which the Content-Security-Policy would refuse ([§9](#security)).
- A placeholder is `{name}`, filled from the call's params: a number written in the catalog's locale, a string as it is.
- A plural is `{ one, other }`, or whichever of the [CLDR plural categories](https://cldr.unicode.org/index/cldr-spec/plural-rules) the language has, picked by `Intl.PluralRules` from `count`; `other` is always there.
  Each form is a whole sentence: "it" or "them", "was" or "were", are the translator's to choose, never the code's.
- Rich text is `<name>…</name>` around the words a tag wraps, drawn by `rich()` with a function per tag, never nested.
- A namespace has no key named after a plural category, since an object with `other` in it is read as a plural.
- The locale is settled once as the page loads and never changes under it: a language chosen later would be a reload, so nothing tells React that the words moved.
- A key with no message answers with the key rather than throwing: it cannot happen while keys are typed, and a missing word is not worth taking the screen down for.

<a id="dates-shown"></a>
**Days and times shown** (`i18n/dates.ts`).
The names of days and months come from the browser's own locale data (`Intl`), not the catalog: they are the language's words, not the app's.
A day, `YYYY-MM-DD`, is formatted at its noon in local time, the same day whatever the clocks do.
A weekday's name by number takes 4 January 1970, a Sunday, plus the number.
A moment is the time alone today, and the day with it before today.
The examples the formats were written with, for 13 October 2026 at 14:32:
- `weekday`: the long weekday name, which the comment showed as "Thursday": an example of the form, not that day's name, since 13 October 2026 is a Tuesday; `formatDay('2026-10-13', 'weekday')` gives "Tuesday", and `weekdayName(4)` gives "Thursday";
- `medium`: "13 Oct 2026";
- `short`: "Tue 13 Oct";
- a moment before today: "13 Oct 2026, 14:32";
- a moment today: "14:32".

Those are en-GB's forms.
The locale is `en`, which Node 22 and the browsers resolve to en-US, giving "Oct 13, 2026", "Tue, Oct 13", "Oct 13, 2026, 2:32 PM" and "2:32 PM"; a test that pins them settles which is meant.
A browser's ICU may put a narrow no-break space (U+202F) before "PM" where Node 22 here puts an ordinary space, so an assertion should not pin that character.

<a id="sample-passage"></a>
**The sample** (`sample/psalm23.ts`, pinned in `apps/web/tests/sample.test.tsx`) is Psalm 23 in the King James Version, which is in the public domain.
A blank line parts each verse, and a chunk never crosses one ([§3](#files)), so the first pass is the opening line.
It is made as any new passage is, with the same details.

<a id="size-budget-workaround"></a>
**Owed: the empty screens' buttons borrow `practice-actions`.**
On Today and in the Library, the buttons offered on an empty library are wrapped in `practice-actions`, the practice screen's class, because it already stacks buttons and the stylesheet's size budget (`allStyles` in `apps/web/scripts/size.mjs`) had no room for a rule of their own.
That is a workaround: the fix is a class of the empty state's own, with the budget raised for it in the same pull request or room made elsewhere in the sheet.

<a id="hardening"></a>
### Hardening

The web app, the Worker and core are being hardened against code that patches a problem instead of fixing it.
The migration is in progress: the framework below is built, and the call sites move onto it stage by stage (§12, "Hardening").
- **Effects.** `useEffect`, `useLayoutEffect` and `useInsertionEffect` are called only inside the framework's narrow named hooks.
- **Timers.** `setTimeout`, `setInterval`, `requestAnimationFrame`, `requestIdleCallback` and `queueMicrotask` go through one timer module.
- **Comments.** Comments in product code (`apps/web/src`, `apps/api/src`, `packages/core/src`) take only these forms:
  - a tool directive: an `eslint-disable-next-line` that names its rules, never a `skysa/` one, and ends `-- reason`, or a `@ts-expect-error` with its reason;
  - one `/** JSDoc */` directly above an exported declaration or a member of an exported type, short, saying what the name and the types cannot;
  - a comment that is nothing but a vendor's documentation URL;
  - a one-line `// docs/ARCHITECTURE.md#…` citation alone above a module-level declaration, whose anchor exists.
  The translator's notes in `apps/web/src/i18n/en/` are kept for now, pending the owner's word.
- **Why.** An effect or a timer patches a lifecycle or ordering problem and hides it, and the problem stays.
  A comment justifies a quick fix, goes stale, and nothing can check it.
- **The rules are the shared kit's.** `skysa/no-effects`, `skysa/no-timers` and `skysa/no-comments`, switched on by the `hardening` option of `@skysa/eslint-config` from 1.2.0.
  Memoriam writes none of its own, and switches them on when that release is pinned.
- **What to use instead:**
  - a value worked out from props and state is derived in render;
  - state reset for a new item is a `key`;
  - what the user did is handled in its event handler;
  - what changes outside React is a store read with `useSyncExternalStore`;
  - focus, dialogs and time are the framework's hooks;
  - work that follows data is a service started at boot ([below](#background));
  - a request's deadline is `AbortSignal.timeout`;
  - where time is the feature, the code is handed a `setTimer` port.
- **Where the knowledge goes.** Reasons, and facts about browsers, libraries and formats, go in this document.
  Behaviour goes in a test's name.
  Meaning goes in names and types.

<a id="framework"></a>
### The framework

`apps/web/src/framework/` is the bottom layer of the web app, and the only place that may call React's effect hooks or a timer.
It imports only `react`, `react-dom`, `@skysa/storage` and its own files, and holds no words the user reads.

| File | Exports |
|---|---|
| `kit.ts` | `setTimer(cb, ms)`, which returns its cancel; `sleep(ms)`; `afterThis(cb)`, over `queueMicrotask`; `useLatest(value)`, a ref written after the render that brought the value |
| `clock.ts` | `Clock` (`wall`, `monotonic`, `setTimer`), `Cancel`, `browserClock`; `alarm(clock, read, at, run)`, once a reading reaches a time; `within(clock, work, ms)` and `TIMED_OUT`; `yieldToMain()` |
| `time.tsx` | `ClockProvider`, `useClock`; `useTimeout(ms, onElapsed)`; `useAlarm(at, onDue, read)`; `useDue(at, read)`, a store read with `useSyncExternalStore` whose subscription arms an `alarm` |
| `registered.ts` | `Registrar`; `useRegistered` and `useRegisteredInLayout`, an entry held while drawn; `useWindowEvent(type, handler)` |
| `modal.ts` | `useModal`: Escape and a Tab cycle on the dialog, a press begun and let go on the backdrop, and the focus given back as the dialog goes |
| `focus.ts` | the ref callbacks `focusOnMount`, `focusFirstOnMount`, `selectOnMount`, `scrollIntoViewOnMount`; `useFocusable`, one ref for the life of a component, with a `focus()` for a handler |
| `download.ts` | `saveFile(blob, filename, clock)`: a hidden link clicked, then its object URL revoked after `DOWNLOAD_GRACE_MS` |

- `kit.ts` is a temporary copy of the shared kit's primitives, replaced by the kit's import at 1.2.0, and nothing is added to it.
  After that, the effect allow-list is `time.tsx`, `registered.ts` and `modal.ts`, and the timer allow-list is empty.
- `setTimeout` treats a delay above 2^31-1 ms (about 24.8 days) as zero, so `alarm` arms at most that long, reads the clock again on waking, and arms again while it is early.
- Browsers hold a nested `setTimeout` to at least 4 ms after five levels, so `yieldToMain` posts a message on a `MessageChannel` instead.
- An inline ref callback is a new function on every render, which React attaches again and which pulls the focus back each time, so the focus refs are module-level functions, and `useFocusable` makes its ref once.
  There is no merging of refs for the same reason.
- A dialog gives the focus back in a passive effect's cleanup: a layout effect's runs before the dialog is removed, and would see the dialog's own field focused.
- Tests drive time with a fake `Clock` (`apps/web/tests/support/fakeClock.ts`), and never `vi.useFakeTimers`, since fake-indexeddb runs on real timers.

<a id="background"></a>
### Work in the background

Work that follows data, whether or not a screen is open, is moving to services: recording earned badges, asking the browser to keep storage, claiming the connection, reconciling the account.
A service is a function `(deps) => stop`, started once at boot, rather than an effect in a component that happens to be drawn.

<a id="pwa"></a><a id="s8"></a>
## 8. PWA

- **Generated service worker.** The service worker and the manifest are built by the shared kit's `@skysa/pwa` from what this app hands it (`PwaApp`, made in `apps/web/pwaApp.ts`) and from its brand (below).
  How they are built is the kit's ([kit §8, "PWA specifics"](https://github.com/skysa-org/skysa-kit/blob/main/docs/ARCHITECTURE.md#pwa-specifics)): the shell precached, so the app starts offline; `/api/*` and the storage providers' origins network-only, so none of the worker's caches answers one; nothing inline written into the page (§9); and the checklist a browser applies before it offers to install, which is a test there.
- **One route.** The app has one, `/`, and where in it a link opens is in the hash, which no request carries: the shell answers `/`, and any other path on the origin is left to the network.
  `MEMORIAM_PWA` in `pwaApp.ts` hands that route to the build, and `tests/pwa.app.test.ts` checks every route the router has against it.
  It is no share target.
- **Updates.** `registerType: 'prompt'`: a new build waits for the user to reload, and never swaps in under a pass being typed.
- **Reload stops the app's requests first** (the kit's `makeWay` and `makeWayWhenAsked`, from skysa-notes #360).
  Reload asks the waiting worker to take over, and Chromium lets it only once the worker it replaces has no fetch event in flight.
  A request that starts while the take-over waits holds it for Chromium's five-minute limit, through Reload pressed again and a reload by hand.
  A sync keeps requests going, so Reload looked dead.
  So Reload pauses this tab's sync, as Pause syncing does (§10, "The sync client"), and asks every other tab to pause over a `BroadcastChannel` (the kit's `skysa-update`).
  It gives them 250 ms, then asks.
  A pause lasts only until the app is opened again, so syncing starts again by itself after the reload.
  The prompt says it is updating meanwhile, and after ten seconds what else will do it.
  A tab still on a build from before this does not listen, and can still hold the take-over to the five minutes.
  Builds before the kit's called the channel `memoriam-update`, so a tab still on one of those does not hear a newer one either.
- **Brand.** The name, colours, icons and fonts come from a `brand.json`: `apps/web/brand/` by default ("Memoriam", in indigo, on the system fonts), or the file `MEMORIAM_BRAND` names.
  The default is the app's, handed to the build (`DEFAULT_BRAND` in `pwaApp.ts`), and `tests/brand.app.test.ts` holds it to what is said here.
  The kit reads and checks the file, stopping a build with a brand that would install without its icon, and its JSON Schema is the kit's (`@skysa/pwa/brand.schema.json`).
  The default icons are drawn by `apps/web/brand/draw-icons.mjs`.
- **Installing from the browser.** As skysa-notes.
  Chromium's install event is held for a banner.
  Safari's menu path is named on iPhone, iPad and Mac.
- **Keeping data.** Safari deletes a site's storage after 7 days without use unless the app is installed to the home screen, and any browser may clear storage it has not been granted for good when the disk runs short.
  Unless it syncs, the only copy of the library is this one.
  So, once there is a passage to keep:
  - **The install banner** shows, and not before.
  - **Persistent storage.** The app asks for it (`navigator.storage.persist()`, `store/persistence.ts`).
    After a refusal it asks again a month later.
    Chromium and Safari answer by how the site is used, so a later ask may be granted.
    Firefox asks the user, who is not to be asked on every visit.
    Settings says whether the browser has agreed, and can ask again.
  - **The backup reminder** (`store/backup.ts`) shows on Today a week after the first passage if no backup has been made here.
    After that, it shows a week after the last export, but only if any file has changed since; a day's practice changes the activity file.
    "Not now" puts it off for three days.
    An export from anywhere notes the day.
    A library that syncs is not reminded: it is kept in the user's own storage as well.

<a id="practice-reminder"></a>
- **A daily reminder is a calendar file.** A PWA cannot schedule a local notification, and Web Push would need a server that then knows when someone practises.
  Settings offers a time and downloads an iCalendar file (`packages/core/src/calendar.ts`) for one daily event at that time, in floating local time, whose URL opens the app.
  The file is built in the browser, nothing is sent anywhere, and the user's own calendar app is what rings.

<a id="install-paths"></a>
**How each browser installs** (`apps/web/src/install/`, pinned in `apps/web/tests/install.test.tsx`).
The banner names only what a browser can do; anything else would be advice it cannot follow.
- **Chromium** says for itself, with `beforeinstallprompt`: the app can be installed now, and here is the prompt to do it with ([MDN](https://developer.mozilla.org/en-US/docs/Web/API/BeforeInstallPromptEvent)).
  TypeScript's DOM types do not have the event, so the app declares it.
  It comes once, whenever Chromium decides, which can be before the banner that shows it has mounted, so `installPrompt.ts` listens from the moment `main.tsx` imports it, and holds the event until the banner asks.
  Its default, Chromium's own install bubble, is prevented, so the banner is the one way it is offered.
  Its `prompt()` may be called once: the offer is spent from the moment it is asked, whatever the answer, and Chromium sends a fresh one when it would offer again.
  A decline is not kept; only the banner's own dismissal is for good.
- **iPhone and iPad**: "Add to Home Screen" in the Share menu, Safari's and, since iOS 16.4, every browser's there; there is no `beforeinstallprompt`.
- **Safari on a Mac, from 17 (Sonoma)**: File › Add to Dock.
- Neither has an API that says so, so both are read from the user agent ([MDN](https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps/Guides/Making_PWAs_installable)).
  iPadOS asks for desktop pages and reports itself as a Mac (`Macintosh`), so a Mac with more than one touch point is an iPad.
  A Mac user agent naming Chrome, Chromium, Edge, Firefox, Opera or Brave is not Safari.
- Firefox on a desktop does not install web apps at all, and is not named.
- An installed app opens in a window of its own (`display: standalone`), and Chromium moves a tab into one as it installs, so the banner shows only in `(display-mode: browser)`.
- The app's name in the banner is the brand's (`VITE_APP_NAME`, [below](#build-constants)).

<a id="storage-asks"></a>
**Asking to keep the library** (`components/StorageKeeper.tsx`, pinned in `apps/web/tests/persistence.test.ts`).
It shows nothing: Firefox asks the user itself, and the other browsers answer without asking.
It asks once a page load, as soon as there is any live passage; a second ask while the first is out would be a second prompt in Firefox.
Where there was nothing to ask about yet (no passage, only the app's own files), it asks again on a later change.

<a id="update-waits"></a>
**The update prompt** (`components/shell/UpdatePrompt.tsx`, pinned in `apps/web/tests/UpdatePrompt.test.tsx`).
Reload stops the app's requests first because, asked while a sync was going, the new build waited minutes to take over and the button looked dead.
If the page has not reloaded 10 seconds after Reload (`SLOW_MS`), the prompt says what else will do it.
What it does before the update is injected, since a test has no sync to pause and no other tab to tell.
Another tab's Reload pauses syncing here too (`makeWayWhenAsked`, which `main.tsx` starts and never stops).

<a id="build-constants"></a>
**What the build tells the app** (`ImportMetaEnv` in `apps/web/src/env.d.ts`, set by `define` in `apps/web/vite.config.ts`).
- `VITE_APP_VERSION` is `package.json`'s version, which the sync client reports as the app's (`sync/runtime.ts`).
- `VITE_APP_NAME` is the brand's `name`, read by the kit's `loadBrand`, which the install banner names.
- Both are absent under Vitest, and the code falls back: `0.0.0-dev`, and the catalog's "this app".

<a id="boot-order"></a>
**What `main.tsx` does, in order, up to the first render.**
1. Imports `./jitless.js` first, before any module that builds a zod schema ([§9](#zod-jitless)).
2. Imports the install listener, since Chromium's offer can come before the banner mounts.
3. Takes the connect outcome out of the query before the router reads the address (`sync/connectReturn.ts`).
4. Asks again about a code an operator's gate gave this device to hold, where that is due: hourly, and at once after a refused connect (`askAgain`).
5. Starts the sync scheduler, which is never stopped: it follows the library's binding, and syncs nothing while there is none.
6. Listens for another tab's Reload (`makeWayWhenAsked`).
7. Draws the stale-tab gate outside the router ([above](#screen-boundaries)).

<a id="security"></a><a id="s9"></a>
## 9. Security

The Content-Security-Policy in `apps/web/public/_headers`, checked by `tests/csp.test.ts`:
- `script-src 'self'`, and no inline script, `eval` or `new Function` in the shell.
  This is a hard requirement.
  Where the library syncs, the shell holds a long-lived credential in IndexedDB (§10, "The sync client"), as skysa-notes' does.
- `connect-src`: this origin, which serves the API, and the hosts of the storage providers the browser syncs with directly, as skysa-notes lists them.
  These are `*.dropboxapi.com`; `graph.microsoft.com` and the hosts OneDrive serves file bytes from (`*.files.1drv.com`, `my.microsoftpersonalcontent.com`, `*.sharepoint.com`); and `www.googleapis.com`.
  Nothing else leaves the device.
  The change relay's socket (§10, "The change relay") is on this origin too, at `wss:`, which `'self'` covers in a browser that follows CSP Level 3.
  A browser that does not refuses the socket, and finds other devices' changes by polling, as without a relay.
  The kit's relay link still asks for a ticket again there, each time the app comes to the front, and at most once a minute while it is in view.
  `wss:` is not added for it, since that would let script reach any WebSocket host.
- `src/jitless.ts` stops zod probing for `new Function`.

<a id="zod-jitless"></a>
**zod without `new Function`** (`apps/web/src/jitless.ts`).
zod decides whether it may compile parsers with `new Function` the first time an object schema is built, which in this app is at import time.
Under `script-src 'self'` the probe is refused; zod catches the refusal, but the browser still reports a CSP violation for it.
`z.config({ jitless: true })` turns the compiling off and skips the probe; parsing is interpreted either way under this policy.
The option is not in zod's documentation: it is read in zod's `allowsEval`, in `v4/core/util.ts`.
So `./jitless.js` is the first import of `main.tsx`, before any module that builds a schema.

<a id="sync"></a><a id="s10"></a>
## 10. Sync (Phase 2)

Sync is the shared kit's, [skysa-org/skysa-kit](https://github.com/skysa-org/skysa-kit) ([skysa-notes' record 0018](https://github.com/skysa-org/skysa-notes/blob/main/docs/decisions/0018-the-shared-kit.md), step 5).
It was skysa-notes', ported here first, and moved to the kit with skysa-notes':
- the provider adapters, the marker and the naming rules, with their contract suite (`@skysa/storage`, [kit §4 and §5](https://github.com/skysa-org/skysa-kit/blob/main/docs/ARCHITECTURE.md#provider-adapter-interface));
- the engine and its store contract (`@skysa/sync`, [kit §7](https://github.com/skysa-org/skysa-kit/blob/main/docs/ARCHITECTURE.md#local-store-and-sync-engine-client));
- the sync client: the API client, the credentials, the tokens, the provider requests' deadlines and the scheduler (`@skysa/client`);
- the Worker for OAuth, with the same per-connection credentials and no identity layer (`@skysa/server`, "The server", below).

A fix to any of them is a kit PR, and this app takes it by moving its pin, one exact version for every kit package (`apps/web/tests/kitVersion.test.ts`).
What follows records what this app hands the kit, and where Memoriam differs from skysa-notes.

**What the app hands the kit:**
- **The folder**, `MEMORIAM_FOLDER` (`packages/core/src/config.ts`), which the provider factory hands the adapters: the folder `memoriam`, its marker `.memoriam-app.json` (app `memoriam`, version 1), and the tag Google Drive finds it by, `appProperties: { memoriam: 'root' }`, with `memoriamLeft` on a folder the app has left.
  Each is a name a 0.1.0 library already has: `tests/folderSpec.test.ts` pins them, with a 0.1.0 marker byte for byte.
- **The format**, `PASSAGE_FORMAT` (`markdown/format.ts`): a passage is a `.md` file that claims its id in frontmatter, and a conflict copy is its text with a fresh id (`conflictContent`, `sync/conflicts.ts`).
  A year's activity is one too.
- **The app's own folder**, `syncsHidden` (`appFolder.ts`).
  The engine passes over hidden paths, except `.memoriam/` and its `activity-YYYY.md` files.
  Every other hidden path, `.memoriam/` or not, is left alone, as skysa-notes leaves it, and `isHidden` itself is unchanged, so the library still hides them (`tests/appFolder.sync.test.ts`).
- **The merge**, `mergeFile` ("Merge before a conflict copy", below).
- **The lock**, `memoriam:sync:<connectionId>` (`apps/web/src/sync/lock.ts`): the Web Lock one tab syncs the library under, named as every earlier build named it.
- **The device**: the Dexie `SyncStore` ("The web store", below), and the scheduler's side of the device over the same database, `clientStoreOf` (`sync/dexiePorts.ts`).

The kit's `PROVIDER_KINDS` has `webdav`, which skysa-notes deferred indefinitely; this app offers the other three (`CONNECTABLE` in `sync/account.ts`).
The adapters keep `readBytes` and `createFile`, and the engine skysa-notes' attachments (`SyncFile`, and the `upload`, `move-file` and `delete-file` ops), though nothing here yet writes a file that is not a passage: audio (Phase 3) would need them.

**Before the move.** The adapters and the engine were ported from skysa-notes at `fa92ad6`, with their tests, then took the fixes skysa-notes made after it: a round saying it is reading its pages (#350), Drive listing a round's new folders four at a time (#354), Drive leaving the folders a collection leaves behind (#356), Drive scanning when the change feed runs longer than a scan would, and a deleted passage never claimed by path (#362), a passage out of conflict names failing its op (#518), and a refresh going back to a dead cursor's scan (#536).
The kit was compared against them before this app moved onto it (skysa-notes #700), and has every one.

**Merge before a conflict copy.** The kit's engine never merges unless it is handed a merge, and skysa-notes hands it none: on a conflict the remote keeps the path, and the local version is written beside it as a conflict copy.
Memoriam adds one merge before that rule, through the kit engine's `merge` option:
- **The option.** `merge({ path, local, remote })` returns the merged text, or `undefined` for no merge.
  A merge that throws counts as no merge.
  Without the option, the engine never merges.
- **`mergeFile`** (`packages/core/src/sync/merge.ts`) is the merge the app passes:
  - an activity file goes to `mergeActivity`, if the remote one can be read;
  - a passage (`.md`, not hidden) goes to `mergePassage`;
  - anything else gets no merge.
- **On a pull.** Where a note changed here and on the remote since they last agreed, the engine merges before it decides on a conflict copy (`decideKnown` in the kit's `pull/notes.ts`).
  This includes a note never sent that meets a remote one at its path, such as two devices' `activity-2026.md`.
- **On a push.** Where a write meets a `ConflictError` (`resolvePushConflict` and `pushMerged` in the kit's `push/conflicts.ts`), the engine reads the remote, merges, and writes the merge against the version it read.
- **The `merge-note` pull change** carries the merge.
  The store applies it only if the note still holds the content the merge was made from (`base`), and otherwise refuses the whole pull, so the next one decides again.
  - A merge that equals the remote leaves the note clean, and drops its queued writes.
  - Any other merge leaves it dirty, with a write queued, so the merge is sent.

**`mergePassage`:**
- If the bodies and the non-progress frontmatter match, merge `progress` chunk by chunk.
  The later `reviewed` wins, and the remote wins a tie.
- Otherwise, a conflict copy, as the engine makes one without a merge.
- Other metadata is not merged: with no base version, nobody can tell which side renamed it.

**`mergeActivity`:**
- Days: union, with the maximum of each field.
- Badges: union, keeping the earliest date.

The same merges already handle a backup imported over an existing library (§7, "Export and import").
`mergePassage` is in `packages/core/src/progress/merge.ts`.
`mergeActivity` sits with the rest of the activity codec in `rewards/activity.ts`, and writes nothing when the incoming file adds nothing.

**The web store** (S3: `apps/web/src/store/{queue,connection}.ts`, `apps/web/src/sync/store.ts`) is skysa-notes' push queue and Dexie `SyncStore`, ported.
The store passes the kit's contract suite (`describeSyncStoreContract` from `@skysa/sync/testing`), in `apps/web/tests/syncStore.test.ts`.
Where it differs:
- **One library, one connection.**
  - skysa-notes keeps each connected source as a silo of its own.
    Its rows are keyed by that source, and the device's own pile is copied into the first source connected.
  - Memoriam has one library, so a connection is where that library syncs to.
    The rows stay under `connectionId = 'local'` whatever they sync with.
    The connection is the one `syncState` row, keyed by the id `apps/api` gives it.
  - The store is made for a connection, and writes only while the library is still bound to it.
- **Binding** (`bindLibrary`) queues the whole library for the remote, collection by collection (`queueByNotebook`).
  The first sync then pulls what the remote has and sends the rest.
  A passage on both sides is merged on that pull, or kept twice where the words differ.
- **Unbinding** (`unbindLibrary`) cuts every passage loose and keeps it.
  - Everything owed is forgotten, and so are the tombstones: their deletes were never sent.
  - The remote keeps those files, so binding to the same account again brings them back.
  - The files sync kept beside the passages go with the binding: they were the remote's.
- **Nothing is queued while the library is bound to nothing.**
  - There is nowhere to send it, and binding queues everything afresh.
  - A delete then removes the row outright rather than leaving a tombstone.
  - The rule is one check, in the queue's `add`, inside the writer's transaction.
- **Tombstones** are skysa-notes': a delete while bound keeps the row until the delete is sent, and every reader but sync passes over it (`isLive`).
  - Undo lifts a tombstone.
    One whose file the remote still has keeps its path, and a passage made at that name meanwhile moves aside.
  - A pull can write into a tombstone, since a tombstone owes the remote nothing but its delete.
    Then the undo merges the progress of both where the words agree.
    Otherwise it brings the deleted text back as a copy of its own.
- **Files beside passages.** A collection's rename moves them with it (`queueMoveFile`).
  A collection's delete leaves them: nothing here shows one, so nothing here deletes one.
  Their directory stays on the remote while it holds one.
- **When a passage counts as edited.**
  A pull keeps the row's `updatedAt` where the file changed only its progress (`sameApartFromProgress`).
  Otherwise the time moves forward, as skysa-notes' `editedAt` moves it.
- **Practice** queues one write, like any edit, marked as lazy ("Push timing", below).
- **Dirty means a write is owed.**
  The store clears the flag when a write lands, and nothing else does.
  So a passage moved without a change to its file, to another collection or by a collection's rename, keeps the flag it had, and owes only the move.
  Marked dirty, it stayed dirty for good.
  The other device's next edit then made a conflict copy of the old words, and a delete there left it here, cut loose from the remote (found by the soak, S6).
- **A queued row is read by its kind** (`toSyncOp`, from skysa-notes #545).
  The kit's `SyncOp` is a union by `op`, each kind with the fields it cannot be sent without, and the store reads each row through a zod schema of those kinds.
  The rows are stored as they always were.
  - A row that fits none, such as a move that lost its target or a kind a later version queued, is read as `malformed`.
    It is never thrown on, so the rest of the queue still reads, and never dropped.
  - The engine fails it, as it fails any op it cannot send, and at the attempt limit it holds the queue like any other.
    Settings names its path, and the scheduler names it `malformed` rather than by a kind this version has no words for.

**The sync client** is the kit's (`@skysa/client`), skysa-notes' client as it moved, over this app's ports (above).
The kit's client suites run over this app's device (`apps/web/tests/support/dexieDevice.ts`, in the `*.dexie.test.ts` files).
Those of their tests that need what one library does not have are skipped by name, each with why (`apps/web/tests/support/notHere.ts`): several sources, one kept detached, a first import, another tab's transactions followed.
They will run here once the kit can be told what a device has (skysa-org/skysa-kit#21).
`sync/runtime.ts` makes the one scheduler, which `main.tsx` starts and which does nothing while the library is bound to nothing.
Where it differs:
- **The change relay**, where the instance runs one ("The server"), is the kit's ([kit §6, "Change relay"](https://github.com/skysa-org/skysa-kit/blob/main/docs/ARCHITECTURE.md#change-relay)).
  `sync/runtime.ts` hands the scheduler the kit's `createRelayFactory`, which asks `/config` first, so an instance without one is never asked for a ticket.
  A device that has pushed says so over a socket, and the connection's other devices sync within a second or two.
  It is only ever a hint.
  A device still hears of another's changes at its next sync, on opening, on focus, on coming into view, and every minute while in view, and that is all it has where there is no relay, or the browser refuses the socket (§9).
- **A policy's refusal.** The kit's client takes a `not_entitled` answer as a refusal, with the kind of no the policy gave and its reason (`status.denial`).
  Settings says it, with the operator's link ("The gate").
- **Credentials** are the kit's, as skysa-notes has them:
  - `sk1_` and 32 random bytes, made by the device, written down before the browser leaves for the provider (`beginConnect`), and filed under the connection once the server names it;
  - the server only ever sees the credential's SHA-256;
  - kept in IndexedDB, never localStorage.
    `script-src 'self'` (§9) is what protects them.
- **The scheduler** follows the binding: the one source it is shown is the library's connection, which is never kept detached, has no first import to finish and no resume to verify.
  The kit's, as skysa-notes runs it: one run at a time per connection, across tabs, under the lock above; the backoff, `Retry-After` and `blocked`; a run that ends after the library was bound or let go (`bindingCount`) ignored; a run held up behind another tab's sync saying so after 5 seconds; and the user's pause, until Sync now, a re-scan, binding again or a reload.
  skysa-notes also says when a run waits on another tab's reads of the database (`heldUp`).
  Memoriam does not follow its transactions, so only the wait for the lock is said.
- **The account** (`sync/account.ts`).
  There is one library, so connecting is choosing where it syncs.
  - **A connect that comes back** binds the library (`claimConnection`).
    A library bound elsewhere is let go first, with every passage kept.
    The old credential's grant is signed out, since nothing here will present it again.
  - **`credential_revoked` or `not_found`** about the bound connection lets the library go and forgets the credential, keeping every passage.
    Anything else (offline, a 5xx, another refusal) changes nothing.
  - **Disconnecting** signs this device out on the server first, then lets go here.

**Push timing.** skysa-notes pushes 2 seconds after the last edit.
Practice records a pass every few seconds, and each pass changes the passage and the day's activity.
Pushed alone, every pass would be two requests, and at the provider two new file versions.
So:
- **A pass's writes are lazy** (`queuePracticeWrite`): the passage's, and the activity file's.
- **The scheduler sends lazy writes with the next sync**: the minute's poll while the page is in view, or as the page is hidden.
  Either way they go within a minute of the first (`lazyMs`, which `sync/libraryScheduler.ts` hands the kit's scheduler).
  A later pass joins that wait rather than putting it off.
- **An edit's write is never lazy.**
  An edit that finds a lazy write queued replaces it, at the back of the queue, so it goes after the 2-second debounce and takes the pass with it.
- **A write that lands after another pass was made** is owed again, as lazily as it was queued.
- **Hiding the page sends whatever waits**, at once: a phone may not run the page again for hours, and the next device opened should find the practice made here.

**The server** (`apps/api`) is the shared kit's: `@skysa/server`, a Hono app on Cloudflare Workers with D1 through Drizzle, built as a library ([kit §6, "Backend"](https://github.com/skysa-org/skysa-kit/blob/main/docs/ARCHITECTURE.md#backend)).
It holds:
- the OAuth flows for Dropbox, OneDrive and Google Drive, with PKCE and a signed flow cookie;
- each connection's refresh token, encrypted at rest (AES-256-GCM);
- each device's credential, as its SHA-256 only.

It mints access tokens from the refresh token, lists the devices holding a connection, and signs any of them out.
The one Worker serves the app as well, so `/api` and the app share an origin.
`docs/self-hosting.md` says how to run one.
What is this app's:
- **The Worker entry** (`src/worker.ts`), the only module that reads the environment.
  It builds the kit's `createApp` with the seams' defaults: every account that connects may sync, and nothing is throttled.
  It passes the change relay where `RELAY` is on, and will not boot where `RELAY` is on and the relay's binding is gone.
- **What an operator's own entry imports** (`src/index.ts`): `createApp`, `parseEnv`, `envWarnings` and `misconfigured` from the kit's server; the rate-limit seam, `RateLimiter`, `RateLimitDecision` and `neverLimited`, from its protocol, as before the kit; and the entitlement seam, `EntitlementProvider` and its types, from its protocol too.
- **The change relay** is the kit's Durable Object, `ConnectionRelay`, which `src/relay.ts` offers as `@memoriam/api/relay`.
  `wrangler.toml` binds it as `RELAY_HUB` whether or not it is used, and it is off unless `RELAY = "true"` (`docs/self-hosting.md`, "Instant updates between devices").
- **An entitlement policy**, and a gate in front of connecting, are an operator's own entry's to pass (`docs/self-hosting.md`, "Restricting who can sync").
  The stock entry passes none.
- **The migrations are the kit's**, which `wrangler.toml` reaches in `node_modules` (`migrations_dir = "node_modules/@skysa/server/migrations"`).
  Before the kit this app kept one of its own, `0000_init.sql`, under the kit's first's name; a database made with it is reset onto the kit's (`docs/self-hosting.md`, "A database from before the kit"), which `tests/migrations.test.ts` holds.

**Connecting** (S6) is a section of Settings (`components/SyncSettings.tsx`):
- **Unbound**, it offers each provider the server has set up (`/config`) and this build can sync with.
  Choosing one writes the credential down, then leaves for the provider's consent screen.
- **The gate.** Where the instance's policy has one (`/config`'s `connectGate`), the unbound section shows its message and its one link where the provider buttons are (`components/SyncGate.tsx`), before a consent screen ends in a refusal.
  - Where it asks for a code, a field under the operator's label.
    The policy is asked about a code as it is used (`checkConnectCode`), and says why where it turns one down.
    One it takes is held for as long as it says, in the kit's client (`holdAcceptedCode`), and sent with each connect while held.
  - Where the code is `required`, the buttons wait for one the policy has taken.
    Otherwise "Already have access?" shows them as they are.
    Showing them grants nothing: the policy decides at the callback.
  - The field and the buttons are never open together, as in skysa-notes: a connect sends the code held, never what is in the field.
    Each step moves the focus to what it opened.
  - Beside Connect again, where a bound library must be connected again, the field is offered and never in front of it ("Bound", below).
  - A value the policy gave to hold in place of a typed code is never shown.
    It is asked about again as the app loads, hourly and at once after a refused connect, and let go of where the policy no longer takes it (`askAgain` in `sync/connectCode.ts`, as skysa-notes').
- **The way back.** The server's callback sends the browser to the path the app started from, with the outcome in the query (`?connect=ok`).
  It never sees the hash, which is where the app keeps its place.
  So `main.tsx` reads the outcome out of the real query before the router is made, puts the address back without it, and opens Settings (`sync/connectReturn.ts`).
  Settings says the outcome once.
  A policy's refusal comes back as `?connect=refused`, with the kind of no as `code`, and is said by that kind: a URL carries no reason of the policy's own.
  A plain no to a connect made with a typed code is said to be about the code, which is let go of so the field is empty for the next.
- **The callback never answers in JSON**, since a browser is on it.
  With no flow of this browser's it sends it to `/?connect=expired`.
  Any other failure goes back to the flow's path with `?connect=failed`, and is logged: a provider turned off since the flow started, a callback with neither a code nor an error, or the callback's rate limit.
  These are checked after the flow, so asking again is told the same.
  `/start` is a fetch from the app, and still answers them in JSON.
- **Keeping the binding in step** (`components/SyncKeeper.tsx`, in the root layout).
  Once a page load, it takes up a connection a flow has just consented to, or asks after the bound one (`claimConnection`).
  When the scheduler is told the credential reaches nothing, it asks again, which lets the library go if the server says so (`reconcileAccount`).
- **Bound**, the section names the provider and account, and says how syncing stands:
  - up to date, and when it last synced;
  - syncing, and what the run is doing.
    While it reads the provider's pages, it is checking for changes or, on a first sync or a re-scan, looking for passages.
    From twenty passages (`PROGRESS_FROM`, the kit's client's) it says how many it has found, received or sent.
    A run of a few is not counted, so an edit's sync does not flash a number;
  - paused, or offline, or retrying;
  - what needs attention, with the change that is stuck, or "Connect again" when connecting the account again is the answer.
    In phase `attention`, `needsReconnect` in `sync/status.ts` accepts `credential_required`, `credential_revoked` and `reauthorize_required`.
    It also accepts `authorization required` when `refusal` is absent, as the pinned `@skysa/client` 1.1.0 scheduler reports when a freshly issued token is refused.
    That sentence is drawn in the colour of an error, since sync has stopped until it is done.
    This Connect again is not behind the operator's gate, as the one under a policy's refusal is: the account was let in, and connecting it again is how it comes back.
    Where the gate asks for a code, required or not, the code's line is under it (`CodeBeside`): the code held, until when, and "Use another", or "Have a code? Enter it", so a policy that let the account in by one code can be given another without disconnecting first (memoriam#45, decided 2026-11-15).
    skysa-notes and skysa-draw reach a new code where a source is added, which this app, with one library, cannot do without letting it go.
    The field and Connect again are never open together, as in the gate;
  - a policy's refusal, by the kind of no it gave, with its reason under it where it gave one, and **Connect again**, behind the operator's gate where there is one ("The gate"), since a policy that let the account in by a code may need another to let it in again.

  Either, with what is under it, stays through the runs that go on meanwhile (`useStanding`): the kit's scheduler still starts one on focus and on edits, clearing the refusal as it starts, and a code half typed under it would go with each.
  The line says how syncing stands as it is.
  It is let go once a run ends any other way, and a new connection starts with nothing kept.
  Until the kit keeps a refusal itself (skysa-org/skysa-kit#22), going offline, or a run that fails on the network, lets it go, and a run that gets through keeps it until it ends.

  Sync now runs a sync and tries again a stuck change.
  While a sync goes, a long run draws its bar and the file it is on under the line (`RunProgress`), and **Pause syncing** stops it.
  Paused, Sync now reads **Resume syncing**. skysa-notes opens these from its status line in a dialog, because its line, at the sidebar's foot, has no room.
  Settings has room, so they are drawn in place.
- **Disconnect** asks first, then signs this device out on the server and lets go here.
  Where the server will not or cannot answer, the section offers to stop syncing on this device alone (`stopSyncingHere`).

<a id="gate-screen"></a>
**The gate's screen** (`apps/web/src/components/SyncGate.tsx`, pinned in `apps/web/tests/syncScreens.test.tsx`).
- Each step takes the focus with it, as skysa-notes' gate does: the control pressed is gone once the step changes, and a focus left on nothing starts again at the top of the page.
  Where the focus goes is a new object each time, so the same place twice moves it twice; Cancel goes back to the button the field was opened from.
  Where the buttons' place has nothing in it to press, the container takes the focus, not the top of the page ("leaves the focus on the buttons’ place where there is nothing in it to press").
- The field takes a code as typed, with nothing capitalised or corrected (`autoCapitalize="off"`, `autoCorrect="off"`, no spell check): whether case matters is the policy's to say.
  A new keystroke clears what was said, which was about the code before.
- Why a code was turned down is said under the field in a live region, since the answer comes after the press.
- The button stays pressable while the policy is asked, as in skysa-notes: a button disabled under the press takes the focus with it.
  The field is read-only meanwhile and Cancel cannot be had, since the answer is about the code asked about and is held as it comes ("takes neither an edit nor Cancel while the policy is asked about a code").
- The code held and "Use another", or "Have a code? Enter it", is one button either way, so a hold that ends by the clock, or one another tab takes or drops, leaves the focus where it was ("leaves the focus on the button beside Connect again as a hold ends").
- A hold may run a year, longer than a timer can count: `setTimeout` takes at most 2^31-1 ms (about 24.8 days) as meant, and fires a longer delay at once.
  So the wake for a hold's end is armed for at most that long and armed again from there ([the framework](#framework)'s `alarm`).
- The hold is read at every render, and another tab can take or drop one.
- The operator's link opens in this window, as skysa-notes' gate link does.

<a id="sync-section"></a>
**The sync section's lines** (`apps/web/src/components/SyncSettings.tsx`, pinned in `apps/web/tests/syncScreens.test.tsx`).
- What the server offers to connect is one of three: still asking, its providers, or no answer; the providers shown are those it offers that this build can sync with.
- The bound connection reads `null` once read and there is none, so the screen can tell that from still reading.
- A binding with no provider is one this app never writes (`bindLibrary` names it), and connecting again replaces it.
- A run still reading the provider's pages says so from the first, the pages of what changed or of a re-scan: after another device moved many passages that can take minutes, and "Syncing…" alone said nothing of why.
- A library bound to a provider this build has no adapter for (`CONNECTABLE`) is one the kit's scheduler gives its attention without an error of its own, so the app says why.
- What stands (`standingOf`) is worked out as each report arrives, not in render: a render sees only the last report of a turn, and what stood before would stay through the run that follows.
- A policy's own words reach the screen only through the status of an account it stops minting tokens for: a refused connect comes back in a URL, which carries none, and `/token` never carries a code.
- Whether the server has a gate is asked before Connect again is offered, so a gate that requires a code is not stepped round ("offers to connect again only once the server has said whether it has a gate").
- What a part of the section says as it may go (a disconnect, a stop) is said under the section, which stays.
- How a connect went is said once, for as long as the screen is shown, and not again ("says how connecting went once, not again after leaving Settings and coming back").

<a id="sync-claim-once"></a>
**Claiming the connection once** (`components/SyncKeeper.tsx`): a page load claims the connection once (`claimConnection`), since a second claim while the first is out would ask the server twice about one credential.

**Conflicts** (S6: `store/conflicts.ts`, `routes/conflicts.tsx`).
What sync could not merge it keeps twice.
The remote's version stays at the passage's path, and this device's goes beside it as a copy, `name (conflict 2026-10-13T14-32).md`.
Nothing is decided for the user:
- **Finding them.** A copy is known by the stamp in its name alone, so it is found on every device it reaches.
  Its original is the passage at the name without the stamp.
  While there is one, the Library and Settings say so, with a link to the conflicts screen.
- **The screen** shows the two versions side by side, with the lines one has and the other does not marked.
  The choices:
  - **Keep this version**, on either side.
    Keeping the copy writes its words and details over the original, at the original's path and under its id, and the copy goes.
    Keeping the original lets the copy go.
    Either way, where the two have the same words, the progress of both is kept (`mergePassage`).
    Each can be taken back from its notice.
    The undo leaves alone an original changed since the choice, and still brings the copy back, so no version is lost.
  - **Keep both**, as two passages.
    The copy is given the title "… (other version)", which moves it to a name of its own.
- **A copy whose original is gone** can be kept, which moves it to the original's name, or a name from its title where that one is taken.
  It can also be deleted, with undo.

**The two-device soak** (S6: `apps/web/tests/twoDeviceSoak.test.ts`).
Two devices share one fake provider, each with its own database, web store and engine.
A seed drives them at random:
- passages made, edited, retitled, moved, deleted, and put back;
- passes recorded;
- collections made, renamed and deleted;
- syncs, some with the other device acting while a push is in flight.

At the end they sync in turn until nothing moves.
Then the soak checks four things:
- both devices and the remote hold the same passages and activity files;
- neither device owes anything;
- each device's last words for a passage nobody deleted are still some passage's words;
- the last pass on such a passage is still in some passage's progress.

12 seeds of 40 steps run with the tests. 300 ran clean once the move fix above was in.

**Known issue: a passage's id can differ between devices.**
A passage made here that meets another at its path on the remote, before it was ever sent, keeps its row and its id for the remote's file.
That file's `id` is the other passage's, and its own words go to a conflict copy (`resolutionFor` in the kit's engine).
The next edit of its details here writes the row's id into the file, and the other device's next edit writes its own back.
No words or progress are lost.
Import matches a backup's passages by the file's `id`, so a backup from the other device brings such a passage in as a second one rather than merging it.
Fixing it means changing which row keeps which id in the engine's conflict rule, which is left for a milestone of its own.

**Still to come:**
- **Provider apps.** New registrations named "memoriam" are needed with Dropbox, Google and Microsoft (Dropbox app names are permanent).
  `docs/self-hosting.md` says how.
- **A real two-device soak**, against a live provider, once the apps are registered.
- **The id rule above.**
- **The devices list.** The server lists the devices holding a connection and signs any of them out (`grants`, `revokeGrant`), but Settings does not show them yet.

<a id="repository-layout"></a><a id="s11"></a>
## 11. Repository layout

```
pnpm-workspace.yaml
package.json           root scripts: dev, build, test, lint, knip, verify (the gate before a push),
                       size, db:migrate, changeset
eslint.config.js       the kit's lint (@skysa/eslint-config) with this app's own blocks: its words,
                       core's boundaries, the Worker entry's rules, and the web layers held by
                       no-restricted-imports
tsconfig.base.json     the kit's compiler settings, which every package's tsconfig extends
tsconfig.json          the root vitest.config.ts, which the kit's lint reads with types
.prettierrc.json       the kit's Prettier settings
knip.json              what knip counts as used: the entries it cannot find on its own
.changeset/            a changeset per pull request; README.md says how a release is cut
.github/workflows/     ci.yml (the gate, the build and its size), cla.yml, release.yml
apps/web/              the PWA
  vite.config.ts       vite-plugin-pwa, the brand, the /api proxy
  brand/               the default brand: name, colours, icons (draw-icons.mjs)
  pwaApp.ts            what the kit's @skysa/pwa builds from: the one route, the default brand
  public/_headers      CSP and HSTS: nothing may be added to script-src (§9)
  scripts/             size.mjs: the size budget the build is held to (pnpm size), measured by @skysa/pwa/budget
  src/
    main.tsx jitless.ts the entry, and what it imports first: zod is never to use new Function
    router.ts          the router, over hash history
    framework/         the only home of effect hooks and timers: narrow hooks the rest of the app
                       builds on
    routes/            TanStack Router, a file route per screen (routeTree.gen.ts, generated)
    components/        the screens' parts; shell/ for the app's frame (the bar, the palette, the
                       error, stale-tab and update screens), ui/ for the building blocks they share
    practice/          the practice screen and keystroke capture
    store/             Dexie: every local read and write, the push queue, the day's plan;
                       database.tsx: the database a screen reads, the app's or a test's
    sync/              the kit's scheduler over this app's Dexie SyncStore and ports, its lock,
                       the account
    archive/           zip export and import
    commands/          command registry, chords, palette
    i18n/              t(), rich(), and the English catalog
    sample/            Psalm 23, offered when the library is empty
    install/           the install banner
    styles/            the stylesheet, a file a part, imported in order by index.css
  tests/               support/ for what the tests share: a fresh database, a connection, the
                       stylesheet's rules, the device the kit's client suites run over
                       (dexieDevice.ts) and the tests of theirs it skips (notHere.ts)
packages/core/         framework-free TypeScript: browser, Node and Workers
  src/
    index.ts           what the apps may use, by name; tests/exports.test.ts lists it
    config.ts          the names that stay put: MEMORIAM_FOLDER (the library's folder, the
                       marker, Drive's tag), .memoriam/
    appFolder.ts       syncsHidden: the hidden paths the kit's engine syncs all the same
    hash.ts            chunk keys
    day.ts             days as the user counts them, YYYY-MM-DD in local time
    calendar.ts        a daily reminder as an iCalendar file
    passage/           body grammar, tokenizer, chunker, paste cleaner, remap
    progress/          frontmatter codec, passage merge
    names/             a passage's name, slugged; passages.ts for its extension and a copy's name
    sync/              a conflict copy's contents, the merge
    practice/          hiding, typing reducer, grading, fading
    schedule/          FSRS, the session planner
    rewards/           activity and its merge, streaks, mastery, badges
    markdown/          frontmatter/ in split, read and write (from skysa-notes), passage files;
                       format.ts is PASSAGE_FORMAT
  tests/               sync/remote.ts for what the engine tests do to a remote and a store
apps/api/              the Worker over the kit's @skysa/server
  wrangler.toml        the D1 binding, whose migrations are the kit's; [assets] from ../web/dist
  src/
    worker.ts          the default Worker entry, the only module that reads the environment
    index.ts           what an operator's own entry imports: createApp, parseEnv, the rate limiter
docs/
  ARCHITECTURE.md      this file
  research.md          the evidence
  self-hosting.md      running the Worker on your own Cloudflare account
```

Inside `apps/web/src` the layers point one way, and ESLint's `no-restricted-imports` holds them there.
`framework/` is the bottom layer: it imports none of the other folders.
`store/` is the data layer: it imports none of `sync/`, `components/`, `routes/`, `practice/`, `archive/`, `install/` or `commands/`.
`sync/` imports the store and `i18n/`, and none of the UI or the features above it.
To `store/`, the kit's client (`@skysa/client`, which holds most of the sync layer) gives only its emitter and store, and the credential row's type.
Inside `packages/core`, `names/` imports neither `sync/` nor `markdown/`, and of the kit core uses only `@skysa/protocol`, `@skysa/storage` and `@skysa/sync`, never the client, the server or the PWA build.
Neither `packages/core` nor the Worker may import a Node built-in, and the list is Node's own (`module.builtinModules`), not one kept by hand.
The apps import `@memoriam/core`, which names what it offers rather than everything its modules export.
The test doubles are the kit's (`@skysa/storage/testing`, `@skysa/sync/testing`, `@skysa/client/testing`), and nothing the app ships may import them, nor any path into a `tests` folder.
Source files past 600 lines of code draw a warning, which marks the long files ported from skysa-notes until they are split.

<a id="roadmap"></a><a id="s12"></a>
## 12. Roadmap

Phase 1 is delivered in milestones, each one pull request with `pnpm verify` green:

| Milestone | Delivers |
|---|---|
| M0 | Docs and scaffold |
| M1 | Core markdown and the progress codec |
| M2 | Library |
| M3 | Text engine |
| M4 | Practice engine |
| M5 | Practice screen |
| M6 | Scheduling and the Today screen |
| M7 | Rewards |
| M8 | Export and import |
| M9 | Polish: install, persistence, backup reminder, palette |

Phase 2 is sync (§10), in milestones of its own:

| Milestone | Delivers |
|---|---|
| S1 | The provider adapters, the marker, conflict names, and the contract suite |
| S2 | The sync engine and the store contract in core, with the merge hook |
| S3 | The web store: schema version 2, the push queue, tombstones, binding, and the Dexie `SyncStore` |
| S4 | The sync client: credentials, tokens, the API client, the scheduler and push timing |
| S5 | `apps/api`: the Worker for OAuth, with per-connection credentials |
| S6 | Connecting storage in Settings, the conflict screen, and the two-device soak |
| S7 | Onto the shared kit (skysa-notes' record 0018, step 5): the Worker, the PWA build, the lint, the adapters, the engine and the client, then the change relay, the gate and connect codes |

**Hardening** ([§7](#hardening)) is delivered in stages:
1. the framework (`apps/web/src/framework/`);
2. every effect and timer moved onto it, or designed away;
3. the knowledge in comments recorded here, in test names and in names, and then the comments removed;
4. the kit's rules switched on when `@skysa/eslint-config` 1.2.0 is pinned.

Phase 3, later:
- full-word or spoken recall checks;
- audio;
- fitting FSRS parameters to a user with 1,000 or more reviews;
- an optional mode that learns a passage from its end;
- a memory-palace image per section.

<a id="licence-and-contributions"></a><a id="s13"></a>
## 13. Licence and contributions

- **Licence:** AGPL-3.0-only (`LICENSE`, `NOTICE`), as skysa-notes, whose code much of this is ported from.
- **Contributions:** made under a contributor licence agreement (`CLA-individual.md`, `CLA-entity.md`), checked by `.github/workflows/cla.yml`.
  It grants a licence and is not an assignment: contributors keep ownership.
  The agreements are drafts that have not been reviewed by counsel.
- **Dependencies:** MIT, Apache-2.0 or ISC licences only, but for the shared kit's `@skysa/*` packages, which are AGPL-3.0-only like this repository, under the same CLA, and pinned to an exact version.
