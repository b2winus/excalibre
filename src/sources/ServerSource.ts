import type { CalibreBook, CalibreHighlight, ConnectionReport, LibraryInfo } from "../models";
import { AuthClient, type Credentials, type Fetcher } from "../http/client";
import { type CalibreSource, SourceError } from "./CalibreSource";
import { normalizeHighlight } from "./normalize";
import { t } from "../i18n";

export interface ServerSourceOptions {
	baseUrl: string; // 예: http://192.168.0.10:8080
	libraryId?: string; // 비우면 서버 기본 서재
	credentials?: Credentials | null;
}

/**
 * 방식 A — Calibre Content Server (HTTP).
 * 사용하는 엔드포인트 (calibre 9.19 소스 기준, 비공개·비안정 API):
 *   GET /ajax/library-info
 *   GET /ajax/search/{library_id}?query=&num=&sort=
 *   GET /ajax/books/{library_id}?ids=1,2&category_urls=false
 *   GET /book-get-annotations/{library_id}/{id-FMT_id-FMT}
 *
 * 주의: book-get-annotations는 user_type='web' 이고 user=로그인 사용자(익명이면 '*')인
 * Highlight만 돌려준다. 데스크톱 뷰어(local) Highlight는 뷰어 설정에서
 * "콘텐츠 서버 사용자와 동기화"를 켜야 여기로 들어온다.
 */
export class ServerSource implements CalibreSource {
	readonly kind = "server" as const;
	private http: AuthClient;
	private base: string;
	private libraryId?: string;
	/** /interface-data/update 응답의 번역 데이터 해시 — 다음 요청부터 번역 데이터를 빼고 받는다 */
	private translationsHash = "";

	constructor(fetcher: Fetcher, private opts: ServerSourceOptions) {
		this.base = opts.baseUrl.replace(/\/+$/, "");
		this.libraryId = opts.libraryId?.trim() || undefined;
		const creds = opts.credentials?.username ? opts.credentials : null;
		this.http = new AuthClient(fetcher, creds);
	}

	private get user(): string {
		return this.opts.credentials?.username || "*";
	}

	private async json<T>(path: string): Promise<T> {
		let res;
		try {
			res = await this.http.get(this.base + path);
		} catch {
			throw new SourceError(
				t("err.cantConnect", { url: this.base }),
				t("err.cantConnect.hint"),
			);
		}
		if (res.status === 401) throw new SourceError(t("err.auth"), t("err.auth.hint"));
		if (res.status === 404) throw new SourceError(t("err.notFound", { path }), t("err.notFound.hint"));
		if (res.status >= 400) throw new SourceError(t("err.server", { status: res.status, path }));
		try {
			return JSON.parse(res.text) as T;
		} catch {
			throw new SourceError(t("err.notJson", { path }), t("err.notJson.hint"));
		}
	}

	async libraryInfo(): Promise<LibraryInfo> {
		const r = await this.json<{ library_map: Record<string, string>; default_library?: string }>("/ajax/library-info");
		return { libraries: r.library_map ?? {}, defaultLibrary: r.default_library };
	}

	/**
	 * 로그인한 사용자가 최근에 읽은 책 (Calibre가 책장을 넘길 때마다 기록, calibre/srv/code.py).
	 * 로그인하지 않았으면 Calibre가 기록하지 않으므로 빈 목록.
	 * epoch는 나노초(time_ns)라서 밀리초로 바꿔 돌려준다.
	 */
	async recentlyRead(): Promise<RecentlyRead[]> {
		if (!this.opts.credentials?.username) return [];
		const r = await this.interfaceData();
		return (r.recently_read_by_user ?? []).map((x) => ({
			libraryId: x.library_id,
			bookId: x.book_id,
			format: x.format,
			readAtMs: Math.floor(x.epoch / 1e6),
		}));
	}

	private async interfaceData(): Promise<RawInterfaceData> {
		const r = await this.json<RawInterfaceData>(`/interface-data/update/${enc(this.translationsHash || "none")}`);
		if (r.translations?.hash) this.translationsHash = r.translations.hash;
		return r;
	}

