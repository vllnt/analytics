# Agent Instructions

Applies to the whole `vllnt/analytics` repository (`@vllnt/analytics`, public on npm).

## What this is

A small, privacy-first analytics library with consent management and a React integration.
It has no transport: events are never sent anywhere. `track()` only calls `console.log` when
`debug: true` is set. Consumers wire their own backend.

## Commands

Node is pinned in `.node-version` (24.22.1) and pnpm in `package.json` (`packageManager`).
pnpm settings (release-age policy, overrides, build-script policy) live in `pnpm-workspace.yaml`.

```bash
pnpm install --frozen-lockfile
pnpm lint
pnpm typecheck
pnpm test:coverage   # 100% coverage gate (vitest.config.ts)
pnpm build           # tsup -> dist (ESM, CJS, .d.ts)
pnpm test:package    # pack, install in a clean project, import + type-check every entry (needs dist)
```

Run all five checks before opening a PR; CI runs the same ones (the package test runs in CI's Build job
and in `publish.yml`). The package test's install applies the repo's release-age rule from `pnpm-workspace.yaml`.

## Layout

- `src/index.ts`: root entry (`@vllnt/analytics`); re-exports from `analytics.ts`, `consent.ts`, `types.ts`.
- `src/react.tsx`: `./react` entry (`AnalyticsProvider`, `useAnalytics`, `useConsent`, `initAnalytics`).
- `src/analytics.ts`: module-level singleton, pre-init event queue, DNT/consent blocking, tutorial helpers.
- `src/consent.ts`: consent storage and cookie (`vllnt-consent`), DNT check, validators.
- `src/types.ts`: public types.
- `src/tests/`: Vitest tests (jsdom).
- `src/tests/documentation.test.ts`: the docs contract. README section order, install and quick start
  in the first 40 lines, tagged and type-checked examples, every export and error documented,
  links, footer and `llms.txt` ecosystem block. Update the docs with any API change.
- `tsup.config.ts`: build config. Shared chunks keep the singleton shared across both entries.
- `.github/workflows/`: `ci.yml`, `publish.yml` (release-critical), `leak-gate.yml`.

## Behaviour to preserve

- Consent first: `initAnalytics` blocks when Do Not Track is on (`"1"` or `"yes"`) or stored
  consent has `analytics: false`. No stored consent means not blocked.
- `getConsentFromCookie` matches the cookie name only at the start of the string or after `;`,
  so look-alike names such as `evil-vllnt-consent` do not match.
- `track()` ignores empty or non-string names; `identify()` ignores empty or non-string ids.
- All browser APIs are guarded so importing on the server is safe.
- Published exports (`.`, `./react`, `./package.json`) and the `react` peer range
  (`^18.0.0 || ^19.0.0`) are public API; do not change them without a version decision.
- Do not add analytics vendor dependencies to the core.

## Foundation

This package follows @vllnt/typescript and @vllnt/eslint-config strictly. Never turn off a tsconfig flag, add a
local rule override or ignore, or use an inline eslint config to get green. A disable comment is for one line, names
the rule and gives a reason (`// eslint-disable-next-line <rule> -- <why>`). If a rule is wrong, fix it in
@vllnt/eslint-config. `pnpm lint` and `pnpm typecheck` pass with zero warnings.

## Releases

Maintainers only; nothing is published from a local machine.

- Canary: every push to `main` publishes `@canary`.
- Stable: set `version` in `package.json`, add the matching `## [X.Y.Z]` entry to `CHANGELOG.md`,
  merge, then push the tag `vX.Y.Z` on that `main` commit. The workflow publishes `@latest`.
- Publishing uses npm trusted publishing (OIDC) with provenance; no npm token is stored.

Do not bump versions, tag, or publish in ordinary PRs. Never commit secrets, tokens or private URLs.
