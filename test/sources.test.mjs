import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
import { buildMetadataDb, startMockServer } from "./fixtures.mjs";

const require = createRequire(import.meta.url);
const core = require("./.build/core.js");

// Node fetch를 플러그인의 Fetcher 형태로
const nodeFetcher = async (req) => {
  const r = await fetch(req.url, { method: req.method ?? "GET", headers: req.headers });
  const headers = {};
  r.headers.forEach((v, k) => (headers[k.toLowerCase()] = v));
  const bytes = await r.arrayBuffer();
  return { status: r.status, headers, text: new TextDecoder().decode(bytes), bytes };
};

let mock, base, dbDir, fixtureInfo;
before(async () => {
  mock = await startMockServer();
  base = `http://127.0.0.1:${mock.port}`;
  dbDir = fs.mkdtempSync(path.join(os.tmpdir(), "excalibre-lib-"));
  fixtureInfo = await buildMetadataDb(path.join(dbDir, "metadata.db"));
});
after(() => mock.server.close());

const server = (creds = { username: "paul", password: "pw" }, extra = {}) =>
  new core.ServerSource(nodeFetcher, { baseUrl: base + "/", credentials: creds, ...extra });
const local = (opts = {}) =>
  new core.LocalDbSource(
    { readDb: async (p) => new Uint8Array(fs.readFileSync(path.join(p, "metadata.db"))), loadSql: core.loadSql },
    { libraryPath: dbDir, ...opts },
  );

test("md5는 Node crypto와 같다 (한글 포함)", () => {
  for (const s of ["", "a", "abc", "paul:calibre:pw", "가복청년 묵상", "x".repeat(55), "y".repeat(56), "z".repeat(1000)]) {
    assert.equal(core.md5(s), crypto.createHash("md5").update(s).digest("hex"), s.slice(0, 10));
  }
});

test("서버: Digest 인증 + 연결 테스트", async () => {
  const r = await server().testConnection();
  assert.equal(r.ok, true, r.message);
  assert.equal(r.bookCount, 2);
  assert.match(r.message, /사용자 paul/);
});

test("서버: 잘못된 비밀번호는 실패로 보고", async () => {
  const r = await server({ username: "paul", password: "nope" }).testConnection();
  assert.equal(r.ok, false);
  assert.match(r.message, /인증 실패/);
});

test("서버: 없는 서재 ID", async () => {
  const r = await server(undefined, { libraryId: "Nope" }).testConnection();
  assert.equal(r.ok, false);
  assert.match(r.message, /서재 'Nope'/);
});

test("서버: 꺼져 있으면 친절한 오류", async () => {
  const s = new core.ServerSource(nodeFetcher, { baseUrl: "http://127.0.0.1:1" });
  const r = await s.testConnection();
  assert.equal(r.ok, false);
  assert.match(r.message, /연결할 수 없습니다/);
});

test("서버: 책 검색과 메타데이터", async () => {
  const books = await server().searchBooks("사랑");
  assert.equal(books.length, 1);
  assert.deepEqual(books[0], { id: 1, uuid: "book-uuid-1", title: "사랑에 관하여", authors: ["김철수"], isbn: "9788900000001", formats: ["EPUB"] });
});

test("서버: 하이라이트는 web 사용자 것만, 정규화됨", async () => {
  const s = server();
  const [book] = await s.searchBooks("사랑");
  const hs = await s.getHighlights(book);
  assert.deepEqual(hs.map((h) => h.uuid).sort(), ["u-shared", "u-web-1"]);
  const w = hs.find((h) => h.uuid === "u-web-1");
  assert.equal(w.color, "wavy");
  assert.deepEqual(w.chapterPath, ["Prologue"]);
  assert.equal(w.source, "server");
  assert.equal(w.userType, "web");
  assert.equal(w.format, "EPUB");
  // 같은 Digest 세션으로 여러 요청 (nc 증가) 이 문제없이 통과했는지
  assert.ok(mock.log.some((u) => u.startsWith("/book-get-annotations/Calibre_Library/1-EPUB")));
});

test("로컬 DB: 실제 Calibre 스키마로 열기 + 연결 테스트", async () => {
  assert.ok(fixtureInfo.fts5Tables > 0, "fixture에 실제 Calibre처럼 FTS5 테이블이 있어야 함");
  const r = await local().testConnection();
  assert.equal(r.ok, true, r.message);
  assert.match(r.message, /local\/viewer: 3/);
  assert.match(r.message, /web\/paul: 2/);
});

test("로컬 DB: 검색(제목·저자), 저자 | → , 변환", async () => {
  const s = local();
  assert.equal((await s.searchBooks("김철수"))[0].id, 1);
  const [john] = await s.searchBooks("gospel");
  assert.deepEqual(john.authors, ["John,Apostle"]);
  assert.deepEqual(john.formats.sort(), ["EPUB", "PDF"]);
  const recent = await s.searchBooks("");
  assert.equal(recent[0].id, 2, "빈 검색은 최근 수정 순");
});

