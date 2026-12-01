# ⚔️ ExCalibre

**Read your Calibre books right next to your notes — and every highlight you make lands in your vault.**

**[English](#english) · [한국어](#한국어)**

---

<a id="english"></a>

## English

### What it does

- 📖 **Read beside your notes.** Click the sword-and-book icon in the ribbon. Your Calibre library opens in a split pane; pick a book and start reading.
- ✍️ **Highlights become notes, as you read.** About 10 seconds after you highlight a passage, it appears in that book's reading note — sorted by chapter, color-coded, with your comments.
- 📚 **Bring in what you've already read.** See how many highlights every book has, pick the books you want, and import them in one go.
- 🌐 **English or Korean.** The interface follows Obsidian's language, or choose one in settings.

### Get started in 3 minutes

**1. Install**

ExCalibre is in Obsidian's official community plugin list.
1. In Obsidian, open **Settings → Community plugins** (turn off *Restricted mode* if asked) → **Browse**.
2. Search for **ExCalibre** → **Install** → **Enable**.

Or [open it in Obsidian directly](https://obsidian.md/plugins?id=excalibre). Updates arrive through **Settings → Community plugins → Check for updates**.

> Installed it earlier with **BRAT**? It keeps working. To switch to the official version, remove `b2winus/excalibre` from BRAT's plugin list; your settings and notes stay as they are.

<details>
<summary>Or install manually</summary>

Download `main.js`, `manifest.json` and `styles.css` from the [latest release](https://github.com/b2winus/excalibre/releases), put them in `<your vault>/.obsidian/plugins/excalibre/`, restart Obsidian, and turn the plugin on. (`.obsidian` is a hidden folder — on a Mac, press `Cmd + Shift + .` in Finder to see it.)
</details>

**2. Start Calibre's server — and let it save highlights**

1. In Calibre, click **Connect/share → Start Content server**.
2. Then open **Preferences → Sharing over the net → Advanced** and turn on **"Allow un-authenticated local connections to make changes"**. Restart the server (Connect/share → Stop → Start).

> ⚠️ **Don't skip step 2.** Without it, Calibre's server is read-only: highlights you make in the reader stay in the browser and never reach Calibre, so there's nothing for ExCalibre to import. ExCalibre shows a yellow notice in the library pane if this is off.
>
> Using a phone or another device? Add that device's IP to **"Allow un-authenticated connections from specific IP addresses to make changes"** instead.

**3. Connect**

Open **Settings → ExCalibre**:
- **Server address:** `http://localhost:8080` if Calibre runs on the same computer. From a phone, use that computer's IP, e.g. `http://192.168.0.10:8080`.
- Press **Test connection**. You want to see ✓ and *"Browser reader highlights: saved to Calibre."*

That's it. Click the ⚔️ icon in the ribbon and open a book.

### Reading

- **Click the ribbon icon** → your library appears with covers. Search by title or author.
- **Click a book** to read it. **←** takes you back to the library.
- **Highlight as you read.** A notification tells you when highlights were added — click **Open** to jump to the note.
- Toolbar: **Import highlights** (fetch the current book now) · **Open in browser**.
- Prefer Calibre's own interface with categories and sorting? Set **Settings → Reading → Library view → Full Calibre**. (Books opened there can't be identified by ExCalibre, so on a server without login use the toolbar's import button.)

### Importing highlights

**Right-click the ribbon icon → Import highlights** (or use the command palette).

| | Book | Highlights | New | |
|---|---|---|---|---|
| ☑ | The Gospel of John · has note | 12 | **+3** | 📄 |
| ☑ | Mere Christianity · no note | 8 | **+8** | |
| ☐ | Confessions · has note | 20 | ✓ | |

**New** = not in the note yet. ✓ = everything imported. Books with something new are already ticked; 📄 opens the note. Press **Import** and only new highlights are added.

### Your reading notes

One note per book, in the **ExCalibre** folder (change it in **Settings → Highlights → Save location** — click the field to pick from your folders).

```markdown
---
title: "Confessions"
author: "Augustine"
calibre_id: 12
calibre_uuid: "…"
source: calibre
---

## Book I

> [!tip] Green · 2026-11-30 · [Open in book](obsidian://excalibre?…) #calibre %%ec:…%%
> Thou hast made us for Thyself, and our heart is restless, until it repose in Thee.
>
> **Note:** Use in Sunday's sermon
```

- Highlights are grouped by chapter, in reading order.
- **Open in book** takes you to that exact spot in the book — in the library pane next to your notes, or in Calibre's desktop viewer (choose in **Settings → Highlights → Link to the highlight**). Older highlights get the link the next time their book is imported.
- Callout type follows the highlight color: yellow `quote` · green `tip` · blue `info` · red `danger` · purple `example` · underline `note` · strikeout `failure`.
- **Write anything you like in the note** — ExCalibre adds new highlights and only refreshes highlights you haven't touched; it never changes your writing.
- Each highlight is tagged `#calibre` so you can tell or filter where it came from (change or clear it under **Settings → Note format → Source tag**).
- Keep the small hidden `%%ec:…%%` at the end of each highlight's first line (invisible in Reading view and Live Preview): that's how ExCalibre remembers what it already imported. Older `%% excalibre:… %%` lines are still recognized.
- Move or rename the note freely — ExCalibre finds it again.
- **Changed a note or color in Calibre later?** ExCalibre updates that highlight in your note too — unless you've edited that highlight in Obsidian, in which case it's left exactly as you wrote it.

### Using Bookdrop? One note per book

If you keep book notes with [Bookdrop](https://github.com/b2winus/bookdrop), ExCalibre writes into **that** note instead of making a second one — matched by ISBN (ISBN-10 and ISBN-13, with or without hyphens, count as the same book).

- Highlights go into a shared **`## Highlights`** section, under **`### Calibre`** (chapters as `####`), placed just above Bookdrop's `## Notes`. [SuperLink](https://github.com/b2winus/superlink) writes its Supernote highlights under `### Supernote` in the same section, so every Highlight of a book sits together. ExCalibre only touches its own `### Calibre` part.
- A `## Calibre Highlights` section from an earlier version moves into `## Highlights` › `### Calibre` the next time that book syncs.
- The first time, ExCalibre adds `calibre_id` and `calibre_uuid` to the note's frontmatter so it can find it again even if the ISBN changes. It also keeps `highlights_calibre` (the number of Calibre Highlights) up to date for Bookdrop's bookshelf.
- With **Bookdrop 0.7 or later**, ExCalibre tells Bookdrop when Highlights arrive, so a "to read" book becomes "reading" (Bookdrop's setting decides).
- **Books without a book note:** with Bookdrop 0.7 or later, Bookdrop creates the book note when the first Highlights arrive — by ISBN directly, or through Bookdrop's search window. Close the window and that book gets an ExCalibre note instead. Turn this off with **Create missing book notes with Bookdrop**.
- Books that already have an ExCalibre note keep using it. Without Bookdrop, books with no book note get an ExCalibre note as before.
- Turn it off in **Settings → Highlights → Collect in Bookdrop book notes**; then highlights only go to ExCalibre's own notes.

Works with any book note that has an `isbn` (or `isbn13` / `isbn10`) in its frontmatter, not only Bookdrop's.

### Make the notes your own (templates)

**Settings → Note format** lets you design the note. A live preview shows the result as you type; **Reset to default** brings back the standard look.

- **Chapter headings:** `##`, `###`, or don't group by chapter
- **Highlight format** — for example, a simple list:
  ```
  - {{text}} ({{color}}){{#note}}
    - 💭 {{note}}{{/note}}
  ```
- **Note header** — the frontmatter and anything else at the top of a new note:
  ```
  ---
  title: {{title}}
  author: {{author}}
  tags: [book]
  ---
  # {{title}}
  ```

| Value | Highlight format | Note header |
|---|---|---|
| `{{text}}` · `{{note}}` | The highlighted text · your note in Calibre | |
| `{{color}}` · `{{colorName}}` · `{{callout}}` | Color label (Green) · raw name (green) · callout type (tip) | |
| `{{date}}` · `{{chapter}}` | Highlight date · chapter | Today's date |
| `{{link}}` · `{{url}}` | "Open in book" link · just its address | |
| `{{title}}` · `{{author}}` | Book title · author | Book title · author |
| `{{tag}}` | Source tag (`#calibre`) | |
| `{{isbn}}` · `{{calibre_id}}` · `{{calibre_uuid}}` | | Book identifiers |

`{{#note}}…{{/note}}` includes a part only when the value exists (`{{^note}}…{{/note}}` only when it doesn't). Multi-line text keeps the line's `>` or list indentation. In the header's frontmatter, `key: {{value}}` lines are quoted for you and dropped when empty. Template changes apply to newly imported highlights.

### Settings at a glance

| Section | What's there |
|---|---|
| **Language** | Auto (follows Obsidian) / 한국어 / English |
| **Calibre connection** | Server address · username & password (only if your server requires a login) · **Test connection** · library ID |
| **Highlights** | Save location · auto-import while reading · collect in Bookdrop book notes · **link to the highlight** (library pane / Calibre app / none) · where to import from (*Auto* is right for most people) |
| **Note format** | Chapter headings · apply edits made in Calibre · highlight format · note header · live preview |
| **Reading** | Where the library opens: split pane / new tab / right sidebar · **Library view**: ExCalibre's simple list, or the **full Calibre** web interface with all its menus |
| **Local Calibre library** *(desktop)* | To also import highlights from **Calibre's desktop viewer**: press **Find automatically** (reads Calibre's own settings) or **Browse** and pick `metadata.db` in your library folder. ExCalibre only reads it. |
| **Developer** | Developer tools — only needed when reporting a problem |

### Troubleshooting

<details>
<summary><b>Yellow "read-only" notice / highlights from the reader don't arrive</b></summary>

Do step 2 of *Get started* above, restart Calibre's server, then press **Test connection** in settings to confirm. Highlights you made before usually upload when you reopen the book.
</details>

<details>
<summary><b>"Can't connect to the Calibre server"</b></summary>

- Is the server running? (Calibre → Connect/share)
- Does the address include `http://` and the port? Opening it in a browser should show Calibre's web library.
- On a phone: same Wi-Fi? Using the computer's IP instead of `localhost`?
</details>

<details>
<summary><b>The reader is blank or asks for a login</b></summary>

- Servers that require a login may not show a login box inside Obsidian. The "local connections" option in step 2 is the easier route.
- The Obsidian **mobile app** may not show `http://` pages inside the pane. Use an `https://` address (e.g. a tunnel to your NAS), or **Open in browser**.
</details>

<details>
<summary><b>Highlights from Calibre's desktop viewer don't show up</b></summary>

Those never go through the server. Set the **Local Calibre library** folder in settings (desktop only).
</details>

### Privacy

ExCalibre only talks to the Calibre server and library folder you set. Nothing is sent anywhere else. Your password (if any) is stored in this plugin's `data.json` inside your vault.

### Feedback & support

Found a bug or have an idea? [Open an issue](https://github.com/b2winus/excalibre/issues) — especially tell us whether highlights reached your notes while reading, and your setup (same computer / phone / NAS).

If ExCalibre helps your reading, you can [buy me a coffee](https://buymeacoffee.com/4h9fg59wsgd) ☕

---

<a id="한국어"></a>

## 한국어

### 이런 걸 할 수 있어요

- 📖 **노트 옆에서 책 읽기.** 리본의 칼 꽂힌 책 아이콘을 누르면 분할 화면에 Calibre 서재가 열립니다. 책을 골라 바로 읽으세요.
- ✍️ **읽으면서 Highlight가 노트로.** Highlight하고 10초 안팎이면 그 책의 독서 노트에 들어갑니다. 챕터별로, 색깔별로, 내가 쓴 메모까지 함께요.
- 📚 **예전에 읽은 책도 한 번에.** 책마다 Highlight가 몇 개인지 보고, 원하는 책만 골라 가져옵니다.
- 🌐 **한국어 / English.** Obsidian 언어를 따라가고, 설정에서 직접 고를 수도 있어요.

### 3분 만에 시작하기

**1. 설치**

ExCalibre는 옵시디언 공식 커뮤니티 플러그인에 등록되어 있습니다.
1. 옵시디언 **설정 → 커뮤니티 플러그인**을 엽니다 (*제한 모드*를 끄라고 하면 끕니다) → **탐색**.
2. **ExCalibre**를 검색 → **설치** → **활성화**.

[옵시디언에서 바로 열기](https://obsidian.md/plugins?id=excalibre)도 됩니다. 업데이트는 **설정 → 커뮤니티 플러그인 → 업데이트 확인**으로 받습니다.

> 예전에 **BRAT**으로 설치하셨다면 그대로 써도 됩니다. 공식 버전으로 바꾸려면 BRAT의 플러그인 목록에서 `b2winus/excalibre`를 지우세요. 설정과 노트는 그대로 남습니다.

<details>
<summary>직접 설치하려면</summary>

[최신 릴리스](https://github.com/b2winus/excalibre/releases)에서 `main.js`, `manifest.json`, `styles.css`를 받아 `<내 vault>/.obsidian/plugins/excalibre/`에 넣고, Obsidian을 다시 시작한 뒤 켭니다. (`.obsidian`은 숨김 폴더예요. Mac Finder에서 `Cmd + Shift + .`을 누르면 보입니다.)
</details>

**2. Calibre 서버 켜기 — Highlight가 저장되게**

1. Calibre에서 **Connect/share → Start Content server**를 누릅니다.
2. 이어서 **Preferences → Sharing over the net → Advanced** 탭에서 **"Allow un-authenticated local connections to make changes"**를 켜고, 서버를 껐다 켭니다 (Connect/share → Stop → Start).

> ⚠️ **2번을 꼭 해 주세요.** 이게 꺼져 있으면 Calibre 서버가 읽기 전용이라, 리더에서 칠한 Highlight가 브라우저 안에만 남고 Calibre에 저장되지 않습니다. 그러면 ExCalibre가 가져올 것도 없어요. 꺼져 있으면 서재 창 위에 노란 안내가 뜹니다.
>
> 휴대폰 같은 다른 기기에서 쓴다면 대신 **"Allow un-authenticated connections from specific IP addresses to make changes"**에 그 기기의 IP를 넣으세요.

**3. 연결**

**설정 → ExCalibre**를 엽니다.
- **서버 주소:** Calibre가 같은 컴퓨터에 있으면 `http://localhost:8080`. 휴대폰에서는 그 컴퓨터의 IP (예: `http://192.168.0.10:8080`)
- **연결 테스트**를 눌러 ✓와 *"웹 리더 Highlight: Calibre에 저장됩니다"*가 나오면 준비 끝!

이제 리본의 ⚔️ 아이콘을 누르고 책을 열어 보세요.

### 책 읽기

- **리본 아이콘 클릭** → 표지가 있는 서재 목록이 나옵니다. 제목·저자로 검색할 수 있어요.
- **책을 누르면** 바로 읽기 시작. **←**를 누르면 서재로 돌아갑니다.
- **읽으면서 Highlight하세요.** 노트에 들어가면 알림이 뜨고, **열기**를 누르면 노트로 이동합니다.
- 도구 막대: **Highlight 가져오기** (지금 읽는 책 바로 가져오기) · **브라우저에서 열기**
- 분류·정렬 같은 Calibre 메뉴가 다 있는 화면이 좋다면 **설정 → 책 읽기 → 서재 화면 → Calibre 전체 화면**으로 바꾸세요. (거기서 연 책은 ExCalibre가 알 수 없어서, 로그인 없는 서버에서는 도구 막대의 가져오기 버튼을 써 주세요.)

### Highlight 가져오기

**리본 아이콘 오른쪽 클릭 → Highlight 가져오기** (명령 팔레트에서도 됩니다)

| | 책 | Highlight | 새로 | |
|---|---|---|---|---|
| ☑ | 요한복음 강해 · 노트 있음 | 12 | **+3** | 📄 |
| ☑ | 순전한 기독교 · 노트 없음 | 8 | **+8** | |
| ☐ | 고백록 · 노트 있음 | 20 | ✓ | |

**새로** = 아직 노트에 없는 것, **✓** = 다 가져옴. 새 것이 있는 책은 미리 선택되어 있고, 📄를 누르면 노트가 열립니다. **가져오기**를 누르면 새 Highlight만 추가돼요.

### 독서 노트

책마다 노트가 하나씩 **ExCalibre** 폴더에 만들어집니다. 폴더는 **설정 → Highlight → 저장 위치**에서 바꿀 수 있어요 (칸을 누르면 폴더 목록이 뜹니다).

```markdown
---
title: "고백록"
author: "아우구스티누스"
calibre_id: 12
calibre_uuid: "…"
source: calibre
---

## 제1권

> [!tip] 초록 · 2026-11-30 · [책에서 보기](obsidian://excalibre?…) #calibre %%ec:…%%
> 주께서 우리를 주님을 향하도록 지으셨기에, 우리 마음은 주님 안에서 쉬기까지 쉼이 없습니다.
>
> **메모:** 주일 설교에 쓰기
```

- Highlight는 챕터별로, 읽는 순서대로 들어갑니다.
- **책에서 보기**를 누르면 책의 바로 그 위치가 열립니다. 노트 옆 서재 창에서 열지, Calibre 데스크톱 뷰어에서 열지는 **설정 → Highlight → Highlight 링크**에서 고르세요. 예전에 가져온 Highlight에도 그 책을 다시 가져올 때 링크가 붙습니다.
- 색에 따라 콜아웃이 달라요: 노랑 `quote` · 초록 `tip` · 파랑 `info` · 빨강 `danger` · 보라 `example` · 밑줄 `note` · 취소선 `failure`
- **노트에는 마음껏 쓰세요.** ExCalibre는 새 Highlight를 추가하고, 손대지 않은 Highlight만 갱신할 뿐 직접 쓴 글은 절대 바꾸지 않습니다.
- Highlight마다 `#calibre` 태그가 붙어 어디서 왔는지 구분하거나 검색할 수 있습니다 (**설정 → 노트 모양 → 출처 태그**에서 바꾸거나 비울 수 있음).
- 첫 줄 끝의 작은 `%%ec:…%%`는 읽기 모드와 실시간 미리보기에서 보이지 않는 표시로, 이미 가져온 Highlight를 기억합니다. 지우지 말아 주세요. 예전 버전의 `%% excalibre:… %%` 줄도 그대로 알아봅니다.
- 노트를 옮기거나 이름을 바꿔도 다시 찾아서 이어서 기록합니다.
- **나중에 Calibre에서 메모나 색을 고치면** 노트의 그 Highlight도 고쳐집니다. 단, 노트에서 직접 고친 Highlight는 쓴 그대로 둡니다.

### Bookdrop을 쓰신다면: 책 한 권 = 노트 하나

[Bookdrop](https://github.com/b2winus/bookdrop)으로 책 노트를 만들어 두셨다면, ExCalibre는 노트를 따로 만들지 않고 **그 노트에** Highlight를 씁니다. 같은 책인지는 ISBN으로 알아봅니다 (ISBN-10과 ISBN-13, 하이픈이 있든 없든 같은 책으로 봅니다).

- Highlight는 공용 **`## Highlights`** 섹션의 **`### Calibre`** 아래에(챕터는 `####`) 들어가며, 이 섹션은 Bookdrop의 `## 메모` 바로 위에 만들어집니다. [SuperLink](https://github.com/b2winus/superlink)도 같은 섹션의 `### Supernote` 아래에 쓰므로 한 책의 Highlight가 한곳에 모입니다. ExCalibre는 자기 `### Calibre` 부분만 고치고, 그 밖(책 정보, 직접 옮긴 인용, 메모, Supernote Highlight)은 한 글자도 바꾸지 않습니다.
- 예전 버전이 만든 `## Calibre Highlights` 섹션은 그 책을 다음에 동기화할 때 `## Highlights` › `### Calibre`로 옮겨집니다.
- 처음 쓸 때 노트 frontmatter에 `calibre_id`, `calibre_uuid`를 붙여서, 나중에 ISBN이 바뀌어도 다시 찾습니다. Bookdrop 책장에서 보이도록 `highlights_calibre`(Calibre Highlight 수)도 적어 둡니다.
- **Bookdrop 0.7 이상**이면 Highlight가 들어올 때 Bookdrop에 알려, ‘읽기 전’인 책은 ‘읽는 중’이 됩니다 (Bookdrop 설정이 결정).
- **책 노트가 없는 책:** Bookdrop 0.7 이상이 켜져 있으면 첫 Highlight가 생길 때 Bookdrop이 책 노트를 만듭니다. ISBN이 있으면 바로 찾고, 없으면 Bookdrop 검색 창이 열립니다. 창을 닫으면 그 책은 ExCalibre 노트에 씁니다. **책 노트가 없으면 Bookdrop으로 만들기**로 끌 수 있습니다.
- 이미 ExCalibre 노트가 있는 책은 그 노트에 계속 씁니다. Bookdrop이 없으면 책 노트가 없는 책은 지금처럼 ExCalibre 노트를 만듭니다.
- 끄려면 **설정 → Highlight → Bookdrop 책 노트에 모으기**를 끄세요. 끄면 ExCalibre 노트에만 씁니다.

Bookdrop 노트가 아니어도 frontmatter에 `isbn`(또는 `isbn13`·`isbn10`)이 있는 책 노트면 똑같이 동작합니다.

### 내 스타일로 노트 꾸미기 (템플릿)

**설정 → 노트 모양**에서 노트 모양을 직접 정할 수 있습니다. 고치는 대로 미리보기가 바뀌고, **기본값으로**를 누르면 원래 모양으로 돌아갑니다.

- **챕터 제목:** `##` / `###` / 챕터로 묶지 않음
- **Highlight 모양** — 예: 간단한 목록
  ```
  - {{text}} ({{color}}){{#note}}
    - 💭 {{note}}{{/note}}
  ```
- **노트 머리말** — 새 노트 맨 위에 들어가는 frontmatter와 내용:
  ```
  ---
  title: {{title}}
  author: {{author}}
  tags: [독서]
  ---
  # {{title}}
  ```

| 값 | Highlight 모양 | 노트 머리말 |
|---|---|---|
| `{{text}}` · `{{note}}` | Highlight 본문 · Calibre에서 쓴 메모 | |
| `{{color}}` · `{{colorName}}` · `{{callout}}` | 색 이름(초록) · 영문 이름(green) · 콜아웃 종류(tip) | |
| `{{date}}` · `{{chapter}}` | Highlight 날짜 · 챕터 | 오늘 날짜 |
| `{{link}}` · `{{url}}` | "책에서 보기" 링크 · 주소만 | |
| `{{title}}` · `{{author}}` | 책 제목 · 저자 | 책 제목 · 저자 |
| `{{tag}}` | 출처 태그(`#calibre`) | |
| `{{isbn}}` · `{{calibre_id}}` · `{{calibre_uuid}}` | | 책 식별 정보 |

`{{#note}}…{{/note}}`는 값이 있을 때만, `{{^note}}…{{/note}}`는 없을 때만 들어갑니다. 여러 줄 본문은 그 줄의 `>`나 목록 들여쓰기를 이어 갑니다. 머리말 frontmatter의 `key: {{값}}` 줄은 따옴표가 자동으로 붙고, 값이 없으면 빠집니다. 템플릿은 새로 가져오는 Highlight부터 적용됩니다.

### 설정 한눈에 보기

| 묶음 | 내용 |
|---|---|
| **언어** | 자동 (Obsidian 언어) / 한국어 / English |
| **Calibre 연결** | 서버 주소 · 사용자 이름과 비밀번호 (로그인을 켠 서버만) · **연결 테스트** · 서재 ID |
| **Highlight** | 저장 위치 · 읽는 동안 자동 가져오기 · Bookdrop 책 노트에 모으기 · **Highlight 링크** (서재 창 / Calibre 앱 / 없음) · 가져올 곳 (보통 *자동*이면 됩니다) |
| **노트 모양** | 챕터 제목 · Calibre에서 고친 메모·색 반영 · Highlight 모양 · 노트 머리말 · 미리보기 |
| **책 읽기** | 서재 창 위치: 분할 화면 / 새 탭 / 오른쪽 사이드바 · **서재 화면**: ExCalibre 목록(간단) 또는 메뉴가 다 있는 **Calibre 전체 화면** |
| **내 컴퓨터의 Calibre 서재** *(데스크톱)* | **Calibre 데스크톱 뷰어**에서 칠한 Highlight도 가져오려면: **자동 찾기** (Calibre 설정에서 위치를 읽어 옴) 또는 **찾아보기**로 서재 폴더 안의 `metadata.db`를 고르세요. 읽기만 합니다. |
| **개발자** | 개발자 도구 — 문제를 알릴 때만 필요 |

### 문제 해결

<details>
<summary><b>노란 "읽기 전용" 안내가 떠요 / 리더에서 칠한 Highlight가 안 들어와요</b></summary>

위 *3분 만에 시작하기*의 2번을 하고 Calibre 서버를 다시 시작한 뒤, 설정의 **연결 테스트**로 확인하세요. 전에 칠한 Highlight는 그 책을 다시 열면 보통 Calibre로 올라갑니다.
</details>

<details>
<summary><b>"Calibre 서버에 연결할 수 없습니다"</b></summary>

- 서버가 켜져 있나요? (Calibre → Connect/share)
- 주소에 `http://`와 포트까지 들어갔나요? 그 주소를 브라우저로 열면 Calibre 웹 서재가 보여야 합니다.
- 휴대폰이라면 같은 Wi-Fi인지, `localhost` 대신 컴퓨터 IP를 넣었는지 확인하세요.
</details>

<details>
<summary><b>책 화면이 비어 있거나 로그인을 요구해요</b></summary>

- 로그인을 켠 서버는 Obsidian 안에서 로그인 창이 안 뜰 수 있어요. 2번의 "local connections" 설정이 더 쉽습니다.
- Obsidian **모바일 앱**은 `http://` 페이지를 창 안에 못 띄울 수 있어요. `https://` 주소(예: NAS 터널)를 쓰거나 **브라우저에서 열기**를 써 주세요.
</details>

<details>
<summary><b>Calibre 데스크톱 뷰어에서 칠한 Highlight가 안 보여요</b></summary>

그 Highlight는 서버를 거치지 않아요. 설정에서 **내 컴퓨터의 Calibre 서재** 폴더를 지정하세요 (데스크톱 전용).
</details>

### 개인정보

ExCalibre는 설정한 Calibre 서버와 서재 폴더에만 접근하고, 다른 곳으로는 아무것도 보내지 않습니다. 비밀번호(넣었다면)는 vault 안의 이 플러그인 `data.json`에 저장됩니다.

### 의견 · 후원

버그나 아이디어가 있으면 [이슈를 남겨 주세요](https://github.com/b2winus/excalibre/issues). 특히 읽는 동안 Highlight가 노트에 들어왔는지, 어떤 환경(같은 컴퓨터 / 휴대폰 / NAS)에서 썼는지 알려 주시면 큰 도움이 됩니다.

ExCalibre가 독서에 도움이 됐다면 [커피 한 잔](https://buymeacoffee.com/4h9fg59wsgd) 사 주세요 ☕

---

### Roadmap · 앞으로의 계획

- ~~0.1 — Reading notes filled in while you read · 읽으면서 채워지는 독서 노트~~ ✓
- ~~0.2 — Save location, preview and import · 저장 위치, 미리 보고 가져오기~~ ✓
- ~~0.3 — Simpler interface, library list, read-only notice · 간결한 화면, 서재 목록, 읽기 전용 안내~~ ✓
- ~~0.4 — English/Korean interface, folder pickers, new icon · 한/영 인터페이스, 폴더 선택, 새 아이콘~~ ✓
- ~~0.5 — Jump from a highlight to that spot in the book · Highlight에서 책의 그 위치로 이동~~ ✓
- ~~0.6 — Note templates; sync edited Calibre notes · 노트 템플릿, Calibre에서 고친 메모 반영~~ ✓
- ~~0.7 — Link with [Bookdrop](https://github.com/b2winus/bookdrop) · Bookdrop 책 노트와 연결~~ ✓
- Next · 다음 — Supernote highlights in the same note (with [SuperLink](https://github.com/b2winus/superlink)) · 같은 노트에 Supernote Highlight도 (SuperLink 연동)

### Development

```bash
npm install
npm run dev     # watch build
npm run build   # type-check + production build
npm run lint    # same rules as the community plugin review
npm test        # mock Calibre server + real-schema metadata.db
```

#### API for other plugins

```ts
const api = app.plugins.plugins.excalibre?.api;
if (api?.version === 1) {
  // The note holding this Calibre book's highlights (ExCalibre's own note, or a book note it writes into)
  const file = api.findNote({ calibre_uuid, isbn }); // TFile | null
}
```

See [`docs/phase0-findings.md`](docs/phase0-findings.md) for how Calibre stores highlights.

MIT © Paul Hong
