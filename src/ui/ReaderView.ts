import { ItemView, Platform, type ViewStateResult, type WorkspaceLeaf, debounce, setIcon } from "obsidian";
import type ExCalibrePlugin from "../main";
import type { CalibreBook } from "../models";
import type { ServerSource } from "../sources/ServerSource";
import { describe } from "../sources/ServerSource";
import { bookReaderUrl, trimBase } from "../reader/urls";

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
 *    로그인 없는 서버에서도 읽는 동안 하이라이트를 자동으로 가져온다.
 */
export class ReaderView extends ItemView {
	private mode: "library" | "book" = "library";
	private book: CalibreBook | null = null;
	private query = "";
	private loaded: CalibreBook[] = [];
	private total = 0;
	private thumbUrls: string[] = [];

	private backBtn!: HTMLElement;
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
		return this.mode === "book" && this.book ? this.book.title : "Calibre 서재";
	}
	getIcon() {
		return "book";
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
		this.backBtn = button("arrow-left", "서재로 돌아가기", () => void this.showLibrary());
		this.titleEl = bar.createSpan({ cls: "excalibre-reader-title" });
		this.statusEl = bar.createSpan({ cls: "excalibre-reader-status" });
		button("download", "하이라이트 가져오기", () => void this.plugin.importNow(this.currentBook));
		button("external-link", "브라우저에서 열기", () => window.open(this.currentUrl()));
	}

	private currentUrl(): string {
		const s = this.plugin.settings;
		return this.currentBook ? bookReaderUrl(s.serverUrl, this.currentBook, s.libraryId) : `${trimBase(s.serverUrl)}/`;
	}

	// ── 서재 목록 ────────────────────────────────────────────

	async showLibrary() {
		this.mode = "library";
		this.backBtn.hide();
		this.titleEl.setText("Calibre 서재");
		this.app.workspace.requestSaveLayout();

		const server = this.server();
		if (!server) {
			this.showMessage("서버 주소가 없습니다", [
				"설정 → ExCalibre → Calibre 연결에서 Content Server 주소를 넣어 주세요.",
				"예: http://localhost:8080",
			]);
			return;
		}
		this.bodyEl.empty();
		const lib = this.bodyEl.createDiv({ cls: "excalibre-library" });
		const search = lib.createEl("input", {
			type: "search",
			cls: "excalibre-library-search",
			attr: { placeholder: "제목이나 저자로 찾기" },
		});
		search.value = this.query;
		const listEl = lib.createDiv({ cls: "excalibre-library-list" });
		const more = lib.createEl("button", { cls: "excalibre-library-more", text: "더 보기" });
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
					listEl.createDiv({ cls: "excalibre-library-empty", text: this.query ? "찾는 책이 없습니다." : "서재에 책이 없습니다." });
				}
			} catch (e) {
				this.showMessage("Calibre 서버에 연결할 수 없습니다", [
					describe(e),
					"Calibre에서 Connect/share → Start Content server를 눌러 서버를 켜 주세요.",
					"휴대폰에서는 localhost 대신 Calibre가 켜진 컴퓨터의 IP 주소를 써야 합니다.",
				]);
				return;
			}
			more.disabled = false;
			more.toggle(this.loaded.length < this.total);
			more.setText(`더 보기 (${this.loaded.length} / ${this.total})`);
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
		const item = listEl.createDiv({ cls: "excalibre-library-item", attr: { "aria-label": `${book.title} 읽기` } });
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

	// ── 읽기 ────────────────────────────────────────────────

	/** 책을 Calibre 웹 리더로 열고, 읽는 동안 하이라이트를 따라가게 한다 */
	async openBook(book: CalibreBook) {
		if (!book.formats.length) {
			this.plugin.notify("이 책에는 읽을 수 있는 파일이 없습니다.");
			return;
		}
		const server = this.server();
		const lib = server ? await server.currentLibraryId().catch(() => this.plugin.settings.libraryId) : this.plugin.settings.libraryId;
		this.book = book;
		this.mode = "book";
		this.backBtn.show();
		this.titleEl.setText(book.title);

		this.bodyEl.empty();
		if (Platform.isMobileApp && this.plugin.settings.serverUrl.startsWith("http://")) {
			this.bodyEl.createDiv({
				cls: "excalibre-reader-hint",
				text: "모바일 앱은 보안 정책 때문에 http:// 주소를 화면 안에 띄우지 못할 수 있습니다. 화면이 비어 있으면 https 주소를 쓰거나 '브라우저에서 열기'를 써 주세요.",
			});
		}
		this.bodyEl.createEl("iframe", {
			cls: "excalibre-reader-frame",
			attr: {
				src: bookReaderUrl(this.plugin.settings.serverUrl, book, lib),
				allow: "fullscreen; clipboard-write",
				referrerpolicy: "no-referrer",
			},
		});
		this.app.workspace.requestSaveLayout();
		this.plugin.onBookOpened(book);
	}

	// ── 웹 하이라이트 저장 가능 여부 ─────────────────────────

	/**
	 * 로그인 없는 Calibre 서버는 기본이 읽기 전용이라, 웹 리더의 하이라이트가 Calibre에 저장되지 않는다.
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
		head.createSpan({ text: "이 Calibre 서버는 지금 읽기 전용이라, 여기서 칠한 하이라이트가 Calibre에 저장되지 않습니다." });

		const how = this.warnEl.createEl("details");
		how.createEl("summary", { text: "해결 방법" });
		const ol = how.createEl("ol");
		ol.createEl("li", { text: "Calibre → Preferences → Sharing over the net → Advanced 탭을 엽니다." });
		const li = ol.createEl("li", { text: "다음 중 하나를 켭니다:" });
		const ul = li.createEl("ul");
		ul.createEl("li", { text: "Obsidian과 Calibre가 같은 컴퓨터: 'Allow un-authenticated local connections to make changes'" });
		ul.createEl("li", { text: "다른 기기(휴대폰 등): 'Allow un-authenticated connections from specific IP addresses to make changes'에 그 기기의 IP" });
		ol.createEl("li", { text: "Calibre에서 서버를 껐다 켭니다 (Connect/share → Stop, 다시 Start)." });
		how.createEl("p", {
			cls: "setting-item-description",
			text: "이미 칠한 하이라이트는 브라우저 안에 남아 있어서, 설정을 바꾼 뒤 그 책을 다시 열면 보통 Calibre로 올라갑니다.",
		});
		const again = how.createEl("button", { text: "다시 확인" });
		again.addEventListener("click", () => void this.checkWebHighlights());
	}

	private showMessage(title: string, lines: string[]) {
		this.bodyEl.empty();
		const box = this.bodyEl.createDiv({ cls: "excalibre-reader-message" });
		setIcon(box.createDiv({ cls: "excalibre-reader-message-icon" }), "book-x");
		box.createEl("h4", { text: title });
		for (const l of lines) box.createEl("p", { text: l });
		const retry = box.createEl("button", { text: "다시 시도", cls: "mod-cta" });
		retry.addEventListener("click", () => {
			void this.showLibrary();
			void this.checkWebHighlights();
		});
	}
}
