# ExCalibre

Calibre 서재의 책을 읽고, 하이라이트와 메모를 vault로 가져오는 Obsidian 플러그인입니다.

[English](README.md) · **한국어**

> **미리보기 버전 (0.0.x).** 지금은 Calibre에 연결해서 하이라이트를 받아오는 것까지 됩니다. 여러분의 환경에서 잘 되는지 확인하기 위한 단계예요. 하이라이트로 독서 노트를 만드는 기능은 0.1에서 나옵니다. 이 단계의 피드백이 큰 도움이 됩니다 — [테스트에 참여하기](#테스트에-참여하기)를 봐 주세요.

---

## 준비물

- [Calibre](https://calibre-ebook.com/) 5.0 이상, 그리고 책 몇 권
- Obsidian 1.5.0 이상 (데스크톱, 모바일 모두 가능)
- Calibre 뷰어나 브라우저 리더에서 하이라이트한 책

## 설치하기

아직 커뮤니티 플러그인 목록에는 없어서, 아래 두 방법 중 하나로 설치합니다.

**BRAT으로 설치 (가장 쉬움, 자동 업데이트)**
1. 커뮤니티 플러그인 **BRAT**을 설치하고 켭니다.
2. 명령 팔레트(`Cmd/Ctrl + P`) → **BRAT: Add a beta plugin for testing**
3. `b2winus/excalibre` 입력 → 확인
4. **설정 → 커뮤니티 플러그인**에서 **ExCalibre** 켜기

**직접 설치**
1. [최신 릴리스](https://github.com/b2winus/excalibre/releases)에서 `main.js`, `manifest.json`, `styles.css`를 받습니다.
2. vault 안에 `.obsidian/plugins/excalibre/` 폴더를 만들고 세 파일을 넣습니다.
   (`.obsidian`은 숨김 폴더입니다. Mac Finder에서 `Cmd + Shift + .`을 누르면 보여요.)
3. Obsidian을 다시 시작하거나, **설정 → 커뮤니티 플러그인**에서 새로고침 버튼을 누릅니다.
4. **ExCalibre**를 켭니다.

## 3단계로 설정하기

### 1. 가져오기 방식 고르기

**설정 → ExCalibre → 가져오기 방식**

| 선택 | 이럴 때 쓰세요 | 지원 |
|---|---|---|
| **자동** (기본값) | 잘 모르겠을 때. 서버에 먼저 연결해 보고, 안 되면 데스크톱에서 로컬 DB를 읽습니다. | 데스크톱 + 모바일 |
| **Content Server만** | 브라우저로 책을 읽거나, 휴대폰에서 Obsidian을 쓰거나, Calibre가 다른 컴퓨터나 NAS에 있을 때 | 데스크톱 + 모바일 |
| **로컬 DB만** | Calibre가 같은 컴퓨터에 있고, Calibre 데스크톱 뷰어로 읽을 때. 서버를 켤 필요가 없습니다. | 데스크톱 |
| **둘 다 합치기** | 데스크톱 뷰어와 브라우저 리더를 둘 다 쓰고, 하이라이트를 전부 모으고 싶을 때 | 데스크톱 |

> **왜 나눠져 있나요?** Calibre는 데스크톱 뷰어에서 한 하이라이트와 브라우저 리더에서 한 하이라이트를 따로 저장합니다. Content Server는 브라우저 리더 하이라이트만 내주고, 로컬 DB에는 둘 다 들어 있습니다.

### 2-1. Content Server를 쓴다면

1. Calibre 툴바에서 **Connect/share → Start Content server**를 누릅니다.
   (Calibre를 한국어로 쓰면 메뉴 이름이 번역되어 있어요. 툴바의 *연결/공유* 버튼 안에 있습니다.)
2. ExCalibre 설정의 **서버 주소**:
   - 같은 컴퓨터: `http://localhost:8080`
   - 휴대폰이나 다른 기기: Calibre가 켜진 컴퓨터의 내부 IP를 씁니다(예: `http://192.168.0.10:8080`). 같은 Wi-Fi에 있어야 하고, 방화벽에서 Calibre를 허용해야 합니다.
   - NAS에서 Calibre 서버를 돌린다면: NAS 주소와 포트
3. Calibre의 **Preferences → Sharing over the net**에서 *Require username and password*를 켰다면 그 계정을 입력합니다.
   하이라이트는 이 사용자 기준으로 가져옵니다. 로그인하지 않으면 익명 사용자의 하이라이트를 가져옵니다.
4. **서재 ID**는 비워 두면 Calibre의 기본 서재를 씁니다.

### 2-2. 로컬 DB를 쓴다면 (데스크톱)

1. Calibre 서재 폴더를 찾습니다. `metadata.db` 파일이 들어 있는 폴더예요. 기본값은 `~/Calibre Library`입니다.
   찾기 어려우면 Calibre에서 아무 책이나 오른쪽 클릭 → **Open containing folder** → 열린 폴더에서 **두 단계 위**로 올라가면 서재 폴더입니다(서재 / 저자 / 책).
2. ExCalibre 설정의 **Calibre 서재 폴더**에 그 경로를 넣습니다(예: `/Users/나/Calibre Library`).
3. **포함할 하이라이트**를 고릅니다: 데스크톱 뷰어 / 웹 뷰어 / 둘 다

ExCalibre는 `metadata.db`의 사본을 **읽기만** 하고 절대 고치지 않습니다. Calibre를 켜 둔 채로 써도 안전합니다.

### 3. 연결 확인

**왼쪽 리본의 책 모양 ExCalibre 아이콘 → 연결 테스트**를 누르거나, 명령 팔레트에서 **ExCalibre: 연결 테스트**를 실행합니다.

방식마다 ✓(성공) 또는 ✗(실패), 책 수, 서재 목록이 나옵니다. ✗가 나오면 [문제 해결](#문제-해결)을 봐 주세요.

## 사용하기

| 어디서 | 메뉴 | 하는 일 |
|---|---|---|
| 리본 책 아이콘 또는 명령 팔레트 | **연결 테스트** | Calibre 연결 상태와 찾은 내용을 보여 줍니다 |
| 리본 책 아이콘 또는 명령 팔레트 | **하이라이트 원본 덤프** | 책을 고르면 하이라이트가 `ExCalibre/_debug/` 폴더에 JSON 파일로 저장됩니다 |

덤프는 이번 미리보기용 확인 도구입니다. 하이라이트마다 본문, 메모, 색, 챕터를 Calibre에서 받은 그대로 보여 줍니다.

## 문제 해결

**"서버에 연결할 수 없습니다"**
- 콘텐츠 서버가 켜져 있나요? Calibre 툴바의 **Connect/share** 메뉴에서 확인하세요.
- 주소에 `http://`와 포트까지 들어가 있나요? 그 주소를 브라우저로 열었을 때 Calibre 웹 서재가 보여야 합니다.
- 휴대폰이라면 같은 Wi-Fi인지, `localhost` 대신 컴퓨터 IP를 넣었는지 확인하세요.

**"인증 실패 (401)"**
- 사용자 이름과 비밀번호를 확인하세요. Calibre → **Preferences → Sharing over the net → User accounts** 탭에 있는 계정입니다.

**연결은 되는데 하이라이트가 0개예요**
거의 항상, **데스크톱 뷰어**에서 한 하이라이트를 **Content Server만** 방식으로 가져오려 한 경우입니다. 해결 방법은 두 가지예요.
- **가장 쉬운 방법:** 가져오기 방식을 **로컬 DB만**이나 **둘 다 합치기**로 바꿉니다(데스크톱).
- **또는** 데스크톱 뷰어가 하이라이트를 서버에도 복사하게 합니다. Calibre 뷰어에서 **Preferences → Miscellaneous → Sync bookmarks/highlights with Content server user**에 서버 사용자 이름을 넣으세요. 서버에 로그인이 없으면 `*`를 넣습니다. 이 설정 이후에 한 하이라이트부터 복사됩니다.

**"metadata.db를 읽을 수 없습니다"**
- 책 폴더가 아니라 서재 폴더(`metadata.db`가 있는 폴더)를 지정했는지 확인하세요.
- 홈 폴더는 `~`로 써도 됩니다(예: `~/Calibre Library`).

## 개인정보

ExCalibre는 설정에 넣은 Calibre 서버 주소나 서재 폴더에만 접근하고, 다른 외부 서비스에는 연결하지 않습니다. 비밀번호는 vault 안의 이 플러그인 설정 파일(`data.json`)에 저장됩니다.

## 테스트에 참여하기

미리보기를 써 보셨다면 이 두 가지를 알려 주세요.
1. **연결 테스트**가 됐는지, 어떤 방식으로 했는지
2. 덤프한 하이라이트 개수가 Calibre에서 보이는 개수와 맞는지

[이슈 남기기](https://github.com/b2winus/excalibre/issues)로 보내 주시면 됩니다. 덤프 파일을 첨부하셔도 좋은데, 공개하기 싫은 문장은 지우고 올려 주세요.

## 앞으로의 계획

- **0.1** — 하이라이트로 책마다 독서 노트 만들기 (챕터별로 묶기)
- **0.2** — 새 하이라이트만 추가하고, 내가 쓴 메모는 지키기
- **0.3** — 로컬 DB와 Content Server를 함께 쓰는 기능 다듬기
- **0.4** — 노트 옆 패널에서 Calibre 책 읽기
- **0.5** — [Bookdrop](https://github.com/b2winus/bookdrop) 책 노트와 연결

## 후원

ExCalibre가 독서에 도움이 됐다면 [커피 한 잔](https://buymeacoffee.com/4h9fg59wsgd) 사 주세요 ☕

## 라이선스

MIT © Paul Hong
