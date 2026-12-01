import { type App, Modal, Notice, setIcon } from "obsidian";
import { hasHighlight } from "../notes/format";
import type { BookHighlights } from "../sources/ServerSource";
import type { NoteWriter } from "../notes/NoteWriter";
import { t } from "../i18n";

interface Row extends BookHighlights {
	total: number;
	fresh: number;
	latestMs: number;
	hasNote: boolean;
	selected: boolean;
	el?: HTMLElement;
}

type SortKey = "fresh" | "total" | "recent" | "title";

/**
 * 서재 전체에서 Highlight가 있는 책과 개수를 미리 보여 주고, 골라서 가져온다.
 *   제목 · 저자 | Highlight 12 | 새로 3 | 노트 있음
 */
export class ImportModal extends Modal {
	private rows: Row[] = [];
	private filter = "";
	private sort: SortKey = "fresh";
	private cancelled = false;
	private busy = false;
	private listEl!: HTMLElement;
	private summaryEl!: HTMLElement;
	private importBtn!: HTMLButtonElement;

	constructor(
		app: App,
		private writer: NoteWriter,
		private scan: (onProgress: (done: number, total: number) => void, isCancelled: () => boolean) => Promise<BookHighlights[]>,
		private noteFolder: () => string,
		/** Highlight가 안 보일 때 원인 (예: 서버가 읽기 전용) — 없으면 null */
		private emptyHint: () => Promise<string | null> = async () => null,
	) {
		super(app);
	}

	onOpen() {
		this.modalEl.addClass("excalibre-import-modal");
		this.titleEl.setText(t("import.title"));
		void this.load();
	}

	onClose() {
		this.cancelled = true;
		this.contentEl.empty();
	}

	private async load() {
		const { contentEl } = this;
		contentEl.empty();
		const progress = contentEl.createDiv({ cls: "excalibre-import-progress" });
		const label = progress.createDiv({ text: t("import.scanning") });
		const bar = progress.createEl("progress", { attr: { max: "100", value: "0" } });

		let found: BookHighlights[];
		try {
			found = await this.scan(
				(done, total) => {
					label.setText(t("import.scanningN", { done, total }));
					bar.value = total ? Math.round((done / total) * 100) : 100;
				},
				() => this.cancelled,
			);
		} catch (e) {
			progress.empty();
			progress.createEl("p", { text: t("import.failed", { error: e instanceof Error ? e.message : String(e) }) });
			progress.createEl("p", { text: t("import.failedHint"), cls: "setting-item-description" });
			return;
		}
		if (this.cancelled) return;

		this.rows = await Promise.all(
			found.map(async (e): Promise<Row> => {
				const have = await this.writer.importedUuids(e.book);
				const fresh = e.highlights.filter((h) => !hasHighlight(have, h.uuid)).length;
				return {
					...e,
					total: e.highlights.length,
					fresh,
					latestMs: Math.max(0, ...e.highlights.map((h) => Date.parse(h.timestamp) || 0)),
					hasNote: have.size > 0 || this.writer.findNote(e.book) !== null,
					// 처음에는 아직 안 가져온 Highlight가 있는 책만 골라 둔다
					selected: fresh > 0,
				};
			}),
		);
		this.render();
	}

	private render() {
		const { contentEl } = this;
		contentEl.empty();

		if (!this.rows.length) {
			const empty = contentEl.createDiv({ cls: "excalibre-import-empty" });
			setIcon(empty.createDiv(), "highlighter");
			empty.createEl("p", { text: t("import.none") });
			empty.createEl("p", {
				cls: "setting-item-description",
				text: t("import.noneHint"),
			});
			void this.emptyHint().then((hint) => {
				if (hint) empty.createEl("p", { cls: "excalibre-import-hint", text: hint });
			});
			return;
		}

		this.summaryEl = contentEl.createDiv({ cls: "excalibre-import-summary" });

		const controls = contentEl.createDiv({ cls: "excalibre-import-controls" });
		const search = controls.createEl("input", { type: "search", attr: { placeholder: t("import.search") } });
		search.value = this.filter;
		search.addEventListener("input", () => {
			this.filter = search.value;
			this.renderList();
		});
		const sort = controls.createEl("select", { cls: "dropdown" });
		const sorts: Record<SortKey, string> = { fresh: t("import.sort.fresh"), total: t("import.sort.total"), recent: t("import.sort.recent"), title: t("import.sort.title") };
		for (const [k, v] of Object.entries(sorts)) sort.createEl("option", { value: k, text: v });
		sort.value = this.sort;
		sort.addEventListener("change", () => {
			this.sort = sort.value as SortKey;
			this.renderList();
		});

		const head = contentEl.createDiv({ cls: "excalibre-import-row excalibre-import-head" });
		const all = head.createEl("input", { type: "checkbox", attr: { "aria-label": t("import.selectAll") } });
		all.addEventListener("change", () => {
			for (const r of this.visibleRows()) r.selected = all.checked;
			this.renderList();
		});
		head.createDiv({ cls: "excalibre-import-title", text: t("import.col.book") });
		head.createDiv({ cls: "excalibre-import-num", text: t("import.col.total") });
		head.createDiv({ cls: "excalibre-import-num", text: t("import.col.new") });
		head.createDiv();

		this.listEl = contentEl.createDiv({ cls: "excalibre-import-list" });

		const footer = contentEl.createDiv({ cls: "modal-button-container" });
		footer.createDiv({ cls: "excalibre-import-where", text: t("import.where", { folder: this.noteFolder() || "ExCalibre" }) });
		this.importBtn = footer.createEl("button", { cls: "mod-cta" });
		this.importBtn.addEventListener("click", () => void this.importSelected());

		this.renderList();
	}

