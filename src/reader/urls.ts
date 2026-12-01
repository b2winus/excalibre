import type { CalibreBook, CalibreHighlight } from "../models";

/**
 * Calibre 웹 화면 주소 만들기.
 * Calibre는 # 뒤의 key=value&... 를 decodeURIComponent로 읽는다 (pyj/utils.pyj parse_url_params).
 */

export function trimBase(serverUrl: string): string {
	return serverUrl.trim().replace(/\/+$/, "");
}

function hash(params: Record<string, string | undefined>): string {
	return Object.entries(params)
		.filter((e): e is [string, string] => !!e[1])
		.map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`)
		.join("&");
}

/** 서재 첫 화면 */
export function libraryHomeUrl(serverUrl: string, libraryId?: string): string {
	const base = trimBase(serverUrl);
	return libraryId ? `${base}/#${hash({ library_id: libraryId })}` : `${base}/`;
}

/**
 * 책 한 권을 웹 리더로 바로 열기 (pyj/book_list/router.pyj open_book 와 같은 형식).
 * at.bookpos(epubcfi)를 주면 그 위치에서 연다 (pyj/read_book/highlights.pyj link_to_epubcfi).
 */
export function bookReaderUrl(
	serverUrl: string,
	book: CalibreBook,
	libraryId?: string,
	at?: { fmt?: string; bookpos?: string },
): string {
	return `${trimBase(serverUrl)}/#${hash({
		book_id: String(book.id),
		fmt: at?.fmt || pickReadableFormat(book.formats),
		library_id: libraryId,
		mode: "read_book",
		bookpos: at?.bookpos,
	})}`;
}

/** Highlight 위치 — Calibre와 같은 계산 (pyj/read_book/annotations.pyj cfi_for_highlight) */
export function highlightCfi(h: Pick<CalibreHighlight, "spineIndex" | "startCfi">): string | undefined {
	if (h.spineIndex === undefined || !h.startCfi) return undefined;
	return `epubcfi(/${2 * (h.spineIndex + 1)}${h.startCfi})`;
}

/** 링크용 인코딩 — 괄호까지 바꿔야 마크다운 링크 [..](..) 가 깨지지 않는다 */
function linkSafe(s: string): string {
	return encodeURIComponent(s).replace(/\(/g, "%28").replace(/\)/g, "%29");
}

/** 노트의 "책에서 보기" → ExCalibre 서재 창에서 그 위치 (obsidian://excalibre 핸들러가 연다) */
export function readerHighlightLink(h: CalibreHighlight, libraryId?: string): string | undefined {
	const cfi = highlightCfi(h);
	if (!cfi) return undefined;
	const q = [`book=${h.bookId}`, `fmt=${linkSafe(h.format)}`, `cfi=${linkSafe(cfi)}`];
	if (libraryId) q.push(`lib=${linkSafe(libraryId)}`);
	return `obsidian://excalibre?${q.join("&")}`;
}

/** 노트의 "책에서 보기" → Calibre 앱(데스크톱 뷰어)에서 그 위치. '_'는 Calibre에서 지금 열린 서재 (calibre/gui2/ui.py) */
export function calibreAppHighlightLink(h: CalibreHighlight): string | undefined {
	const cfi = highlightCfi(h);
	if (!cfi) return undefined;
	return `calibre://view-book/_/${h.bookId}/${linkSafe(h.format)}?open_at=${linkSafe(cfi)}`;
}

/** 웹 리더가 읽을 수 있는 포맷 우선순위 */
export function pickReadableFormat(formats: string[]): string {
	const order = ["EPUB", "KEPUB", "AZW3", "MOBI", "FB2", "DOCX", "HTMLZ", "TXT", "PDF", "CBZ", "CBR"];
	return order.find((f) => formats.includes(f)) ?? formats[0] ?? "EPUB";
}
