# kg-visualiser

Force-directed visualisation of the personal knowledge graph maintained by
[`obsidian-vault-sync`](https://github.com/adamlewsi10/obsidian-vault-sync).
Vanilla JS + D3 v7 from CDN — no build step, no npm install.

## Stack
- `index.html` — markup + D3 CDN tag
- `styles.css` — dark theme, mobile-responsive
- `config.js` — runtime config (API URL, optional token)
- `app.js` — fetch, simulation, interactions, side panel

## Local dev

```sh
# 1. Start the API (in obsidian-vault-sync/):
GOOGLE_CLIENT_ID=… GOOGLE_CLIENT_SECRET=… GOOGLE_REFRESH_TOKEN=… \
  PORT=8123 node src/server.js

# 2. Serve this dir:
python3 -m http.server 8124

# Open http://localhost:8124
```

`config.js` defaults to `http://localhost:8123` so local dev works out of the box.

## Deploy

1. **Set the API URL.** Edit `config.js` and change `API_BASE_URL` to the
   Railway public domain for the API service. Optionally fill `ACCESS_TOKEN`
   if the API requires a bearer token.
2. **Push to GitHub.** Netlify auto-deploys `main`.
3. **Turn password protection on** in Netlify before any traffic:
   _Site settings → Access control → Visitor access → set a password._

> **The graph contains sensitive personal data. Do not deploy without
> password protection turned on.**

## Features
- Force-directed graph: nodes coloured by type, sized by weight; zoom / pan / drag
- Top bar: live search (auto-pans to single match), type filter, refresh,
  last-updated timestamp
- Side panel on click: name, type, context, connected entities (clickable),
  source notes
- Stats: nodes, edges, orphans, largest cluster
- Legend with type counts
- Dark theme, mobile-responsive

## Out of scope (Phase 2)
Edit / merge entities from UI, `obsidian://` deep links, time-travel, diff
between runs, embeddings similarity.
