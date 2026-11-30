import { Menu, Notice, Platform, Plugin, type WorkspaceLeaf } from "obsidian";
import { DEFAULT_SETTINGS, type ExCalibreSettings, ExCalibreSettingTab } from "./settings";
import { desktopLocalDeps, obsidianFetcher } from "./platform";
import { ServerSource } from "./sources/ServerSource";
import { LocalDbSource } from "./sources/LocalDbSource";
import { type ResolveResult, resolveSource } from "./sources/resolveSource";
import { BookSuggestModal } from "./ui/BookSuggestModal";
import { ReportModal, dumpHighlights } from "./commands/diagnostics";
import { READER_VIEW_TYPE, ReaderView } from "./ui/ReaderView";
import { describe } from "./sources/ServerSource";

export default class ExCalibrePlugin extends Plugin {
	settings!: ExCalibreSettings;

	async onload() {
		await this.loadSettings();
		this.addSettingTab(new ExCalibreSettingTab(this.app, this));

		this.registerView(READER_VIEW_TYPE, (leaf) => new ReaderView(leaf, this));

		// 왼쪽 사이드바 리본 (흑백 책 아이콘)
		//  - 클릭: Calibre 서재를 분할 화면으로 연다
		//  - 오른쪽 클릭: ExCalibre 메뉴
		const ribbon = this.addRibbonIcon("book", "Calibre 서재 열기 (오른쪽 클릭: 메뉴)", () => void this.openReader());
		this.registerDomEvent(ribbon, "contextmenu", (evt) => {
			evt.preventDefault();
			this.openRibbonMenu(evt);
		});

		this.addCommand({
			id: "open-library",
			name: "Calibre 서재 열기",
			callback: () => void this.openReader(),
		});

		this.addCommand({
			id: "open-book",
			name: "책 골라서 열기",
			callback: () => void this.pickAndOpenBook(),
		});

		this.addCommand({
			id: "test-connection",
			name: "연결 테스트",
			callback: () => void this.testConnection(),
		});

		this.addCommand({
			id: "dump-highlights",
			name: "하이라이트 원본 덤프 (개발용)",
			callback: () => void this.dumpHighlights(),
		});
	}

	private openRibbonMenu(evt: MouseEvent) {
		const menu = new Menu();
		menu.addItem((item) =>
			item
				.setTitle("Calibre 서재 열기")
				.setIcon("book")
				.onClick(() => void this.openReader()),
		);
		menu.addItem((item) =>
			item
				.setTitle("책 골라서 열기")
				.setIcon("search")
				.onClick(() => void this.pickAndOpenBook()),
		);
		menu.addSeparator();
		menu.addItem((item) =>
			item
				.setTitle("연결 테스트")
				.setIcon("plug")
				.onClick(() => void this.testConnection()),
		);
		menu.addItem((item) =>
			item
				.setTitle("하이라이트 원본 덤프 (개발용)")
				.setIcon("file-json")
				.onClick(() => void this.dumpHighlights()),
		);
		menu.showAtMouseEvent(evt);
	}

	/**
	 * Calibre 서재 보기를 연다. 이미 열려 있으면 그 창을 앞으로 가져온다.
	 * 열람 위치는 설정을 따른다 (기본: 오른쪽 분할 화면, 휴대폰은 새 탭).
	 */
	async openReader(url?: string): Promise<ReaderView | null> {
		const { workspace } = this.app;
		let leaf: WorkspaceLeaf | null = workspace.getLeavesOfType(READER_VIEW_TYPE)[0] ?? null;
		if (!leaf) {
			const where = Platform.isPhone ? "tab" : this.settings.readerLocation;
			if (where === "sidebar") leaf = workspace.getRightLeaf(false);
			else if (where === "tab") leaf = workspace.getLeaf("tab");
			else leaf = workspace.getLeaf("split", "vertical");
			if (!leaf) return null;
			await leaf.setViewState({ type: READER_VIEW_TYPE, active: true });
		}
		await workspace.revealLeaf(leaf);
		const view = leaf.view instanceof ReaderView ? leaf.view : null;
		if (view && url) await view.openUrl(url);
		return view;
	}

	/** 서버에서 책을 검색해 골라 바로 웹 리더로 연다 */
	async pickAndOpenBook() {
		const s = this.settings;
		const server = new ServerSource(obsidianFetcher, {
			baseUrl: s.serverUrl,
			libraryId: s.libraryId,
			credentials: s.username ? { username: s.username, password: s.password } : null,
		});
		const report = await server.testConnection();
		if (!report.ok) {
			new Notice(`ExCalibre: ${report.message}`, 8000);
			return;
		}
		new BookSuggestModal(this.app, server, (book) => {
			void (async () => {
				if (!book.formats.length) {
					new Notice("ExCalibre: 이 책에는 읽을 수 있는 파일이 없습니다.");
					return;
				}
				try {
					const lib = await server.currentLibraryId();
					const view = await this.openReader();
					if (view) await view.openUrl(view.bookUrl(book, lib));
				} catch (e) {
					new Notice(`ExCalibre: ${describe(e)}`);
				}
			})();
		}).open();
	}

	/** Calibre 연결 상태를 확인하고 결과 창을 띄운다 */
	async testConnection() {
		const res = await this.resolve();
		new ReportModal(this.app, res.reports, res.source).open();
		res.source?.dispose?.();
	}

	/** 책을 골라 하이라이트 원본 JSON을 vault에 저장한다 */
	async dumpHighlights() {
		const res = await this.resolve();
		const source = res.source;
		if (!source) {
			new ReportModal(this.app, res.reports, null).open();
			return;
		}
		new BookSuggestModal(this.app, source, (book) => {
			void dumpHighlights(this.app, source, book, this.settings.debugFolder).finally(() => source.dispose?.());
		}).open();
	}

	/** 설정에 맞는 소스를 만들어 연결까지 확인한다 */
	async resolve(): Promise<ResolveResult> {
		const s = this.settings;
		const deps = desktopLocalDeps();
		const notice = new Notice("ExCalibre: Calibre에 연결하는 중…", 0);
		try {
			return await resolveSource(
				s.sourceMode,
				() =>
					new ServerSource(obsidianFetcher, {
						baseUrl: s.serverUrl,
						libraryId: s.libraryId,
						credentials: s.username ? { username: s.username, password: s.password } : null,
					}),
				deps ? () => new LocalDbSource(deps, { libraryPath: s.localLibraryPath, userTypes: s.localUserTypes }) : null,
			);
		} finally {
			notice.hide();
		}
	}

	async loadSettings() {
		const saved = (await this.loadData()) as Partial<ExCalibreSettings> | null;
		this.settings = { ...DEFAULT_SETTINGS, ...(saved ?? {}) };
	}

	async saveSettings() {
		await this.saveData(this.settings);
	}
}
