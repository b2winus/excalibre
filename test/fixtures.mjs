// Calibre 소스(9.19)의 실제 스키마와 Highlight JSON 구조를 그대로 따라 만든 테스트 데이터
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import http from "node:http";

const here = path.dirname(new URL(import.meta.url).pathname);

export const hl = (uuid, text, extra = {}) => ({
  type: "highlight",
  timestamp: extra.timestamp ?? "2026-11-20T12:00:00.000Z",
  uuid,
  highlighted_text: text,
  start_cfi: extra.start_cfi ?? "/2/4/6:10",
  end_cfi: extra.end_cfi ?? "/2/4/6:40",
  style: extra.style ?? { type: "builtin", kind: "color", which: "yellow" },
  spine_name: extra.spine_name ?? "text/ch01.xhtml",
  spine_index: extra.spine_index ?? 2,
  ...(extra.notes ? { notes: extra.notes } : {}),
  ...(extra.toc ? { toc_family_titles: extra.toc } : {}),
  ...(extra.removed ? { removed: true } : {}),
});

export const ANNOTS = {
  // 데스크톱 뷰어 (user_type=local, user=viewer)
  local: [
    hl("u-local-1", "하나님은 사랑이시라", { notes: "요일 4:8 연결", toc: ["1부", "1장 사랑"], spine_index: 3, style: { type: "builtin", kind: "color", which: "green" } }),
    hl("u-shared", "같은 하이라이트 (구버전)", { timestamp: "2026-11-01T00:00:00.000Z", spine_index: 2 }),
    hl("u-removed", "지운 하이라이트", { removed: true }),
  ],
  // 웹 뷰어 (user_type=web, user=paul)
  web: [
    hl("u-web-1", "In the beginning was the Word", { toc: ["Prologue"], spine_index: 1, style: { type: "builtin", kind: "decoration", which: "wavy" } }),
    hl("u-shared", "같은 하이라이트 (최신)", { timestamp: "2026-11-25T00:00:00.000Z", spine_index: 2 }),
  ],
  bookmark: { type: "bookmark", title: "책갈피 1", timestamp: "2026-11-20T12:00:00.000Z", pos_type: "epubcfi", pos: "epubcfi(/2/4)" },
};

/** 데스크톱 뷰어에서 Highlight를 만든 것처럼 metadata.db에 한 줄 추가 */
export async function addLocalHighlight(dbFile, bookId, annot, userType = "local", user = "viewer") {
  const { DatabaseSync } = await import("node:sqlite");
  const db = new DatabaseSync(dbFile);
  db.prepare("INSERT INTO annotations (book, format, user_type, user, timestamp, annot_id, annot_type, annot_data, searchable_text) VALUES (?,?,?,?,?,?,?,?,?)")
    .run(bookId, "EPUB", userType, user, Date.parse(annot.timestamp) / 1000, annot.uuid, "highlight", JSON.stringify(annot), annot.highlighted_text);
  db.close();
}

