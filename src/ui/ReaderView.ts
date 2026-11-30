import { ItemView, Platform, type ViewStateResult, type WorkspaceLeaf, setIcon } from "obsidian";
import type ExCalibrePlugin from "../main";
import type { CalibreBook } from "../models";
import { AuthClient } from "../http/client";
import { obsidianFetcher } from "../platform";
import { bookReaderUrl, libraryHomeUrl, trimBase } from "../reader/urls";

export const READER_VIEW_TYPE = "excalibre-reader";

interface ReaderState extends Record<string, unknown> {
	/** 마지막으로 연 Calibre 주소 (#해시 포함) — 다시 열면 이어서 보여 준다 */
	url?: string;
}

/**
 * Calibre Content Server 화면을 Obsidian 안에 띄우는 보기.
 * 서재 목록에서 책을 누르면 Calibre의 웹 리더로 바로 읽을 수 있다.
 * 여기서 만든 하이라이트는 서버 사용자(web) 하이라이트로 저장되어 ExCalibre가 가져올 수 있다.
 */
export class ReaderView extends ItemView {
	private frame: HTMLIFrameElement | null = null;
	private bodyEl!: HTMLElement;
	private currentUrl: string | null = null;
	private statusEl: HTMLElement | null = null;

	constructor(leaf: WorkspaceLeaf, private plugin: ExCalibrePlugin) {
		super(leaf);
		this.navigation = true;
	}

	getViewType() {
		return READER_VIEW_TYPE;
	}
	getDisplayText() {
		return "Calibre 서재";
	}
	getIcon() {
		return "book";
	}

	private get base(): string {
		return trimBase(this.plugin.settings.serverUrl);
	}

	/** 서재 첫 화면 주소 */
	homeUrl(): string {
		return libraryHomeUrl(this.plugin.settings.serverUrl, this.plugin.settings.libraryId);
	}

	/** 책 한 권을 Calibre 웹 리더로 바로 여는 주소 */
	bookUrl(book: CalibreBook, libraryId?: string): string {
		return bookReaderUrl(this.plugin.settings.serverUrl, book, libraryId || this.plugin.settings.libraryId);
	}

	async onOpen() {
		this.contentEl.empty();
		this.contentEl.addClass("excalibre-reader");
		this.buildToolbar(this.contentEl.createDiv({ cls: "excalibre-reader-toolbar" }));
		this.bodyEl = this.contentEl.createDiv({ cls: "excalibre-reader-body" });
		await this.navigateTo(this.currentUrl ?? this.homeUrl());
		this.plugin.onReaderOpened();
	}

	/** 도구 막대의 자동 가져오기 상태 */
	setSyncStatus(text: string) {
		this.statusEl?.setText(text);
	}

	async onClose() {
		this.frame = null;
		this.contentEl.empty();
	}

	getState(): Record<string, unknown> {
		return { url: this.currentUrl ?? undefined };
	}

	async setState(state: unknown, result: ViewStateResult): Promise<void> {
		const s = (state ?? {}) as ReaderState;
		if (typeof s.url === "string" && s.url.startsWith(this.base)) {
			this.currentUrl = s.url;
			if (this.bodyEl) await this.navigateTo(s.url);
		}
		await super.setState(state, result);
	}

	/** 다른 곳(명령)에서 특정 주소를 열 때 */
	async openUrl(url: string) {
		await this.navigateTo(url);
	}

	private buildToolbar(bar: HTMLElement) {
		const button = (icon: string, label: string, onClick: () => void) => {
			const b = bar.createEl("button", { cls: "clickable-icon excalibre-reader-button", attr: { "aria-label": label } });
			setIcon(b, icon);
			b.addEventListener("click", onClick);
			return b;
		};
		button("home", "서재 첫 화면", () => void this.navigateTo(this.homeUrl()));
		button("rotate-cw", "새로고침", () => void this.navigateTo(this.currentUrl ?? this.homeUrl(), true));
		bar.createSpan({ cls: "excalibre-reader-address", text: this.base });
		this.statusEl = bar.createSpan({ cls: "excalibre-reader-status" });
		button("download", "지금 읽는 책의 하이라이트 가져오기", () => void this.plugin.importNow());
		button("external-link", "브라우저에서 열기", () => window.open(this.currentUrl ?? this.homeUrl()));
	}

	/**
	 * 서버가 살아 있는지 먼저 확인한 뒤 iframe을 띄운다.
	 * 꺼져 있으면 빈 화면 대신 무엇을 하면 되는지 보여 준다.
	 */
	private async navigateTo(url: string, forceReload = false) {
		if (!this.plugin.settings.serverUrl.trim()) {
			this.showMessage("서버 주소가 없습니다", [
				"ExCalibre 설정에서 Calibre Content Server 주소를 입력해 주세요.",
				"예: http://localhost:8080",
			]);
			return;
		}
		const status = await this.ping();
		if (status === "offline") {
			this.showMessage("Calibre 서버에 연결할 수 없습니다", [
				`주소: ${this.base}`,
				"Calibre에서 Connect/share → Start Content server 를 눌러 서버를 켜 주세요.",
				"휴대폰에서는 localhost 대신 Calibre가 켜진 컴퓨터의 IP 주소를 써야 합니다.",
			]);
			return;
		}
		this.currentUrl = url;
		if (!this.frame || forceReload) {
			this.bodyEl.empty();
			if (status === "auth" && !this.plugin.settings.username) {
				this.bodyEl.createDiv({
					cls: "excalibre-reader-hint",
					text: "이 서버는 로그인이 필요합니다. 로그인 창이 보이지 않으면 설정에 사용자 이름과 비밀번호를 넣거나, '브라우저에서 열기'를 써 주세요.",
				});
			}
			if (Platform.isMobileApp && url.startsWith("http://")) {
				this.bodyEl.createDiv({
					cls: "excalibre-reader-hint",
					text: "모바일 앱은 보안 정책 때문에 http:// 주소를 화면 안에 띄우지 못할 수 있습니다. 화면이 비어 있으면 https 주소를 쓰거나 '브라우저에서 열기'를 써 주세요.",
				});
			}
			this.frame = this.bodyEl.createEl("iframe", {
				cls: "excalibre-reader-frame",
				attr: { src: url, allow: "fullscreen; clipboard-write", referrerpolicy: "no-referrer" },
			});
		} else {
			this.frame.src = url;
		}
		this.app.workspace.requestSaveLayout();
	}

	/** 서버 상태: ok / auth(로그인 필요) / offline */
	private async ping(): Promise<"ok" | "auth" | "offline"> {
		const s = this.plugin.settings;
		const http = new AuthClient(obsidianFetcher, s.username ? { username: s.username, password: s.password } : null);
		try {
			const res = await http.get(`${this.base}/ajax/library-info`);
			if (res.status === 401) return "auth";
			return res.status < 500 ? "ok" : "offline";
		} catch {
			return "offline";
		}
	}

	private showMessage(title: string, lines: string[]) {
		this.frame = null;
		this.bodyEl.empty();
		const box = this.bodyEl.createDiv({ cls: "excalibre-reader-message" });
		setIcon(box.createDiv({ cls: "excalibre-reader-message-icon" }), "book-x");
		box.createEl("h4", { text: title });
		for (const l of lines) box.createEl("p", { text: l });
		const retry = box.createEl("button", { text: "다시 시도", cls: "mod-cta" });
		retry.addEventListener("click", () => void this.navigateTo(this.currentUrl ?? this.homeUrl(), true));
	}
}
