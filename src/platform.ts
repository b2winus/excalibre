import { Platform, requestUrl } from "obsidian";
import type { SqlJsStatic } from "sql.js";
import type { Fetcher } from "./http/client";
import type { LocalDbDeps } from "./sources/LocalDbSource";

/** Obsidian requestUrl 기반 Fetcher — CORS 제한이 없고 모바일에서도 동작한다 */
export const obsidianFetcher: Fetcher = async (req) => {
	const res = await requestUrl({ url: req.url, method: req.method ?? "GET", headers: req.headers, throw: false });
	const headers: Record<string, string> = {};
	for (const [k, v] of Object.entries(res.headers ?? {})) headers[k.toLowerCase()] = String(v);
	let text = "";
	try {
		text = res.text;
	} catch {
		text = "";
	}
	return { status: res.status, headers, text };
};

let sqlPromise: Promise<SqlJsStatic> | null = null;

/** 로컬 DB 의존성 — 데스크톱에서만 만들어진다. 모바일이면 null */
export function desktopLocalDeps(): LocalDbDeps | null {
	if (!Platform.isDesktopApp) return null;
	return {
		readDb: async (libraryPath) => {
			// eslint-disable-next-line @typescript-eslint/no-var-requires
			const fs = require("fs") as typeof import("fs");
			// eslint-disable-next-line @typescript-eslint/no-var-requires
			const path = require("path") as typeof import("path");
			const os = require("os") as typeof import("os");
			const expanded = libraryPath.startsWith("~") ? path.join(os.homedir(), libraryPath.slice(1)) : libraryPath;
			const file = expanded.endsWith("metadata.db") ? expanded : path.join(expanded, "metadata.db");
			const buf = await fs.promises.readFile(file);
			return new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength);
		},
		loadSql: () => {
			// 로컬 모드를 처음 쓸 때만 WASM을 초기화한다
			sqlPromise ??= (async () => {
				const [{ default: initSqlJs }, { default: wasmBinary }] = await Promise.all([
					import("sql.js/dist/sql-wasm-browser.js"),
					import("sql.js/dist/sql-wasm-browser.wasm"),
				]);
				return (initSqlJs as unknown as (cfg: object) => Promise<SqlJsStatic>)({ wasmBinary });
			})();
			return sqlPromise;
		},
	};
}
