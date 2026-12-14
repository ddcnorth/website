# DDCNorth website

Bilingual static site for DDC North’s software and data services.

Website address: <https://ddcnorth.com/>

## Preview locally

The marketing pages need no dependencies. Prepare the public files and serve them:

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
Below 375px the button moves into the menu. With storage disabled the switch
still works on the current page.

Search is hidden and inactive by default. Set `searchEnabled` to `true` in
`assets/config.js` and rebuild to show it in both languages. The search index
uses the translated menu links and the corresponding section text. Keep the
fragment IDs and menu destinations in sync in both HTML files.

Previously shared `/services/`, `/approach/` and `/about/` links redirect to the
homepage section. Individual service fragments are preserved. Relative assets
and links also support the GitHub Pages `/website/` prefix.

## Identity

The website uses a self-contained subset of the DDCNorth v2.4 design system
(`ddcnorth/design-system`, revision `e2c4668`). The static build needs no private
repository credentials.

- `assets/brand/` includes the original outlined wordmarks, micro favicon and three dot patterns for the steps in Our approach. The illustrations use the kit’s dot sizes and spacing independently of the original six-dot logo. The 404 page embeds the wordmark so it works at any path depth.
- The light theme pairs white and Frost (#FAFBFD), following the 27 November 2026 decision in `source/collateral.json`. The dark theme uses Midnight with Ice details.
- `assets/brand/pattern.svg` is a monochrome CSS mask. Its dotted globe highlights British Columbia using the home coordinates from the brand kit. Coastlines are from [Natural Earth](https://www.naturalearthdata.com/) public domain land data via `world-atlas@2.0.2`. No map service is required.
- `assets/fonts/` contains Inter Regular, Inter SemiBold and Inter Display Medium from the kit. The website loads these local WOFF2 files directly.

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
`about/`, `fr/`, `assets/`, and `licenses/` (plus `.nojekyll`).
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
access, the button selects the address for manual copying. Keep the displayed
address and the `mailto:` destination in sync in both languages.