	/**
	 * 웹 리더에서 만든 Highlight가 Calibre에 저장될 수 있는지.
	 * 로그인 없는 서버는 기본이 '읽기 전용'이라, 웹 리더의 Highlight를 거부하고 브라우저 안에만 남긴다
	 * (calibre/srv/handler.py check_for_write_access). 그러면 ExCalibre가 가져올 Highlight가 없다.
	 * Calibre는 같은 규칙으로 metadata_writable_library_ids를 알려 준다 (calibre/srv/code.py).
	 */
	async webHighlightStatus(): Promise<WebHighlightStatus> {
		const lib = await this.lib();
		const r = await this.interfaceData();
		const writable = r.metadata_writable_library_ids;
		const loggedIn = !!r.username;
		if (!Array.isArray(writable)) return { canSave: true, loggedIn }; // 오래된 Calibre: 확인 불가 → 막지 않음
		return { canSave: writable.includes(lib), loggedIn };
	}

	/** 실제로 쓰는 서재 ID (설정이 비어 있으면 서버 기본 서재) */
	currentLibraryId(): Promise<string> {
		return this.lib();
	}

	private async lib(): Promise<string> {
		if (this.libraryId) return this.libraryId;
		const info = await this.libraryInfo();
		const id = info.defaultLibrary ?? Object.keys(info.libraries)[0];
		if (!id) throw new SourceError(t("err.noLibrary"));
		this.libraryId = id;
		return id;
	}

	async testConnection(): Promise<ConnectionReport> {
		try {
			const libraries = await this.libraryInfo();
			const lib = this.libraryId ?? libraries.defaultLibrary ?? Object.keys(libraries.libraries)[0];
			if (this.libraryId && !(this.libraryId in libraries.libraries)) {
				return { ok: false, source: "server", message: t("test.noLibraryOnServer", { id: this.libraryId }), libraries };
			}
			this.libraryId = lib;
			const s = await this.json<{ total_num: number }>(`/ajax/search/${enc(lib)}?num=0`);
			return {
				ok: true,
				source: "server",
				message: t("test.serverOk", { library: libraries.libraries[lib] ?? lib, n: s.total_num, user: this.user }),
				libraries,
				bookCount: s.total_num,
			};
		} catch (e) {
			return { ok: false, source: "server", message: describe(e) };
		}
	}

	async searchBooks(query: string, limit = 30): Promise<CalibreBook[]> {
		return (await this.browse(query, 0, limit)).books;
	}

	/**
	 * 서재 목록 한 쪽. 검색어가 없으면 최근에 추가·수정한 책부터, 있으면 제목 순.
	 * total은 전체 결과 수 (더 보기 버튼용).
	 */
	async browse(query: string, offset = 0, limit = 40): Promise<{ books: CalibreBook[]; total: number }> {
		const lib = await this.lib();
		const q = new URLSearchParams({
			query: query.trim(),
			num: String(limit),
			offset: String(offset),
			sort: query.trim() ? "title" : "last_modified",
			sort_order: query.trim() ? "asc" : "desc",
		});
		const s = await this.json<{ book_ids: number[]; total_num: number }>(`/ajax/search/${enc(lib)}?${q}`);
		const books = s.book_ids?.length ? await this.fetchBooks(lib, s.book_ids) : [];
		return { books, total: s.total_num ?? books.length };
	}

	/** 표지 썸네일 (없으면 null). 이미지 태그 대신 requestUrl로 받아야 로그인·http 주소에서도 보인다 */
	async thumbnail(bookId: number, width = 120, height = 180): Promise<ArrayBuffer | null> {
		const lib = await this.lib();
		try {
			const res = await this.http.get(`${this.base}/get/thumb/${bookId}_${width}_${height}/${enc(lib)}`);
			return res.status === 200 && res.bytes?.byteLength ? res.bytes : null;
		} catch {
			return null;
		}
	}

	async getBook(bookId: number): Promise<CalibreBook | null> {
		const lib = await this.lib();
		return (await this.fetchBooks(lib, [bookId]))[0] ?? null;
	}

	private async fetchBooks(lib: string, ids: number[]): Promise<CalibreBook[]> {
		const r = await this.json<Record<string, RawAjaxBook | null>>(
			`/ajax/books/${enc(lib)}?ids=${ids.join(",")}&category_urls=false`,
		);
		const out: CalibreBook[] = [];
		for (const id of ids) {
			const b = r[String(id)];
			if (!b) continue;
			out.push({
				id,
				uuid: b.uuid,
				title: b.title ?? t("err.untitled", { id }),
				authors: b.authors ?? [],
				isbn: b.identifiers?.isbn,
				formats: (b.formats ?? []).map((f) => f.toUpperCase()),
			});
		}
		return out;
	}

