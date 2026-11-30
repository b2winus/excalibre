# ExCalibre

Read your Calibre library and sync your highlights and notes into your vault.

**English** · [한국어](README.ko.md)

ExCalibre does two things:

1. **Read:** click the book icon in the ribbon, pick a book from your library, and read it next to your notes. Each highlight lands in that book's note within about 10 seconds.
2. **Import highlights:** see how many highlights each book has, pick books, and bring them in at once.

> The interface is in Korean. Menu names are shown below as **Korean (English)**.

---

## Install

ExCalibre isn't in the community plugin list yet.

**With BRAT (recommended, updates automatically)**
1. Install and enable the **BRAT** community plugin.
2. Command palette (`Cmd/Ctrl + P`) → **BRAT: Add a beta plugin for testing** → `b2winus/excalibre`
3. **Settings → Community plugins** → turn on **ExCalibre**

**Manually**
Put `main.js`, `manifest.json` and `styles.css` from the [latest release](https://github.com/b2winus/excalibre/releases) into `<vault>/.obsidian/plugins/excalibre/`, restart Obsidian, and turn it on. (`.obsidian` is hidden; on a Mac press `Cmd + Shift + .` in Finder.)

## Set up in 3 steps

### 1. Start the Calibre server
In Calibre, click **Connect/share → Start Content server**.

### 2. Let browser highlights be saved ⚠️ important
Without a login, Calibre's server is **read-only** by default. Highlights you make in the browser reader are then never saved to Calibre, so ExCalibre has nothing to import.

In **Calibre → Preferences → Sharing over the net → Advanced**:
- Obsidian and Calibre on the **same computer**: turn on **Allow un-authenticated local connections to make changes**
- **Another device** (e.g. your phone): add its IP to **Allow un-authenticated connections from specific IP addresses to make changes**

Then restart the server (Connect/share → Stop → Start).

> If this isn't set, ExCalibre shows a yellow notice at the top of the library pane. Highlights you already made stay in the browser; after changing the setting, reopening that book usually uploads them to Calibre.

### 3. Enter the server address
**Settings → ExCalibre → Calibre 연결 (Calibre connection)**
- **서버 주소 (Server address):** `http://localhost:8080` on the same computer, or the computer's IP from a phone, e.g. `http://192.168.0.10:8080`
- Press **연결 테스트 (Test connection)**. You should see ✓, and a line saying browser highlights are saved to Calibre.

## Read

**Click the book icon in the left ribbon.** Your Calibre library opens on the right.

- Browse with covers, or search by title or author.
- Click a book to read it in Calibre's reader; **←** takes you back to the library.
- Highlight as you read: each one lands in the book's note **within about 10 seconds**, with an **열기 (Open)** link in the notification.
- Toolbar:
  - **Download button:** fetch the current book's highlights now. From the library list, it opens the import window.
  - **Open in browser**

## Import highlights

To bring in highlights from books you read before, or see what's new: **right-click the ribbon icon → 하이라이트 가져오기 (Import highlights)**, or run it from the command palette.

| ☑ | Book | Highlights | New | |
|---|---|---|---|---|
| ☑ | 사랑에 관하여 · 김철수 · has note | 12 | **+3** | 📄 |
| ☑ | The Gospel of John · no note | 8 | **+8** | |
| ☐ | Mere Christianity · has note | 20 | ✓ | 📄 |

- **New** is how many highlights aren't in the book's note yet; **✓** means all imported.
- Books with something new start selected. 📄 opens the book's note.
- **Import selected** adds only the new highlights.

## Reading notes

One note per book at `ExCalibre/<book title>.md`. Change the folder in **Settings → 하이라이트 (Highlights) → 저장 위치 (Save location)**.

```markdown
---
title: "Love"
author: "Kim"
calibre_id: 1
calibre_uuid: "…"
source: calibre
---

## Chapter 1 Love

> [!tip] 초록 · 2026-11-30
> Love is patient, love is kind.
>
> **메모:** Link to 1 Cor 13 in Sunday's sermon
%% excalibre:… %%
```

- Highlights go under the book's chapter headings, in reading order.
- The callout type follows the color: yellow `quote` · green `tip` · blue `info` · red `danger` · purple `example` · underline `note` · strikeout `failure`
- **Write freely in the note.** ExCalibre only adds new highlights and never changes what's there.
- Keep the hidden `%% excalibre:… %%` lines: they're how ExCalibre remembers what it already imported.
- Move or rename the note whenever you like; ExCalibre finds it again by `calibre_uuid`.

## Settings

| Group | Items | Notes |
|---|---|---|
| Calibre 연결 (Connection) | Server address, username/password, **Test connection**, library ID | Credentials only if your server requires a login |
| 하이라이트 (Highlights) | Save location, auto-import while reading, where to import from | "자동 (Auto)" is right for most people |
| 책 읽기 (Reading) | Library pane location | Split pane (default) / new tab / right sidebar |
| 내 컴퓨터의 Calibre 서재 (Local library, desktop) | Calibre library folder, which highlights | To also import highlights from **Calibre's desktop viewer** |
| 개발자 (Developer) | Developer tools, dump folder | Only when reporting a problem |

> **Calibre desktop viewer highlights** don't go to the server. To import them, set the local library folder (the one with `metadata.db`, default `~/Calibre Library`). ExCalibre only reads this file.

## Troubleshooting

**A yellow "read-only" notice in the library pane / browser highlights don't arrive**
→ Do [step 2](#2-let-browser-highlights-be-saved-️-important). Then check with **Test connection** in settings.

**"Calibre 서버에 연결할 수 없습니다" (Can't connect to the Calibre server)**
- Is the server running in Calibre? (Connect/share)
- Does the address include `http://` and the port? Opening it in a browser should show Calibre's web library.
- On a phone: same Wi-Fi? Using the computer's IP rather than `localhost`?

**The reader is blank or asks for a login**
- A server that requires a login may not show a login prompt inside Obsidian. Step 2's "local connections" option is the easier route.
- In the Obsidian **mobile app**, `http://` addresses may not display inside the pane. Use an `https://` address (e.g. a tunnel to your NAS) or **Open in browser**.

**Highlights from Calibre's desktop viewer don't show up**
→ Set the **local Calibre library** folder in settings (desktop only).

## Privacy

ExCalibre only talks to the Calibre server and library folder you configure. It doesn't contact any other service. Your password is stored in this plugin's settings file (`data.json`) in your vault.

## Help us test

Please [open an issue](https://github.com/b2winus/excalibre/issues) and tell us:
1. Whether highlights reached your note while reading, and how long it took
2. Your setup (same computer / phone / NAS)

## Roadmap

- ~~**0.1** — A reading note per book, filled in while you read~~ ✓
- ~~**0.2** — Choose where notes go; preview highlight counts and import~~ ✓
- ~~**0.3** — Simpler interface, ExCalibre's own library list, read-only server notice~~ ✓
- **0.4** — Your own note templates; update notes when you edit a highlight's note in Calibre
- **0.5** — Jump from a highlight in your note to the same spot in the book
- **0.6** — Link with [Bookdrop](https://github.com/b2winus/bookdrop) book notes

## Development

```bash
npm install
npm run dev     # watch build
npm run build   # type-check + production build
npm run lint    # same rules as the community plugin review
npm test        # mock Calibre server + real-schema metadata.db
```

See [`docs/phase0-findings.md`](docs/phase0-findings.md) for how Calibre stores highlights.

## Support

If ExCalibre helps your reading, you can [buy me a coffee](https://buymeacoffee.com/4h9fg59wsgd) ☕

## License

MIT © Paul Hong
