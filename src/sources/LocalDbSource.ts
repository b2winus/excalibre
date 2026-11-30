import type { Database, SqlJsStatic } from "sql.js";
import type { CalibreBook, CalibreHighlight, CalibreUserType, ConnectionReport } from "../models";
import { type CalibreSource, SourceError } from "./CalibreSource";
import { mergeHighlights, normalizeHighlight } from "./normalize";
import type { BookHighlights } from "./ServerSource";

export interface LocalDbSourceOptions {
	/** Calibre 서재 폴더 (metadata.db가 들어 있는 폴더) */
	libraryPath: string;
	/** 가져올 사용자 구분. 기본: 둘 다 */
	userTypes?: CalibreUserType[];
}

export interface LocalDbDeps {
	/** metadata.db 바이트를 통째로 읽어 온다 (= 임시 사본). 데스크톱에서만 주입된다. */
	readDb: (libraryPath: string) => Promise<Uint8Array>;
	/** sql.js 초기화 — 처음 쓸 때만 불러오도록 지연 로딩 */
	loadSql: () => Promise<SqlJsStatic>;
	/** metadata.db 수정 시각(ms). 있으면 바뀌었을 때만 다시 읽는다 — 자동 가져오기 중 큰 파일을 계속 읽지 않도록 */
	statDb?: (libraryPath: string) => Promise<number>;
}

/**
 * 방식 B — metadata.db 직접 읽기 (데스크톱 전용, 읽기 전용).
 * 파일을 메모리로 복사한 뒤 그 사본을 열기 때문에 Calibre가 실행 중이어도
 * 원본 DB를 잠그거나 바꾸지 않는다. 대신 읽은 순간의 스냅샷이다.
 *
 * annotations 테이블 (schema_upgrades.py 기준):
 *   book, format, user_type('local'|'web'), user('viewer'|서버 사용자),
 *   timestamp, annot_id, annot_type, annot_data(JSON), searchable_text
 */
export class LocalDbSource implements CalibreSource {
	readonly kind = "local" as const;
	private db: Database | null = null;
	private loadedAt = 0;
	private loadedMtime = -1;

	constructor(private deps: LocalDbDeps, private opts: LocalDbSourceOptions) {}

	/** 파일이 바뀌었으면 다시 읽는다 (수정 시각을 모르면 30초마다) */
	private async open(): Promise<Database> {
		if (this.db) {
			if (this.deps.statDb) {
				const mtime = await this.deps.statDb(this.opts.libraryPath).catch(() => -1);
				if (mtime === this.loadedMtime && mtime !== -1) return this.db;
			} else if (Date.now() - this.loadedAt < 30_000) {
				return this.db;
			}
		}
		this.dispose();
		if (!this.opts.libraryPath.trim()) {
			throw new SourceError("Calibre 서재 폴더가 설정되지 않았습니다.", "설정에서 metadata.db가 있는 폴더를 지정하세요.");
		}
		let bytes: Uint8Array;
		try {
			bytes = await this.deps.readDb(this.opts.libraryPath);
		} catch {
			throw new SourceError(
				`metadata.db를 읽을 수 없습니다: ${this.opts.libraryPath}`,
				"Calibre 서재 폴더 경로를 확인하세요 (예: ~/Calibre Library).",
			);
		}
		const SQL = await this.deps.loadSql();
		try {
			this.db = new SQL.Database(bytes);
			this.db.exec("SELECT count(*) FROM books");
		} catch {
			this.dispose();
			throw new SourceError("Calibre 데이터베이스가 아니거나 손상된 파일입니다.");
		}
		this.loadedAt = Date.now();
		this.loadedMtime = this.deps.statDb ? await this.deps.statDb(this.opts.libraryPath).catch(() => -1) : -1;
		return this.db;
	}

	private rows<T = Record<string, unknown>>(db: Database, sql: string, params: (string | number)[] = []): T[] {
		const stmt = db.prepare(sql);
		try {
			stmt.bind(params);
			const out: T[] = [];
			while (stmt.step()) out.push(stmt.getAsObject() as T);
			return out;
		} finally {
			stmt.free();
		}
	}

	async testConnection(): Promise<ConnectionReport> {
		try {
			const db = await this.open();
			const [{ n }] = this.rows<{ n: number }>(db, "SELECT count(*) AS n FROM books");
			const hasAnnot = this.rows(db, "SELECT name FROM sqlite_master WHERE type='table' AND name='annotations'").length > 0;
			if (!hasAnnot) {
				return { ok: false, source: "local", message: "annotations 테이블이 없습니다. Calibre 5.0 이상에서 만든 서재가 필요합니다." };
			}
			const counts = this.rows<{ user_type: string; user: string; n: number }>(
				db,
				"SELECT user_type, user, count(*) AS n FROM annotations WHERE annot_type='highlight' GROUP BY user_type, user",
			);
			const summary = counts.map((c) => `${c.user_type}/${c.user}: ${c.n}`).join(", ") || "하이라이트 없음";
			return { ok: true, source: "local", message: `로컬 DB 연결 성공 · 책 ${n}권 · ${summary}`, bookCount: n };
		} catch (e) {
			return { ok: false, source: "local", message: e instanceof SourceError ? `${e.message}${e.hint ? " — " + e.hint : ""}` : String(e) };
		}
	}

