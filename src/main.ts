import { bookdropApi } from "./bookdrop";
import { Menu, Notice, Platform, Plugin, type TFile, type WorkspaceLeaf, moment } from "obsidian";
import { DEFAULT_SETTINGS, type ExCalibreSettings, ExCalibreSettingTab } from "./settings";
import { desktopLocalDeps, findCalibreLibrary, obsidianFetcher, pickCalibreLibrary } from "./platform";
import { ServerSource } from "./sources/ServerSource";
import { LocalDbSource } from "./sources/LocalDbSource";
import { type ResolveResult, resolveSource } from "./sources/resolveSource";
import { BookSuggestModal } from "./ui/BookSuggestModal";
import { ReportModal, dumpHighlights } from "./commands/diagnostics";
import { READER_VIEW_TYPE, ReaderView } from "./ui/ReaderView";
import { describe } from "./sources/ServerSource";
import { type NoteQuery, NoteWriter } from "./notes/NoteWriter";
import { LiveSync, type SyncedBook } from "./sync/LiveSync";
import type { CalibreBook } from "./models";
import { ImportModal } from "./ui/ImportModal";
import { scanLibrary } from "./sync/scan";
import { type Lang, setLanguage, t } from "./i18n";
import { EXCALIBRE_ICON, registerIcons } from "./ui/icon";
import { calibreAppHighlightLink, readerHighlightLink } from "./reader/urls";
import type { LinkFor } from "./notes/format";

/** 읽는 동안 Highlight를 확인하는 간격 */
const SYNC_INTERVAL_MS = 10_000;

/**
 * ExCalibre — 할 수 있는 일은 두 가지:
 *   1. Calibre 서재 열기 (리본 클릭): 책을 골라 노트 옆에서 읽기. 읽는 동안 Highlight가 자동으로 노트에 들어간다.
 *   2. Highlight 가져오기: 책마다 Highlight 개수를 보고 골라서 한꺼번에 가져오기.
 */
export default class ExCalibrePlugin extends Plugin {
	settings!: ExCalibreSettings;
	writer!: NoteWriter;
	/**
	 * 다른 플러그인(Bookdrop·SuperLink 등)이 쓰는 API: app.plugins.plugins.excalibre.api
	 * version이 바뀌면 호환되지 않는 변경이다.
	 */
	readonly api = {
		version: 1,
		/** Calibre 책의 노트 (ExCalibre 노트, 또는 Calibre Highlight가 들어간 책 노트). 없으면 null */
		findNote: (q: NoteQuery): TFile | null => this.writer?.query(q) ?? null,
	};
	liveSync!: LiveSync;
	private server: ServerSource | null = null;
	private local: LocalDbSource | null = null;

