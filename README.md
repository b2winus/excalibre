# ExCalibre

Read your Calibre library in Obsidian and bring your highlights into your notes.

> **Status: 0.0.1 — Phase 0 (verification build).** Only two developer commands exist yet. Notes are not created.

## How it gets your highlights

| Mode | Where | Works on |
|---|---|---|
| **Content Server** (default) | Calibre's built-in web server (`Connect/share → Start Content server`) | Desktop + mobile |
| **Local DB** | Reads `metadata.db` in your Calibre library folder, read-only | Desktop only |
| **Auto** | Server first, local DB if the server is off | — |
| **Both** | Merges highlights from both, de-duplicated by Calibre's highlight UUID | Desktop |

Calibre stores desktop-viewer highlights and browser-viewer highlights separately. The Content Server only returns browser-viewer highlights for the logged-in user. Use **Local DB** or **Both** to get desktop-viewer highlights too.

## Commands (Phase 0)

- **ExCalibre: 연결 테스트** — checks the server and/or local DB and lists libraries.
- **ExCalibre: 하이라이트 원본 덤프 (개발용)** — pick a book and save the raw Calibre response plus normalized highlights as JSON in `ExCalibre/_debug/`.

## Development

```bash
npm install
npm run dev     # watch build
npm run build   # type-check + production build
npm test        # mock Calibre server + real-schema metadata.db
```

Structure:

```
src/
  main.ts                 plugin entry, commands
  settings.ts             settings tab
  platform.ts             Obsidian requestUrl fetcher, desktop-only fs + sql.js loader
  models.ts               CalibreBook, CalibreHighlight
  http/                   Basic/Digest auth client, MD5
  sources/
    CalibreSource.ts      the interface every source implements
    ServerSource.ts       A: Content Server
    LocalDbSource.ts      B: metadata.db (sql.js, read-only snapshot)
    resolveSource.ts      auto / server / local / both
    normalize.ts          raw annotation → CalibreHighlight, merge, reading order
  commands/diagnostics.ts connection report, JSON dump
  ui/BookSuggestModal.ts  book picker
docs/phase0-findings.md   what was verified in Calibre's source
```

## License

MIT
