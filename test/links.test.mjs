import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const core = require("./.build/core.js");
import { toLegacy05 } from "./legacy.mjs";

const H = (o = {}) => ({ uuid: o.uuid ?? "u1", bookId: 7, format: "EPUB", text: o.text ?? "Love is patient", chapterPath: ["Ch 1"],
  spineIndex: "spine" in o ? o.spine : 3, startCfi: "cfi" in o ? o.cfi : "/4/2[p12]/1:10", timestamp: "2026-11-20T03:00:00.000Z",
  color: "yellow", source: "server", userType: "web", user: "*" });
const book = { id: 7, uuid: "b7", title: "Book", authors: [], formats: ["EPUB"] };
const linkFor = (h) => core.readerHighlightLink(h);

test("링크: 위치 계산은 Calibre와 같음 — epubcfi(/{2×(spine+1)}{start_cfi})", () => {
  assert.equal(core.highlightCfi(H()), "epubcfi(/8/4/2[p12]/1:10)");
  assert.equal(core.highlightCfi(H({ spine: 0 })), "epubcfi(/2/4/2[p12]/1:10)");
  assert.equal(core.highlightCfi(H({ cfi: undefined })), undefined);
});

test("링크: obsidian:// 와 calibre:// — 괄호·대괄호까지 인코딩해서 마크다운 링크가 안 깨짐", () => {
  const r = core.readerHighlightLink(H(), "My Lib");
  assert.equal(r, "obsidian://excalibre?book=7&fmt=EPUB&cfi=epubcfi%28%2F8%2F4%2F2%5Bp12%5D%2F1%3A10%29&lib=My%20Lib");
  assert.ok(!/[()\[\] ]/.test(r));
  const params = Object.fromEntries(new URL(r).searchParams);
  assert.deepEqual(params, { book: "7", fmt: "EPUB", cfi: "epubcfi(/8/4/2[p12]/1:10)", lib: "My Lib" });
  const c = core.calibreAppHighlightLink(H());
  assert.equal(c, "calibre://view-book/_/7/EPUB?open_at=epubcfi%28%2F8%2F4%2F2%5Bp12%5D%2F1%3A10%29");
});

test("링크: 웹 리더 주소에 위치(bookpos) — Calibre 방식으로 읽으면 그대로", () => {
  const url = core.bookReaderUrl("http://h:8080", book, "Calibre_Library", { fmt: "EPUB", bookpos: "epubcfi(/8/4/2[p12]/1:10)" });
  const q = url.split("#")[1];
  const parsed = Object.fromEntries(q.replace(/\+/g, " ").split("&").map((p) => p.split("=").map(decodeURIComponent)));
  assert.deepEqual(parsed, { book_id: "7", fmt: "EPUB", library_id: "Calibre_Library", mode: "read_book", bookpos: "epubcfi(/8/4/2[p12]/1:10)" });
});

test("링크: 새 노트의 콜아웃 제목에 '책에서 보기'", () => {
  const { text } = core.renderNewNote(book, [H()], linkFor);
  const title = text.split("\n").find((l) => l.startsWith("> [!"));
  assert.equal(title, `> [!quote] 노랑 · 2026-11-20 · [책에서 보기](obsidian://excalibre?book=7&fmt=EPUB&cfi=epubcfi%28%2F8%2F4%2F2%5Bp12%5D%2F1%3A10%29) #calibre %%ec:${core.shortId("u1")}%%`);
});

test("링크: 위치가 없는 하이라이트는 링크 없이", () => {
  const { text } = core.renderNewNote(book, [H({ cfi: undefined })], linkFor);
  assert.ok(!text.includes("]("));
});

test("링크: 이미 가져온 하이라이트에 링크를 한 번만 붙이고, 사용자가 쓴 글은 그대로", () => {
  // 링크 없던 0.5 노트 (표시 줄에 n·h·d가 없던 예전 형식)
  const old = toLegacy05(core, core.renderNewNote(book, [H(), H({ uuid: "u2", text: "Second", cfi: "/4/2/9:1" })], { sourceTag: "" }).text, ["u1", "u2"]);
  const edited = old.replace("> Love is patient", "> Love is patient\n>\n> 내 생각: (링크 아님) [[다른 노트]]") + "\n내가 쓴 정리 [x](y)\n";
  const r1 = core.mergeIntoNote(edited, [H(), H({ uuid: "u2", text: "Second", cfi: "/4/2/9:1" })], linkFor);
  assert.equal(r1.added.length, 0);
  assert.equal((r1.text.match(/\[책에서 보기\]/g) || []).length, 2);
  assert.ok(r1.text.includes("> 내 생각: (링크 아님) [[다른 노트]]") && r1.text.includes("내가 쓴 정리 [x](y)"));
  const r2 = core.mergeIntoNote(r1.text, [H(), H({ uuid: "u2", text: "Second", cfi: "/4/2/9:1" })], linkFor);
  assert.equal(r2.text, r1.text, "두 번째에는 아무것도 바뀌지 않음");
  assert.equal(core.mergeIntoNote(edited, [H()]).text, edited, "링크 설정이 꺼져 있으면 그대로");
});
