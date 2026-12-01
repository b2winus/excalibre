import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
import { addLocalHighlight, buildMetadataDb, hl, startMockServer } from "./fixtures.mjs";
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
  dbDir = fs.mkdtempSync(path.join(os.tmpdir(), "excalibre-sync-"));
  await buildMetadataDb(path.join(dbDir, "metadata.db"));
});
after(() => mock.server.close());

/** vault 흉내: 책 uuid → 노트 본문 */
function fakeVault() {
  const notes = new Map();
  const write = async (book, hs) => {
    const prev = notes.get(book.uuid);
    const r = prev ? core.mergeIntoNote(prev, hs) : core.renderNewNote(book, hs);
    if (!r.added.length) return null;
    notes.set(book.uuid, r.text);
    return { added: r.added.length, notePath: `ExCalibre/${book.title}.md`, created: !prev };
  };
  return { notes, write };
}

const serverSrc = (user = "paul") => new core.ServerSource(nodeFetcher, { baseUrl: base, credentials: user ? { username: user, password: "pw" } : null });
const localSrc = () => new core.LocalDbSource(
  { readDb: async (p) => new Uint8Array(fs.readFileSync(path.join(p, "metadata.db"))), statDb: async (p) => fs.statSync(path.join(p, "metadata.db")).mtimeMs, loadSql: core.loadSql },
  { libraryPath: dbDir },
);

test("실시간: 로그인 서버 — 책장을 넘기면 그 책을 찾고, 새 하이라이트만 노트에 추가", async () => {
  const vault = fakeVault();
  const server = serverSrc();
  const sync = new core.LiveSync({ server: () => server, local: () => null, mode: () => "server", write: vault.write });

  assert.deepEqual(await sync.tick(), [], "아무 책도 읽지 않으면 아무 일도 없음");

  mock.reader.turnPage("paul", 1);
  let r = await sync.tick();
  assert.equal(r.length, 1);
  assert.equal(r[0].via, "recently-read");
  assert.equal(r[0].write.created, true);
  assert.equal(r[0].write.added, 2, "기존 웹 하이라이트 2개로 새 노트");

  assert.deepEqual(await sync.tick(), [], "변화 없으면 노트를 건드리지 않음");

  mock.reader.highlight("paul", 1, hl("u-live-1", "방금 칠한 문장", { spine_index: 5, toc: ["3장"] }));
  r = await sync.tick();
  assert.equal(r[0].write.added, 1);
  assert.equal(r[0].write.created, false);
  const note = vault.notes.get("book-uuid-1");
  assert.ok(note.includes("> 방금 칠한 문장") && note.includes("## 3장"));
  assert.equal(note.split(`%%ec:${core.shortId("u-live-1")}%%`).length - 1, 1);
});

test("실시간: 15분 넘게 지난 '최근 읽은 책'은 지금 읽는 책으로 보지 않음", async () => {
  const vault = fakeVault();
  const server = serverSrc();
  let now = Date.now();
  const sync = new core.LiveSync({ server: () => server, local: () => null, mode: () => "server", write: vault.write, now: () => now });
  mock.reader.turnPage("paul", 2, now - 20 * 60 * 1000);
  mock.reader.turnPage("paul", 1, now - 20 * 60 * 1000);
  assert.deepEqual((await sync.activeBooks()).map(([b]) => b.id), []);
});

test("실시간: 로그인 없는 서버 — '책 골라서 열기'로 연 책은 추적", async () => {
  const open = await startMockServer({ auth: false });
  try {
    const vault = fakeVault();
    const anon = new core.ServerSource(nodeFetcher, { baseUrl: `http://127.0.0.1:${open.port}` });
    const sync = new core.LiveSync({ server: () => anon, local: () => null, mode: () => "server", write: vault.write });
    assert.deepEqual(await sync.activeBooks(), [], "익명은 최근 읽은 기록이 없음");
    const book = await anon.getBook(2);
    sync.noteOpened(book);
    assert.deepEqual((await sync.activeBooks()).map(([b, via]) => `${b.id}:${via}`), ["2:opened"]);
    open.reader.highlight("*", 2, hl("u-anon-1", "익명으로 칠한 문장"));
    const r = await sync.tick();
    assert.equal(r[0].write.added, 1);
  } finally {
    open.server.close();
  }
});

test("실시간: 데스크톱 로컬 DB — 켠 뒤에 생긴 하이라이트만 잡고, 파일이 바뀔 때만 다시 읽음", async () => {
  const vault = fakeVault();
  const local = localSrc();
  const sync = new core.LiveSync({ server: () => null, local: () => local, mode: () => "local", write: vault.write });
  assert.deepEqual(await sync.tick(), [], "켜기 전의 오래된 하이라이트로 노트를 만들지 않음");

  await new Promise((r) => setTimeout(r, 20));
  await addLocalHighlight(path.join(dbDir, "metadata.db"), 2, hl("u-desk-1", "데스크톱 뷰어에서 칠함", { timestamp: new Date().toISOString() }));
  const r = await sync.tick();
  assert.equal(r.length, 1);
  assert.equal(r[0].via, "local-db");
  assert.equal(r[0].book.title, "The Gospel of John");
  assert.equal(r[0].write.added, 1);
  assert.deepEqual(await sync.tick(), []);
});

test("실시간: 자동 모드 — 서버가 꺼져 있으면 로컬로 하이라이트를 가져옴", async () => {
  const vault = fakeVault();
  const dead = new core.ServerSource(nodeFetcher, { baseUrl: "http://127.0.0.1:1" });
  const local = localSrc();
  const sync = new core.LiveSync({ server: () => dead, local: () => local, mode: () => "auto", write: vault.write });
  const book = await local.getBook(1);
  const r = await sync.syncBook(book);
  assert.ok(r.write.added >= 3);
});

test("실시간: 동시에 두 번 돌지 않음", async () => {
  const vault = fakeVault();
  const server = serverSrc();
  const sync = new core.LiveSync({ server: () => server, local: () => null, mode: () => "server", write: vault.write });
  mock.reader.turnPage("paul", 1);
  const [a, b] = await Promise.all([sync.tick(), sync.tick()]);
  assert.equal(a.length + b.length, 1);
});
