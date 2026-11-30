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


/**
 * Calibre가 기억하는 서재 위치 (데스크톱 전용).
 * Calibre 설정 파일 global.py.json의 library_path (calibre/utils/config_base.py),
 * 없으면 흔한 기본 위치를 확인한다. metadata.db가 있는 폴더만 돌려준다.
 */
export async function findCalibreLibrary(): Promise<string | null> {
	if (!Platform.isDesktopApp) return null;
	const [fs, path, os] = await Promise.all([import("fs"), import("path"), import("os")]);
	const home = os.homedir();
	const exists = (p: string) => fs.promises.access(p).then(() => true, () => false);

	// Calibre 설정 폴더 (calibre/constants.py 규칙)
	const configDirs: string[] = [];
	if (process.env.CALIBRE_CONFIG_DIRECTORY) configDirs.push(process.env.CALIBRE_CONFIG_DIRECTORY);
	if (process.platform === "darwin") configDirs.push(path.join(home, "Library", "Preferences", "calibre"));
	else if (process.platform === "win32") configDirs.push(path.join(process.env.APPDATA ?? path.join(home, "AppData", "Roaming"), "calibre"));
	else configDirs.push(path.join(process.env.XDG_CONFIG_HOME ?? path.join(home, ".config"), "calibre"));

	const candidates: string[] = [];
	for (const dir of configDirs) {
		try {
			const raw = await fs.promises.readFile(path.join(dir, "global.py.json"), "utf8");
			const lib = (JSON.parse(raw) as { library_path?: unknown }).library_path;
			if (typeof lib === "string" && lib) candidates.push(lib);
		} catch {
			// 설정 파일이 없으면 기본 위치로
		}
	}
	candidates.push(path.join(home, "Calibre Library"), path.join(home, "Documents", "Calibre Library"));
	for (const c of candidates) if (await exists(path.join(c, "metadata.db"))) return c;
	return null;
}

/**
 * Finder(탐색기)를 열어 Calibre 서재 폴더 안의 metadata.db를 고르게 한다.
 * 폴더 선택 창은 서재 안의 파일을 전부 훑어서 큰 서재에서 느리므로, 파일 하나를 고르는 방식을 쓴다.
 * 돌려주는 값: { folder: 그 파일이 있는 폴더, isMetadataDb: 고른 파일이 metadata.db인지 }
 */
export function pickCalibreLibrary(): Promise<{ folder: string; isMetadataDb: boolean } | null> {
	if (!Platform.isDesktopApp) return Promise.resolve(null);
	return new Promise((resolve) => {
		const input = activeDocument.body.createEl("input", { type: "file", attr: { accept: ".db" } });
		input.addClass("excalibre-hidden");
		input.addEventListener("change", () => {
			const file = input.files?.[0];
			input.remove();
			if (!file) return resolve(null);
			void filePath(file).then(async (full) => {
				if (!full) return resolve(null);
				const path = await import("path");
				resolve({ folder: path.dirname(full), isMetadataDb: path.basename(full).toLowerCase() === "metadata.db" });
			});
		});
		input.addEventListener("cancel", () => {
			input.remove();
			resolve(null);
		});
		input.click();
	});
}

/** 고른 파일의 실제 경로. Electron 32부터 File.path가 없어져 webUtils를 먼저 쓴다 */
async function filePath(file: File): Promise<string | null> {
	try {
		const electron = await import("electron");
		const p = electron.webUtils?.getPathForFile(file);
		if (p) return p;
	} catch {
		// 아래의 예전 방식으로
	}
	const legacy = (file as File & { path?: string }).path;
	return legacy || null;
}
