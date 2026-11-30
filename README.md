# ExCalibre

Read your Calibre library and sync your highlights and notes into your vault.

**English** · [한국어](README.ko.md)

> **Early preview (0.0.x).** Right now ExCalibre lets you browse and read your Calibre library in a split pane next to your notes, and fetch your highlights so we can check that everything works on your setup. Creating reading notes from highlights is coming in 0.1. Your feedback at this stage helps a lot — see [Help us test](#help-us-test).

---

## What you'll need

- [Calibre](https://calibre-ebook.com/) 5.0 or newer, with some books in it
- Obsidian 1.5.0 or newer (desktop or mobile)
- A few highlights in a book, made in Calibre's e-book viewer or in the browser reader

## Install

ExCalibre isn't in the community plugin list yet. Install it one of these two ways.

**With BRAT (easiest, updates automatically)**
1. Install and enable the **BRAT** community plugin.
2. Open the command palette (`Cmd/Ctrl + P`) → **BRAT: Add a beta plugin for testing**.
3. Enter `b2winus/excalibre` and confirm.
4. Go to **Settings → Community plugins** and turn on **ExCalibre**.

**Manually**
1. Download `main.js`, `manifest.json` and `styles.css` from the [latest release](https://github.com/b2winus/excalibre/releases).
2. In your vault, create the folder `.obsidian/plugins/excalibre/` and put the three files in it.
   (`.obsidian` is hidden. On a Mac, press `Cmd + Shift + .` in Finder to show hidden folders.)
3. Restart Obsidian, or go to **Settings → Community plugins** and press the reload button.
4. Turn on **ExCalibre**.

## Set up in 3 steps

### 1. Choose how ExCalibre reads Calibre

Open **Settings → ExCalibre → 가져오기 방식 (Source)**.

| Option | Use it when | Works on |
|---|---|---|
| **Auto** (default) | You're not sure. Tries the Content Server first, and falls back to the local database on desktop. | Desktop + mobile |
| **Content Server only** | You read in your browser, use Obsidian on your phone, or run Calibre on another computer or a NAS. | Desktop + mobile |
| **Local DB only** | Calibre is on the same computer and you read in Calibre's desktop viewer. No server needed. | Desktop |
| **Both** | You read in both the desktop viewer and the browser, and want every highlight. | Desktop |

> **Why does this matter?** Calibre keeps highlights from its desktop viewer and highlights from the browser reader in separate places. The Content Server only hands out browser-reader highlights. The local database has both.

### 2a. If you use the Content Server

1. In Calibre, click **Connect/share → Start Content server**.
2. In ExCalibre settings, set **서버 주소 (Server address)**:
   - Same computer: `http://localhost:8080`
   - Phone or another device: use the computer's local IP, for example `http://192.168.0.10:8080`. Both devices must be on the same Wi-Fi, and your firewall must allow Calibre.
   - Calibre on a NAS: the NAS address and port.
3. If you turned on **Require username and password** in Calibre (Preferences → Sharing over the net), enter that username and password.
   Highlights are fetched for this user. Without a login you get the anonymous user's highlights.
4. Leave **서재 ID (Library ID)** empty to use Calibre's default library.

### 2b. If you use the local database

1. Find your Calibre library folder: the folder that contains `metadata.db`. The default is `~/Calibre Library`.
   Not sure where it is? In Calibre, right-click any book → **Open containing folder**, then go **two levels up** (library / author / book).
2. In ExCalibre settings, set **Calibre 서재 폴더 (Library folder)** to that path, for example `/Users/you/Calibre Library`.
3. Choose which highlights to include: desktop viewer, browser reader, or both.

ExCalibre only **reads** a copy of `metadata.db`. It never writes to it, so it's safe to keep Calibre open.

### 3. Check the connection

**Right-click the book icon in the left ribbon → 연결 테스트 (Test connection)**, or run **ExCalibre: 연결 테스트** from the command palette.

You'll see a check mark ✓ or a cross ✗ for each source, the number of books, and the available libraries. If you see ✗, check [Troubleshooting](#troubleshooting).

## Read your books next to your notes

**Click the book icon in the left ribbon.** Your Calibre library opens in a split pane on the right. Click any book to read it in Calibre's reader, right inside Obsidian.

- The toolbar at the top has **Home** (back to the library), **Reload**, and **Open in browser**.
- Highlights you make here are saved in Calibre as Content Server highlights, so ExCalibre can fetch them later.
- Want to open a specific book directly? Run **책 골라서 열기 (Pick a book to open)**, type part of the title or author, and pick it.
- Prefer a tab or the sidebar? Change **Settings → ExCalibre → 열람 위치 (Reader location)**: split pane (default), new tab, or right sidebar. On phones it always opens in a tab.

> Reading needs the **Content Server** to be running, even if you fetch highlights from the local database.

## All commands

**Right-click the ribbon icon** for a menu, or use the command palette (`Cmd/Ctrl + P`, type "ExCalibre").


| Where | Action | What it does |
|---|---|---|
| Ribbon click | **Calibre 서재 열기** (Open library) | Opens your Calibre library in a split pane |
| Right-click menu or palette | **책 골라서 열기** (Pick a book to open) | Search for a book and open it straight in the reader |
| Right-click menu or palette | **연결 테스트** (Test connection) | Checks your Calibre connection and shows what was found |
| Right-click menu or palette | **하이라이트 원본 덤프** (Dump highlights) | Pick a book. Its highlights are saved as a JSON file in `ExCalibre/_debug/` |

The dump is a developer tool for this preview. It shows exactly what ExCalibre received from Calibre: the text, notes, color and chapter of each highlight.

## Troubleshooting

**"서버에 연결할 수 없습니다" (Can't connect to the server)**
- Is the Content Server running? In Calibre, **Connect/share** should show the server as started.
- Is the address right, including `http://` and the port? Open it in a browser: you should see Calibre's web library.
- On a phone: are both devices on the same Wi-Fi? Did you use the computer's IP instead of `localhost`?

**"인증 실패" (Authentication failed, 401)**
- Check the username and password. They're the accounts in Calibre → Preferences → Sharing over the net → **User accounts**.

**The connection works, but there are 0 highlights**
This usually means the highlights were made in Calibre's **desktop viewer**, and you're using **Content Server only**. Two fixes:
- **Easiest:** switch to **Local DB** or **Both** (desktop only).
- **Or** make the desktop viewer copy its highlights to the server. In the Calibre viewer, open **Preferences → Miscellaneous → Sync bookmarks/highlights with Content server user** and enter your server username. If your server has no login, enter `*`. Only highlights made after this change are copied.

**The reader pane is blank or asks for a login**
- A server that requires a login may not show a login prompt inside Obsidian. Enter the username and password in ExCalibre settings, or use **Open in browser** in the toolbar.
- In the Obsidian **mobile app**, `http://` addresses may not display inside the pane for security reasons. Use an `https://` address (for example through a tunnel to your NAS), or **Open in browser**.

**"metadata.db를 읽을 수 없습니다" (Can't read metadata.db)**
- Point the setting at the library folder, the one that contains `metadata.db`, not at a book folder.
- `~` works for your home folder, for example `~/Calibre Library`.

## Privacy

ExCalibre only talks to the Calibre server address you enter, or reads the library folder you choose. It doesn't contact any other service. Your password is stored in this plugin's settings file (`data.json`) inside your vault.

## Help us test

If you try this preview, it helps a lot to know:
1. Whether **Test connection** worked, and with which source
2. Whether the highlight count in a dump matches what you see in Calibre

Please [open an issue](https://github.com/b2winus/excalibre/issues). You're welcome to attach a dump file, but remove any text you'd rather not share.

## Roadmap

- **0.1** — Create a reading note per book from its highlights, grouped by chapter
- **0.2** — Sync only new highlights, and keep the notes you've written
- **0.3** — Local DB and Content Server together, polished
- **0.4** — Jump from a highlight in your note to the same spot in the book
- **0.5** — Link with [Bookdrop](https://github.com/b2winus/bookdrop) book notes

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
