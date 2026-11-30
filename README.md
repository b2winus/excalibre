# ExCalibre

Read your Calibre library and sync your highlights and notes into your vault.

**English** · [한국어](README.ko.md)

> **Preview (0.2).** Read your Calibre books in a split pane next to your notes, and every highlight you make lands in a reading note within about 10 seconds. Your feedback helps a lot — see [Help us test](#help-us-test).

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

## Highlights become notes, while you read

Keep the library pane open and read. **Within about 10 seconds of making a highlight, it appears in that book's note.** You'll get a small notification with an **열기 (Open)** link.

- One note per book: `ExCalibre/<book title>.md`. Choose a different folder in **Settings → ExCalibre → 하이라이트 저장 위치 (Where to save highlights)**. Start typing and pick any folder in your vault.
- Highlights are grouped under the book's chapter headings, in reading order
- Each highlight is a callout whose type follows its color, with its date, and your Calibre note if you wrote one:

  ```markdown
  ## Chapter 1 Love

  > [!tip] 초록 · 2026-11-30
  > Love is patient, love is kind.
  >
  > **메모:** Link to 1 Cor 13 in Sunday's sermon
  %% excalibre:… %%
  ```

  | Calibre color | Callout |
  |---|---|
  | Yellow | `quote` |
  | Green | `tip` |
  | Blue | `info` |
  | Red | `danger` |
  | Purple | `example` |
  | Underline / wavy | `note` |
  | Strikeout | `failure` |

- **Write freely in the note.** ExCalibre only adds new highlights and never changes what's already there. The hidden `%% excalibre:… %%` line is how it remembers what it already added, so leave it in place.
- **Move or rename the note** whenever you like. ExCalibre finds it again through the `calibre_uuid` in its properties.
- The toolbar's **download button** fetches right away. If ExCalibre can't tell which book you're reading, it opens the preview window instead.
- Turn this off in **Settings → ExCalibre → 읽는 동안 자동 가져오기 (Auto-import while reading)**.

**How ExCalibre knows which book you're reading**

| Your setup | How it's detected |
|---|---|
| You opened the book with **책 골라서 열기 (Pick a book to open)** | Always tracked |
| You're **logged in** to the Content Server | Calibre's own "recently read" record, updated as you turn pages |
| **Desktop** with the local database set up | New highlights appearing in `metadata.db`, including ones from Calibre's desktop viewer |

> If your server has **no login** and you browse to a book inside the pane, ExCalibre can't see which book it is. Use **책 골라서 열기** to open it, or press the download button after highlighting.

## See what's there, then import

Want to bring in highlights from books you read before, or check what's new? Run **하이라이트 미리 보고 가져오기 (Preview and import highlights)** from the right-click menu or the command palette.

ExCalibre scans your whole Calibre library and lists every book that has highlights:

| ☑ | Book | Highlights | New |
|---|---|---|---|
| ☑ | 사랑에 관하여 · 김철수 · has note | 12 | **+3** |
| ☑ | The Gospel of John · no note yet | 8 | **+8** |
| ☐ | Mere Christianity · has note | 20 | ✓ |

- **New** is the number of highlights not yet in the book's note. ✓ means everything is already imported.
- Books with something new are selected for you. Search by title or author, sort by most new / most highlights / most recent / title.
- Press **Import selected** and only the new highlights are added.

> With the Content Server, ExCalibre checks 50 books per request, so a library of 1,000 books takes about 40 requests and usually a few seconds. The local database is read in one go.

## All commands

**Right-click the ribbon icon** for a menu, or use the command palette (`Cmd/Ctrl + P`, type "ExCalibre").


| Where | Action | What it does |
|---|---|---|
| Ribbon click | **Calibre 서재 열기** (Open library) | Opens your Calibre library in a split pane |
| Right-click menu or palette | **책 골라서 열기** (Pick a book to open) | Search for a book and open it straight in the reader |
| Right-click menu or palette | **하이라이트 미리 보고 가져오기** (Preview and import) | See highlight counts for every book, pick books, and import |
| Toolbar download button / right-click menu / palette | **책 하이라이트 가져오기** (Import highlights) | Pick a book and bring all its highlights into its note now |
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

**I highlighted something, but it didn't show up in the note**
- Is the library pane still open, and is auto-import on? The pane's toolbar says **자동 가져오기 켜짐 (Auto-import on)**.
- On a server without a login: did you open the book with **책 골라서 열기**? If not, press the download button in the toolbar.
- Using **Content Server only** with the desktop viewer? See "0 highlights" above.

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
2. Whether new highlights showed up in the note while you read, and how long it took

Please [open an issue](https://github.com/b2winus/excalibre/issues). You're welcome to attach a dump file, but remove any text you'd rather not share.

## Roadmap

- ~~**0.1** — A reading note per book, filled in while you read~~ ✓
- ~~**0.2** — Choose where notes are saved; preview highlight counts and import your whole library~~ ✓
- **0.3** — Your own note templates; update notes when you edit a highlight's note in Calibre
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