	async onload() {
		await this.loadSettings();
		this.applyLanguage();
		registerIcons();
		this.writer = new NoteWriter(
			this.app,
			() => this.settings.noteFolder,
			() => ({
				linkFor: this.linkFor(),
				highlightTemplate: this.settings.highlightTemplate,
				headerTemplate: this.settings.headerTemplate,
				chapterLevel: this.settings.chapterLevel,
				syncEdits: this.settings.syncEdits,
				sourceTag: this.settings.sourceTag,
				prints: this.settings.blockPrints,
			}),
			() => this.settings.bookdropNotes,
			() => bookdropApi(this.app),
			() => this.settings.bookdropCreate,
			async (prints) => {
				Object.assign(this.settings.blockPrints, prints);
				await this.saveData(this.settings);
			},
		);
		this.liveSync = new LiveSync({
			server: () => this.serverSource(),
			local: () => this.localSource(),
			mode: () => this.settings.sourceMode,
			write: async (book, hs) => {
				const r = await this.writer.write(book, hs);
				return r ? { added: r.added.length, updated: r.updated.length, notePath: r.file.path, created: r.created, inBookNote: r.inBookNote } : null;
			},
		});
		// 서재 창이 열려 있고 자동 가져오기가 켜져 있을 때만 실제로 확인한다
		this.registerInterval(window.setInterval(() => void this.autoSyncTick(), SYNC_INTERVAL_MS));
		this.addSettingTab(new ExCalibreSettingTab(this.app, this));
		// 노트의 "책에서 보기" 링크: obsidian://excalibre?book=…&fmt=…&cfi=…
		this.registerObsidianProtocolHandler("excalibre", (params) => void this.openHighlightLink(params));
		this.registerView(READER_VIEW_TYPE, (leaf) => new ReaderView(leaf, this));

		// 리본: 클릭하면 서재, 오른쪽 클릭하면 메뉴
		const ribbon = this.addRibbonIcon(EXCALIBRE_ICON, t("ribbon.tooltip"), () => void this.openLibrary());
		this.registerDomEvent(ribbon, "contextmenu", (evt) => {
			evt.preventDefault();
			this.openRibbonMenu(evt);
		});

		this.addCommand({
			id: "open-library",
			name: t("cmd.openLibrary"),
			callback: () => void this.openLibrary(),
		});
		this.addCommand({
			id: "import-highlights",
			name: t("cmd.import"),
			callback: () => this.openImport(),
		});
		this.addCommand({
			id: "test-connection",
			name: t("cmd.testConnection"),
			callback: () => void this.testConnection(),
		});
		// 개발자 도구를 켰을 때만 명령 팔레트에 보인다
		this.addCommand({
			id: "dump-highlights",
			name: t("cmd.dump"),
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
				.setTitle(t("cmd.openLibrary"))
				.setIcon(EXCALIBRE_ICON)
				.onClick(() => void this.openLibrary()),
		);
		menu.addItem((item) =>
			item
				.setTitle(t("cmd.import"))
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

	/** 설정에 맞는 "책에서 보기" 링크 */
	private linkFor(): LinkFor | undefined {
		const s = this.settings;
		if (s.highlightLink === "none") return undefined;
		if (s.highlightLink === "app" && Platform.isDesktopApp) return calibreAppHighlightLink;
		return (h) => readerHighlightLink(h, s.libraryId || undefined);
	}

	/** 노트의 "책에서 보기"를 눌렀을 때: 서재 창에서 그 책을 그 위치로 연다 */
	async openHighlightLink(params: Record<string, string>) {
		const id = Number(params.book);
		const server = this.serverSource();
		if (!server) {
			this.notify(t("err.noServerUrl"));
			return;
		}
		if (!Number.isInteger(id)) return;
		const book = await server.getBook(id).catch(() => null);
		if (!book) {
			this.notify(t("notice.bookNotFound", { id }));
			return;
		}
		const view = await this.openLibrary();
		await view?.openBook(book, { fmt: params.fmt, bookpos: params.cfi });
	}

	/** 서재 화면 설정을 바꿨을 때: 열린 서재 창을 새 방식으로 다시 그린다 (읽던 책은 그대로) */
	refreshLibraryViews() {
		for (const v of this.readerViews()) v.refreshLibrary();
	}

	/** 서재 목록에서 책을 열었을 때 — 로그인 여부와 상관없이 그 책의 Highlight를 따라간다 */
	onBookOpened(book: CalibreBook) {
		this.liveSync.noteOpened(book);
		void this.autoSyncTick();
	}

	// ── Highlight ───────────────────────────────────────────

	/** 10초마다: 서재 창이 열려 있고 자동 가져오기가 켜져 있으면 새 Highlight 확인 */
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

	/** Highlight 가져오기: 책마다 Highlight 개수를 미리 보고 골라서 가져온다 */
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
				return st && !st.canSave ? t("import.readonlyHint") : null;
			},
		).open();
	}

