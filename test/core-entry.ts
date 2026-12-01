// 플러그인 코드는 Obsidian처럼 window 타이머를 쓴다 — Node 테스트에서는 전역 객체로 대신한다
(globalThis as { window?: unknown }).window ??= globalThis;
export { md5 } from "../src/http/md5";
export { AuthClient, parseDigestChallenge } from "../src/http/client";
export { ServerSource } from "../src/sources/ServerSource";
export { LocalDbSource } from "../src/sources/LocalDbSource";
export { resolveSource } from "../src/sources/resolveSource";
export { normalizeHighlight, mergeHighlights } from "../src/sources/normalize";
// 실제 플러그인과 같은 경로로 sql.js를 불러온다 (browser 빌드 + 내장 WASM)
export async function loadSql() {
  const [{ default: initSqlJs }, { default: wasmBinary }] = await Promise.all([
    import("sql.js/dist/sql-wasm-browser.js"),
    import("sql.js/dist/sql-wasm-browser.wasm"),
  ]);
  return (initSqlJs as any)({ wasmBinary });
}
export { libraryHomeUrl, bookReaderUrl, pickReadableFormat } from "../src/reader/urls";
export { mergeIntoNote, renderNewNote, renderHighlight, existingUuids, hasHighlight, shortId, safeFileName } from "../src/notes/format";
export { appendToSubsection, migrateLegacySection } from "../src/notes/highlightsSection";
export { LiveSync } from "../src/sync/LiveSync";
export { scanLibrary } from "../src/sync/scan";
export { annotationKeys } from "../src/sources/ServerSource";
export { setLanguage, getLanguage, t } from "../src/i18n";
export { highlightCfi, readerHighlightLink, calibreAppHighlightLink } from "../src/reader/urls";
export { renderTemplate, renderHeader, fingerprint, defaultHighlightTemplate, defaultHeaderTemplate } from "../src/notes/template";
export { normalizeIsbn, isbnsOf } from "../src/notes/isbn";
