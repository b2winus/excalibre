import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const core = require("./.build/core.js");

const book = { id: 3, uuid: "b3", title: 'A "Book"', authors: ["Kim", "Lee"], isbn: "0123456789", formats: ["EPUB"] };
const H = (o = {}) => ({ uuid: o.uuid ?? "u1", bookId: 3, format: "EPUB", text: o.text ?? "line one\nline two", chapterPath: o.ch ?? ["Ch 1"], spineIndex: 1,
  startCfi: "/2/1:0", timestamp: "2026-11-20T03:00:00.000Z", color: o.color ?? "yellow", notes: "notes" in o ? o.notes : "my note", source: "server", userType: "web", user: "*" });
const S = (u) => core.shortId(u);
const blockOf = (text, uuid, prints) => { const lines = text.split("\n"); const i = lines.findIndex((l) => l.includes(`%%ec:${S(uuid)}%%`)); return lines.slice(i, i + prints[uuid].n).join("\n"); };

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
  assert.ok(text.includes(`### Ch 1\n\n- line one %%ec:${S("u1")}%%\n  line two (노랑, 2026-11-20)\n  - 💭 my note\n`), text);
  assert.ok(text.includes(`- short (노랑, 2026-11-20) %%ec:${S("u2")}%%\n`));
});

test("템플릿: 챕터로 묶지 않음", () => {
  const { text } = core.renderNewNote(book, [H(), H({ uuid: "u2", ch: ["Ch 2"] })], { chapterLevel: 0 });
  assert.ok(!/^#/m.test(text.split("---").slice(2).join("---")));
});

test("메모 반영: Calibre에서 메모·색이 바뀌면 블록을 다시 그림", () => {
  const first = core.renderNewNote(book, [H()]);
  const r = core.mergeIntoNote(first.text, [H({ notes: "고친 메모", color: "green" })], { prints: first.prints }, book);
  assert.deepEqual(r.updated.map((h) => h.uuid), ["u1"]);
  assert.equal(r.added.length, 0);
  assert.ok(r.text.includes("> [!tip] 초록 · 2026-11-20") && r.text.includes("> **메모:** 고친 메모") && !r.text.includes("my note"));
  assert.ok(r.prints.u1 && r.prints.u1.d !== first.prints.u1.d, "새 변화 감지 값을 돌려줌");
  const again = core.mergeIntoNote(r.text, [H({ notes: "고친 메모", color: "green" })], { prints: { ...first.prints, ...r.prints } }, book);
  assert.equal(again.text, r.text, "한 번 반영한 뒤에는 그대로");
  assert.equal(again.updated.length, 0);
});

test("메모 반영: 사용자가 고친 블록은 건드리지 않고, 블록 밖의 글도 그대로", () => {
  const first = core.renderNewNote(book, [H(), H({ uuid: "u2", text: "other" })]);
  const edited = first.text.replace("> line two", "> line two — 내가 덧붙임") + "\n내 정리\n";
  const r = core.mergeIntoNote(edited, [H({ notes: "새 메모" }), H({ uuid: "u2", text: "other", notes: "새 메모" })], { prints: first.prints }, book);
  assert.deepEqual(r.updated.map((h) => h.uuid), ["u2"], "고친 u1은 그대로, 안 고친 u2만 갱신");
  assert.ok(r.text.includes("> line two — 내가 덧붙임") && r.text.includes("> **메모:** my note"));
  assert.ok(blockOf(r.text, "u2", r.prints).includes("> **메모:** 새 메모"));
  assert.ok(r.text.endsWith("\n내 정리\n"));
});

test("메모 반영: 설정을 끄면 / 변화 감지 값이 없으면 / 예전(0.5) 블록은 건드리지 않음", () => {
  const first = core.renderNewNote(book, [H()]);
  assert.equal(core.mergeIntoNote(first.text, [H({ notes: "x" })], { syncEdits: false, prints: first.prints }).text, first.text);
  assert.equal(core.mergeIntoNote(first.text, [H({ notes: "x" })], {}).text, first.text, "값이 없으면 고친 블록으로 봄");
  const legacy = "## Ch 1\n\n> [!quote] 노랑 · 2026-11-20\n> line one\n> line two\n%% excalibre:u1 %%\n";
  assert.equal(core.mergeIntoNote(legacy, [H({ notes: "x" })], {}).text, legacy);
});

test("메모 반영: 0.6–0.7 블록(다음 줄 표시에 n·h·d)도 반영하고, 그때 짧은 표시로 바뀜", () => {
  const body = ["> [!quote] 노랑 · 2026-11-20", "> line one", "> line two", ">", "> **메모:** my note"];
  const d = core.fingerprint(["line one\nline two", "my note", "yellow", ""].join("\u0000"));
  const note = `## Ch 1\n\n${body.join("\n")}\n%% excalibre:u1 n=5 h=${core.fingerprint(body.join("\n"))} d=${d} %%\n\n내 글\n`;
  assert.equal(core.mergeIntoNote(note, [H()], {}).text, note, "변화 없으면 그대로");
  const r = core.mergeIntoNote(note, [H({ notes: "새 메모" })], {}, book);
  assert.equal(r.updated.length, 1);
  assert.ok(!r.text.includes("excalibre:u1") && r.text.includes(`%%ec:${S("u1")}%%`) && r.text.includes("> **메모:** 새 메모"), r.text);
  assert.ok(r.text.endsWith("\n\n내 글\n"));
  assert.equal(r.prints.u1.n, 5);
});

test("메모 반영: 링크 설정을 켜면 안 고친 0.6 블록에 링크가 붙음", () => {
  const first = core.renderNewNote(book, [H()]);
  const r = core.mergeIntoNote(first.text, [H()], { linkFor: core.readerHighlightLink, prints: first.prints });
  assert.equal(r.updated.length, 1);
  assert.ok(r.text.includes("· [책에서 보기](obsidian://excalibre?book=3"));
});
