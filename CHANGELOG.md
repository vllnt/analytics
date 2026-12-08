# Changelog

All notable changes to this project are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project
adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Changed

- Internal: code meets @vllnt/eslint-config 2.4.0 and @vllnt/typescript with no loosening; no API
  change.
- `getAnalyticsState()` leaves out `debug`, `version`, `userId` and `traits` when they are not set,
  instead of holding them as `undefined`. Its JSON and the order of the keys that are set stay the same.

## [0.2.1] - 2026-12-02

### Changed

- Internal only: privacy check gives the same result on macOS as on Linux (unsupported pattern
  forms are refused instead of silently missing); scripts run on macOS bash 3.2; CI fails red on
  an invalid private-pattern secret line.

### Fixed

- `updateConsent` from `useAnalytics` and `useConsent` builds on the latest consent, so several calls
  in one event handler keep each other's changes. Before, a later call reset the earlier ones, and a
  settings form that turned analytics off and then saved the other categories stored
  `analytics: true` again, so the next visit was tracked.

## [0.2.0] - 2026-11-29

### Added

- The package ships version-matched docs for coding agents and other readers: `docs/API.md`
  (every public export with its signature and an example), `llms.txt` and `CHANGELOG.md`.
  `llms.txt` links to these files and to the TypeScript sources in `src/`, which still ship.
- `maxQueuedEvents` in `AnalyticsConfig` and the `DEFAULT_MAX_QUEUED_EVENTS` constant (`100`): how
  many `track()` and `trackPage()` calls are queued before `initAnalytics()` runs. `0` queues
  nothing; a value that is not a non-negative safe integer means the default.

### Changed

- The package entry points now resolve to compiled output in `dist` (ESM, CommonJS and type
  declarations) instead of raw TypeScript sources, so it works without transpiling
  `node_modules`. The `.` and `./react` export subpaths and the `react` peer range are
  unchanged. `./package.json` is now exported too. Both builds of `./react` start with
  `"use client"`.
- **Breaking:** `track()` ignores events whose name is empty or not a string, and `identify()`
  ignores an empty or non-string user id, instead of recording them.
- **Breaking:** after a stored decline, `AnalyticsProvider` now blocks tracking with
  `disableAnalytics()`, so `track()` calls are dropped. Before, they were queued in memory without
  limit and flushed if the user accepted later.
- **Breaking:** when `initAnalytics()` is blocked by Do Not Track or a stored decline, it drops the
  events queued before it, as `disableAnalytics()` does. Before, they were kept and flushed by a
  later successful `enableAnalytics()` (after the user accepted, or Do Not Track was turned off).
- **Breaking:** until `initAnalytics()` runs, only the first 100 `track()` and `trackPage()`
  calls are queued; later calls are dropped. Before, the queue had no size limit.
  To change the limit, set `maxQueuedEvents` in the `config` you pass to `AnalyticsProvider`.
  Without the provider, the limit stays at 100 until `initAnalytics()` runs.
- The npm description and keywords changed, and `package.json` now lists `homepage`, `bugs`,
  `author` and `funding`.
- TypeScript users need `@types/react` 18.2.6 or later, because the compiled `./react`
  declarations use `React.JSX.Element`. 0.1.1 shipped TypeScript sources that did not name
  `React.JSX`, so older `@types/react` 18.x versions worked.
- Internal only: CI, a test that installs the packed package, a docs contract test, and tooling.

### Fixed

- `getConsentFromCookie()` no longer matches look-alike cookie names that merely end with
  `vllnt-consent` (for example `evil-vllnt-consent=1`).
- In `AnalyticsProvider` and `useConsent`, `acceptAll` and `declineAnalytics` save the choice with
  their `consentVersion`; `updateConsent` keeps the stored version. Before, they always saved
  version `1`, so a `consentVersion` above `1` asked the user again on every visit.
- A stored consent choice is now read even when `localStorage` is full, so a stored decline keeps
  tracking blocked. Before, the failed write check made it ignored, so tracking started and
  `AnalyticsProvider` showed the banner again.

### Security

- `@latest` is now published only from a `vX.Y.Z` tag on `main` that matches `package.json` and
  this changelog. Before, a manual workflow run bumped the version in CI. Publishing still uses
  npm trusted publishing (OIDC) with provenance, as in 0.1.1.

## [0.1.1] - 2026-03-10

### Added

- CI and publish workflows.

## [0.1.0] - 2026-03-05

### Added

- Initial release: event tracking with a pre-initialization queue, two-category consent management
  (localStorage and SSR cookie), versioned consent re-prompts, Do Not Track support, tutorial
  tracking helpers, and React integration (`AnalyticsProvider`, `useAnalytics`, `useConsent`).
