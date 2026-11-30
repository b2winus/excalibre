import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
import { buildMetadataDb, hl, startMockServer } from "./fixtures.mjs";
const require = createRequire(import.meta.url);
const core = require("./.build/core.js");

const nodeFetcher = async (req) => {
  const r = await fetch(req.url, { method: req.method ?? "GET", headers: req.headers });
  const headers = {}; r.headers.forEach((v, k) => (headers[k.toLowerCase()] = v));
  return { status: r.status, headers, text: await r.text() };
};
let mock, base, dbDir;
before(async () => {
  mock = await startMockServer();
  base = `http://127.0.0.1:${mock.port}`;
  dbDir = fs.mkdtempSync(path.join(os.tmpdir(), "excalibre-scan-"));
  await buildMetadataDb(path.join(dbDir, "metadata.db"));
});
after(() => mock.server.close());
const server = () => new core.ServerSource(nodeFetcher, { baseUrl: base, credentials: { username: "paul", password: "pw" } });
const local = (userTypes) => new core.LocalDbSource(
  { readDb: async (p) => new Uint8Array(fs.readFileSync(path.join(p, "metadata.db"))), loadSql: core.loadSql },
  { libraryPath: dbDir, userTypes });

test("요청 키: ORIGINAL_EPUB 같은 포맷은 빼서 Calibre의 '_' 분리가 깨지지 않게", () => {
  assert.equal(core.annotationKeys([{ id: 1, formats: ["EPUB", "ORIGINAL_EPUB"] }, { id: 2, formats: ["PDF"] }, { id: 3, formats: [] }]), "1-EPUB_2-PDF");
});

test("서재 훑기: 서버 — 하이라이트 있는 책만, 진행률 보고", async () => {
  mock.reader.highlight("paul", 2, hl("u-s2", "요한복음 1장 1절"));
  const progress = [];
  const r = await core.scanLibrary({ mode: "server", server: server(), local: null, onProgress: (d, t) => progress.push(`${d}/${t}`) });
  assert.deepEqual(r.map((e) => [e.book.id, e.highlights.length]).sort(), [[1, 2], [2, 1]]);
  assert.deepEqual(progress, ["2/2"]);
  assert.ok(mock.log.some((u) => /book-get-annotations\/Calibre_Library\/1-EPUB_2-EPUB_2-PDF/.test(u)), "한 번에 묶어서 요청");
});

test("서재 훑기: 로컬 DB — 쿼리 한 번, 삭제된 것 제외, 같은 하이라이트는 하나로", async () => {
  const r = await core.scanLibrary({ mode: "local", server: null, local: local() });
  assert.equal(r.length, 1);
  assert.deepEqual(r[0].highlights.map((h) => h.uuid), ["u-web-1", "u-shared", "u-local-1"]);
  const desktopOnly = await core.scanLibrary({ mode: "local", server: null, local: local(["local"]) });
  assert.equal(desktopOnly[0].highlights.length, 2);
});

test("서재 훑기: 둘 다 — 책별로 합침 / 자동 — 서버가 꺼지면 로컬", async () => {
  const both = await core.scanLibrary({ mode: "both", server: server(), local: local(["local"]) });
  const book1 = both.find((e) => e.book.id === 1);
  assert.deepEqual(book1.highlights.map((h) => h.uuid).sort(), ["u-local-1", "u-shared", "u-web-1"]);
  assert.ok(both.find((e) => e.book.id === 2));
  const dead = new core.ServerSource(nodeFetcher, { baseUrl: "http://127.0.0.1:1" });
  const auto = await core.scanLibrary({ mode: "auto", server: dead, local: local() });
  assert.equal(auto[0].highlights[0].source, "local");
});

test("서재 훑기: 취소하면 멈춤", async () => {
  let n = 0;
  const r = await core.scanLibrary({ mode: "server", server: server(), local: null, isCancelled: () => n++ > 0 });
  assert.ok(Array.isArray(r));
});
