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
import { NoteWriter } from "./notes/NoteWriter";
import { LiveSync, type SyncedBook } from "./sync/LiveSync";
import type { CalibreBook } from "./models";
import { ImportModal } from "./ui/ImportModal";
import { scanLibrary } from "./sync/scan";

/** 읽는 동안 하이라이트를 확인하는 간격 */
const SYNC_INTERVAL_MS = 10_000;

export default class ExCalibrePlugin extends Plugin {
	settings!: ExCalibreSettings;
	writer!: NoteWriter;
	liveSync!: LiveSync;
	private server: ServerSource | null = null;
	private local: LocalDbSource | null = null;

	async onload() {
		await this.loadSettings();
		this.writer = new NoteWriter(this.app, () => this.settings.noteFolder);
		this.liveSync = new LiveSync({
			server: () => this.serverSource(),
			local: () => this.localSource(),
			mode: () => this.settings.sourceMode,
			write: async (book, hs) => {
				const r = await this.writer.write(book, hs);
				return r ? { added: r.added.length, notePath: r.file.path, created: r.created } : null;
			},
		});
		// 서재 창이 열려 있고 자동 가져오기가 켜져 있을 때만 실제로 확인한다
		this.registerInterval(window.setInterval(() => void this.autoSyncTick(), SYNC_INTERVAL_MS));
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
			id: "preview-import",
			name: "하이라이트 미리 보고 가져오기",
			callback: () => this.openImportPreview(),
		});

		this.addCommand({
			id: "import-highlights",
			name: "책 하이라이트 가져오기",
			callback: () => void this.pickAndImport(),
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
		menu.addItem((item) =>
			item
				.setTitle("하이라이트 미리 보고 가져오기")
				.setIcon("list-checks")
				.onClick(() => this.openImportPreview()),
		);
		menu.addItem((item) =>
			item
				.setTitle("책 하이라이트 가져오기")
				.setIcon("download")
				.onClick(() => void this.pickAndImport()),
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
		this.reveal(leaf);
		const view = leaf.view instanceof ReaderView ? leaf.view : null;
		if (view && url) await view.openUrl(url);
		return view;
	}

	/**
	 * 창을 앞으로 가져온다. Obsidian의 창 보이기 API는 1.7.2부터라서,
	 * 1.5.0에서도 되는 방법으로: 접힌 오른쪽 사이드바면 펼치고, 그 창에 포커스.
	 */
	private reveal(leaf: WorkspaceLeaf) {
		const { workspace } = this.app;
		const side = workspace.rightSplit;
		if (leaf.getRoot() === side && side.collapsed) side.expand();
		workspace.setActiveLeaf(leaf, { focus: true });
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
					// 직접 연 책은 로그인 여부와 상관없이 읽는 동안 하이라이트를 따라간다
					this.liveSync.noteOpened(book);
					void this.autoSyncTick();
				} catch (e) {
					new Notice(`ExCalibre: ${describe(e)}`);
				}
			})();
		}).open();
	}

	private readerViews(): ReaderView[] {
		return this.app.workspace
			.getLeavesOfType(READER_VIEW_TYPE)
			.map((l) => l.view)
			.filter((v): v is ReaderView => v instanceof ReaderView);
	}

	/** 서재 창이 열리거나 닫힐 때 (ReaderView가 부른다) */
	onReaderOpened() {
		this.liveSync.reset();
		this.updateSyncStatus();
	}

	/** 10초마다: 서재 창이 열려 있고 자동 가져오기가 켜져 있으면 새 하이라이트 확인 */
	async autoSyncTick() {
		if (!this.settings.autoSync || !this.readerViews().length) return;
		const results = await this.liveSync.tick();
		this.reportSync(results, false);
	}

	/** 도구 막대의 '가져오기' 버튼: 지금 읽는 책을 바로 확인하고, 모르겠으면 책을 고르게 한다 */
	async importNow() {
		const active = await this.liveSync.activeBooks().catch(() => []);
		if (!active.length) {
			// 지금 읽는 책을 모르면 서재 전체를 미리 보여 주고 고르게 한다
			this.openImportPreview();
			return;
		}
		const results: SyncedBook[] = [];
		for (const [book] of active) {
			try {
				const r = await this.liveSync.syncBook(book);
				if (r) results.push(r);
			} catch (e) {
				new Notice(`ExCalibre: ${describe(e)}`, 8000);
				return;
			}
		}
		this.reportSync(results, true);
	}

	/** 서재 전체의 하이라이트 개수를 미리 보고 골라서 가져오기 */
	openImportPreview() {
		new ImportModal(
			this.app,
			this.writer,
			(onProgress, isCancelled) =>
				scanLibrary({
					mode: this.settings.sourceMode,
					server: this.serverSource(),
					local: this.localSource(),
					onProgress,
					isCancelled,
				}),
			() => this.settings.noteFolder,
		).open();
	}

	/** 책을 골라 그 책의 하이라이트를 노트로 가져온다 */
	async pickAndImport() {
		const res = await this.resolve();
		const source = res.source;
		if (!source) {
			new ReportModal(this.app, res.reports, null).open();
			return;
		}
		new BookSuggestModal(this.app, source, (book: CalibreBook) => {
			void (async () => {
				try {
					const r = await this.liveSync.syncBook(book);
					this.reportSync(r ? [r] : [], true);
					if (r) await this.app.workspace.openLinkText(r.write.notePath, "", false);
				} catch (e) {
					new Notice(`ExCalibre: ${describe(e)}`, 8000);
				} finally {
					source.dispose?.();
				}
			})();
		}).open();
	}

	/** 결과 알림 (누르면 노트 열기) + 서재 창 상태 표시 */
	private reportSync(results: SyncedBook[], manual: boolean) {
		for (const r of results) {
			// 알림 안의 '열기'를 누르면 그 책의 노트로 이동
			const msg = createFragment((f) => {
				f.appendText(`ExCalibre: 「${r.book.title}」 하이라이트 ${r.write.added}개 ${r.write.created ? "— 새 노트를 만들었습니다" : "추가"} · `);
				const link = f.createEl("a", { text: "열기", href: "#" });
				link.addEventListener("click", (evt) => {
					evt.preventDefault();
					void this.app.workspace.openLinkText(r.write.notePath, "", false);
				});
			});
			new Notice(msg, 8000);
		}
		if (manual && !results.length) new Notice("ExCalibre: 새 하이라이트가 없습니다.");
		this.updateSyncStatus(results);
	}

	private updateSyncStatus(results: SyncedBook[] = []) {
		const time = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
		let text: string;
		if (!this.settings.autoSync) text = "자동 가져오기 꺼짐";
		else if (this.liveSync.lastError) text = `자동 가져오기 문제: ${this.liveSync.lastError}`;
		else if (results.length) text = `${time} · ${results.reduce((n, r) => n + r.write.added, 0)}개 가져옴`;
		else text = "자동 가져오기 켜짐";
		for (const v of this.readerViews()) v.setSyncStatus(text);
	}

	/** 자동 가져오기용 소스 (설정이 바뀌면 다시 만든다) */
	serverSource(): ServerSource | null {
		const s = this.settings;
		if (!s.serverUrl.trim()) return null;
		this.server ??= new ServerSource(obsidianFetcher, {
			baseUrl: s.serverUrl,
			libraryId: s.libraryId,
			credentials: s.username ? { username: s.username, password: s.password } : null,
		});
		return this.server;
	}

	localSource(): LocalDbSource | null {
		const deps = desktopLocalDeps();
		if (!deps || !this.settings.localLibraryPath.trim()) return null;
		this.local ??= new LocalDbSource(deps, { libraryPath: this.settings.localLibraryPath, userTypes: this.settings.localUserTypes });
		return this.local;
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
		// 주소·계정·폴더가 바뀌었을 수 있으니 소스를 새로 만든다
		this.server = null;
		this.local?.dispose();
		this.local = null;
		this.updateSyncStatus();
	}

	onunload() {
		this.local?.dispose();
	}
}
