import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const core = require("./.build/core.js");

const H = (o = {}) => ({ uuid: o.uuid ?? "u1", bookId: 3, format: "EPUB", text: o.text ?? "본문", chapterPath: o.ch ?? ["1장"], spineIndex: o.spine ?? 1,
  startCfi: "/2/1:0", timestamp: "2026-11-20T03:00:00.000Z", color: o.color ?? "yellow", notes: o.notes, source: "server", userType: "web", user: "*" });
const book = { title: "고백록", authors: ["아우구스티누스"] };
const SECTION = { section: "Calibre Highlights", highlightTemplate: "- {{text}}{{#note}} — {{note}}{{/note}}" };

// Bookdrop 기본 템플릿 모양 (요약)
const bookdrop = `---
title: "고백록"
isbn: "9788932900000"
source: kakao
status: "읽는 중"
---

# 고백록

## 책 소개

소개 글

## 인용

> 내 인용 — p. 12

## 메모

내가 쓴 메모
`;

test("ISBN 비교: 하이픈·ISBN-10도 같은 책으로", () => {
  assert.equal(core.normalizeIsbn("978-89-329-0000-0"), "9788932900000");
  assert.equal(core.normalizeIsbn("0306406152"), "9780306406157");
  assert.equal(core.normalizeIsbn(9780306406157), "9780306406157");
  assert.equal(core.normalizeIsbn("abc"), null);
  assert.deepEqual(core.isbnsOf({ isbn: "", isbn13: "978-0-306-40615-7", isbn10: "0306406152" }), ["9780306406157", "9780306406157"]);
});

test("Bookdrop 노트: '메모' 위에 섹션을 만들고, 섹션 밖은 그대로", () => {
  const r = core.mergeIntoNote(bookdrop, [H({ uuid: "a", text: "쉼이 없습니다", notes: "설교" }), H({ uuid: "b", ch: ["8권"], spine: 9, text: "집어 들고 읽어라" })], SECTION, book);
  assert.equal(r.added.length, 2);
  const [before, after] = r.text.split("## Calibre Highlights");
  assert.equal(before, bookdrop.split("## 메모")[0], "섹션 앞은 한 글자도 안 바뀜");
  assert.ok(after.includes("### 1장\n\n- 쉼이 없습니다 — 설교\n%% excalibre:a "), after);
  assert.ok(after.includes("### 8권\n\n- 집어 들고 읽어라\n%% excalibre:b "));
  assert.ok(after.trimEnd().endsWith("## 메모\n\n내가 쓴 메모"), "메모 섹션은 그대로 뒤에");
  // 같은 Highlight를 다시 넣어도 바뀌지 않음
  assert.equal(core.mergeIntoNote(r.text, [H({ uuid: "a", text: "쉼이 없습니다", notes: "설교" })], SECTION, book).text, r.text);
});

test("Bookdrop 노트: 다음 하이라이트는 섹션 안 챕터에 이어서, 메모 섹션에는 안 들어감", () => {
  const first = core.mergeIntoNote(bookdrop, [H({ uuid: "a", text: "첫째" })], SECTION, book).text;
  const user = first.replace("내가 쓴 메모", "내가 쓴 메모\n\n### 1장\n\n사용자가 만든 같은 이름의 제목");
  const r = core.mergeIntoNote(user, [H({ uuid: "a", text: "첫째" }), H({ uuid: "c", text: "둘째" })], SECTION, book);
  assert.deepEqual(r.added.map((h) => h.uuid), ["c"]);
  const section = r.text.split("## Calibre Highlights")[1].split("## 메모")[0];
  assert.ok(section.includes("- 첫째\n%% excalibre:a ") && section.includes("- 둘째\n%% excalibre:c "), section);
  assert.ok(r.text.endsWith("### 1장\n\n사용자가 만든 같은 이름의 제목\n"), "메모 쪽은 그대로");
});

test("Bookdrop 노트: Calibre에서 고친 메모는 섹션 안에서 반영", () => {
  const first = core.mergeIntoNote(bookdrop, [H({ uuid: "a", text: "첫째", notes: "옛 메모" })], SECTION, book).text;
  const r = core.mergeIntoNote(first, [H({ uuid: "a", text: "첫째", notes: "새 메모" })], SECTION, book);
  assert.equal(r.updated.length, 1);
  assert.ok(r.text.includes("- 첫째 — 새 메모\n"));
  assert.equal(r.text.split("## Calibre Highlights")[0], first.split("## Calibre Highlights")[0]);
});

test("Bookdrop 노트: '메모'가 없으면 끝에, 챕터로 묶지 않음도 동작, 영어 섹션 이름도 인식", () => {
  const plain = "---\nisbn: \"1\"\n---\n# T\n";
  const r = core.mergeIntoNote(plain, [H({ uuid: "a", text: "x" })], { ...SECTION, chapterLevel: 0 }, book);
  assert.equal(r.text, "---\nisbn: \"1\"\n---\n# T\n\n## Calibre Highlights\n\n- x\n" + r.text.split("- x\n")[1]);
  assert.ok(!r.text.includes("###"));
  const en = plain + "\n## Calibre highlights\n\n- x\n%% excalibre:a %%\n";
  const r2 = core.mergeIntoNote(en, [H({ uuid: "a", text: "x" }), H({ uuid: "b", text: "y" })], { ...SECTION, chapterLevel: 0 }, book);
  assert.equal(r2.text.match(/## Calibre/g).length, 1);
  assert.ok(r2.text.includes("- y\n%% excalibre:b "));
  // 0.7.0에서 만든 한국어 섹션 이름에도 이어서 씀
  const ko = plain + "\n## Calibre 하이라이트\n\n- x\n%% excalibre:a %%\n";
  const r3 = core.mergeIntoNote(ko, [H({ uuid: "a", text: "x" }), H({ uuid: "b", text: "y" })], { ...SECTION, chapterLevel: 0 }, book);
  assert.equal(r3.text.match(/## Calibre/g).length, 1);
  assert.ok(r3.text.includes("## Calibre 하이라이트\n\n- x\n%% excalibre:a %%\n\n- y\n%% excalibre:b "), r3.text);
});
