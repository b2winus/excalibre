import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { createRequire } from "node:module";
import { startMockServer } from "./fixtures.mjs";
const require = createRequire(import.meta.url);
const core = require("./.build/core.js");
after(() => core.setLanguage("ko"));

const book = { id: 1, uuid: "b1", title: "Love", authors: ["Kim"], formats: ["EPUB"] };
const H = (o = {}) => ({ uuid: "a", bookId: 1, format: "EPUB", text: "Love is patient", chapterPath: o.ch ?? [], spineIndex: 1,
  startCfi: "/2", timestamp: "2026-11-20T03:00:00.000Z", color: o.color ?? "green", notes: "1 Cor 13", source: "server", userType: "web", user: "*" });

test("언어: 영어 노트 — 색 이름, 메모 라벨, 챕터 없음 제목", () => {
  core.setLanguage("en");
  const { text } = core.renderNewNote(book, [H()]);
  assert.ok(text.includes("> [!tip] Green · 2026-11-20"), text);
  assert.ok(text.includes("> **Note:** 1 Cor 13"));
  assert.ok(text.includes("## Highlights"));
  assert.equal(core.safeFileName(""), "Untitled");
  core.setLanguage("ko");
  assert.ok(core.renderNewNote(book, [H()]).text.includes("> [!tip] 초록 · 2026-11-20"));
});

test("언어: 영어 오류 메시지 (서버 꺼짐, 인증 실패)", async () => {
  const nodeFetcher = async (req) => { const r = await fetch(req.url, { method: req.method ?? "GET", headers: req.headers }); const h = {}; r.headers.forEach((v, k) => (h[k] = v)); return { status: r.status, headers: h, text: await r.text() }; };
  core.setLanguage("en");
  const off = await new core.ServerSource(nodeFetcher, { baseUrl: "http://127.0.0.1:1" }).testConnection();
  assert.match(off.message, /^Can't connect to the server/);
  const mock = await startMockServer();
  try {
    const bad = await new core.ServerSource(nodeFetcher, { baseUrl: `http://127.0.0.1:${mock.port}`, credentials: { username: "paul", password: "x" } }).testConnection();
    assert.match(bad.message, /Authentication failed \(401\)/);
    const ok = await new core.ServerSource(nodeFetcher, { baseUrl: `http://127.0.0.1:${mock.port}`, credentials: { username: "paul", password: "pw" } }).testConnection();
    assert.match(ok.message, /Connected to the server · library 'Calibre Library' · 2 books · user paul/);
  } finally {
    mock.server.close();
    core.setLanguage("ko");
  }
});

test("언어: 두 사전의 키가 같고, 빈 문구가 없음", () => {
  const src = fs.readFileSync(new URL("../src/i18n.ts", import.meta.url), "utf8");
  const block = (name) => { const start = src.indexOf(`const ${name}`); return src.slice(start, src.indexOf("\n}", start)); };
  const keys = (b) => [...b.matchAll(/^\s*"([a-zA-Z0-9.]+)":/gm)].map((m) => m[1]).sort();
  assert.deepEqual(keys(block("en")), keys(block("ko")));
  for (const lang of ["ko", "en"]) {
    core.setLanguage(lang);
    for (const k of keys(block("ko"))) assert.ok(core.t(k).length > 0, `${lang}:${k}`);
  }
  core.setLanguage("ko");
});

test("언어: {변수} 채우기", () => {
  core.setLanguage("en");
  assert.equal(core.t("import.summary", { books: 2, total: 5, fresh: 1 }), "2 book(s) with highlights · 5 highlight(s) · 1 not imported yet");
  core.setLanguage("ko");
  assert.equal(core.t("import.summary", { books: 2, total: 5, fresh: 1 }), "Highlight 있는 책 2권 · Highlight 5개 · 아직 안 가져온 것 1개");
});
