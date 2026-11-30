import { Platform, requestUrl } from "obsidian";
import type { SqlJsStatic } from "sql.js";
import type { Fetcher } from "./http/client";
import type { LocalDbDeps } from "./sources/LocalDbSource";

/** Obsidian requestUrl 기반 Fetcher — CORS 제한이 없고 모바일에서도 동작한다 */
export const obsidianFetcher: Fetcher = async (req) => {
	const res = await requestUrl({ url: req.url, method: req.method ?? "GET", headers: req.headers, throw: false });
	const headers: Record<string, string> = {};
	for (const [k, v] of Object.entries(res.headers ?? {})) headers[k.toLowerCase()] = String(v);
	return { status: res.status, headers, text: readText(res), bytes: readBytes(res) };
};

function readBytes(res: { arrayBuffer: ArrayBuffer }): ArrayBuffer | undefined {
	try {
		return res.arrayBuffer;
	} catch {
		return undefined;
	}
}

/** 본문이 텍스트가 아니면(빈 응답 등) res.text 접근이 예외를 던질 수 있다 */
function readText(res: { text: string }): string {
	try {
		return res.text;
	} catch {
		return "";
	}
}

let sqlPromise: Promise<SqlJsStatic> | null = null;

/**
 * 로컬 DB 의존성 — 데스크톱 앱에서만 만들어진다. 모바일이면 null.
 * Node 모듈(fs, path, os)은 이 안에서만 동적 import 하므로 모바일에서는 불러오지 않는다.
 */
export function desktopLocalDeps(): LocalDbDeps | null {
	if (!Platform.isDesktopApp) return null;

	/** "~/Calibre Library" 같은 서재 폴더 → metadata.db 전체 경로 */
	const dbFile = async (libraryPath: string): Promise<string> => {
		const [path, os] = await Promise.all([import("path"), import("os")]);
		const expanded = libraryPath.startsWith("~") ? path.join(os.homedir(), libraryPath.slice(1)) : libraryPath;
		return expanded.endsWith("metadata.db") ? expanded : path.join(expanded, "metadata.db");
	};

	return {
		readDb: async (libraryPath) => {
			const fs = await import("fs");
			const buf = await fs.promises.readFile(await dbFile(libraryPath));
			return new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength);
		},
		statDb: async (libraryPath) => {
			const fs = await import("fs");
			return (await fs.promises.stat(await dbFile(libraryPath))).mtimeMs;
		},
		loadSql: () => {
			// 로컬 모드를 처음 쓸 때만 WASM을 초기화한다
			sqlPromise ??= (async () => {
				const [{ default: initSqlJs }, { default: wasmBinary }] = await Promise.all([
					import("sql.js/dist/sql-wasm-browser.js"),
					import("sql.js/dist/sql-wasm-browser.wasm"),
				]);
				return initSqlJs({ wasmBinary });
			})();
			return sqlPromise;
		},
	};
}

