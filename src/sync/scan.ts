import type { BookHighlights, ServerSource } from "../sources/ServerSource";
import type { LocalDbSource } from "../sources/LocalDbSource";
import type { SourceMode } from "../sources/resolveSource";
import { mergeHighlights } from "../sources/normalize";
import { t } from "../i18n";

export interface ScanOptions {
	mode: SourceMode;
	server: ServerSource | null;
	local: LocalDbSource | null;
	onProgress?: (done: number, total: number) => void;
	isCancelled?: () => boolean;
}

/** 서재 전체에서 Highlight가 있는 책 — 가져오기 방식 설정을 따른다 */
export async function scanLibrary(o: ScanOptions): Promise<BookHighlights[]> {
	const { mode, server, local, onProgress, isCancelled } = o;
	let result: Map<number, BookHighlights>;

	if (mode === "server") {
		if (!server) throw new Error(t("err.noServerUrl"));
		result = await server.scanHighlights(onProgress, isCancelled);
	} else if (mode === "local") {
		if (!local) throw new Error(t("err.noLocalPath"));
		result = await local.scanHighlights(onProgress);
	} else if (mode === "both") {
		const [a, b] = await Promise.all([
			server ? server.scanHighlights(onProgress, isCancelled).catch(() => new Map<number, BookHighlights>()) : new Map<number, BookHighlights>(),
			local ? local.scanHighlights().catch(() => new Map<number, BookHighlights>()) : new Map<number, BookHighlights>(),
		]);
		result = new Map(a);
		for (const [id, entry] of b) {
			const prev = result.get(id);
			result.set(id, prev ? { book: prev.book, highlights: mergeHighlights(prev.highlights, entry.highlights) } : entry);
		}
	} else {
		// 자동: 서버 먼저, 안 되면 로컬
		try {
			if (!server) throw new Error("no server");
			result = await server.scanHighlights(onProgress, isCancelled);
		} catch (e) {
			if (!local) throw e;
			result = await local.scanHighlights(onProgress);
		}
	}
	return [...result.values()].filter((e) => e.highlights.length > 0);
}
