# Metron static-release checks

- JavaScript syntax checked with `node --check` for all shipped scripts and service worker.
- No `/api/` endpoints remain in the shipped application.
- No application JavaScript performs `fetch`, XHR, beacon, or WebSocket calls. The service worker only fetches same-origin static files for caching.
- Runtime bootstrap is local-only.
- Metron branding is present in the page title and manifest; Daymark branding is absent from the visible page.
- Manifest and static asset paths are relative so GitHub Pages can serve the repository under `/metron/`.
- Portable `metron-offline.html` is included.

Not verified here: installation behavior on every physical browser/device, GitHub Pages publication, custom-domain DNS, and browser-specific storage eviction behavior.
