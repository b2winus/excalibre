/**
 * ExCalibre 공통 데이터 모델.
 * 어떤 소스(서버/로컬 DB)에서 왔든 이 형태로 맞춘 뒤 노트 작성기에 넘긴다.
 */

export type SourceKind = "server" | "local";

/** Calibre가 Highlight를 저장하는 사용자 구분 (annotations.user_type) */
export type CalibreUserType = "web" | "local";

export interface CalibreBook {
	id: number;
	uuid?: string;
	title: string;
	authors: string[];
	/** identifiers 중 isbn (Bookdrop 연결용) */
	isbn?: string;
	/** 대문자 포맷 목록, 예: ["EPUB", "PDF"] */
	formats: string[];
}

export interface CalibreHighlight {
	/** Calibre가 부여한 Highlight 고유 ID — 중복 제거 키 */
	uuid: string;
	bookId: number;
	format: string;
	text: string;
	notes?: string;
	/** 내장 색 이름(yellow, green, blue, red, purple 등) 또는 사용자 정의 스타일 이름 */
	color?: string;
	/** 원본 style 객체 (사용자 정의 스타일 대응용) */
	style?: Record<string, unknown>;
	/** 목차 경로: ["2부", "5장 제목"] */
	chapterPath: string[];
	spineIndex?: number;
	startCfi?: string;
	endCfi?: string;
	/** ISO 8601 (UTC) */
	timestamp: string;
	source: SourceKind;
	userType: CalibreUserType;
	user: string;
}

export interface LibraryInfo {
	libraries: Record<string, string>; // id -> 표시 이름
	defaultLibrary?: string;
}

export interface ConnectionReport {
	ok: boolean;
	source: SourceKind;
	message: string;
	libraries?: LibraryInfo;
	bookCount?: number;
}
