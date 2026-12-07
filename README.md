# KC Junk Haulers website

Plain static site (HTML, CSS, vanilla JS). No framework, no build step. Ported from the approved Design-canvas mock (`src/Main.dc.html`, `src/Prices.dc.html`).

## What's where

| Path | What it is |
|---|---|
| `docs/index.html` | Home page (lead form, how it works, what we take, areas, FAQ). LocalBusiness + FAQPage JSON-LD, canonical, Open Graph, Twitter card. |
| `docs/quote.html` | Quote / price calculator page. `noindex`, not in the sitemap. |
| `docs/css/site.css` | All styles (colors, fonts, radii, responsive rules from the mock). |
| `docs/js/config.js` | `FORM_ENDPOINT` + shared helpers (send, session storage). |
| `docs/js/home.js` | Home lead form: validate, send, thank-you box, hand-off to the quote page. |
| `docs/js/quote.js` | Calculator (loads, add-ons, specials, "Bigger job?" tiers, 10% military toggle, estimate lines) and Send My Quote. |
| `docs/img/` | Photos as compressed JPEG (full size + `-800` phone size) and the logo. |
| `docs/favicon.png` | Favicon / Apple touch icon (192 px, from the logo). |
| `docs/sitemap.xml`, `docs/robots.txt` | Home page only in the sitemap. |
| `src/` | The original mock files (reference only, not deployed). |
| `screenshots/` | Headless Chrome checks at 1280, 390 and 360 px. |

Personal data (name, email, ZIP) moves from the home page to the quote page through `sessionStorage` only. It is never put in a URL.

## Hooking up the forms (FORM_ENDPOINT)

Open `docs/js/config.js` and set the URL on the first line of code:

```js
var FORM_ENDPOINT = "https://your-endpoint.example/submit";
```

While it is `""`, both forms still show their thank-you messages but only log the submission to the browser console.

Each submission is a `POST` with a JSON body sent as `text/plain` (`mode: "no-cors"`, so the page can't read the response). The endpoint must read the raw body and `JSON.parse` it. Payloads:

- Home: `{type:"lead", name, email, zip, page, ts}`
- Quote: `{type:"quote", name, email, zip, load, bigTier, addons:{mat,fr,tv,st,big,dirt}, military, notes, estimateLines:[{label,amt}], total, totalAmount, ts}`
  - `load` is `s|q|h|t|f` or `null`; `bigTier` is the "Bigger job?" pickup-bed count (0, 6 to 14; 14 = "we need to see it"); `total` is the displayed text (e.g. `$1,890+`); `totalAmount` is the number (`null` when an on-site look is needed).

Good free options: a Google Apps Script web app (writes to a Sheet and emails hello@kcjunkhaulers.com), a Cloudflare Worker, or a Zapier/Make "Catch Hook" webhook. Later the same endpoint can create the Jobber client, request and quote.

## Preview locally

```sh
cd site && python3 -m http.server 8080   # then open http://localhost:8080
```

## Deploy

### Option A: Cloudflare Pages (recommended, free, fast)
1. Put this folder in a GitHub repo (or use "Direct Upload" in Cloudflare Pages and drag in the `site` folder).
2. Cloudflare dashboard → Workers & Pages → Create → Pages → connect the repo.
3. Build command: *(none)*. Build output directory: `site`.
4. Pages → Custom domains → add `kcjunkhaulers.com` and `www.kcjunkhaulers.com`. Cloudflare shows the exact target (`<project>.pages.dev`).

### Option B: GitHub Pages
1. Push to a GitHub repo. Settings → Pages → Source: "Deploy from a branch". Pages only serves `/` or `/docs`, so either rename `site` to `docs` or move the contents of `docs/` to the repo root.
2. Custom domain: `kcjunkhaulers.com` (this creates a `CNAME` file). Tick "Enforce HTTPS" once the certificate is issued.

## DNS at Squarespace (domain registered there)

Squarespace → Domains → kcjunkhaulers.com → DNS → DNS Settings. Delete Squarespace's default website records (the default `A` records and `www` CNAME to `ext-cust.squarespace.com`) but **keep the Google Workspace MX, SPF/TXT, DKIM and DMARC records** so hello@ email keeps working.

**GitHub Pages**

| Host | Type | Data |
|---|---|---|
| `@` | A | 185.199.108.153 |
| `@` | A | 185.199.109.153 |
| `@` | A | 185.199.110.153 |
| `@` | A | 185.199.111.153 |
| `www` | CNAME | `<github-username>.github.io` |

(Optional IPv6 `AAAA` for `@`: 2606:50c0:8000::153, 2606:50c0:8001::153, 2606:50c0:8002::153, 2606:50c0:8003::153.)

**Cloudflare Pages** (keeping DNS at Squarespace)

| Host | Type | Data |
|---|---|---|
| `www` | CNAME | `<project>.pages.dev` |
| `@` | Squarespace domain forwarding → `https://www.kcjunkhaulers.com` (Squarespace can't CNAME the bare domain) |

Alternative: move the domain's nameservers to Cloudflare (free plan) so the bare domain works directly; copy the email records over first. If you go this way, set the canonical/OG URLs (currently `https://kcjunkhaulers.com/`) to whichever host is primary.

DNS changes take minutes to a few hours. Verify the GitHub/Cloudflare HTTPS certificate is issued before sharing the link.

## After launch
- Submit `https://kcjunkhaulers.com/sitemap.xml` in Google Search Console and Bing Webmaster Tools.
- Add Google Analytics if wanted (one script tag in both pages' `<head>`).
- Add the Google Business Profile link in the footer once the profile is live (currently Instagram only).
- If WebP tools become available (`brew install webp`), convert `docs/img/*.jpg` to WebP and update the `src`/`srcset` paths for a smaller download.
