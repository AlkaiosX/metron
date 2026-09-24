# Metron

<p align="center"><img src="static/metron-logo.jpeg" alt="Metron logo" width="160"></p>

**Find your rhythm. Keep your measure.**
## Open Metron

You can use Metron directly in your browser through GitHub Pages:

**https://alkaiosx.github.io/metron/**

No account is required. Your plans, history, feedback, and learning data stay on your device.


Metron is a lightweight, local-first productivity planner with Minimal and Full day-planning modes, focus rhythms, timers, configurable alarms, optional movement reminders, and an on-device feedback-learning planner.

## Privacy model

Metron has **no accounts, backend database, analytics SDK, or server-side user-data storage**. Plans, timer history, notes, feedback, and learning state are stored in the user's browser. The deterministic planner runs on-device. Clearing browser/site data can remove progress, so users should export backups periodically.

The app can be hosted as static files. A host necessarily receives ordinary web-server request metadata (for example IP address and user agent) according to that host's own infrastructure/logging policy; Metron itself does not send productivity data to a backend.

## Run locally

Open `index.html` directly from the "metron" folder for the standalone experience, or serve the folder locally:

```bash
python3 -m http.server 8000
```

Then open `http://localhost:8000`.



## Chrome mini widget

Metron includes a lightweight Chrome toolbar companion in `chrome-extension/`. It shows the active timer, Start/Pause, Finish, today's recorded time, progress, and the next planned item while the Metron GitHub Pages tab is open. It does not use a backend or copy your workspace into cloud storage.

To install it locally in Chrome:

1. Download or clone this repository.
2. Open `chrome://extensions`.
3. Enable **Developer mode**.
4. Choose **Load unpacked** and select the `chrome-extension` folder.
5. Pin **Metron Mini** from Chrome's Extensions menu.
6. Keep [Metron](https://alkaiosx.github.io/metron/) open in a tab while using the toolbar widget.

## Offline use

Once hosted over HTTPS, Metron can be installed as a PWA where the browser supports installation. The included service worker caches the static app. A portable single-file edition is also included as `metron-offline.html`.

## Moving data between devices

Use **Data & backup → Export**, transfer the JSON file yourself, then **Import** on the other device. There is intentionally no automatic cross-device synchronization.

## Future external AI

The current “AI” planner is a deterministic local algorithm, not an LLM. If an external model is added later, it should be an optional feature with a separate consent flow that states exactly what data is sent.