	async searchBooks(query: string, limit = 30): Promise<CalibreBook[]> {
		const db = await this.open();
		const q = query.trim();
		const ids = q
			? this.rows<{ id: number }>(
					db,
					`SELECT DISTINCT b.id FROM books b
					 LEFT JOIN books_authors_link l ON l.book = b.id
					 LEFT JOIN authors a ON a.id = l.author
					 WHERE b.title LIKE ? OR a.name LIKE ?
					 ORDER BY b.title LIMIT ?`,
					[`%${q}%`, `%${q}%`, limit],
				)
			: this.rows<{ id: number }>(db, "SELECT id FROM books ORDER BY last_modified DESC LIMIT ?", [limit]);
		return ids.map((r) => this.bookById(db, r.id)).filter((b): b is CalibreBook => !!b);
	}

	async getBook(bookId: number): Promise<CalibreBook | null> {
		return this.bookById(await this.open(), bookId);
	}

	private bookById(db: Database, id: number): CalibreBook | null {
		const b = this.rows<{ id: number; title: string; uuid: string | null }>(db, "SELECT id, title, uuid FROM books WHERE id = ?", [id])[0];
		if (!b) return null;
		const authors = this.rows<{ name: string }>(
			db,
			"SELECT a.name FROM authors a JOIN books_authors_link l ON l.author = a.id WHERE l.book = ? ORDER BY l.id",
			[id],
		).map((r) => r.name.replace(/\|/g, ","));
		const isbn = this.rows<{ val: string }>(db, "SELECT val FROM identifiers WHERE book = ? AND type = 'isbn'", [id])[0]?.val;
		const formats = this.rows<{ format: string }>(db, "SELECT format FROM data WHERE book = ?", [id]).map((r) => r.format.toUpperCase());
		return { id: b.id, uuid: b.uuid ?? undefined, title: b.title, authors, isbn, formats };
	}

	private annotRows(db: Database, bookId: number) {
		const types = this.opts.userTypes?.length ? this.opts.userTypes : (["local", "web"] as CalibreUserType[]);
		const placeholders = types.map(() => "?").join(",");
		return this.rows<{ format: string; user_type: string; user: string; annot_data: string }>(
			db,
			`SELECT format, user_type, user, annot_data FROM annotations
			 WHERE book = ? AND annot_type = 'highlight' AND user_type IN (${placeholders})`,
			[bookId, ...types],
		);
	}

	async getRawAnnotations(book: CalibreBook): Promise<unknown> {
		const db = await this.open();
		return this.annotRows(db, book.id).map((r) => ({ ...r, annot_data: safeParse(r.annot_data) }));
	}

	async getHighlights(book: CalibreBook): Promise<CalibreHighlight[]> {
		const db = await this.open();
		const out: CalibreHighlight[] = [];
		for (const r of this.annotRows(db, book.id)) {
			const h = normalizeHighlight(safeParse(r.annot_data), {
				bookId: book.id,
				format: r.format,
				source: "local",
				userType: r.user_type === "web" ? "web" : "local",
				user: r.user,
			});
			if (h) out.push(h);
		}
		// 데스크톱 뷰어가 서버 사용자와 동기화하면 같은 uuid가 local/web 두 줄로 저장된다
		return mergeHighlights(out);
	}

	/** 서재 전체에서 하이라이트가 있는 책 (쿼리 한 번) */
	async scanHighlights(onProgress?: (done: number, total: number) => void): Promise<Map<number, BookHighlights>> {
		const db = await this.open();
		const types = this.opts.userTypes?.length ? this.opts.userTypes : (["local", "web"] as CalibreUserType[]);
		const rows = this.rows<{ book: number; format: string; user_type: string; user: string; annot_data: string }>(
			db,
			`SELECT book, format, user_type, user, annot_data FROM annotations
			 WHERE annot_type = 'highlight' AND user_type IN (${types.map(() => "?").join(",")})`,
			types,
		);
		const grouped = new Map<number, CalibreHighlight[]>();
		for (const r of rows) {
			const h = normalizeHighlight(safeParse(r.annot_data), {
				bookId: r.book,
				format: r.format,
				source: "local",
				userType: r.user_type === "web" ? "web" : "local",
				user: r.user,
			});
			if (!h) continue;
			if (!grouped.has(r.book)) grouped.set(r.book, []);
			grouped.get(r.book)!.push(h);
		}
		const out = new Map<number, BookHighlights>();
		let done = 0;
		for (const [id, hs] of grouped) {
			const book = this.bookById(db, id);
			if (book) out.set(id, { book, highlights: mergeHighlights(hs) });
			onProgress?.(++done, grouped.size);
		}
		return out;
	}

	/**
	 * sinceSec(초) 이후에 만들거나 고친 하이라이트가 있는 책 ID들과, 그중 가장 최근 시각.
	 * annotations.timestamp는 하이라이트 자체의 시각(초)이다 (calibre/db/cache.py merge_annotations_for_book).
	 */
	async highlightsChangedSince(sinceSec: number): Promise<{ bookIds: number[]; latestSec: number }> {
		const db = await this.open();
		const types = this.opts.userTypes?.length ? this.opts.userTypes : (["local", "web"] as CalibreUserType[]);
		const rows = this.rows<{ book: number; ts: number }>(
			db,
			`SELECT book, max(timestamp) AS ts FROM annotations
			 WHERE annot_type = 'highlight' AND timestamp > ? AND user_type IN (${types.map(() => "?").join(",")})
			 GROUP BY book ORDER BY ts DESC LIMIT 5`,
			[sinceSec, ...types],
		);
		return { bookIds: rows.map((r) => r.book), latestSec: rows.reduce((m, r) => Math.max(m, r.ts), sinceSec) };
	}

	dispose() {
		this.db?.close();
		this.db = null;
	}
}

function safeParse(s: string): unknown {
	try {
		return JSON.parse(s);
	} catch {
		return null;
	}
}
