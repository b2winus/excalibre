import esbuild from "esbuild";
import process from "process";
import { builtinModules } from "node:module";

const prod = process.argv[2] === "production";

const ctx = await esbuild.context({
  entryPoints: ["src/main.ts"],
  bundle: true,
  external: [
    "obsidian", "electron",
    "@codemirror/autocomplete", "@codemirror/collab", "@codemirror/commands",
    "@codemirror/language", "@codemirror/lint", "@codemirror/search",
    "@codemirror/state", "@codemirror/view",
    "@lezer/common", "@lezer/highlight", "@lezer/lr",
    ...builtinModules,
    ...builtinModules.map((m) => `node:${m}`),
  ],
  // sql.js의 WASM 바이너리를 main.js 안에 넣는다 (커뮤니티 배포는 main.js만 받기 때문)
  loader: { ".wasm": "binary" },
  format: "cjs",
  // Obsidian runs plugins in Electron's renderer, where import() goes through Chromium's loader and
  // cannot load Node built-ins (fs, path, os). Treat dynamic import() as unsupported so esbuild turns
  // import("fs") into require("fs"), which works on desktop. (Only called after Platform.isDesktopApp.)
  supported: { "dynamic-import": false },
  target: "es2020",
  logLevel: "info",
  sourcemap: prod ? false : "inline",
  treeShaking: true,
  minify: prod,
  outfile: "main.js",
});

if (prod) {
  await ctx.rebuild();
  process.exit(0);
} else {
  await ctx.watch();
}
