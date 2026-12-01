import type { CalibreBook, CalibreHighlight, ConnectionReport, SourceKind } from "../models";

/**
 * 모든 Highlight 소스가 지켜야 하는 약속.
 * 동기화 엔진과 노트 작성기는 이 인터페이스만 알고, 데이터가 어디서 오는지는 모른다.
 */
export interface CalibreSource {
	readonly kind: SourceKind;

	/** 연결·권한·서재 확인. 예외를 던지지 않고 결과를 보고한다. */
	testConnection(): Promise<ConnectionReport>;

	/** 제목/저자 검색. query가 비면 최근 책 위주로 limit개. */
	searchBooks(query: string, limit?: number): Promise<CalibreBook[]>;

	getBook(bookId: number): Promise<CalibreBook | null>;

	/** 정규화된 Highlight (삭제된 것 제외) */
	getHighlights(book: CalibreBook): Promise<CalibreHighlight[]>;

	/** 디버그용: Calibre가 돌려준 원본 그대로 */
	getRawAnnotations(book: CalibreBook): Promise<unknown>;

	/** 정리 (DB 메모리 해제 등) */
	dispose?(): void;
}

export class SourceError extends Error {
	constructor(message: string, readonly hint?: string) {
		super(message);
		this.name = "SourceError";
	}
}
