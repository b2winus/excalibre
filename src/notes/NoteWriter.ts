import { type App, TFile, normalizePath } from "obsidian";
import type { CalibreBook, CalibreHighlight } from "../models";
import { type NoteOptions, existingUuids, mergeIntoNote, renderNewNote, safeFileName } from "./format";
import { isbnsOf, normalizeIsbn } from "./isbn";
import { t } from "../i18n";

export interface WriteResult {
	file: TFile;
	added: CalibreHighlight[];
	/** Calibre에서 바뀐 메모·색을 반영해 다시 그린 Highlight */
	updated: CalibreHighlight[];
	created: boolean;
	/** 다른 플러그인(Bookdrop)의 책 노트 안 섹션에 썼는지 */
	inBookNote: boolean;
}

/** 노트를 찾는 조건 (API로도 공개) */
export interface NoteQuery {
	calibre_uuid?: string;
	calibre_id?: number;
	isbn?: string;
}

/**
 * 책마다 노트 하나를 만들고, 새 Highlight만 덧붙인다.
 * ISBN이 같은 Bookdrop 책 노트가 있으면 그 노트의 "## Calibre Highlight" 섹션에 쓴다.
 * 노트는 frontmatter의 calibre_uuid / calibre_id로 찾기 때문에, 사용자가 옮기거나 이름을 바꿔도 이어서 쓴다.
 */
export class NoteWriter {
	/** 방금 만든 노트는 메타데이터 색인에 늦게 잡히므로 직접 기억해 둔다 (중복 노트 방지) */
	private known = new Map<string, string>();

	constructor(
		private app: App,
		private folder: () => string,
		/** 노트 모양 (템플릿·링크·챕터 단계·메모 반영) — 설정에서 그때그때 읽는다 */
		private options: () => NoteOptions = () => ({}),
		/** ISBN이 같은 Bookdrop 책 노트에 모을지 */
		private useBookNotes: () => boolean = () => false,
	) {}

	private key(book: CalibreBook) {
		return book.uuid ? `uuid:${book.uuid}` : `id:${book.id}`;
	}

	findNote(book: CalibreBook): TFile | null {
		const bookNotes = this.useBookNotes();
		const remembered = this.known.get(this.key(book));
		if (remembered) {
			const f = this.app.vault.getAbstractFileByPath(remembered);
			// 설정을 끄면 책 노트(Bookdrop)는 기억에서도 쓰지 않는다 — 다시 시작한 뒤와 똑같이 동작하게
			const own = f instanceof TFile && this.app.metadataCache.getFileCache(f)?.frontmatter?.source === "calibre";
			if (f instanceof TFile && (bookNotes || own)) return f;
		}
		const f = this.query({ calibre_uuid: book.uuid, calibre_id: book.id, isbn: bookNotes ? book.isbn : undefined }, !bookNotes);
		if (f) this.known.set(this.key(book), f.path);
		return f;
	}

	/**
	 * 찾는 순서
	 *  1. ExCalibre 노트 (source: calibre + calibre_uuid / calibre_id)
	 *  2. 이미 Calibre Highlight를 받은 다른 노트 (calibre_uuid가 붙은 Bookdrop 노트)
	 *  3. ISBN이 같은 책 노트 (Bookdrop)
	 */
	query(q: NoteQuery, ownOnly = false): TFile | null {
		const files = this.app.vault.getMarkdownFiles();
		const fmOf = (f: TFile) => this.app.metadataCache.getFileCache(f)?.frontmatter;
		const matches = (fm: Record<string, unknown>) =>
			(q.calibre_uuid && fm.calibre_uuid === q.calibre_uuid) || (!q.calibre_uuid && q.calibre_id !== undefined && Number(fm.calibre_id) === q.calibre_id);
		let linked: TFile | null = null;
		for (const f of files) {
			const fm = fmOf(f);
			if (!fm || !matches(fm)) continue;
			if (fm.source === "calibre") return f;
			if (!ownOnly) linked ??= f;
		}
		if (linked) return linked;
		const isbn = normalizeIsbn(q.isbn);
		if (!isbn) return null;
		for (const f of files) {
			const fm = fmOf(f);
			if (fm && fm.source !== "calibre" && isbnsOf(fm).includes(isbn)) return f;
		}
		return null;
	}

	/** ExCalibre가 만든 노트가 아니면 (Bookdrop 노트) 섹션 안에만 쓴다 */
	private optionsFor(file: TFile): NoteOptions {
		const fm = this.app.metadataCache.getFileCache(file)?.frontmatter;
		const own = fm?.source === "calibre";
		return own ? this.options() : { ...this.options(), section: t("note.calibreSection") };
	}

	/** Bookdrop 노트에 처음 쓸 때 다음에 다시 찾을 수 있도록 calibre_uuid / calibre_id를 붙인다 */
	private async tagBookNote(file: TFile, book: CalibreBook) {
		const fm = this.app.metadataCache.getFileCache(file)?.frontmatter;
		if (fm?.source === "calibre") return;
		if ((book.uuid && fm?.calibre_uuid === book.uuid) || (!book.uuid && Number(fm?.calibre_id) === book.id)) return;
		await this.app.fileManager.processFrontMatter(file, (front: Record<string, unknown>) => {
			front.calibre_id = book.id;
			if (book.uuid) front.calibre_uuid = book.uuid;
		});
	}

	/** 이 책의 노트에 이미 들어간 Highlight uuid (노트가 없으면 빈 집합) */
	async importedUuids(book: CalibreBook): Promise<Set<string>> {
		const f = this.findNote(book);
		return f ? existingUuids(await this.app.vault.cachedRead(f)) : new Set();
	}

	/** 새 Highlight가 있을 때만 노트를 만들거나 고친다 */
	async write(book: CalibreBook, highlights: CalibreHighlight[]): Promise<WriteResult | null> {
		if (!highlights.length) return null;
		const existing = this.findNote(book);
		if (existing) {
			// 먼저 읽어 보고 바뀔 게 없으면 파일을 건드리지 않는다 (10초마다 확인해도 노트가 계속 수정되지 않게)
			const options = this.optionsFor(existing);
			const current = await this.app.vault.cachedRead(existing);
			if (mergeIntoNote(current, highlights, options, book).text === current) return null;
			let added: CalibreHighlight[] = [];
			let updated: CalibreHighlight[] = [];
			await this.app.vault.process(existing, (text) => {
				const r = mergeIntoNote(text, highlights, options, book);
				added = r.added;
				updated = r.updated;
				return r.text;
			});
			const inBookNote = !!options.section;
			if (inBookNote && added.length) await this.tagBookNote(existing, book);
			// 링크만 새로 붙은 경우는 조용히 (알림 없이) 끝낸다
			return added.length || updated.length ? { file: existing, added, updated, created: false, inBookNote } : null;
		}

		const { text, added } = renderNewNote(book, highlights, this.options());
		const dir = normalizePath(this.folder() || "ExCalibre");
		if (!this.app.vault.getAbstractFileByPath(dir)) await this.app.vault.createFolder(dir).catch(() => undefined);
		let path = normalizePath(`${dir}/${safeFileName(book.title)}.md`);
		if (this.app.vault.getAbstractFileByPath(path)) {
			// 같은 제목의 다른 책
			path = normalizePath(`${dir}/${safeFileName(book.title)} (${book.id}).md`);
		}
		const file = await this.app.vault.create(path, text);
		this.known.set(this.key(book), file.path);
		return { file, added, updated: [], created: true, inBookNote: false };
	}
}