test("로컬 DB: 삭제된 하이라이트·책갈피 제외, 사용자 구분 필터", async () => {
  const book = await local().getBook(1);
  const all = await local().getHighlights(book);
  // local 2 + web 2 인데 u-shared는 같은 Highlight라 하나로 합쳐짐 (removed·bookmark 제외)
  assert.deepEqual(all.map((h) => h.uuid), ["u-web-1", "u-shared", "u-local-1"]);
  assert.equal(all.find((h) => h.uuid === "u-shared").text, "같은 하이라이트 (최신)");
  const onlyDesktop = await local({ userTypes: ["local"] }).getHighlights(book);
  assert.deepEqual(onlyDesktop.map((h) => h.uuid).sort(), ["u-local-1", "u-shared"]);
  const note = onlyDesktop.find((h) => h.uuid === "u-local-1");
  assert.equal(note.notes, "요일 4:8 연결");
  assert.equal(note.color, "green");
});

test("자동 모드: 서버가 꺼져 있으면 로컬 DB로", async () => {
  const res = await core.resolveSource(
    "auto",
    () => new core.ServerSource(nodeFetcher, { baseUrl: "http://127.0.0.1:1" }),
    () => local(),
  );
  assert.equal(res.source.kind, "local");
  assert.equal(res.reports.length, 2);
});

test("자동 모드: 모바일(로컬 없음)에서는 서버만", async () => {
  const res = await core.resolveSource("auto", () => server(), null);
  assert.equal(res.source?.kind, "server", JSON.stringify(res.reports));
  const bad = await core.resolveSource("local", () => server(), null);
  assert.equal(bad.source, null);
  assert.match(bad.reports[0].message, /데스크톱에서만/);
});

test("둘 다 모드: uuid로 합치고 최신 것을 남기며 책 순서로 정렬", async () => {
  const res = await core.resolveSource("both", () => server(), () => local({ userTypes: ["local"] }));
  const book = await res.source.getBook(1);
  const hs = await res.source.getHighlights(book);
  assert.deepEqual(hs.map((h) => h.uuid), ["u-web-1", "u-shared", "u-local-1"]);
  assert.equal(hs.find((h) => h.uuid === "u-shared").text, "같은 하이라이트 (최신)");
  const raw = await res.source.getRawAnnotations(book);
  assert.ok(raw.server && raw.local);
});

test("서버: 인증 없는 서버는 익명 사용자(*) 하이라이트만 — 여기서는 0개", async () => {
  const anon = await startMockServer({ auth: false });
  try {
    const s = new core.ServerSource(nodeFetcher, { baseUrl: `http://127.0.0.1:${anon.port}` });
    const r = await s.testConnection();
    assert.equal(r.ok, true);
    assert.match(r.message, /사용자 \*/);
    const book = await s.getBook(1);
    assert.equal((await s.getHighlights(book)).length, 0);
  } finally {
    anon.server.close();
  }
});

test("리더 주소: Calibre 해시 형식", () => {
  const book = { id: 7, title: "t", authors: [], formats: ["PDF", "EPUB"] };
  assert.equal(core.libraryHomeUrl("http://h:8080/"), "http://h:8080/");
  assert.equal(core.libraryHomeUrl("http://h:8080", "Calibre_Library"), "http://h:8080/#library_id=Calibre_Library");
  assert.equal(core.bookReaderUrl("http://h:8080/", book, "My Lib"), "http://h:8080/#book_id=7&fmt=EPUB&library_id=My%20Lib&mode=read_book");
  assert.equal(core.bookReaderUrl("http://h:8080", { ...book, formats: ["PDF"] }), "http://h:8080/#book_id=7&fmt=PDF&mode=read_book");
  // Calibre의 parse_url_params 방식으로 다시 읽으면 원래 값이 나와야 함
  const q = core.bookReaderUrl("http://h", book, "My Lib").split("#")[1];
  const parsed = Object.fromEntries(q.replace(/\+/g, " ").split("&").map((p) => p.split("=").map(decodeURIComponent)));
  assert.deepEqual(parsed, { book_id: "7", fmt: "EPUB", library_id: "My Lib", mode: "read_book" });
});

test("웹 하이라이트 저장: 로그인하면 가능, 로그인 없는 서버는 기본 읽기 전용, 로컬 쓰기 허용하면 가능", async () => {
  const st = await server().webHighlightStatus();
  assert.deepEqual(st, { canSave: true, loggedIn: true });
  const ro = await startMockServer({ auth: false });
  const rw = await startMockServer({ auth: false, localWrite: true });
  try {
    const anon = (m) => new core.ServerSource(nodeFetcher, { baseUrl: `http://127.0.0.1:${m.port}` });
    assert.deepEqual(await anon(ro).webHighlightStatus(), { canSave: false, loggedIn: false });
    assert.deepEqual(await anon(rw).webHighlightStatus(), { canSave: true, loggedIn: false });
  } finally {
    ro.server.close();
    rw.server.close();
  }
});

test("서재 목록: 쪽 나누기(더 보기)와 표지", async () => {
  const s = server();
  const p1 = await s.browse("", 0, 1);
  const p2 = await s.browse("", 1, 1);
  assert.equal(p1.total, 2);
  assert.deepEqual([p1.books[0].id, p2.books[0].id].sort(), [1, 2]);
  const thumb = await s.thumbnail(2);
  assert.deepEqual([...new Uint8Array(thumb)], [0xff, 0xd8, 0xff, 0xe0, 2]);
  assert.ok(mock.log.some((u) => u.startsWith("/get/thumb/2_120_180/Calibre_Library")));
  assert.equal(await s.thumbnail(99), null);
});
