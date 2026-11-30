import type { CalibreBook } from "../models";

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

/** 책 한 권을 웹 리더로 바로 열기 (pyj/book_list/router.pyj open_book 와 같은 형식) */
export function bookReaderUrl(serverUrl: string, book: CalibreBook, libraryId?: string): string {
	return `${trimBase(serverUrl)}/#${hash({
		book_id: String(book.id),
		fmt: pickReadableFormat(book.formats),
		library_id: libraryId,
		mode: "read_book",
	})}`;
}

/** 웹 리더가 읽을 수 있는 포맷 우선순위 */
export function pickReadableFormat(formats: string[]): string {
	const order = ["EPUB", "KEPUB", "AZW3", "MOBI", "FB2", "DOCX", "HTMLZ", "TXT", "PDF", "CBZ", "CBR"];
	return order.find((f) => formats.includes(f)) ?? formats[0] ?? "EPUB";
}
