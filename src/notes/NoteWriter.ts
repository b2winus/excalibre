import { type App, TFile, normalizePath } from "obsidian";
import type { CalibreBook, CalibreHighlight } from "../models";
import { type NoteOptions, existingUuids, mergeIntoNote, renderNewNote, safeFileName } from "./format";

export interface WriteResult {
	file: TFile;
	added: CalibreHighlight[];
	/** Calibre에서 바뀐 메모·색을 반영해 다시 그린 하이라이트 */
	updated: CalibreHighlight[];
	created: boolean;
}

/**
 * 책마다 노트 하나를 만들고, 새 하이라이트만 덧붙인다.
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
	) {}

	private key(book: CalibreBook) {
		return book.uuid ? `uuid:${book.uuid}` : `id:${book.id}`;
	}

	findNote(book: CalibreBook): TFile | null {
		const remembered = this.known.get(this.key(book));
		if (remembered) {
			const f = this.app.vault.getAbstractFileByPath(remembered);
			if (f instanceof TFile) return f;
		}
		for (const f of this.app.vault.getMarkdownFiles()) {
			const fm = this.app.metadataCache.getFileCache(f)?.frontmatter;
			if (!fm || fm.source !== "calibre") continue;
			const sameUuid = book.uuid && fm.calibre_uuid === book.uuid;
			const sameId = !book.uuid && Number(fm.calibre_id) === book.id;
			if (sameUuid || sameId) {
				this.known.set(this.key(book), f.path);
				return f;
			}
		}
		return null;
	}

	/** 이 책의 노트에 이미 들어간 하이라이트 uuid (노트가 없으면 빈 집합) */
	async importedUuids(book: CalibreBook): Promise<Set<string>> {
		const f = this.findNote(book);
		return f ? existingUuids(await this.app.vault.cachedRead(f)) : new Set();
	}

	/** 새 하이라이트가 있을 때만 노트를 만들거나 고친다 */
	async write(book: CalibreBook, highlights: CalibreHighlight[]): Promise<WriteResult | null> {
		if (!highlights.length) return null;
		const existing = this.findNote(book);
		if (existing) {
			// 먼저 읽어 보고 바뀔 게 없으면 파일을 건드리지 않는다 (10초마다 확인해도 노트가 계속 수정되지 않게)
			const options = this.options();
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
			// 링크만 새로 붙은 경우는 조용히 (알림 없이) 끝낸다
			return added.length || updated.length ? { file: existing, added, updated, created: false } : null;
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
		return { file, added, updated: [], created: true };
	}
}