	/** 결과 알림 (열기 링크) + 서재 창 상태 표시 */
	private reportSync(results: SyncedBook[], manual: boolean) {
		for (const r of results) {
			const msg = createFragment((f) => {
				const parts: string[] = [];
				if (r.write.added) parts.push(t(r.write.created ? "notice.addedNew" : r.write.inBookNote ? "notice.addedBookNote" : "notice.added", { title: r.book.title, n: r.write.added }));
				if (r.write.updated) parts.push(t("notice.updated", { title: r.book.title, n: r.write.updated }));
				f.appendText(`ExCalibre: ${parts.join("")}`);
				const link = f.createEl("a", { text: t("notice.open"), href: "#" });
				link.addEventListener("click", (evt) => {
					evt.preventDefault();
					void this.app.workspace.openLinkText(r.write.notePath, "", false);
				});
			});
			new Notice(msg, 8000);
		}
		if (manual && !results.length) this.notify(t("notice.nothingNew"));
		this.updateSyncStatus(results);
	}

	private updateSyncStatus(results: SyncedBook[] = []) {
		const time = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
		let text: string;
		if (!this.settings.autoSync) text = t("sync.off");
		else if (this.liveSync.lastError) text = t("sync.problem", { error: this.liveSync.lastError });
		else if (results.length) text = t("sync.done", { time, n: results.reduce((n, r) => n + r.write.added + r.write.updated, 0) });
		else text = t("sync.on");
		for (const v of this.readerViews()) v.setSyncStatus(text);
	}

	/** 설정의 언어 (자동이면 Obsidian 언어) 적용 */
	private applyLanguage() {
		const pref = this.settings.language;
		const lang: Lang = pref === "auto" ? (moment.locale().toLowerCase().startsWith("ko") ? "ko" : "en") : pref;
		setLanguage(lang);
	}

	/** 설정에서 언어를 바꿨을 때: 화면을 새 언어로 다시 그린다 (명령 이름은 다시 시작 후) */
	onLanguageChanged(rerenderSettings: () => void) {
		this.applyLanguage();
		rerenderSettings();
		for (const v of this.readerViews()) v.relabel();
		this.updateSyncStatus();
		this.notify(t("notice.restartForCommands"), 8000);
	}

	// ── 내 컴퓨터의 Calibre 서재 찾기 (데스크톱) ─────────────

	/** Finder로 metadata.db를 고르게 하고 그 폴더를 돌려준다 */
	async browseLocalLibrary(): Promise<string | null> {
		const picked = await pickCalibreLibrary();
		if (!picked) return null;
		if (!picked.isMetadataDb) {
			this.notify(t("notice.notMetadataDb"), 8000);
			return null;
		}
		return picked.folder;
	}

	/** Calibre 설정 파일과 기본 위치에서 서재를 찾는다 */
	async findLocalLibrary(): Promise<string | null> {
		const found = await findCalibreLibrary();
		if (!found) this.notify(t("notice.libraryNotFound"), 8000);
		return found;
	}

	/** 지정한 서재를 바로 열어 보고 책 수를 알려 준다 */
	async confirmLocalLibrary() {
		const local = this.localSource();
		if (!local) return;
		const r = await local.testConnection();
		this.notify(r.ok ? t("notice.libraryFound", { path: this.settings.localLibraryPath, n: r.bookCount ?? 0 }) : r.message, 8000);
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

	/** Calibre 연결 상태 + 웹 Highlight 저장 가능 여부를 확인하고 결과 창을 띄운다 */
	async testConnection() {
		const res = await this.resolve();
		const server = this.serverSource();
		if (server && res.reports.some((r) => r.source === "server" && r.ok)) {
			const st = await server.webHighlightStatus().catch(() => null);
			if (st)
				res.reports.push({
					ok: st.canSave,
					source: "server",
					message: st.canSave ? t("test.webOk") : t("test.webReadonly"),
				});
		}
		new ReportModal(this.app, res.reports, res.source).open();
		res.source?.dispose?.();
		for (const v of this.readerViews()) void v.checkWebHighlights();
	}

	/** 개발자 도구: 책을 골라 Highlight 원본 JSON을 vault에 저장한다 */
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
		const notice = new Notice(`ExCalibre: ${t("notice.connecting")}`, 0);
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
		this.settings.blockPrints = { ...(saved?.blockPrints ?? {}) };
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