export async function buildMetadataDb(outFile) {
  // 실제 Calibre처럼 FTS5가 있는 SQLite(Node 내장)로 만든다.
  // sql.js 기본 빌드에는 FTS5가 없어서, 플러그인이 이런 파일을 읽을 수 있는지가 핵심 검증 포인트다.
  const { DatabaseSync } = await import("node:sqlite");
  if (fs.existsSync(outFile)) fs.rmSync(outFile);
  const db = new DatabaseSync(outFile);
  db.function("title_sort", (t) => t);
  db.function("uuid4", () => crypto.randomUUID());
  db.function("author_to_author_sort", (a) => a);
  db.function("books_list_filter", () => 1);
  db.exec(fs.readFileSync(path.join(here, "fixtures/calibre_metadata_sqlite.sql"), "utf8"));
  db.exec(`
    INSERT INTO books (id, title, uuid, path, last_modified) VALUES
      (1, '사랑에 관하여', 'book-uuid-1', 'Kim/love (1)', '2026-11-20 00:00:00+00:00'),
      (2, 'The Gospel of John', 'book-uuid-2', 'John/gospel (2)', '2026-11-25 00:00:00+00:00');
    INSERT INTO authors (id, name, sort) VALUES (1, '김철수', '김철수'), (2, 'John|Apostle', 'John');
    INSERT INTO books_authors_link (book, author) VALUES (1, 1), (2, 2);
    INSERT INTO identifiers (book, type, val) VALUES (1, 'isbn', '9788900000001');
    INSERT INTO data (book, format, uncompressed_size, name) VALUES (1, 'EPUB', 1000, 'love'), (2, 'EPUB', 1000, 'gospel'), (2, 'PDF', 1000, 'gospel');
  `);
  const ins = db.prepare(
    "INSERT INTO annotations (book, format, user_type, user, timestamp, annot_id, annot_type, annot_data, searchable_text) VALUES (?,?,?,?,?,?,?,?,?)",
  );
  const add = (book, ut, user, a) => ins.run(book, "EPUB", ut, user, 0, a.uuid ?? a.title, a.type, JSON.stringify(a), a.highlighted_text ?? "");
  for (const a of ANNOTS.local) add(1, "local", "viewer", a);
  add(1, "local", "viewer", ANNOTS.bookmark);
  for (const a of ANNOTS.web) add(1, "web", "paul", a);
  const fts = db.prepare("SELECT count(*) AS n FROM sqlite_master WHERE sql LIKE '%fts5%'").get();
  db.close();
  return { fts5Tables: fts.n };
}

/**
 * calibre/srv 의 동작을 흉내내는 가짜 Content Server.
 *  - auth: Digest(MD5, qop=auth), uri 일치 검사 (auth.py validate_request 와 같은 규칙)
 *  - /book-get-annotations 는 user_type='web' + 로그인 사용자 것만 (books.py get_annotations)
 */
