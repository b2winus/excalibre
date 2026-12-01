# ExCalibre 0단계 — 검증 결과

기준: Calibre 소스 9.19.0 (2026-11-26 master), Node 22 / sql.js 1.17

## 1. Content Server API (방식 A)

공개 문서가 없는 내부 API라서 소스(`src/calibre/srv/`)에서 직접 확인했습니다. Calibre 버전이 올라가면 바뀔 수 있습니다.

| 용도 | 엔드포인트 | 위치 |
|---|---|---|
| 서재 목록 | `GET /ajax/library-info` → `{library_map, default_library}` | ajax.py |
| 책 검색 | `GET /ajax/search/{lib}?query=&num=&sort=&sort_order=` → `{total_num, book_ids}` | ajax.py |
| 책 메타데이터 | `GET /ajax/books/{lib}?ids=1,2&category_urls=false` | ajax.py |
| **Highlight** | `GET /book-get-annotations/{lib}/{id-FMT_id-FMT}` | books.py |
| (나중에) Highlight 쓰기 | `POST /book-update-annotations/{lib}/{id}/{fmt}` | books.py |

`book-get-annotations` 응답 형태:

```json
{ "1:EPUB": { "last_read_positions": [...],
              "annotations_map": { "highlight": [...], "bookmark": [...] } } }
```

### ⚠️ 가장 중요한 제약
`book-get-annotations`는 **`user_type='web'` + 현재 로그인한 사용자** 것만 돌려줍니다 (로그인 안 하면 사용자 `*`).
- 브라우저(콘텐츠 서버 뷰어)에서 만든 Highlight → ✅ 받을 수 있음
- **데스크톱 Calibre 뷰어에서 만든 Highlight(`local/viewer`) → ❌ 서버로는 안 옴**
  - 해결 1: 데스크톱 뷰어 설정 → 기타에서 "콘텐츠 서버 사용자와 동기화"에 서버 사용자 이름 입력 → 이후 Highlight가 web 사용자로도 복사됨
  - 해결 2: 방식 B(로컬 DB)는 둘 다 읽음 → **"둘 다 합치기" 모드가 필요한 이유**

### 인증
Calibre 기본값 `auth_mode=auto`: SSL 없으면 **Digest(MD5)**, SSL 있으면 Basic.
→ 첫 401 응답을 보고 방식을 정하도록 구현 (Digest는 MD5 직접 구현, 모바일 대응).
→ Digest의 `uri`는 요청 경로+쿼리와 정확히 같아야 함 (auth.py에서 검사).

## 2. Highlight JSON 구조 (`annot_data`)

`pyj/read_book/annotations.pyj`에서 만드는 형태:

```json
{
  "type": "highlight",
  "uuid": "…",                     // 고유 ID → 중복 제거 키
  "timestamp": "2026-11-20T12:00:00.000Z",
  "highlighted_text": "…",
  "notes": "…",                    // 선택
  "start_cfi": "/4/2:10", "end_cfi": "/4/2:40",
  "style": {"type": "builtin", "kind": "color", "which": "yellow"},
  "spine_name": "text/ch01.xhtml", "spine_index": 2,
  "toc_family_titles": ["1부", "1장"],   // 선택 — 챕터 묶기에 사용
  "removed": true                  // 삭제된 것은 뼈대로 남음 → 걸러야 함
}
```

- 기본 색: yellow, green, blue, red, purple / 밑줄: wavy, strikeout 등 (`style.kind = decoration`)
- 책 위치 링크: `epubcfi(/{(spine_index+1)*2}{start_cfi})` — Calibre의 Markdown 내보내기와 같은 방식 (3단계에서 사용)

## 3. metadata.db (방식 B)

```sql
CREATE TABLE annotations (
  id INTEGER PRIMARY KEY, book INTEGER, format TEXT,
  user_type TEXT,   -- 'local'(데스크톱 뷰어) | 'web'(서버 사용자)
  user TEXT,        -- 'viewer' | 서버 사용자 이름
  timestamp REAL, annot_id TEXT, annot_type TEXT,
  annot_data TEXT,  -- 위 JSON
  searchable_text TEXT,
  UNIQUE(book, user_type, user, format, annot_type, annot_id));
```

