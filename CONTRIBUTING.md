# Contributing to Memoriam

Thanks for looking. This is an early project. The most useful contributions right now are bug
reports from real use and small, focused pull requests.

Read [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) first. It is the source of truth for the
architecture and the decisions behind it. [`docs/research.md`](docs/research.md) is the evidence
behind how practice and scheduling work. If a change needs to depart from either, say so, and
propose the edit in the same pull request.

## Getting it running

You need Node 22.22.2 or later, and pnpm 10 (`corepack enable`).

```bash
pnpm install
pnpm dev          # Vite on :5173
```

Everything but connecting a storage account runs in the browser against IndexedDB. `pnpm dev`
also starts the Worker that connects one, with `wrangler dev` on :8787, and
[`docs/self-hosting.md`](docs/self-hosting.md) says what it needs to run.

## Before you open a pull request

```bash
pnpm verify   # format:check + lint + typecheck + knip + test
```

CI runs the same checks, plus `pnpm build` and `pnpm size` (the web app's size budget), a check that
the generated files (the route tree, the Worker's types) match their sources, the tests again on
Node 22.22.2, and `pnpm audit --prod` for information only.

What a change is expected to carry:

- **Tests for new behavior.** A test that fails if what you fixed comes back, not coverage for its
  own sake.
- **An amendment to `docs/ARCHITECTURE.md`**, if the change alters a decision recorded there.
- **A changeset**, if the change touches `apps/` or `packages/`. Run `pnpm run changeset`. If the
  change makes no difference anyone outside the repository can observe, run
  `pnpm run changeset --empty`. [`.changeset/README.md`](.changeset/README.md) explains how a
  release is cut.
- **A reason for any new dependency**, in the pull request description, and its license. Anything
  that reaches the shipped bundle must be MIT, Apache-2.0 or ISC.
- **Comments in product code take the few forms in
  [`docs/ARCHITECTURE.md#hardening`](docs/ARCHITECTURE.md#hardening).** One short doc comment on an
  export says what its name and types cannot. Reasons, and facts about browsers, libraries and
  formats, go in `docs/ARCHITECTURE.md`, cited by a line of its own above the declaration
  (`// docs/ARCHITECTURE.md#sync`); behavior goes in a test's name.
- **React's effect hooks and timers only through `apps/web/src/framework/`.** A value worked out
  from state is derived in render, and time is the framework's hooks or a `setTimer` port.
- **US English**, in comments, names, the app's words and the docs
  ([`docs/ARCHITECTURE.md#us-english`](docs/ARCHITECTURE.md#us-english)); a test checks the spelling.
- **Docs are one sentence per line**, so a diff shows the sentence that changed.
- **No `let`, no loops, no mutation** outside tests; the lint rules say so. The few loops kept (a
  byte scan where recursion would go too deep) sit behind an `eslint-disable` that names its rules,
  never a `skysa/` one, and gives its reason after `--`. Each workaround has one helper: a value
  that changes is a `cell()` from the kit's `@skysa/storage`, a set of listeners is
  `createEmitter` or `createStore` from the kit's `@skysa/client`, and the latest prop inside a
  callback is read through `useLatest`'s one stable getter, from the kit's `@skysa/client`.

The hard rules in [`CLAUDE.md`](CLAUDE.md) apply to everyone, not only to the assistant.

## Commits and pull requests

Make small pull requests against `main`, one concern each. Write the commit message for someone
reading `git log` in a year: what changed and why, not what the diff already says.

## The CLA

Every contributor signs the [Individual Contributor License Agreement](CLA-individual.md) once,
not once per pull request. A bot comments on your first pull request with a link and the sentence
to post.

**It is a license grant, not an assignment.** You keep ownership of everything you write, and the
right to use it anywhere else. In exchange, the project is bound to keep every contribution
available under AGPL-3.0, or a license one-way compatible with it.

If you are contributing as part of your job, your employer may own what you write. If so, they sign
[`CLA-entity.md`](CLA-entity.md) instead. Both texts are **drafts that have not been reviewed by
counsel**.

## Reporting a security problem

Do not open an issue. See [`SECURITY.md`](SECURITY.md).

## Conduct

See [`CODE_OF_CONDUCT.md`](CODE_OF_CONDUCT.md).
