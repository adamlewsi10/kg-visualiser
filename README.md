# kg-visualiser

Force-directed visualisation of the personal knowledge graph maintained by
[`obsidian-vault-sync`](https://github.com/adamlewsi10/obsidian-vault-sync).
Vanilla JS + D3 v7 from CDN — no build step, no npm install.

## Stack
- `index.html` — markup + D3 CDN tag
- `styles.css` — dark theme, mobile-responsive
- `config.js` — runtime config (API path, password gate toggle)
- `app.js` — fetch, simulation, interactions, side panel
- `netlify/functions/graph.js` — password-checking proxy to the Railway API

## Architecture

```
browser → Netlify static page
  ↓ (password as bearer)
Netlify Function /.netlify/functions/graph
  ↓ (real bearer token, server-side)
Railway /api/graph
  ↓ (read-only, in-memory cached)
Google Drive knowledge-graph.jsonld
```

The Railway bearer token never reaches the browser — only the function (which
holds it as a Netlify env var) talks to Railway. The browser sends the site
password as a bearer token; the function verifies it with a timing-safe
comparison before proxying.

## Local dev

```sh
# 1. Start the Railway API locally (in obsidian-vault-sync/):
GOOGLE_CLIENT_ID=… GOOGLE_CLIENT_SECRET=… GOOGLE_REFRESH_TOKEN=… \
  PORT=8123 node src/server.js

# 2. Disable the password gate in config.js:
#    PASSWORD_GATE: false
#    API_BASE_URL: 'http://localhost:8123'
#    API_PATH: '/api/graph'

# 3. Serve this dir:
python3 -m http.server 8124
# Open http://localhost:8124
```

To exercise the proxy locally, use `netlify dev` (requires `netlify-cli`).

## Deploy (Netlify)

Linked to `adamlewsi10/kg-visualiser`. Set these env vars on the site:

| Name | Value |
|---|---|
| `KG_SITE_PASSWORD` | The password users type into the page |
| `KG_API_URL` | `https://kg-visualiser-api-production.up.railway.app` |
| `KG_API_BEARER_TOKEN` | The Railway service's bearer token (`KG_API_ACCESS_TOKEN` on the Railway side) |

`config.js` ships with `PASSWORD_GATE: true` and `API_PATH: '/.netlify/functions/graph'` — no per-deploy editing required.

> **The graph contains sensitive personal data. Do not unset
> `KG_SITE_PASSWORD` or set `PASSWORD_GATE: false` in production.**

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