- 저자 이름의 `,`는 DB 안에서 `|`로 저장됨 → 읽을 때 되돌림
- 저널 모드는 기본(WAL 아님) → 파일 하나만 복사하면 됨

### ⚠️ FTS5 문제 — 확인 완료, 문제없음
실제 metadata.db에는 FTS5 전문 검색 테이블이 있는데, sql.js 기본 빌드에는 FTS5가 없습니다.
→ **FTS5 테이블을 직접 건드리지 않는 일반 SELECT는 정상 동작**함을 확인 (FTS5가 들어간 실제 스키마로 만든 DB로 테스트).
→ 주의: 앞으로 searchable_text 전문 검색(annotations_fts)은 쓰면 안 됨. 검색은 `LIKE`로.

### 번들 크기
sql.js WASM을 main.js에 넣어서 **main.js ≈ 1.0 MB**. 커뮤니티 배포는 main.js만 받기 때문에 따로 둘 수 없음.
WASM 초기화는 로컬 모드를 처음 쓸 때만 하므로 모바일·서버 사용자의 실행 비용은 거의 없음. (0.3에서 다시 판단)

## 4. 테스트 (14개 통과)

`npm test` — 가짜 Content Server(Calibre의 Digest 검사·사용자별 Highlight 규칙을 그대로 구현) + 실제 Calibre 스키마로 만든 metadata.db.

- MD5 = Node crypto (한글·경계 길이 포함)
- Digest 인증 / 잘못된 비번 / 없는 서재 / 서버 꺼짐 오류 메시지
- 서버: web 사용자 Highlight만, 익명 서버는 `*`
- 로컬 DB: FTS5 포함 파일 열기, 제목·저자 검색, 삭제·책갈피 제외, local/web 필터
- 자동 모드 전환(서버 꺼짐 → 로컬), 모바일에서 로컬 차단
- 둘 다 모드: uuid로 합치고 최신 유지, 책 순서 정렬

**아직 못 한 것: 실제 Calibre 서버로 확인.** → 아래 체크리스트로 직접 확인 필요.

## 5. 실제 Calibre로 확인할 것 (Paul)

1. 플러그인 설치 → 설정에서 서버 주소 입력 → `ExCalibre: 연결 테스트`
2. 브라우저(콘텐츠 서버)에서 책 열고 Highlight 2~3개 + 메모 1개 → `ExCalibre: Highlight 원본 덤프` → `ExCalibre/_debug/*.json` 확인
3. 데스크톱 뷰어에서도 Highlight → 가져오기 방식 "로컬 DB만" → 덤프
4. "둘 다 합치기"로 덤프 → 개수가 맞는지
5. (선택) 모바일에서 서버 모드로 연결 테스트 — NAS 서버 주소로
6. 덤프 JSON 한두 개를 보내 주면 1단계 노트 템플릿을 실제 데이터에 맞춰 짭니다

## 6. 다음 단계(0.1)로 넘길 결정

- 노트 위치·파일 이름 규칙 (`ExCalibre/{저자} - {제목}.md`?)
- 색깔 → callout 매핑
- frontmatter를 Bookdrop과 어떻게 맞출지 (isbn, title, author 키)

## 7. 추가 발견 (0.3)

- **로그인 없는 서버는 기본이 읽기 전용** (`calibre/srv/handler.py` `check_for_write_access`):
  웹 리더는 Highlight를 만들 때마다 `POST /book-update-annotations`를 보내지만 (`pyj/read_book/ui.pyj` `annots_changed`),
  익명 사용자는 `local_write`(같은 컴퓨터) 또는 `trusted_ips`가 켜져 있지 않으면 403으로 거부된다.
  → Highlight가 브라우저 IndexedDB에만 남고 Calibre(metadata.db)에는 없다.
- 서버는 같은 규칙의 결과를 `/interface-data/update`의 `metadata_writable_library_ids`로 알려 준다 → ExCalibre가 감지해서 안내.
- 익명 사용자는 "최근 읽은 책" 기록도 없다 → ExCalibre가 서재 목록을 직접 그려서 연 책을 추적.
- `/get/thumb/{id}_{w}_{h}/{library}` 로 표지 썸네일.
