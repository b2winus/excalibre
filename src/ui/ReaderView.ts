import { ItemView, Platform, type ViewStateResult, type WorkspaceLeaf, debounce, setIcon } from "obsidian";
import type ExCalibrePlugin from "../main";
import type { CalibreBook } from "../models";
import type { ServerSource } from "../sources/ServerSource";
import { describe } from "../sources/ServerSource";
import { bookReaderUrl, libraryHomeUrl } from "../reader/urls";
import { t } from "../i18n";
import { EXCALIBRE_ICON } from "./icon";

export const READER_VIEW_TYPE = "excalibre-reader";

const PAGE = 40;

interface ReaderState extends Record<string, unknown> {
	/** 읽고 있던 책 — 다시 열면 이어서 보여 준다 */
	bookId?: number;
}

/**
 * Calibre 서재 창.
 *  - 서재: ExCalibre가 그리는 책 목록 (검색·표지). 책을 누르면 →
 *  - 읽기: Calibre 웹 리더를 그대로 띄운다. 이렇게 연 책은 ExCalibre가 알고 있으므로
 *    로그인 없는 서버에서도 읽는 동안 Highlight를 자동으로 가져온다.
 */
export class ReaderView extends ItemView {
	private mode: "library" | "book" = "library";
	private book: CalibreBook | null = null;
	private query = "";
	private loaded: CalibreBook[] = [];
	private total = 0;
	private thumbUrls: string[] = [];

	private backBtn!: HTMLElement;
	private homeBtn!: HTMLElement;
	private importBtn!: HTMLElement;
	private browserBtn!: HTMLElement;
	private titleEl!: HTMLElement;
	private statusEl!: HTMLElement;
	private warnEl!: HTMLElement;
	private bodyEl!: HTMLElement;

	constructor(leaf: WorkspaceLeaf, private plugin: ExCalibrePlugin) {
		super(leaf);
		this.navigation = true;
	}

	getViewType() {
		return READER_VIEW_TYPE;
	}
	getDisplayText() {
		return this.mode === "book" && this.book ? this.book.title : t("reader.title");
	}
	getIcon() {
		return EXCALIBRE_ICON;
	}

	/** 지금 읽고 있는 책 (서재 목록이면 null) */
	get currentBook(): CalibreBook | null {
		return this.mode === "book" ? this.book : null;
	}

	private server(): ServerSource | null {
		return this.plugin.serverSource();
	}

	async onOpen() {
		this.contentEl.empty();
		this.contentEl.addClass("excalibre-reader");
		this.buildToolbar(this.contentEl.createDiv({ cls: "excalibre-reader-toolbar" }));
		this.warnEl = this.contentEl.createDiv({ cls: "excalibre-reader-warning" });
		this.warnEl.hide();
		this.bodyEl = this.contentEl.createDiv({ cls: "excalibre-reader-body" });
		await this.showLibrary();
		void this.checkWebHighlights();
		this.plugin.onReaderOpened();
	}

	async onClose() {
		this.revokeThumbs();
		this.contentEl.empty();
	}

	getState(): Record<string, unknown> {
		return { bookId: this.currentBook?.id };
	}

	async setState(state: unknown, result: ViewStateResult): Promise<void> {
		const s = (state ?? {}) as ReaderState;
		if (typeof s.bookId === "number" && this.bodyEl) {
			const book = await this.server()
				?.getBook(s.bookId)
				.catch(() => null);
			if (book) await this.openBook(book);
		}
		await super.setState(state, result);
	}

	/** 화면 언어를 바꿨을 때 — 읽던 책은 그대로 두고 문구만 바꾼다 */
	relabel() {
		this.backBtn.setAttr("aria-label", t("reader.back"));
		this.homeBtn.setAttr("aria-label", t("reader.home"));
		this.importBtn.setAttr("aria-label", t("reader.import"));
		this.browserBtn.setAttr("aria-label", t("reader.openInBrowser"));
		if (this.mode === "library") void this.showLibrary();
		void this.checkWebHighlights();
	}

	/** 도구 막대의 자동 가져오기 상태 */
	setSyncStatus(text: string) {
		this.statusEl?.setText(text);
	}