	private visibleRows(): Row[] {
		const q = this.filter.trim().toLowerCase();
		const rows = this.rows.filter((r) => !q || r.book.title.toLowerCase().includes(q) || r.book.authors.join(" ").toLowerCase().includes(q));
		const by: Record<SortKey, (a: Row, b: Row) => number> = {
			fresh: (a, b) => b.fresh - a.fresh || b.total - a.total,
			total: (a, b) => b.total - a.total,
			recent: (a, b) => b.latestMs - a.latestMs,
			title: (a, b) => a.book.title.localeCompare(b.book.title),
		};
		return rows.sort(by[this.sort]);
	}

	private renderList() {
		this.listEl.empty();
		for (const r of this.visibleRows()) {
			const row = this.listEl.createDiv({ cls: "excalibre-import-row" });
			if (!r.fresh) row.addClass("is-done");
			const cb = row.createEl("input", { type: "checkbox" });
			cb.checked = r.selected;
			cb.addEventListener("change", () => {
				r.selected = cb.checked;
				this.updateSummary();
			});
			const titleCell = row.createDiv({ cls: "excalibre-import-title" });
			titleCell.createDiv({ text: r.book.title });
			titleCell.createEl("small", { text: [r.book.authors.join(", "), r.hasNote ? t("import.hasNote") : t("import.noNote")].filter(Boolean).join(" · ") });
			row.createDiv({ cls: "excalibre-import-num", text: String(r.total) });
			row.createDiv({ cls: "excalibre-import-num excalibre-import-fresh", text: r.fresh ? `+${r.fresh}` : "✓" });
			const open = row.createEl("button", { cls: "clickable-icon excalibre-import-open", attr: { "aria-label": t("import.openNote") } });
			setIcon(open, "file-text");
			open.toggleVisibility(r.hasNote);
			open.addEventListener("click", (evt) => {
				evt.stopPropagation();
				const f = this.writer.findNote(r.book);
				if (!f) return;
				this.close();
				void this.app.workspace.getLeaf(false).openFile(f);
			});
			// 줄 아무 데나 눌러도 선택
			row.addEventListener("click", (evt) => {
				if (evt.target === cb) return;
				cb.checked = !cb.checked;
				r.selected = cb.checked;
				this.updateSummary();
			});
			r.el = row;
		}
		this.updateSummary();
	}

	private updateSummary() {
		const total = this.rows.reduce((n, r) => n + r.total, 0);
		const fresh = this.rows.reduce((n, r) => n + r.fresh, 0);
		this.summaryEl.setText(
			t("import.summary", { books: this.rows.length, total, fresh }),
		);
		const sel = this.rows.filter((r) => r.selected);
		const selFresh = sel.reduce((n, r) => n + r.fresh, 0);
		this.importBtn.setText(sel.length ? t("import.button", { books: sel.length, fresh: selFresh }) : t("import.pick"));
		this.importBtn.disabled = this.busy || !sel.length || !selFresh;
	}

	private async importSelected() {
		const targets = this.rows.filter((r) => r.selected && r.fresh > 0);
		if (!targets.length || this.busy) return;
		this.busy = true;
		let books = 0;
		let added = 0;
		const failed: string[] = [];
		for (const [i, r] of targets.entries()) {
			this.importBtn.setText(t("import.importing", { i: i + 1, n: targets.length }));
			this.importBtn.disabled = true;
			try {
				const w = await this.writer.write(r.book, r.highlights);
				if (w) {
					books++;
					added += w.added.length + w.updated.length;
				}
				r.fresh = 0;
				r.hasNote = true;
				r.selected = false;
			} catch {
				failed.push(r.book.title);
			}
		}
		this.busy = false;
		new Notice(
			`ExCalibre: ${t("import.done", { books, n: added })}` + (failed.length ? t("import.doneFailed", { titles: failed.join(", ") }) : ""),
			8000,
		);
		this.renderList();
	}
}
