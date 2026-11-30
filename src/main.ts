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

/**
 * ExCalibre — 할 수 있는 일은 두 가지:
 *   1. Calibre 서재 열기 (리본 클릭): 책을 골라 노트 옆에서 읽기. 읽는 동안 하이라이트가 자동으로 노트에 들어간다.
 *   2. 하이라이트 가져오기: 책마다 하이라이트 개수를 보고 골라서 한꺼번에 가져오기.
 */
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

		// 리본: 클릭하면 서재, 오른쪽 클릭하면 메뉴
		const ribbon = this.addRibbonIcon("book", "Calibre 서재 열기", () => void this.openLibrary());
		this.registerDomEvent(ribbon, "contextmenu", (evt) => {
			evt.preventDefault();
			this.openRibbonMenu(evt);
		});

		this.addCommand({
			id: "open-library",
			name: "Calibre 서재 열기",
			callback: () => void this.openLibrary(),
		});
		this.addCommand({
			id: "import-highlights",
			name: "하이라이트 가져오기",
			callback: () => this.openImport(),
		});
		this.addCommand({
			id: "test-connection",
			name: "연결 테스트",
			callback: () => void this.testConnection(),
		});
		// 개발자 도구를 켰을 때만 명령 팔레트에 보인다
		this.addCommand({
			id: "dump-highlights",
			name: "하이라이트 원본 덤프 (개발자 도구)",
			checkCallback: (checking) => {
				if (!this.settings.devTools) return false;
				if (!checking) void this.dumpHighlights();
				return true;
			},
		});
	}

	private openRibbonMenu(evt: MouseEvent) {
		const menu = new Menu();
		menu.addItem((item) =>
			item
				.setTitle("Calibre 서재 열기")
				.setIcon("book")
				.onClick(() => void this.openLibrary()),
		);
		menu.addItem((item) =>
			item
				.setTitle("하이라이트 가져오기")
				.setIcon("download")
				.onClick(() => this.openImport()),
		);
		menu.showAtMouseEvent(evt);
	}

	// ── 서재 창 ──────────────────────────────────────────────

	/**
	 * Calibre 서재 창을 연다. 이미 열려 있으면 그 창을 앞으로 가져온다.
	 * 위치는 설정을 따른다 (기본: 오른쪽 분할 화면, 휴대폰은 새 탭).
	 */
	async openLibrary(): Promise<ReaderView | null> {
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
		return leaf.view instanceof ReaderView ? leaf.view : null;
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

	private readerViews(): ReaderView[] {
		return this.app.workspace
			.getLeavesOfType(READER_VIEW_TYPE)
			.map((l) => l.view)
			.filter((v): v is ReaderView => v instanceof ReaderView);
	}

	/** 서재 창이 열릴 때 (ReaderView가 부른다) */
	onReaderOpened() {
		this.liveSync.reset();
		this.updateSyncStatus();
	}

	/** 서재 목록에서 책을 열었을 때 — 로그인 여부와 상관없이 그 책의 하이라이트를 따라간다 */
	onBookOpened(book: CalibreBook) {
		this.liveSync.noteOpened(book);
		void this.autoSyncTick();
	}

	// ── 하이라이트 ───────────────────────────────────────────

	/** 10초마다: 서재 창이 열려 있고 자동 가져오기가 켜져 있으면 새 하이라이트 확인 */
	async autoSyncTick() {
		if (!this.settings.autoSync || !this.readerViews().length) return;
		const results = await this.liveSync.tick();
		this.reportSync(results, false);
	}

	/** 서재 창의 가져오기 버튼: 읽고 있는 책이 있으면 바로 가져오고, 없으면 가져오기 창 */
	async importNow(book: CalibreBook | null) {
		if (!book) {
			this.openImport();
			return;
		}
		try {
			const r = await this.liveSync.syncBook(book);
			this.reportSync(r ? [r] : [], true);
		} catch (e) {
			this.notify(describe(e), 8000);
		}
	}

	/** 하이라이트 가져오기: 책마다 하이라이트 개수를 미리 보고 골라서 가져온다 */
	openImport() {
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
			async () => {
				const st = await this.serverSource()?.webHighlightStatus().catch(() => null);
				return st && !st.canSave
					? "Calibre 서버가 읽기 전용이라 웹 리더에서 칠한 하이라이트가 저장되지 않고 있습니다. 설정 → ExCalibre → 연결 테스트를 눌러 해결 방법을 확인하세요."
					: null;
			},
		).open();
	}

	/** 결과 알림 (열기 링크) + 서재 창 상태 표시 */
	private reportSync(results: SyncedBook[], manual: boolean) {
		for (const r of results) {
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
		if (manual && !results.length) this.notify("새 하이라이트가 없습니다.");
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

	notify(message: string, timeout = 5000) {
		new Notice(`ExCalibre: ${message}`, timeout);
	}

	// ── 소스 ─────────────────────────────────────────────────

	/** Content Server (설정이 바뀌면 다시 만든다) */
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

	/** 로컬 metadata.db (데스크톱에서 서재 폴더를 설정했을 때만) */
	localSource(): LocalDbSource | null {
		const deps = desktopLocalDeps();
		if (!deps || !this.settings.localLibraryPath.trim()) return null;
		this.local ??= new LocalDbSource(deps, { libraryPath: this.settings.localLibraryPath, userTypes: this.settings.localUserTypes });
		return this.local;
	}

	/** Calibre 연결 상태 + 웹 하이라이트 저장 가능 여부를 확인하고 결과 창을 띄운다 */
	async testConnection() {
		const res = await this.resolve();
		const server = this.serverSource();
		if (server && res.reports.some((r) => r.source === "server" && r.ok)) {
			const st = await server.webHighlightStatus().catch(() => null);
			if (st)
				res.reports.push({
					ok: st.canSave,
					source: "server",
					message: st.canSave
						? "웹 리더 하이라이트: Calibre에 저장됩니다."
						: "웹 리더 하이라이트: 서버가 읽기 전용이라 저장되지 않습니다. Calibre → Preferences → Sharing over the net → Advanced 에서 'Allow un-authenticated local connections to make changes'를 켜고 서버를 다시 시작하세요.",
				});
		}
		new ReportModal(this.app, res.reports, res.source).open();
		res.source?.dispose?.();
		for (const v of this.readerViews()) void v.checkWebHighlights();
	}

	/** 개발자 도구: 책을 골라 하이라이트 원본 JSON을 vault에 저장한다 */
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