	async getRawAnnotations(book: CalibreBook): Promise<unknown> {
		const lib = await this.lib();
		const which = annotationKeys([book]);
		if (!which) return {};
		return this.json<Record<string, RawAnnotEntry>>(`/book-get-annotations/${enc(lib)}/${which}`);
	}

	async getHighlights(book: CalibreBook): Promise<CalibreHighlight[]> {
		const raw = (await this.getRawAnnotations(book)) as Record<string, RawAnnotEntry>;
		return this.parseAnnotations(raw).get(book.id) ?? [];
	}

	private parseAnnotations(raw: Record<string, RawAnnotEntry>): Map<number, CalibreHighlight[]> {
		const out = new Map<number, CalibreHighlight[]>();
		for (const [key, entry] of Object.entries(raw)) {
			const [idStr, format = ""] = key.split(":");
			const bookId = Number(idStr);
			for (const a of entry?.annotations_map?.highlight ?? []) {
				const h = normalizeHighlight(a, { bookId, format, source: "server", userType: "web", user: this.user });
				if (!h) continue;
				if (!out.has(bookId)) out.set(bookId, []);
				out.get(bookId)!.push(h);
			}
		}
		return out;
	}

	/**
	 * 서재 전체에서 Highlight가 있는 책을 찾는다.
	 * Calibre에는 "Highlight 있는 책 목록"을 주는 API가 없어서, 책 50권씩 묶어
	 * 메타데이터 1번 + Highlight 1번 요청한다 (1000권이면 요청 약 40번).
	 */
	async scanHighlights(onProgress?: (done: number, total: number) => void, isCancelled?: () => boolean): Promise<Map<number, BookHighlights>> {
		const lib = await this.lib();
		const all = await this.json<{ book_ids: number[] }>(`/ajax/search/${enc(lib)}?num=1000000&sort=id&sort_order=asc`);
		const ids = all.book_ids ?? [];
		const out = new Map<number, BookHighlights>();
		const BATCH = 50;
		for (let i = 0; i < ids.length; i += BATCH) {
			if (isCancelled?.()) break;
			const books = await this.fetchBooks(lib, ids.slice(i, i + BATCH));
			const which = annotationKeys(books);
			if (which) {
				const raw = await this.json<Record<string, RawAnnotEntry>>(`/book-get-annotations/${enc(lib)}/${which}`);
				for (const [bookId, hs] of this.parseAnnotations(raw)) {
					const book = books.find((b) => b.id === bookId);
					if (book && hs.length) out.set(bookId, { book, highlights: hs });
				}
			}
			onProgress?.(Math.min(i + BATCH, ids.length), ids.length);
		}
		return out;
	}
}

export interface BookHighlights {
	book: CalibreBook;
	highlights: CalibreHighlight[];
}

/**
 * book-get-annotations 요청용 "1-EPUB_2-PDF" 문자열.
 * Calibre가 '_'로 쪼개므로 ORIGINAL_EPUB 같은 포맷은 넣으면 요청이 깨진다 (calibre/srv/books.py).
 * 웹 리더는 그런 백업 포맷을 열지 않으니 빼도 Highlight가 빠지지 않는다.
 */
export function annotationKeys(books: CalibreBook[]): string {
	return books.flatMap((b) => b.formats.filter((f) => !f.includes("_") && !f.includes("-")).map((f) => `${b.id}-${f}`)).join("_");
}

export interface RecentlyRead {
	libraryId: string;
	bookId: number;
	format: string;
	readAtMs: number;
}
export interface WebHighlightStatus {
	/** 웹 리더 Highlight가 Calibre에 저장되는지 */
	canSave: boolean;
	loggedIn: boolean;
}
interface RawInterfaceData {
	username?: string | null;
	recently_read_by_user?: RawRecentlyRead[];
	metadata_writable_library_ids?: string[];
	translations?: { hash?: string };
}
interface RawRecentlyRead {
	library_id: string;
	book_id: number;
	format: string;
	epoch: number;
}
interface RawAjaxBook {
	uuid?: string;
	title?: string;
	authors?: string[];
	identifiers?: Record<string, string>;
	formats?: string[];
}
interface RawAnnotEntry {
	last_read_positions?: unknown[];
	annotations_map?: { highlight?: unknown[]; bookmark?: unknown[] };
}

const enc = encodeURIComponent;

export function describe(e: unknown): string {
	if (e instanceof SourceError) return e.hint ? `${e.message} — ${e.hint}` : e.message;
	return e instanceof Error ? e.message : String(e);
}
