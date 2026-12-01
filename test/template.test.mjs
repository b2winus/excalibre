import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const core = require("./.build/core.js");

const book = { id: 3, uuid: "b3", title: 'A "Book"', authors: ["Kim", "Lee"], isbn: "0123456789", formats: ["EPUB"] };
const H = (o = {}) => ({ uuid: o.uuid ?? "u1", bookId: 3, format: "EPUB", text: o.text ?? "line one\nline two", chapterPath: o.ch ?? ["Ch 1"], spineIndex: 1,
  startCfi: "/2/1:0", timestamp: "2026-11-20T03:00:00.000Z", color: o.color ?? "yellow", notes: "notes" in o ? o.notes : "my note", source: "server", userType: "web", user: "*" });
const blockOf = (text, uuid) => { const lines = text.split("\n"); const i = lines.findIndex((l) => l.startsWith(`%% excalibre:${uuid} `)); const n = +/ n=(\d+)/.exec(lines[i])[1]; return lines.slice(i - n, i + 1).join("\n"); };

test("템플릿: 값·조건 구역·여러 줄 값의 접두어", () => {
  assert.equal(core.renderTemplate("> {{text}}", { text: "a\n\nb" }), "> a\n>\n> b");
  assert.equal(core.renderTemplate("A{{#note}} / {{note}}{{/note}}B", { note: "" }), "AB");
  assert.equal(core.renderTemplate("A{{#note}} / {{note}}{{/note}}B", { note: "x" }), "A / xB");
  assert.equal(core.renderTemplate("{{^note}}없음{{/note}}", {}), "없음");
  assert.equal(core.renderTemplate("- {{text}}", { text: "a\nb" }), "- a\n  b");
  assert.equal(core.renderTemplate("  1. {{text}}", { text: "a\nb" }), "  1. a\n     b");
  assert.equal(core.renderTemplate("> - {{text}}", { text: "a\nb" }), "> - a\n>   b");
});

test("템플릿: 머리말 — 따옴표, 빈 값 줄 빼기, ISBN은 문자열, 필수 키 채우기", () => {
  const out = core.renderHeader("---\ntitle: {{title}}\nisbn: {{isbn}}\nseries: {{series}}\ntags: [book]\n---\n# {{title}}\n", { title: 'A "B"', isbn: "0123" }, { calibre_id: 3, calibre_uuid: "b3", source: "calibre" });
  assert.equal(out, '---\ntitle: "A \\"B\\""\nisbn: "0123"\ntags: [book]\ncalibre_id: 3\ncalibre_uuid: "b3"\nsource: "calibre"\n---\n# A "B"\n');
  const noFm = core.renderHeader("# {{title}}", { title: "T" }, { calibre_id: 3, source: "calibre" });
  assert.equal(noFm, '---\ncalibre_id: 3\nsource: "calibre"\n---\n# T\n');
});

test("템플릿: 사용자 하이라이트 템플릿 + ### 챕터 + 머리말", () => {
  const opts = {
    highlightTemplate: "- {{text}} ({{color}}, {{date}}){{#note}}\n  - 💭 {{note}}{{/note}}",
    headerTemplate: "---\ntitle: {{title}}\ntags: [독서]\n---\n# {{title}}\n저자: {{author}}\n",
    chapterLevel: 3,
  };
  const { text } = core.renderNewNote(book, [H(), H({ uuid: "u2", text: "short", notes: undefined })], opts);
  assert.ok(text.startsWith('---\ntitle: "A \\"Book\\""\ntags: [독서]\ncalibre_id: 3\ncalibre_uuid: "b3"\nsource: "calibre"\n---\n# A "Book"\n저자: Kim, Lee\n'), text);
  assert.ok(text.includes("### Ch 1\n\n- line one\n  line two (노랑, 2026-11-20)\n  - 💭 my note\n%% excalibre:u1 n=3 "), text);
  assert.ok(text.includes("- short (노랑, 2026-11-20)\n%% excalibre:u2 n=1 "));
});

test("템플릿: 챕터로 묶지 않음", () => {
  const { text } = core.renderNewNote(book, [H(), H({ uuid: "u2", ch: ["Ch 2"] })], { chapterLevel: 0 });
  assert.ok(!/^#/m.test(text.split("---").slice(2).join("---")));
});

test("메모 반영: Calibre에서 메모·색이 바뀌면 블록을 다시 그림", () => {
  const first = core.renderNewNote(book, [H()]).text;
  const r = core.mergeIntoNote(first, [H({ notes: "고친 메모", color: "green" })], {}, book);
  assert.deepEqual(r.updated.map((h) => h.uuid), ["u1"]);
  assert.equal(r.added.length, 0);
  assert.ok(r.text.includes("> [!tip] 초록 · 2026-11-20") && r.text.includes("> **메모:** 고친 메모") && !r.text.includes("my note"));
  const again = core.mergeIntoNote(r.text, [H({ notes: "고친 메모", color: "green" })], {}, book);
  assert.equal(again.text, r.text, "한 번 반영한 뒤에는 그대로");
  assert.equal(again.updated.length, 0);
});

test("메모 반영: 사용자가 고친 블록은 건드리지 않고, 블록 밖의 글도 그대로", () => {
  const first = core.renderNewNote(book, [H(), H({ uuid: "u2", text: "other" })]).text;
  const edited = first.replace("> line two", "> line two — 내가 덧붙임") + "\n내 정리\n";
  const r = core.mergeIntoNote(edited, [H({ notes: "새 메모" }), H({ uuid: "u2", text: "other", notes: "새 메모" })], {}, book);
  assert.deepEqual(r.updated.map((h) => h.uuid), ["u2"], "고친 u1은 그대로, 안 고친 u2만 갱신");
  assert.ok(r.text.includes("> line two — 내가 덧붙임") && r.text.includes("> **메모:** my note"));
  assert.ok(blockOf(r.text, "u2").includes("> **메모:** 새 메모"));
  assert.ok(r.text.endsWith("\n내 정리\n"));
});

test("메모 반영: 설정을 끄면 반영하지 않음 / 예전(0.5) 블록은 건드리지 않음", () => {
  const first = core.renderNewNote(book, [H()]).text;
  assert.equal(core.mergeIntoNote(first, [H({ notes: "x" })], { syncEdits: false }).text, first);
  const legacy = first.replace(/(%% excalibre:[^\s%]+)(?: [^%]*)? %%/g, "$1 %%");
  assert.equal(core.mergeIntoNote(legacy, [H({ notes: "x" })], {}).text, legacy);
});

test("메모 반영: 링크 설정을 켜면 안 고친 0.6 블록에 링크가 붙음", () => {
  const first = core.renderNewNote(book, [H()]).text;
  const r = core.mergeIntoNote(first, [H()], { linkFor: core.readerHighlightLink });
  assert.equal(r.updated.length, 1);
  assert.ok(r.text.includes("· [책에서 보기](obsidian://excalibre?book=3"));
});
