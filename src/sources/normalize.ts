import type { CalibreHighlight, CalibreUserType, SourceKind } from "../models";

/**
 * Calibre annot_data(JSON) 한 건을 공통 형식으로 바꾼다.
 * 확인한 원본 구조 (calibre/src/pyj/read_book/annotations.pyj):
 *   { type: "highlight", uuid, timestamp, highlighted_text, notes?,
 *     start_cfi, end_cfi, style: {type, kind, which, ...},
 *     spine_name, spine_index, toc_family_titles?, removed? }
 * 삭제된 Highlight는 removed: true 인 "뼈대"로 남아 있으므로 걸러낸다.
 */
export function normalizeHighlight(
	raw: unknown,
	ctx: { bookId: number; format: string; source: SourceKind; userType: CalibreUserType; user: string },
): CalibreHighlight | null {
	if (!raw || typeof raw !== "object") return null;
	const a = raw as Record<string, unknown>;
	if (typeof a.type !== "string" || a.type.toLowerCase() !== "highlight") return null;
	if (a.removed) return null;
	const uuid = typeof a.uuid === "string" ? a.uuid : "";
	const text = typeof a.highlighted_text === "string" ? a.highlighted_text : "";
	if (!uuid || !text) return null;

	const style = a.style && typeof a.style === "object" ? (a.style as Record<string, unknown>) : undefined;
	const notes = typeof a.notes === "string" && a.notes.trim() ? a.notes : undefined;
	const toc = Array.isArray(a.toc_family_titles)
		? (a.toc_family_titles as unknown[]).filter((x): x is string => typeof x === "string" && x.length > 0)
		: [];

	return {
		uuid,
		bookId: ctx.bookId,
		format: ctx.format.toUpperCase(),
		text,
		notes,
		color: styleName(style),
		style,
		chapterPath: toc,
		spineIndex: typeof a.spine_index === "number" ? a.spine_index : undefined,
		startCfi: typeof a.start_cfi === "string" ? a.start_cfi : undefined,
		endCfi: typeof a.end_cfi === "string" ? a.end_cfi : undefined,
		timestamp: typeof a.timestamp === "string" ? a.timestamp : new Date(0).toISOString(),
		source: ctx.source,
		userType: ctx.userType,
		user: ctx.user,
	};
}

/** style이 없으면 Calibre 기본값(노란색)으로 본다 */
function styleName(style?: Record<string, unknown>): string {
	if (!style) return "yellow";
	if (typeof style.which === "string") return style.which;
	if (typeof style.name === "string") return style.name;
	return "custom";
}

/** 여러 소스의 Highlight를 uuid로 합친다. 같은 uuid면 timestamp가 최신인 쪽을 남긴다. */
export function mergeHighlights(...lists: CalibreHighlight[][]): CalibreHighlight[] {
	const map = new Map<string, CalibreHighlight>();
	for (const list of lists) {
		for (const h of list) {
			const prev = map.get(h.uuid);
			if (!prev || h.timestamp > prev.timestamp) map.set(h.uuid, h);
		}
	}
	return [...map.values()].sort(compareReadingOrder);
}

/** 책 안 순서: spine_index → start_cfi → 시간 */
export function compareReadingOrder(a: CalibreHighlight, b: CalibreHighlight): number {
	const sa = a.spineIndex ?? Number.MAX_SAFE_INTEGER;
	const sb = b.spineIndex ?? Number.MAX_SAFE_INTEGER;
	if (sa !== sb) return sa - sb;
	const ca = cfiKey(a.startCfi);
	const cb = cfiKey(b.startCfi);
	for (let i = 0; i < Math.max(ca.length, cb.length); i++) {
		const d = (ca[i] ?? -1) - (cb[i] ?? -1);
		if (d !== 0) return d;
	}
	return a.timestamp.localeCompare(b.timestamp);
}

/** "/4/2/8/1:120" → [4, 2, 8, 1, 120] (대략적인 정렬용) */
function cfiKey(cfi?: string): number[] {
	if (!cfi) return [];
	return (cfi.match(/\d+/g) ?? []).map(Number);
}
