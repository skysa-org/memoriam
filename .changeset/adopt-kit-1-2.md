---
'@memoriam/web': patch
---

The shared kit is pinned at 1.2.1 in every package, and its three hardening rules are switched on:
`skysa/no-effects`, `skysa/no-timers` and `skysa/no-comments`, through the `hardening` option of
`@skysa/eslint-config`. The web app's local copy of the kit's primitives is gone: `setTimer`,
`sleep`, `afterThis` and `useLatest` come from `@skysa/client`. The kit's client 1.2.0 also brings
its own changes to the sync scheduler (a credential refusal now stands through the runs that follow
it) and to the connect code (one past its end is let go of just after it is read).
