# DDCNorth website

Bilingual static site for DDC North’s software and data services.

Website address: <https://ddcnorth.com/>

## Preview locally

The build uses Node.js with no package installation. Prepare the public files and serve them.

```sh
sh scripts/build.sh
python3 -m http.server 3010 --bind 127.0.0.1 --directory _site
```

Open <http://127.0.0.1:3010/>.

English is at `/` and French at `/fr/`. Both pages work without JavaScript.
With JavaScript enabled, selecting a service updates the URL and switching
languages preserves the selection. For example, `/#service-ai` and
`/fr/#service-ai` open the applied AI section. The older service IDs remain in
place for existing links. The client portal has a separate path, `/access/`.

The theme follows the system setting until the visitor chooses light or dark.
The header button saves the choice under `ddcnorth-theme` in local storage.
The theme and language controls stay in the header at phone widths. With
storage disabled the switch still works on the current page.

Search is hidden and inactive by default. Set `searchEnabled` to `true` in
`assets/config.js` and rebuild to show it in both languages. The search index
uses the translated menu links and the corresponding section text. Keep the
fragment IDs and menu destinations in sync in both HTML files.

Previously shared `/services/`, `/approach/` and `/about/` links redirect to the
homepage section. Individual service fragments are preserved. Relative assets
and links also support the GitHub Pages `/website/` prefix.

## Editing the bilingual pages

Edit the shared HTML in `src/page.mjs` and the plain text in `src/en.json`
and `src/fr.json`. The service keys drive both the menu and service rows.
Keep those keys stable for bookmarked sections. The template also supplies
translated labels to the interactive controls.

Run `npm run build` to regenerate `index.html` and `fr/index.html` and assemble
`_site/`. Keep both generated pages in Git for direct static use. Run `npm test`
to check they match the template and translations. No template code runs in the browser.

## Stories

The main menu opens `/stories/` or `/fr/stories/`. Add an entry in `src/stories/`
and place its images under `assets/stories/`. See [Publishing a story](docs/stories.md)
for a bilingual example, optional GeoToolkit comparisons, PGMaps project exports
and the forest inventory data sources.

## Identity

The website uses a self-contained subset of the DDCNorth v2.4 design system.
The design system generates `assets/foundations.css` for both the website and
portal. With all three repositories side by side, run `npm run sync:foundations`
and `npm run check:foundations` in `design-system` after shared changes. Commit
the generated CSS here. The static build needs no private repository credentials.
Use the `--ddc-*` variables for the shared palette, typography, spacing, corner
radii and motion. The website's surface colours and map accents live in
`assets/site.css`. Keep `--action` and `--ember` in six-digit hex format so
the globe can convert them to WebGL colours.