export function startMockServer({ users = { paul: "pw" }, auth = true, localWrite = false } = {}) {
  const realm = "calibre";
  const nonce = crypto.randomBytes(8).toString("hex");
  const H = (s) => crypto.createHash("md5").update(s).digest("hex");
  const log = [];

  const books = {
    1: { uuid: "book-uuid-1", title: "사랑에 관하여", authors: ["김철수"], identifiers: { isbn: "9788900000001" }, formats: ["epub"] },
    2: { uuid: "book-uuid-2", title: "The Gospel of John", authors: ["John,Apostle"], identifiers: {}, formats: ["epub", "pdf"] },
  };
  const webAnnots = { paul: { 1: [...ANNOTS.web] } };
  // 로그인 사용자별 최근 읽은 책 (Calibre처럼 epoch는 나노초)
  const recentlyRead = { paul: [] };

  const server = http.createServer((req, res) => {
    log.push(req.url);
    const url = new URL(req.url, "http://x");
    let user = null;
    if (auth) {
      const h = req.headers.authorization ?? "";
      if (!h.startsWith("Digest ")) {
        res.writeHead(401, { "WWW-Authenticate": `Digest realm="${realm}", qop="auth", algorithm="MD5", nonce="${nonce}", opaque="op1"` });
        return res.end();
      }
      const p = {};
      for (const m of h.slice(7).matchAll(/(\w+)=("([^"]*)"|[^,\s]+)/g)) p[m[1]] = m[3] ?? m[2];
      if (p.uri !== req.url) {
        res.writeHead(400);
        return res.end("The uri in the Request Line and the Authorization header do not match");
      }
      const pw = users[p.username];
      const expected = pw && H(`${H(`${p.username}:${realm}:${pw}`)}:${p.nonce}:${p.nc}:${p.cnonce}:${p.qop}:${H(`${req.method}:${p.uri}`)}`);
      if (!pw || expected !== p.response || p.opaque !== "op1") {
        res.writeHead(401, { "WWW-Authenticate": `Digest realm="${realm}", qop="auth", nonce="${nonce}", opaque="op1"` });
        return res.end();
      }
      user = p.username;
    }
    const json = (o) => { res.writeHead(200, { "Content-Type": "application/json" }); res.end(JSON.stringify(o)); };
    const parts = url.pathname.split("/").filter(Boolean);

    if (parts[0] === "interface-data" && parts[1] === "update") {
      // Calibre 규칙: 로그인했거나 '로컬 연결 쓰기 허용'이면 쓰기 가능, 아니면 읽기 전용
      const writable = user || localWrite ? ["Calibre_Library"] : [];
      const out = { username: user, library_map: { Calibre_Library: "Calibre Library" }, metadata_writable_library_ids: writable, translations: { hash: "t1", entries: {} } };
      if (parts[2] === "t1") delete out.translations;
      if (user) out.recently_read_by_user = recentlyRead[user] ?? [];
      return json(out);
    }
    if (url.pathname === "/ajax/library-info") return json({ library_map: { Calibre_Library: "Calibre Library" }, default_library: "Calibre_Library" });
    const libId = parts[0] === "ajax" ? parts[2] : parts[0] === "get" ? parts[3] : parts[0] === "interface-data" ? undefined : parts[1];
    if (libId && libId !== "Calibre_Library") {
      res.writeHead(404); return res.end("Library not found");
    }
    if (parts[0] === "ajax" && parts[1] === "search") {
      const q = (url.searchParams.get("query") ?? "").toLowerCase();
      const ids = Object.entries(books).filter(([, b]) => !q || b.title.toLowerCase().includes(q) || b.authors.join().toLowerCase().includes(q)).map(([id]) => +id);
      const num = +(url.searchParams.get("num") ?? 100);
      const offset = +(url.searchParams.get("offset") ?? 0);
      return json({ total_num: ids.length, book_ids: ids.slice(offset, offset + num), library_id: "Calibre_Library" });
    }
    if (parts[0] === "ajax" && parts[1] === "books") {
      const ids = (url.searchParams.get("ids") ?? "").split(",");
      return json(Object.fromEntries(ids.map((id) => [id, books[id] ?? null])));
    }
    if (parts[0] === "get" && parts[1] === "thumb") {
      const id = parts[2].split("_")[0];
      if (!books[id]) { res.writeHead(404); return res.end(); }
      res.writeHead(200, { "Content-Type": "image/jpeg" });
      return res.end(Buffer.from([0xff, 0xd8, 0xff, 0xe0, Number(id)]));
    }
    if (parts[0] === "book-get-annotations") {
      const u = user ?? "*";
      const out = {};
      for (const item of decodeURIComponent(parts[2]).split("_")) {
        const [id, fmt] = item.split("-");
        if (!books[id]) continue;
        out[`${id}:${fmt}`] = {
          last_read_positions: [],
          annotations_map: fmt.toUpperCase() === "EPUB" && webAnnots[u]?.[id] ? { highlight: webAnnots[u][id] } : {},
        };
      }
      return json(out);
    }
    res.writeHead(404); res.end();
  });
  // 테스트에서 '리더에서 Highlight를 만들었다' / '책장을 넘겼다'를 흉내낸다
  const reader = {
    highlight(user, bookId, annot) { ((webAnnots[user] ??= {})[bookId] ??= []).push(annot); },
    edit(user, bookId, uuid, changes) { Object.assign(webAnnots[user][bookId].find((a) => a.uuid === uuid), changes); },
    turnPage(user, bookId, atMs = Date.now()) {
      const list = (recentlyRead[user] ??= []).filter((x) => x.book_id !== bookId);
      list.unshift({ library_id: "Calibre_Library", book_id: bookId, format: "EPUB", cfi: "/2", epoch: atMs * 1e6, pos_frac: 0.1, tooltip: "" });
      recentlyRead[user] = list;
    },
  };
  return new Promise((resolve) => server.listen(0, "127.0.0.1", () => resolve({ server, port: server.address().port, log, reader })));
}
