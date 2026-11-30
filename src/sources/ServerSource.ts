import type { CalibreBook, CalibreHighlight, ConnectionReport, LibraryInfo } from "../models";
import { AuthClient, type Credentials, type Fetcher } from "../http/client";
import { type CalibreSource, SourceError } from "./CalibreSource";
import { normalizeHighlight } from "./normalize";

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
 * 하이라이트만 돌려준다. 데스크톱 뷰어(local) 하이라이트는 뷰어 설정에서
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
				`서버에 연결할 수 없습니다 (${this.base})`,
				"Calibre에서 '연결/공유 → 콘텐츠 서버 시작'이 켜져 있는지, 주소와 포트가 맞는지 확인하세요.",
			);
		}
		if (res.status === 401) throw new SourceError("인증 실패 (401)", "설정의 사용자 이름/비밀번호를 확인하세요.");
		if (res.status === 404) throw new SourceError(`찾을 수 없음 (404): ${path}`, "서재 ID가 맞는지 확인하세요.");
		if (res.status >= 400) throw new SourceError(`서버 오류 ${res.status}: ${path}`);
		try {
			return JSON.parse(res.text) as T;
		} catch {
			throw new SourceError(`JSON이 아닌 응답: ${path}`, "주소가 Calibre 콘텐츠 서버가 맞는지 확인하세요.");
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
		const r = await this.json<{ recently_read_by_user?: RawRecentlyRead[]; translations?: { hash?: string } }>(
			`/interface-data/update/${enc(this.translationsHash || "none")}`,
		);
		if (r.translations?.hash) this.translationsHash = r.translations.hash;
		return (r.recently_read_by_user ?? []).map((x) => ({
			libraryId: x.library_id,
			bookId: x.book_id,
			format: x.format,
			readAtMs: Math.floor(x.epoch / 1e6),
		}));
	}

	/** 실제로 쓰는 서재 ID (설정이 비어 있으면 서버 기본 서재) */
	currentLibraryId(): Promise<string> {
		return this.lib();
	}

	private async lib(): Promise<string> {
		if (this.libraryId) return this.libraryId;
		const info = await this.libraryInfo();
		const id = info.defaultLibrary ?? Object.keys(info.libraries)[0];
		if (!id) throw new SourceError("서버에 서재가 없습니다.");
		this.libraryId = id;
		return id;
	}

	async testConnection(): Promise<ConnectionReport> {
		try {
			const libraries = await this.libraryInfo();
			const lib = this.libraryId ?? libraries.defaultLibrary ?? Object.keys(libraries.libraries)[0];
			if (this.libraryId && !(this.libraryId in libraries.libraries)) {
				return { ok: false, source: "server", message: `서재 '${this.libraryId}'가 서버에 없습니다.`, libraries };
			}
			this.libraryId = lib;
			const s = await this.json<{ total_num: number }>(`/ajax/search/${enc(lib)}?num=0`);
			return {
				ok: true,
				source: "server",
				message: `서버 연결 성공 · 서재 '${libraries.libraries[lib] ?? lib}' · 책 ${s.total_num}권 · 사용자 ${this.user}`,
				libraries,
				bookCount: s.total_num,
			};
		} catch (e) {
			return { ok: false, source: "server", message: describe(e) };
		}
	}

	async searchBooks(query: string, limit = 30): Promise<CalibreBook[]> {
		const lib = await this.lib();
		const q = new URLSearchParams({
			query: query.trim(),
			num: String(limit),
			sort: query.trim() ? "title" : "last_modified",
			sort_order: query.trim() ? "asc" : "desc",
		});
		const s = await this.json<{ book_ids: number[] }>(`/ajax/search/${enc(lib)}?${q}`);
		if (!s.book_ids?.length) return [];
		return this.fetchBooks(lib, s.book_ids);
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
				title: b.title ?? `(제목 없음 #${id})`,
				authors: b.authors ?? [],
				isbn: b.identifiers?.isbn,
				formats: (b.formats ?? []).map((f) => f.toUpperCase()),
			});
		}
		return out;
	}

	async getRawAnnotations(book: CalibreBook): Promise<unknown> {
		const lib = await this.lib();
		if (!book.formats.length) return {};
		const which = book.formats.map((f) => `${book.id}-${f}`).join("_");
		return this.json<Record<string, RawAnnotEntry>>(`/book-get-annotations/${enc(lib)}/${which}`);
	}

	async getHighlights(book: CalibreBook): Promise<CalibreHighlight[]> {
		const raw = (await this.getRawAnnotations(book)) as Record<string, RawAnnotEntry>;
		const out: CalibreHighlight[] = [];
		for (const [key, entry] of Object.entries(raw)) {
			const format = key.split(":")[1] ?? "";
			for (const a of entry?.annotations_map?.highlight ?? []) {
				const h = normalizeHighlight(a, { bookId: book.id, format, source: "server", userType: "web", user: this.user });
				if (h) out.push(h);
			}
		}
		return out;
	}
}

export interface RecentlyRead {
	libraryId: string;
	bookId: number;
	format: string;
	readAtMs: number;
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