	private buildToolbar(bar: HTMLElement) {
		const button = (icon: string, label: string, onClick: () => void) => {
			const b = bar.createEl("button", { cls: "clickable-icon excalibre-reader-button", attr: { "aria-label": label } });
			setIcon(b, icon);
			b.addEventListener("click", onClick);
			return b;
		};
		this.backBtn = button("arrow-left", t("reader.back"), () => void this.showLibrary());
		this.homeBtn = button("home", t("reader.home"), () => void this.showLibrary());
		this.titleEl = bar.createSpan({ cls: "excalibre-reader-title" });
		this.statusEl = bar.createSpan({ cls: "excalibre-reader-status" });
		this.importBtn = button("download", t("reader.import"), () => void this.plugin.importNow(this.currentBook));
		this.browserBtn = button("external-link", t("reader.openInBrowser"), () => window.open(this.currentUrl()));
	}

	private currentUrl(): string {
		const s = this.plugin.settings;
		return this.currentBook ? bookReaderUrl(s.serverUrl, this.currentBook, s.libraryId) : libraryHomeUrl(s.serverUrl, s.libraryId);
	}

	// ── 서재 목록 ────────────────────────────────────────────

	/** 서재 화면 설정이 바뀌었을 때 — 읽던 책은 그대로 두고 서재 목록만 새 방식으로 */
	refreshLibrary() {
		if (this.mode === "library") void this.showLibrary();
	}

	async showLibrary() {
		this.mode = "library";
		this.backBtn.hide();
		this.titleEl.setText(t("reader.title"));
		this.app.workspace.requestSaveLayout();

		const server = this.server();
		if (!server) {
			this.homeBtn.hide();
			this.showMessage(t("reader.noServer"), [t("reader.noServer.1"), t("reader.noServer.2")]);
			return;
		}
		if (this.plugin.settings.libraryView === "calibre") {
			this.showCalibreHome();
			return;
		}
		this.homeBtn.hide();
		this.bodyEl.empty();
		const lib = this.bodyEl.createDiv({ cls: "excalibre-library" });
		const search = lib.createEl("input", {
			type: "search",
			cls: "excalibre-library-search",
			attr: { placeholder: t("reader.search") },
		});
		search.value = this.query;
		const listEl = lib.createDiv({ cls: "excalibre-library-list" });
		const more = lib.createEl("button", { cls: "excalibre-library-more" });
		more.hide();

		const load = async (reset: boolean) => {
			if (reset) {
				this.loaded = [];
				this.revokeThumbs();
				listEl.empty();
			}
			more.disabled = true;
			try {
				const page = await server.browse(this.query, this.loaded.length, PAGE);
				this.total = page.total;
				this.loaded.push(...page.books);
				for (const b of page.books) this.renderBook(listEl, b);
				if (!this.loaded.length) {
					listEl.createDiv({ cls: "excalibre-library-empty", text: this.query ? t("reader.noResults") : t("reader.empty") });
				}
			} catch (e) {
				this.showMessage(t("reader.offline"), [describe(e), t("reader.offline.1"), t("reader.offline.2")]);
				return;
			}
			more.disabled = false;
			more.toggle(this.loaded.length < this.total);
			more.setText(t("reader.more", { n: this.loaded.length, total: this.total }));
		};

		search.addEventListener(
			"input",
			debounce(
				() => {
					this.query = search.value;
					void load(true);
				},
				300,
				true,
			),
		);
		more.addEventListener("click", () => void load(false));
		await load(true);
	}

	private renderBook(listEl: HTMLElement, book: CalibreBook) {
		const item = listEl.createDiv({ cls: "excalibre-library-item", attr: { "aria-label": t("reader.readBook", { title: book.title }) } });
		const cover = item.createDiv({ cls: "excalibre-library-cover" });
		setIcon(cover, "book");
		const text = item.createDiv({ cls: "excalibre-library-text" });
		text.createDiv({ cls: "excalibre-library-book-title", text: book.title });
		text.createDiv({ cls: "excalibre-library-author", text: book.authors.join(", ") });
		item.addEventListener("click", () => void this.openBook(book));
		void this.loadThumb(book, cover);
	}

	private async loadThumb(book: CalibreBook, cover: HTMLElement) {
		const bytes = await this.server()?.thumbnail(book.id);
		if (!bytes || !this.contentEl.contains(cover)) return; // 그새 검색이 바뀌었으면 버린다
		const url = URL.createObjectURL(new Blob([bytes]));
		this.thumbUrls.push(url);
		cover.empty();
		cover.createEl("img", { attr: { src: url, alt: "" } });
	}

	private revokeThumbs() {
		for (const u of this.thumbUrls) URL.revokeObjectURL(u);
		this.thumbUrls = [];
	}

