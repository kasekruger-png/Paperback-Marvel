# Paperback-Marvel — Marvel Comics (WEBTOON Platform)

A genuine native Paperback 0.8 extension for the **new Marvel Comics platform** at
**https://www.marvelcomicsapp.com** (the Next.js / WEBTOON-powered service, *not* the old Marvel
Unlimited site, *not* the legacy Marvel developer API, and *not* marvel.com/comics).

- **Extension name:** `Marvel Comics`
- **Source ID:** `MarvelComics`
- **Version:** `1.0.0`
- **Author:** `Cheese10`
- **Platform:** Paperback for iOS (0.8.x, built and bundled with `@paperback/toolchain` / `@paperback/types` `0.8.7`)
- **Repository:** https://github.com/kasekruger-png/Paperback-Marvel

> **Important — Reading limitation (by design and by server access control):**
> Browsing, search, metadata, covers, and complete issue lists are implemented and tested.
> **Comic page reading is not integrated.** The platform's reader API
> (`GET /api/v1/viewer/issues/{issueId}`) responds **HTTP 401 (`COM_0003`)** without a signed-in,
> subscribed Marvel Comics account. This extension respects authentication, subscriptions, and
> DRM: it never attempts to bypass them or extract protected pages. Selecting an issue in Paperback
> shows a clear explanation with a direct link to read on the official site/viewer.

## Features

- **Home sections with View More pagination:**
  - *Newest Series* (`/api/v1/explore/categories/series`, cursor pagination)
  - *Latest Releases* (`/api/v1/explore/categories/issues`, mapped to parent series and deduplicated per page)
  - *Browse Series (A-Z)* (`/api/v1/explore/categories/series?sort=A_TO_Z`, verified sort enum)
- **Series search** (`/api/v1/explore/search/series`) with multi-page results and non-overlapping page offsets.
- **Individual entries for every series and issue:** stable numeric `seriesId` and `issueId` strings,
  per-series cover, title, synopsis, publication status (`Ongoing` / `Completed`), publication year range,
  creator list (author/artist metadata plus a Creators tag section), and format tag
  (`Page-Based Comic` for `HORIZONTAL` or `Infinity Comic (Vertical)` for `VERTICAL`).
- **Complete issue listings** per series (`/api/v1/series/{id}/issues?sort=NEWEST`), automatically
  walking all offset pages, deduplicating by `issueId`, and ordering newest-first via `sortingIndex`.
- **Public cover delivery** from `https://dcp-ops-phinf.pstatic.net/...` — real HTTPS image URLs (no `data:` URLs),
  verified to return HTTP 200 `image/*` payloads.
- **External share links** to official series pages (`https://www.marvelcomicsapp.com/series/{seriesId}`).

## How the platform works (investigation summary)

The site is a Next.js App Router application served from NAVER's `nfront` infrastructure. Its browser
client calls a JSON REST API under `https://www.marvelcomicsapp.com/api/v1` wrapped in an envelope:
`{ "success": boolean, "data": ..., "error": ... }`.

Public catalog endpoints work anonymously **without cookies, login tokens, or trace headers**, provided
the browser's public `D-Comics-*` headers are present:

| Header | Example / format |
| --- | --- |
| `D-Comics-Client-Platform` | `Web` |
| `D-Comics-Device-Id` | Random UUID v4 generated once per source instance (pure JS, no `crypto` dependency) |
| `D-Comics-Device-Name` | `Chrome` |
| `D-Comics-Timezone` | `America/New_York` |
| `Accept-Language` | `en` |

Omitting the `D-Comics-*` set produces HTTP 400 `COM_0002`. The request interceptor adds these headers
only on `www.marvelcomicsapp.com` requests (never touching cover CDN traffic or overriding `User-Agent`),
and reassigns `request.headers` so Paperback's Swift bridge receives the updated dictionary.

Pagination verified live against the API:

1. **Category endpoints (`explore/categories/*`)** ignore `offset`/`limit` and instead use opaque
   `cursor` values returned in `data.cursor` with `data.hasNext`. `getViewMoreItems` carries `cursor` in `PagedResults.metadata`.
2. **Series issue lists (`series/{id}/issues`)** use `offset`, `limit=20`, and `sort=NEWEST` (the API rejects
   non-enum sort strings), returning `totalCount` and `hasNext`. Multi-page fetching loops `offset` by batch length.
3. **Search (`explore/search/series`)** windows its results by the requested `limit` (20) but can return
   fewer than 20 items per window (e.g. 9, then 8). Advancing `offset` by the *returned item count* was tested
   live and produced overlapping batches; advancing by fixed `limit` steps (`0, 20, 40, 60...`) produced
   zero-overlap pages across four consecutive live pages. The extension therefore steps `offset` by `20`.
