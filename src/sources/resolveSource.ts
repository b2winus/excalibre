import type { CalibreBook, CalibreHighlight, ConnectionReport } from "../models";
import type { CalibreSource } from "./CalibreSource";
import { mergeHighlights } from "./normalize";
import { t } from "../i18n";

export type SourceMode = "auto" | "server" | "local" | "both";

export interface ResolveResult {
	source: CalibreSource | null;
	reports: ConnectionReport[];
}

/**
 * 설정 모드에 따라 실제로 쓸 소스를 고른다.
 *  - server / local : 그것만
 *  - auto : 서버 먼저, 실패하면 (데스크톱이면) 로컬 DB
 *  - both : 둘 다 되면 Highlight를 uuid로 합친다 (데스크톱 뷰어 + 웹 뷰어 전부)
 * makeLocal이 null이면 모바일이라 로컬 DB를 쓸 수 없다는 뜻이다.
 */
export async function resolveSource(
	mode: SourceMode,
	makeServer: () => CalibreSource,
	makeLocal: (() => CalibreSource) | null,
): Promise<ResolveResult> {
	const reports: ConnectionReport[] = [];

	const tryOne = async (make: () => CalibreSource) => {
		const s = make();
		const r = await s.testConnection();
		reports.push(r);
		if (!r.ok) s.dispose?.();
		return r.ok ? s : null;
	};

	if (mode === "server") return { source: await tryOne(makeServer), reports };
	if (mode === "local") {
		if (!makeLocal) {
			reports.push({ ok: false, source: "local", message: t("err.localDesktopOnly") });
			return { source: null, reports };
		}
		return { source: await tryOne(makeLocal), reports };
	}

	const server = await tryOne(makeServer);
	if (mode === "auto") {
		if (server || !makeLocal) return { source: server, reports };
		return { source: await tryOne(makeLocal), reports };
	}

	// both
	const local = makeLocal ? await tryOne(makeLocal) : null;
	if (server && local) return { source: new CombinedSource(server, local), reports };
	return { source: server ?? local, reports };
}

/** 책 검색은 첫 번째 소스, Highlight는 두 소스를 합친다. */
export class CombinedSource implements CalibreSource {
	readonly kind = "server" as const;
	constructor(private primary: CalibreSource, private secondary: CalibreSource) {}

	async testConnection(): Promise<ConnectionReport> {
		const [a, b] = await Promise.all([this.primary.testConnection(), this.secondary.testConnection()]);
		return { ok: a.ok || b.ok, source: "server", message: `${a.message}\n${b.message}`, bookCount: a.bookCount ?? b.bookCount };
	}
	searchBooks(q: string, limit?: number) {
		return this.primary.searchBooks(q, limit);
	}
	getBook(id: number) {
		return this.primary.getBook(id);
	}
	async getHighlights(book: CalibreBook): Promise<CalibreHighlight[]> {
		const [a, b] = await Promise.all([
			this.primary.getHighlights(book).catch(() => []),
			this.secondary.getHighlights(book).catch(() => []),
		]);
		return mergeHighlights(a, b);
	}
	async getRawAnnotations(book: CalibreBook): Promise<unknown> {
		const [a, b] = await Promise.all([
			this.primary.getRawAnnotations(book).catch((e) => ({ error: String(e) })),
			this.secondary.getRawAnnotations(book).catch((e) => ({ error: String(e) })),
		]);
		return { [this.primary.kind]: a, [this.secondary.kind]: b };
	}
	dispose() {
		this.primary.dispose?.();
		this.secondary.dispose?.();
	}
}
