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
export { mergeIntoNote, renderNewNote, renderHighlight, existingUuids, safeFileName } from "../src/notes/format";
export { LiveSync } from "../src/sync/LiveSync";
