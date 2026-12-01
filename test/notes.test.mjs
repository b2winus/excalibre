import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const core = require("./.build/core.js");

const book = { id: 1, uuid: "book-uuid-1", title: '사랑에 "관하여"', authors: ["김철수", "이영희"], isbn: "9788900000001", formats: ["EPUB"] };
const H = (uuid, text, o = {}) => ({ uuid, bookId: 1, format: "EPUB", text, chapterPath: o.ch ?? ["1장 사랑"], spineIndex: o.spine ?? 2,
  startCfi: o.cfi ?? "/2/4:10", timestamp: o.ts ?? "2026-11-20T03:00:00.000Z", color: o.color ?? "yellow", notes: o.notes, source: "server", userType: "web", user: "paul" });

// 0.6 표시 줄의 n·h·d 값은 따로 확인하고, 모양 비교에서는 뺀다
const plain = (t) => t.replace(/(%% excalibre:[^\s%]+)(?: [^%]*)? %%/g, "$1 %%");

test("노트: 새 노트 — frontmatter, 챕터 제목, 색별 콜아웃, 메모, 숨김 표시 (기본 템플릿 = 0.5까지와 같은 모양)", () => {
  const { text: rawText, added } = core.renderNewNote(book, [
    H("a", "하나님은 사랑이시라"),
    H("b", "사랑은 오래 참고\n사랑은 온유하며", { color: "green", notes: "고전 13장과 연결", cfi: "/2/4:90" }),
  ]);
  assert.equal(added.length, 2);
  assert.match(rawText, /%% excalibre:a n=2 h=\w+ d=\w+ %%/);
  assert.match(rawText, /%% excalibre:b n=5 h=\w+ d=\w+ %%/);
  const text = plain(rawText);
  assert.equal(text, [
    "---",
    'title: "사랑에 \\"관하여\\""',
    'author: "김철수, 이영희"',
    'isbn: "9788900000001"',
    "calibre_id: 1",
    'calibre_uuid: "book-uuid-1"',
    "source: calibre",
    "---",
    "",
    "## 1장 사랑",
    "",
    "> [!quote] 노랑 · 2026-11-20",
    "> 하나님은 사랑이시라",
    "%% excalibre:a %%",
    "",
    "> [!tip] 초록 · 2026-11-20",
    "> 사랑은 오래 참고",
    "> 사랑은 온유하며",
    ">",
    "> **메모:** 고전 13장과 연결",
    "%% excalibre:b %%",
    "",
  ].join("\n"));
});

test("노트: 이미 있는 하이라이트는 다시 넣지 않고, 사용자가 쓴 글은 그대로", () => {
  const first = core.renderNewNote(book, [H("a", "첫 문장")]).text;
  const edited = first.replace("## 1장 사랑\n", "## 1장 사랑\n\n내가 쓴 생각: 아주 좋다\n");
  const again = core.mergeIntoNote(edited, [H("a", "첫 문장")]);
  assert.equal(again.added.length, 0);
  assert.equal(again.text, edited);
  const more = core.mergeIntoNote(edited, [H("a", "첫 문장"), H("c", "새 문장", { cfi: "/2/4:99" })]);
  assert.deepEqual(more.added.map((h) => h.uuid), ["c"]);
  assert.ok(more.text.includes("내가 쓴 생각: 아주 좋다"));
  assert.ok(more.text.indexOf("excalibre:a") < more.text.indexOf("excalibre:c"));
});

test("노트: 같은 챕터는 그 절 끝에, 새 챕터는 노트 끝에 (다음 제목 앞에 끼움)", () => {
  let t = core.renderNewNote(book, [H("a", "1장 문장"), H("b", "2장 문장", { ch: ["2장 소망"], spine: 3 })]).text;
  t = core.mergeIntoNote(t, [H("c", "1장 추가", { cfi: "/2/4:50" }), H("d", "3장 문장", { ch: ["2부", "3장 믿음"], spine: 4 })]).text;
  const order = ["## 1장 사랑", "excalibre:a", "excalibre:c", "## 2장 소망", "excalibre:b", "## 2부 › 3장 믿음", "excalibre:d"].map((s) => t.indexOf(s));
  assert.deepEqual([...order].sort((x, y) => x - y), order, t);
  assert.ok(!t.includes("\n\n\n"), "빈 줄이 세 개 이상 겹치면 안 됨");
});

test("노트: 챕터 정보가 없거나 사용자 정의 색이면 기본값", () => {
  const { text } = core.renderNewNote({ ...book, authors: [], isbn: undefined, uuid: undefined }, [H("x", "문장", { ch: [], color: "custom" })]);
  assert.ok(text.includes("## Highlights"));
  const old = core.mergeIntoNote("## 하이라이트\n\n%% excalibre:old %%\n", [H("y", "둘째", { ch: [] })]).text;
  assert.ok(!old.includes("## Highlights") && old.includes("둘째"), "예전 제목에 이어서");
  assert.ok(text.includes("> [!note] 사용자 정의 · 2026-11-20"));
  assert.ok(!text.includes("author:") && !text.includes("isbn:") && !text.includes("calibre_uuid:"));
});

test("노트: 파일 이름 정리", () => {
  assert.equal(core.safeFileName('A/B: "C" #1 [x]'), "A B C 1 x");
  assert.equal(core.safeFileName("   "), "제목 없음");
});
