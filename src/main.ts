import { Notice, Plugin } from "obsidian";
import { DEFAULT_SETTINGS, type ExCalibreSettings, ExCalibreSettingTab } from "./settings";
import { desktopLocalDeps, obsidianFetcher } from "./platform";
import { ServerSource } from "./sources/ServerSource";
import { LocalDbSource } from "./sources/LocalDbSource";
import { type ResolveResult, resolveSource } from "./sources/resolveSource";
import { BookSuggestModal } from "./ui/BookSuggestModal";
import { ReportModal, dumpHighlights } from "./commands/diagnostics";

export default class ExCalibrePlugin extends Plugin {
	settings!: ExCalibreSettings;

	async onload() {
		await this.loadSettings();
		this.addSettingTab(new ExCalibreSettingTab(this.app, this));

		this.addCommand({
			id: "test-connection",
			name: "연결 테스트",
			callback: async () => {
				const res = await this.resolve();
				new ReportModal(this.app, res.reports, res.source).open();
				res.source?.dispose?.();
			},
		});

		this.addCommand({
			id: "dump-highlights",
			name: "하이라이트 원본 덤프 (개발용)",
			callback: async () => {
				const res = await this.resolve();
				const source = res.source;
				if (!source) {
					new ReportModal(this.app, res.reports, null).open();
					return;
				}
				new BookSuggestModal(this.app, source, (book) => {
					void dumpHighlights(this.app, source, book, this.settings.debugFolder).finally(() => source.dispose?.());
				}).open();
			},
		});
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