4. **JavaScriptCore compatibility:** source code never uses `URL` or `URLSearchParams` (both are missing in
   Paperback's iOS JSCore environment); URLs are built with string concatenation and `encodeURIComponent`.

## Install in Paperback (once GitHub Pages is live)

Repository URL:

```
https://kasekruger-png.github.io/Paperback-Marvel/
```

In Paperback on iOS:

1. Open **Sources** → **Settings / Manage Sources** (repository icon / **Add Repository**).
2. Add the repository URL above.
3. Find **Marvel Comics** by **Cheese10** in the repository's source list and tap **Install**.
4. Browse **Marvel Comics** from your Sources tab (or search it via Paperback search).

## Enable GitHub Pages publishing (one-time, ~2 minutes in your browser)

GitHub's API rejects pushes to `.github/workflows/*` from tokens that lack the `workflow` scope, so the
ready-to-run workflow is committed at [`build.yml.ready`](./build.yml.ready). Complete these steps in your browser:

1. **Create the workflow file:**
   Open https://github.com/kasekruger-png/Paperback-Marvel/new/main/.github/workflows
   - File name: `build.yml`
   - Paste the exact contents of `build.yml.ready`
     (view raw: https://raw.githubusercontent.com/kasekruger-png/Paperback-Marvel/main/build.yml.ready)
   - Commit directly to `main`.
2. **Enable Pages from GitHub Actions:**
   Open https://github.com/kasekruger-png/Paperback-Marvel/settings/pages → **Build and deployment** →
   **Source:** select **GitHub Actions**.
3. **Run the workflow** (if the commit push didn't auto-trigger it):
   Open https://github.com/kasekruger-png/Paperback-Marvel/actions → **Build and Deploy Extension** → **Run workflow** (branch `main`).

The workflow runs `npm install` (direct dependencies are exact-pinned), typecheck, offline tests, live API/cover tests, `paperback bundle`,
corrects the generated `index.html` install link to the exact case-sensitive URL
(`https://kasekruger-png.github.io/Paperback-Marvel/` — the toolchain lowercases repo names by default,
and GitHub Pages paths are case-sensitive), uploads a downloadable `Paperback-Marvel-extension.zip`
workflow artifact, and deploys `bundles/` to GitHub Pages.

## Local development and verification

Requires Node 20+ (CI uses Node 22) and npm. Direct dependencies (`@paperback/toolchain`, `@paperback/types`, `typescript`) are exact-pinned so `npm install` is deterministic across clean environments; a local `package-lock.json` is intentionally not committed.

```bash
npm install
npm run typecheck        # tsc --noEmit
npm run test:offline     # compiles to tmp/ and runs fixture-based tests without network
npm run test:live        # compiles and hits the real live Marvel API + cover CDN
npm run bundle           # generates icon.png and runs paperback bundle into bundles/
```

`npm run bundle` produces:

- `bundles/versioning.json` (`id: "MarvelComics"`, `name: "Marvel Comics"`, `author: "Cheese10"`, `version: "1.0.0"`)
- `bundles/MarvelComics/source.js`
- `bundles/MarvelComics/includes/icon.png` (generated by `src/MarvelComics/includes/make-icon.js`, not committed binary)
- `bundles/index.html` (repository install page; note the lowercase-vs-case-sensitive path note above when serving locally)

## Testing coverage and honest scope

- **Offline tests** (`test/offline-marvel.js`) run with `globalThis.URL` and `globalThis.URLSearchParams`
  temporarily deleted to simulate Paperback's JavaScriptCore. Fixtures in `test/fixtures/` are **real captured API responses**
  from `marvelcomicsapp.com` (category pages 1 & 2, A–Z, latest issues, series detail, single-page and
  multi-page issue lists, search pages 1 & 2, and the real HTTP 401 `COM_0003` viewer response; unused multi-thousand-entry creator facet lists in search responses are omitted from the fixtures). They cover
  interceptor headers, cursor view-more pagination, A–Z and latest-release sections, deduplication, details
  mapping, multi-offset chapter fetching (26 real issues across two offsets), search window stepping,
  HTTP 400/401 and `COM_0002` error propagation, share URLs, and the explicit reader-limitation error.
- **Live integration tests** (`test/live-marvel.js`) exercise the compiled source against the live
  `www.marvelcomicsapp.com` API and `dcp-ops-phinf.pstatic.net` cover CDN: browse pages 1 & 2 distinctness,
  all 3 home sections, details mapping, real cover download bytes and `image/*` MIME type, chapter lists,
  4 consecutive non-overlapping search pages, and confirmation that `getChapterDetails` refuses to fabricate pages.
- **Not yet verified on a physical iPhone inside the Paperback 0.8.11 app UI** in this build environment
  (no iOS runtime is available here). Once installed via GitHub Pages, please confirm home sections and
  covers render on-device; report any Paperback `[PaperbackError(300)]` logs for a quick fix.

## Known limitations

1. **No in-app comic reading** (horizontal page-based issues or vertical Infinity Comics): the viewer API
   requires an authenticated, subscribed account (HTTP 401 `COM_0003` anonymously). Neither page URLs nor
   page images are extracted, and DRM/subscription restrictions are strictly respected. Issue links to
   `https://www.marvelcomicsapp.com/viewer/{issueId}` are included in the error shown when opening a chapter.
2. **Latest Releases shows series cards**, not duplicate per-issue cards, because Paperback's home sections
   are series tiles (`PartialSourceManga`); multiple recent issues from the same series are collapsed to one card per page.
3. **Catalog content rating is MATURE** because the catalog includes violent/horror Marvel lines (e.g. *Alien*).
4. **Unofficial source:** Marvel Comics App could change endpoints, headers, or cover CDN rules at any time.

## License

MIT (code). See `NOTICE` for trademark and non-affiliation notes.