	/**
	 * Calibre 전체 화면: Calibre 웹 화면을 그대로 띄운다 (분류·정렬 등 모든 메뉴).
	 * 이 안에서 연 책은 다른 출처의 화면이라 ExCalibre가 알 수 없다 —
	 * 로그인했거나 내 컴퓨터의 서재를 설정했다면 자동 가져오기가 그쪽으로 책을 찾는다.
	 */
	private showCalibreHome() {
		this.homeBtn.show();
		this.revokeThumbs();
		this.bodyEl.empty();
		const s = this.plugin.settings;
		this.addFrame(libraryHomeUrl(s.serverUrl, s.libraryId));
	}

	private addFrame(src: string) {
		if (Platform.isMobileApp && src.startsWith("http://")) {
			this.bodyEl.createDiv({ cls: "excalibre-reader-hint", text: t("reader.mobileHttp") });
		}
		this.bodyEl.createEl("iframe", {
			cls: "excalibre-reader-frame",
			attr: { src, allow: "fullscreen; clipboard-write", referrerpolicy: "no-referrer" },
		});
	}

	// ── 읽기 ────────────────────────────────────────────────

	/** 책을 Calibre 웹 리더로 열고, 읽는 동안 Highlight를 따라가게 한다 */
	async openBook(book: CalibreBook, at?: { fmt?: string; bookpos?: string }) {
		if (!book.formats.length) {
			this.plugin.notify(t("notice.noFormats"));
			return;
		}
		const server = this.server();
		const lib = server ? await server.currentLibraryId().catch(() => this.plugin.settings.libraryId) : this.plugin.settings.libraryId;
		this.book = book;
		this.mode = "book";
		this.backBtn.show();
		this.homeBtn.hide();
		this.titleEl.setText(book.title);

		this.revokeThumbs();
		this.bodyEl.empty();
		// at이 있으면 그 위치(Highlight)에서 연다 — 같은 책이라도 새로 띄워야 Calibre가 그 위치로 간다
		this.addFrame(bookReaderUrl(this.plugin.settings.serverUrl, book, lib, at));
		this.app.workspace.requestSaveLayout();
		this.plugin.onBookOpened(book);
	}

	// ── 웹 Highlight 저장 가능 여부 ─────────────────────────

	/**
	 * 로그인 없는 Calibre 서버는 기본이 읽기 전용이라, 웹 리더의 Highlight가 Calibre에 저장되지 않는다.
	 * 그러면 가져올 것도 없으므로, 무엇을 켜면 되는지 바로 보여 준다.
	 */
	async checkWebHighlights() {
		const server = this.server();
		if (!server) return;
		const status = await server.webHighlightStatus().catch(() => null);
		if (!status) return; // 서버가 꺼져 있으면 서재 목록 쪽에서 안내한다
		const { canSave } = status;
		this.warnEl.empty();
		this.warnEl.toggle(!canSave);
		if (canSave) return;

		const head = this.warnEl.createDiv({ cls: "excalibre-reader-warning-head" });
		setIcon(head.createSpan(), "alert-triangle");
		head.createSpan({ text: t("reader.readonly") });

		const how = this.warnEl.createEl("details");
		how.createEl("summary", { text: t("reader.readonly.how") });
		const ol = how.createEl("ol");
		ol.createEl("li", { text: t("reader.readonly.step1") });
		const li = ol.createEl("li", { text: t("reader.readonly.step2") });
		const ul = li.createEl("ul");
		ul.createEl("li", { text: t("reader.readonly.same") });
		ul.createEl("li", { text: t("reader.readonly.other") });
		ol.createEl("li", { text: t("reader.readonly.step3") });
		how.createEl("p", {
			cls: "setting-item-description",
			text: t("reader.readonly.note"),
		});
		const again = how.createEl("button", { text: t("reader.readonly.recheck") });
		again.addEventListener("click", () => void this.checkWebHighlights());
	}

	private showMessage(title: string, lines: string[]) {
		this.bodyEl.empty();
		const box = this.bodyEl.createDiv({ cls: "excalibre-reader-message" });
		setIcon(box.createDiv({ cls: "excalibre-reader-message-icon" }), "book-x");
		box.createEl("h4", { text: title });
		for (const l of lines) box.createEl("p", { text: l });
		const retry = box.createEl("button", { text: t("reader.retry"), cls: "mod-cta" });
		retry.addEventListener("click", () => {
			void this.showLibrary();
			void this.checkWebHighlights();
		});
	}
}
