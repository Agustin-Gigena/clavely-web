# clavely-web

The static marketing site for [clavely](https://github.com/Agustin-Gigena/clavely) —
the local secret broker for coding agents. One page, bilingual (English /
Español), no backend, no analytics, no external runtime requests.

![clavely Open Graph card](public/og.png)

## Stack

- **Vite 8 + TypeScript 7** (`vanilla-ts` style; no React/Vue/Svelte/Tailwind/UI kit)
- Hand-written HTML and CSS in `index.html` and `src/styles.css`
- Self-hosted **Fira Sans** and **Fira Code** (SIL OFL 1.1), bundled from `src/assets/fonts/`
- `base: './'` in `vite.config.ts`, so the build works from a GitHub Pages project subpath
- Interactivity in `src/main.ts`: EN/ES switch, copy buttons, accessible demo tabs, mobile navigation, scroll reveal, scroll-spy navigation
- Everything ships from `src/assets/` or `public/`; nothing is fetched from a CDN

## Requirements

- Node.js **20.19+** and npm (CI uses Node 22)
- A Chromium/Chrome binary only for the optional `npm run screenshots` and `npm run og` scripts. This project does not download a browser. Set `CHROMIUM_PATH` if it is not auto-detected.

## Commands

| Command | What it does |
| --- | --- |
| `npm ci` | Install locked dependencies |
| `npm run dev` | Start the Vite dev server |
| `npm run build` | Type-check (`tsc --noEmit`) and build the deployable `dist/` |
| `npm run preview` | Serve the built `dist/` locally |
| `npm run typecheck` | Type-check only |
| `npm run check:i18n` | Verify every translation key used by `index.html` exists in the Spanish dictionary (fails on missing/empty strings) |
| `npm run check` | `typecheck` + `check:i18n` + `build` |
| `npm run screenshots` | After a build: run browser checks and write screenshots to `.screenshots/` (gitignored). Starts `vite preview` itself; set `SITE_URL` to test another deployment instead |
| `npm run og` | Re-render `public/og.png` (1200×630) from `scripts/og.html` |

## Project structure

```text
index.html                  English source copy + semantic markup (works without JS for content/SEO)
src/
  main.ts                   Interactions, i18n engine, meta updates, browser checks for copy/tabs/nav
  styles.css                All styles, design tokens, responsive and reduced-motion rules
  i18n/es.json              Spanish strings for every data-i18n key (meta keys included)
  assets/
    logo.svg, logo-mark.svg Brand assets from the clavely repository
    favicon.svg             Favicon based on the brand mark
    owner-console.png       Owner-console screenshot with fake demo data
    fonts/                  Fira Sans 400/500/600/700 and Fira Code 400/500 (woff2)
public/
  og.png                    1200×630 social card (generated with npm run og)
  brand/                    Original logo SVGs for direct download
  fonts/OFL-1.1.txt         SIL Open Font License text
  robots.txt, sitemap.xml   For the assumed GitHub Pages URL (see Deployment)
scripts/
  check-i18n.mjs            Key-coverage check used by CI
  screenshots.mjs           Browser verification + screenshots
  make-og.mjs, og.html      Open Graph card renderer
.github/workflows/pages.yml GitHub Pages build and deploy workflow
NOTICE.md                   Font, brand, screenshot and trademark attributions
```

## Editing content

- **English is the default and lives in `index.html`.** Every translatable node carries
  `data-i18n` (text), `data-i18n-html` (trusted HTML from the dictionary) or
  `data-i18n-attr="attr:key"` (attributes such as `aria-label` and `alt`).
- **Spanish lives in `src/i18n/es.json`** with the same keys. After editing either file,
  run `npm run check:i18n`.
- Browser feedback strings ("Copied", "Open menu", …) live in the `UI` object at the top
  of `src/main.ts`; the rest of the UI copy lives in `es.json`.
- The current product release (`0.6.6`) is written in several places (header, footer,
  install copy, docs links). Search for `0.6.6` when a new release ships.
- Product claims must stay aligned with the clavely repository: the
  [README](https://github.com/Agustin-Gigena/clavely/blob/main/README.md),
  [user guide](https://github.com/Agustin-Gigena/clavely/blob/main/docs/USER_GUIDE.md),
  [threat model](https://github.com/Agustin-Gigena/clavely/blob/main/THREAT-MODEL.md),
  [security policy](https://github.com/Agustin-Gigena/clavely/blob/main/SECURITY.md) and
  [changelog](https://github.com/Agustin-Gigena/clavely/blob/main/CHANGELOG.md).
  Do not add metrics, logos, integrations, testimonials or benchmarks that are not there.

## SEO and language behavior

- Language resolution priority: `?lang=es|en` > a manual choice saved in
  `localStorage["clavely:lang"]` > the browser languages (`navigator.languages` in order,
  then `navigator.language`) > English. Any `es` / `es-*` tag selects Spanish and any
  `en` / `en-*` tag selects English (so `es-AR`, `es-419`, `en-US` all match); the first
  supported language wins. If none match, English is used.
- Only the manual toggle writes `localStorage`; an auto-detected language is never saved,
  so a later browser-language change is picked up on the next visit while there is no
  manual preference. The toggle sets `lang`/`data-lang`, the title, description, Open
  Graph/Twitter meta tags, `localStorage["clavely:lang"]`, and a `?lang=es` query parameter
  (removed when switching back to English). `?lang=` works on first load and always takes
  priority.
- To avoid a flash of English source copy on Spanish browsers, the inline head script
  resolves the language before first paint and adds `html.i18n-pending`, which hides the
  body until `src/main.ts` applies the Spanish strings. No translations are duplicated;
  a 2-second fallback reveals the English page if the module fails to load.
- The title, meta description, canonical URL, Open Graph, Twitter card, favicon and
  `robots.txt` / `sitemap.xml` are included. `og.png` is referenced with an absolute URL
  because social scrapers require one.
- **Public URL:** everything uses `https://clavely.agigena.com/`. The repository's
  GitHub Pages custom domain is `clavely.agigena.com`, and `public/CNAME` is shipped
  with the build. DNS needs a `clavely` CNAME record pointing to
  `agustin-gigena.github.io` (DNS only, not proxied). If the domain changes, update the
  absolute URLs in `index.html` (canonical, `og:url`, `og:image`, `twitter:image`),
  `public/sitemap.xml`, `public/robots.txt`, `public/CNAME`, and this README. Search for
  `clavely.agigena.com`.

## Deployment (GitHub Pages)

The workflow [`.github/workflows/pages.yml`](.github/workflows/pages.yml) runs on pushes
to `main` (and manually): it installs with `npm ci`, verifies translations, builds with
`vite build`, uploads `dist/` with `actions/upload-pages-artifact` and deploys with
`actions/deploy-pages`. Permissions are scoped to `contents: read`, `pages: write` and
`id-token: write`; concurrent deployments are serialized. No secrets are required.

The site is published at **https://clavely.agigena.com/** from `main`
by the workflow above. The repository's Pages source is set to **GitHub Actions**.

For a fresh fork or mirror:

1. Create an empty public repository (or fork this one) and push `main`.
2. In **Settings → Pages → Build and deployment**, set **Source** to **GitHub Actions**.
3. Push to `main` (or run **Actions → Deploy to GitHub Pages → Run workflow**) to build
   and deploy.

**Custom domain:** `clavely.agigena.com` is configured in GitHub Pages and is shipped in
`public/CNAME`. The DNS record at the domain provider is a `clavely` CNAME pointing to
`agustin-gigena.github.io`, with the Cloudflare proxy off (DNS only). GitHub issues and
approves the HTTPS certificate, and **Enforce HTTPS** is enabled. If DNS is configured
after the custom domain is set, removing and re-adding the domain in Pages may be needed
to trigger certificate issuance. For another domain, update `public/CNAME`, DNS, the
Pages setting, and the absolute URLs listed in the SEO section above.

If Pages is served from a branch instead of Actions, do **not** point it at `main`
directly: the committed source needs a build. Either keep the Actions source or
publish `dist/` with your own workflow.

The first deployment may take a minute. `public/og.png` must exist before pushing; it is
committed and can be regenerated with `npm run og`.

## Verification

```sh
npm ci
npm run check         # typecheck + translation coverage + production build
npm run screenshots   # browser checks + screenshots in .screenshots/
```

`npm run screenshots` checks, at 1440/768/390 px:

- CSS, JS, fonts, favicon and the console screenshot load; all images decode
- no console errors, failed requests, HTTP errors or requests to other origins
- every in-page anchor resolves
- every scroll-reveal element becomes visible after scrolling
- copy buttons write the expected commands/JSON to the clipboard, show feedback and reset
- demo tabs work by click and arrow keys, including roving `tabindex`
- the language toggle updates `html lang`, title, nav and meta, persists across reload via
  `localStorage`, and updates/removes `?lang=es`
- the mobile navigation opens, closes on Escape (returning focus) and closes after a link
- no horizontal overflow at any of the three widths

`.screenshots/` is gitignored. The CI workflow runs `npm ci`, `npm run check:i18n` and
`npm run build`; screenshots are a local/optional check because they require a browser.

## Assets and licensing

- Site code, copy and design: **MIT** (see [LICENSE](LICENSE)).
- Brand assets: `logo.svg`, `logo-mark.svg` and `favicon.svg` are based on the clavely
  repository assets (MIT, © 2026 Agustin Gigena).
- Fonts: Fira Sans and Fira Code are self-hosted under the **SIL Open Font License 1.1**;
  see [NOTICE.md](NOTICE.md) and [`public/fonts/OFL-1.1.txt`](public/fonts/OFL-1.1.txt).
- `src/assets/owner-console.png` is the owner console populated with **fake demo data**
  (the same demo capture used for the campaign material). It is labelled as demo on the
  page; it is not real user or secret data.

## Known limitations

- The language switch is client-side. English is the only language in the static HTML;
  Spanish is applied by JavaScript and is selected from the browser language or via
  `?lang=es`, so a crawler that does not execute JavaScript will index English only.
  There is no separate Spanish URL.
- Dark theme only (no light-mode variant).
- The site is one page; there is no blog, changelog rendering or CMS.
- The owner console image and the terminal demos are illustrative; values, tool output
  and the project path in the terminal are fake, and the hero terminal/console screenshot
  are labelled as demo. Commands and security claims come from the clavely docs.
- `npm run screenshots` and `npm run og` need a local Chromium/Chrome binary; CI does not
  run them.
- The canonical/OG/sitemap URLs use the custom domain `https://clavely.agigena.com/` and
  must be updated if the domain or repository path changes.
