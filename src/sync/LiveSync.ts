import type { CalibreBook, CalibreHighlight } from "../models";
import type { ServerSource } from "../sources/ServerSource";
import type { LocalDbSource } from "../sources/LocalDbSource";
import type { SourceMode } from "../sources/resolveSource";
import { mergeHighlights } from "../sources/normalize";
import { t } from "../i18n";

/** 노트 쓰기 결과 (Obsidian 쪽 NoteWriter가 돌려준다) */
export interface SyncWrite {
	added: number;
	/** Calibre에서 바뀐 메모·색을 반영한 수 */
	updated: number;
	notePath: string;
	created: boolean;
	/** Bookdrop 책 노트 안 섹션에 썼는지 */
	inBookNote?: boolean;
}

export interface LiveSyncDeps {
	server: () => ServerSource | null;
	local: () => LocalDbSource | null;
	mode: () => SourceMode;
	write: (book: CalibreBook, highlights: CalibreHighlight[]) => Promise<SyncWrite | null>;
	now?: () => number;
}

export interface SyncedBook {
	book: CalibreBook;
	write: SyncWrite;
	/** 어떻게 이 책을 읽고 있다고 알았는지 */
	via: DetectVia;
}

type DetectVia = "opened" | "recently-read" | "local-db" | "manual";

/** 직접 연 책은 이 시간 동안 "읽는 중"으로 본다 */
const OPENED_TTL_MS = 3 * 60 * 60 * 1000;
/** 서버의 최근 읽은 기록이 이보다 오래됐으면 지금 읽는 책이 아니다 */
const RECENT_WINDOW_MS = 15 * 60 * 1000;

/**
 * 읽는 동안 자동 가져오기.
 * 지금 읽고 있는 책을 세 가지 방법으로 찾고, 그 책의 새 Highlight를 노트에 덧붙인다.
 *  1. ExCalibre가 직접 연 책 (책 골라서 열기)
 *  2. 서버에 로그인했다면 Calibre의 '최근 읽은 책' 기록
 *  3. 데스크톱이면 metadata.db에서 방금 생긴 Highlight
 */
export class LiveSync {
	private opened: { book: CalibreBook; at: number } | null = null;
	private localSince: number | null = null;
	private busy = false;
	private books = new Map<number, CalibreBook>();
	/** 마지막으로 문제가 난 이유 (상태 표시용) */
	lastError: string | null = null;

	constructor(private deps: LiveSyncDeps) {}

	private now() {
		return this.deps.now?.() ?? Date.now();
	}

	/** 사용자가 ExCalibre로 직접 연 책 */
	noteOpened(book: CalibreBook) {
		this.opened = { book, at: this.now() };
		this.books.set(book.id, book);
	}

	/** 자동 가져오기를 (다시) 시작할 때 — 그 전에 만든 Highlight로 노트를 한꺼번에 만들지 않게 기준 시각을 잡는다 */
	reset() {
		this.localSince = null;
		this.lastError = null;
	}

	/** 한 번 확인. 이미 돌고 있으면 건너뛴다. */
	async tick(): Promise<SyncedBook[]> {
		if (this.busy) return [];
		this.busy = true;
		try {
			const active = await this.activeBooks();
			const out: SyncedBook[] = [];
			for (const [book, via] of active) {
				const r = await this.syncBook(book, via);
				if (r) out.push(r);
			}
			this.lastError = null;
			return out;
		} catch (e) {
			this.lastError = e instanceof Error ? e.message : String(e);
			return [];
		} finally {
			this.busy = false;
		}
	}

	/** 책 한 권을 지금 바로 가져오기 (버튼·명령용) */
	async syncBook(book: CalibreBook, via: DetectVia = "manual"): Promise<SyncedBook | null> {
		const highlights = await this.highlightsFor(book);
		const write = await this.deps.write(book, highlights);
		return write && (write.added > 0 || write.updated > 0) ? { book, write, via } : null;
	}

	/** 지금 읽는 중인 책들 (중복 없이, 많아야 5권) */
	async activeBooks(): Promise<Array<[CalibreBook, DetectVia]>> {
		const found = new Map<number, [CalibreBook, DetectVia]>();
		const now = this.now();

		if (this.opened && now - this.opened.at < OPENED_TTL_MS) found.set(this.opened.book.id, [this.opened.book, "opened"]);

		const server = this.deps.server();
		if (server && this.deps.mode() !== "local") {
			try {
				const lib = await server.currentLibraryId();
				const recent = (await server.recentlyRead())
					.filter((r) => r.libraryId === lib && now - r.readAtMs < RECENT_WINDOW_MS)
					.sort((a, b) => b.readAtMs - a.readAtMs)
					.slice(0, 3);
				for (const r of recent) {
					if (found.has(r.bookId)) continue;
					const b = await this.book(r.bookId);
					if (b) found.set(b.id, [b, "recently-read"]);
				}
			} catch {
				// 서버가 꺼져 있어도 로컬 DB 쪽은 계속 확인한다
			}
		}

		const local = this.deps.local();
		if (local && this.deps.mode() !== "server") {
			// 처음에는 1분 전부터 — 자동 가져오기를 켜기 전의 오래된 Highlight는 건드리지 않는다
			const since = this.localSince ?? Math.floor(now / 1000) - 60;
			const { bookIds, latestSec } = await local.highlightsChangedSince(since);
			this.localSince = Math.max(since, latestSec);
			for (const id of bookIds) {
				if (found.has(id)) continue;
				const b = await this.book(id);
				if (b) found.set(b.id, [b, "local-db"]);
			}
		}
		return [...found.values()].slice(0, 5);
	}

	private async book(id: number): Promise<CalibreBook | null> {
		const cached = this.books.get(id);
		if (cached) return cached;
		const server = this.deps.server();
		const local = this.deps.local();
		let b: CalibreBook | null = null;
		if (server && this.deps.mode() !== "local") b = await server.getBook(id).catch(() => null);
		if (!b && local) b = await local.getBook(id).catch(() => null);
		if (b) this.books.set(id, b);
		return b;
	}

	/** 설정한 가져오기 방식대로 Highlight를 모은다 */
	async highlightsFor(book: CalibreBook): Promise<CalibreHighlight[]> {
		const server = this.deps.server();
		const local = this.deps.local();
		switch (this.deps.mode()) {
			case "server":
				if (!server) throw new Error(t("err.noServerUrl"));
				return server.getHighlights(book);
			case "local":
				if (!local) throw new Error(t("err.noLocalPath"));
				return local.getHighlights(book);
			case "both": {
				const [a, b] = await Promise.all([
					server?.getHighlights(book).catch(() => []) ?? [],
					local?.getHighlights(book).catch(() => []) ?? [],
				]);
				return mergeHighlights(a, b);
			}
			default: {
				// 자동: 서버 먼저, 안 되면 로컬
				if (server) {
					try {
						return await server.getHighlights(book);
					} catch (e) {
						if (!local) throw e;
					}
				}
				if (local) return local.getHighlights(book);
				throw new Error(t("err.noSource"));
			}
		}
	}
}
