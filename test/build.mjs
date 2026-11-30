// 테스트용: obsidian에 의존하지 않는 모듈만 Node용 CJS로 묶는다
import esbuild from "esbuild";
import fs from "node:fs";

// Calibre의 실제 DB 스키마(GPL-3.0)는 저장소에 넣지 않고 테스트할 때 내려받는다
const SCHEMA = "test/fixtures/calibre_metadata_sqlite.sql";
const CALIBRE_TAG = "v9.19.0";
if (!fs.existsSync(SCHEMA)) {
  const url = `https://raw.githubusercontent.com/kovidgoyal/calibre/${CALIBRE_TAG}/resources/metadata_sqlite.sql`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Calibre 스키마 다운로드 실패 (${res.status}): ${url}`);
  fs.mkdirSync("test/fixtures", { recursive: true });
  fs.writeFileSync(SCHEMA, await res.text());
  console.log(`Calibre 스키마 다운로드: ${CALIBRE_TAG}`);
}

await esbuild.build({
  entryPoints: { core: "test/core-entry.ts" },
  bundle: true, platform: "node", format: "cjs", target: "node20",
  outdir: "test/.build", loader: { ".wasm": "binary" }, logLevel: "warning",
});
