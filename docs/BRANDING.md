# HugMesh branding — the two-tier palette rule

Brand: **HugMesh**. This host shell is the canonical source of the fleet's brand
identity: the favicon, the wordmark, the tab title and the two-tier palette
contract below.

## Two accent families, one rule

The fleet runs **two** accent families on purpose. Do not reconcile them. Each has
its own scope:

| Tier | Where it is defined | Who uses it |
| --- | --- | --- |
| **Host neon gold** on near-black | `src/styles/_tokens.scss` (`$neon #ffd700`, `$neon-bright #ffe566`, `$neon-dim #cc9900`; `$black #0a0a0a`, `$charcoal #111`, `$surface #1c1c1c`, `$offwhite #e8e8e8`; six pastels as the animated backdrop's **un-themed fallback** — a deploy with an injected `--sd-*` theme paints the backdrop from the theme instead, see `src/app/background/background.component.scss`) | **The host shell chrome ONLY** — the wordmark, nav, skip-link, background toggle, footer. |
| **Cross-repo `--hug-*` purple** (WCAG-AA/AAA) | `src/styles.scss` `:root` (`--hug-bg-0 #0a0a12`, `--hug-text #e8e8f0`, `--hug-accent #7c4dff` (bg/borders only), `--hug-accent-soft #b388ff` (accent text), …) | **Every federated remote** (login / user / mod / admin / api-docs / matrix / mastodon / forum / wiki / tube / owncast / character-studio / character-forge). Remotes are chromeless under federation and reach for these vars instead of pasting hex literals. |

**CANONICAL RULE:** gold is for host chrome only. Every remote styles itself with
the `--hug-*` purple contract and nothing else. Gold in a remote (skip-links, iframe
link colors) is drift, not brand. The `--hug-*` token set is defined here and
mirrored verbatim across the fleet. Its origin and audit are
`hugmesh-games/frontend/src/styles.scss` (decision
`docs/wiki/decisions/024-wcag-palette-audit.md` in that repo, per-token contrast
ratios documented).

## Typography

- `$font-sans: Arial, Helvetica, sans-serif` — body text everywhere.
- `$font-mono: ui-monospace, 'Cascadia Mono', 'Courier New', monospace` — real
  monospace for `<code>`, keys and ids. It used to alias `$font-sans`, a fleet
  defect.
- `$font-fancy: var(--hug-font-display, ui-rounded, 'Arial Rounded MT Bold', $font-sans)`
  — the display/wordmark face. HugMesh ships **no** font file for it: the default
  is the platform's own rounded face, then the sans stack. A deployment that
  wants its own face supplies the `@font-face` and sets `--hug-font-display`
  (the way a theme sets `--hug-font-sans`). Used by the host `h1` wordmark and by
  the paragraphs of the public home page (`src/app/home/home.component.scss`,
  `src/app/home/links/links.component.scss`).

## Marks & titles

- **Favicon:** `src/favicon.ico` — the fleet's only real icon asset (custom
  multi-resolution). Every standalone-served production surface should ship it.
  Behind the fe-gateway each domain can have its own (hugmesh-generator #1587):
  `index.html` links the root paths `/favicon.ico` and `/apple-touch-icon.png`,
  which the gateway answers with the icon that domain stored in the admin API,
  or the platform default. `og:image` names `/favicon.ico` on the page's own
  public host (nginx.conf). The shipped file still answers when a request
  reaches the shell itself, for both paths.
- **Logo:** there is **no** logo image. The brand mark is the text-only `h1`
  wordmark "HugMesh" with a neon glow (`src/app/header/header.component.*`).
- **Production tab title:** "HugMesh" (`src/index.html`). In production this host
  owns the tab title. A remote's own dev-shell `index.html` uses "HugMesh
  &lt;Surface&gt; (remote)"; its comment calls the suffix "the sanctioned dev-shell
  convention" (`hugmesh-admin-ui` `src/index.html`). `hugmesh-login-ui` carries no
  suffix ("HugMesh Login").
- **In-page brand strings** use the domain form `hugmesh.net`.