- `assets/brand/` includes the original outlined wordmarks, micro favicon and three dot patterns for the steps in Our approach. The illustrations use the kit’s dot sizes and spacing independently of the original six-dot logo. The 404 page embeds the wordmark so it works at any path depth.
- The light theme pairs white and Frost (#FAFBFD), following the 27 November 2026 decision in `source/collateral.json`. The dark theme uses Midnight with Ice details.
- The globe and map highlight British Columbia using the home coordinates in the brand kit. The static masks in `assets/brand/pattern.svg` and `world.svg` use public domain land data from [Natural Earth](https://www.naturalearthdata.com/) via `world-atlas@2.0.2`. The linework in `graticule.svg` matches the globe. No map service is required.
- `assets/fonts/` contains Inter Regular, Inter SemiBold and Inter Display Medium from the kit. The website loads these local WOFF2 files directly.

## Interactive globe

Click, tap or press Enter or Space on the globe to unfold it, then repeat to
return. The [COBE flat map](https://github.com/shuding/cobe#flat-map) uses a
2:1 canvas. Geo Toolkit unrolls the globe while the dot nearest BC stays
highlighted in Ember (#CD6448 in light mode, #D47A62 in dark mode). The same
canvas renders the initial view, animation and resting view. To start a preview
unfolded, set `data-view="flat"` on `.hero-art` before the globe script runs.
The whole graphic is clickable. Its corner icon appears on hover or keyboard
focus. Below 640 CSS pixels the globe extends past the bottom of the hero
and the flat map fits in full. In two columns the artwork can extend past
the right edge on narrower screens while the BC marker stays visible.
If WebGL is unavailable or its context is lost, a 2D canvas uses the same
camera and timing to unfold the dots. The globe build samples the land in
`assets/brand/world.svg` once and packs the result into the bundle. If neither
canvas works, the static maps crossfade. Reduced motion keeps the instant
switch. Without JavaScript the static globe remains visible.

`scripts/globe/hero.jsx` uses the
[PGMaps Geo Toolkit GlobeMap](https://github.com/ahzs645/geo-toolkit/blob/4f4cd1492c466d5d73eb9c8c4d2b73bdd9fd0815/src/globe.tsx)
component with COBE 2.2.0. The pinned MIT source is in `scripts/globe/vendor/`.
The build resolves the component to that file and React to Preact's compatibility
layer. COBE 2.2.0 fixes the dot radius in its fragment shader. The build
adjusts that constant for the hero's 7,100 samples and uses the shader's nearest
sample function for BC. The shader draws the dots directly in the current
theme colours, using `baseColor` for land and `glowColor` for the BC dot.
This keeps the map visible in its intended colours when Safari skips SVG
filters on a WebGL canvas. Recheck the shader and alpha blending when updating COBE.
Keep the generated `assets/globe.js` and `licenses/globe.txt` in Git so
the static deployment and local preview need no extra build step.

After changing the component, interaction or land outline, run from the repository root

```sh
npm ci --prefix scripts/globe
npm --prefix scripts/globe run build
npm run build
```

With the preview running on port 3010 and Python Playwright and Pillow installed,
`python3 scripts/globe/test.py` exercises both languages, touch and keyboard,
mid-animation reversal, reduced motion, context loss and the static fallback.
It checks the globe and flat map colours with filters disabled in both themes.
It also checks map proportions, marker alignment, overflow and spacing at
23 widths between 320 and 2560 CSS pixels on standard and high-density screens.
Set `CHROMIUM` to use a local Chromium executable or `SITE_URL` for a different
local preview URL.

## Publish changes

Cloudflare Pages is the primary host. Its Git integration connects directly to
`ddcnorth/website`: pushes to `main` build and deploy production; pushes to other
branches create preview deployments.

Cloudflare project settings:

- Project: `ddcnorth-website`
- Production branch: `main`
- Framework preset: None
- Build command: `npm run build` (runs `sh scripts/build.sh`; static files only)
- Build output directory: `_site`
- Root directory: repository root
- Custom domains: `ddcnorth.com` and `www.ddcnorth.com`

The build publishes only `index.html`, `404.html`, `services/`, `approach/`,
`about/`, `stories/`, `fr/`, `assets/`, and `licenses/` (plus `.nojekyll`).
Repository documentation and configuration are excluded. No deployment token is
stored in GitHub; Cloudflare's GitHub App handles the native build pipeline.

The existing GitHub Actions workflow in `.github/workflows/deploy-pages.yml`
also publishes the same files to <https://ddcnorth.github.io/website/> as a
secondary deployment. Documentation-only changes do not trigger that workflow.

GitHub Pages must use **GitHub Actions** as its publishing source. This repository
is public as authorized by its owner for hosting on GitHub Free.

## Client portal (separate repo)

The client portal (`/admin`, `/access`, `/p/<slug>/`, `/api/*`) is **not** in this repo. It lives in
[`ddcnorth/portal`](https://github.com/ddcnorth/portal) and runs as the Cloudflare Worker
`ddcnorth-portal`, attached to those paths on `ddcnorth.com` and `www.ddcnorth.com`. Cloudflare
sends requests on those paths to the Worker before this Pages project, so the two share the domain
but are built and deployed independently.

The only link between them is the footer's "Client access" / "Accès client" link to
`https://ddcnorth.com/access/`. Don't add website pages under `/admin`, `/access`, `/p/`, `/api/` or
`/portal/`; the Worker owns those paths.

## Files

- `index.html`: single-page site with services, approach, about, contact and the client link.
- `fr/index.html`: complete French single-page website.
- `assets/theme.js` sets the initial theme before styles load and manages the header switch.
- `assets/config.js`: reversible search feature flag.
- `services/`, `approach/`, `about/`: compatibility redirects for previously shared URLs.
- `assets/site.css`: shared styles and local font declarations.
- `assets/header.js` and `assets/site.js` handle menus, optional search, links to individual rows, language switching and email copying.
- `scripts/build.sh`: shared static build used by Cloudflare and GitHub Pages.
- `404.html`: missing-page response for static hosting.
- `licenses/`: Inter font license and original Space Mono notice.
- `README.txt`: original export notes.
- `docs/`: publication plan, status, requirement verification, and `design-review.md`.
- `wrangler.toml`: Pages project settings (no bindings; the portal Worker has its own).

The underlined contact address opens the visitor’s email app. The adjacent
copy icon switches to a checkmark on success. If the browser blocks clipboard
access, the button selects the address for manual copying. Set the address
once in `src/page.mjs` to update the visible text and destination in both languages.
