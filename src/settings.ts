import { type App, Platform, PluginSettingTab, Setting, type SettingDefinitionItem, type TextComponent, requireApiVersion } from "obsidian";
import type ExCalibrePlugin from "./main";
import type { SourceMode } from "./sources/resolveSource";
import type { CalibreUserType } from "./models";
import { FolderSuggest } from "./ui/FolderSuggest";
import { t } from "./i18n";

export type ReaderLocation = "split" | "tab" | "sidebar";
export type LanguageSetting = "auto" | "ko" | "en";
export type LibraryView = "simple" | "calibre";
export type HighlightLink = "reader" | "app" | "none";

export interface ExCalibreSettings {
	language: LanguageSetting;
	sourceMode: SourceMode;
	serverUrl: string;
	libraryId: string;
	username: string;
	password: string;
	localLibraryPath: string;
	localUserTypes: CalibreUserType[];
	debugFolder: string;
	readerLocation: ReaderLocation;
	libraryView: LibraryView;
	highlightLink: HighlightLink;
	noteFolder: string;
	autoSync: boolean;
	devTools: boolean;
}

export const DEFAULT_SETTINGS: ExCalibreSettings = {
	language: "auto",
	sourceMode: "auto",
	serverUrl: "http://localhost:8080",
	libraryId: "",
	username: "",
	password: "",
	localLibraryPath: "",
	localUserTypes: ["local", "web"],
	debugFolder: "ExCalibre/_debug",
	readerLocation: "split",
	libraryView: "simple",
	highlightLink: "reader",
	noteFolder: "ExCalibre",
	autoSync: true,
	devTools: false,
};

/** 설정 화면에서만 쓰는 가상 키 — localUserTypes 배열을 드롭다운 하나로 보여 준다 */
const USER_TYPES_KEY = "localUserTypesChoice";
type UserTypesChoice = "both" | CalibreUserType;

type TextKey = "serverUrl" | "libraryId" | "username" | "debugFolder";

interface TextDef {
	kind: "text";
	key: TextKey;
	name: string;
	desc: string;
	placeholder?: string;
}
interface DropdownDef {
	kind: "dropdown";
	key: "language" | "sourceMode" | "readerLocation" | "libraryView" | "highlightLink" | typeof USER_TYPES_KEY;
	name: string;
	desc: string;
	options: Record<string, string>;
}
/** vault 폴더 고르기 — 칸을 누르면 폴더 목록이 뜬다 */
interface FolderDef {
	kind: "folder";
	key: "noteFolder";
	name: string;
	desc: string;
	placeholder?: string;
}
/** 내 컴퓨터의 Calibre 서재 폴더 — 찾아보기(Finder) / 자동 찾기 버튼 */
interface LibraryPathDef {
	kind: "libraryPath";
	name: string;
	desc: string;
	placeholder?: string;
}
interface ButtonDef {
	kind: "button";
	name: string;
	desc: string;
	text: string;
	run: (tab: ExCalibreSettingTab) => void;
}
interface ToggleDef {
	kind: "toggle";
	key: "autoSync" | "devTools";
	name: string;
	desc: string;
}
interface PasswordDef {
	kind: "password";
	name: string;
	desc: string;
}
type RowDef = TextDef | DropdownDef | ToggleDef | FolderDef | LibraryPathDef | PasswordDef | ButtonDef;
interface GroupDef {
	heading?: string;
	desktopOnly?: boolean;
	rows: RowDef[];
}

/**
 * 설정 항목 목록 — 1.13+의 선언형 설정(getSettingDefinitions)과
 * 예전 버전용 display()가 모두 이 목록 하나에서 만들어진다.
 * 순서: 자주 손대는 것 → 거의 안 손대는 것. 문구는 화면 언어를 따른다.
 */
function layout(): GroupDef[] {
	const sourceOptions: Record<string, string> = { auto: t("set.sourceMode.auto"), server: t("set.sourceMode.server") };
	if (Platform.isDesktopApp) {
		sourceOptions.local = t("set.sourceMode.local");
		sourceOptions.both = t("set.sourceMode.both");
	}
	return [
		{
			heading: t("set.group.language"),
			rows: [
				{
					kind: "dropdown",
					key: "language",
					name: t("set.language"),
					desc: t("set.language.desc"),
					options: { auto: t("set.language.auto"), ko: "한국어", en: "English" },
				},
			],
		},
		{
			heading: t("set.group.connection"),
			rows: [
				{ kind: "text", key: "serverUrl", name: t("set.serverUrl"), desc: t("set.serverUrl.desc"), placeholder: "http://localhost:8080" },
				{ kind: "text", key: "username", name: t("set.username"), desc: t("set.username.desc") },
				{ kind: "password", name: t("set.password"), desc: t("set.password.desc") },
				{
					kind: "button",
					name: t("set.test"),
					desc: t("set.test.desc"),
					text: t("set.test.button"),
					run: (tab) => void tab.plugin.testConnection(),
				},
				{ kind: "text", key: "libraryId", name: t("set.libraryId"), desc: t("set.libraryId.desc") },
			],
		},
		{
			heading: t("set.group.highlights"),
			rows: [
				{ kind: "folder", key: "noteFolder", name: t("set.noteFolder"), desc: t("set.noteFolder.desc"), placeholder: "ExCalibre" },
				{ kind: "toggle", key: "autoSync", name: t("set.autoSync"), desc: t("set.autoSync.desc") },
				{
					kind: "dropdown",
					key: "highlightLink",
					name: t("set.highlightLink"),
					desc: t("set.highlightLink.desc"),
					options: Platform.isDesktopApp
						? { reader: t("set.highlightLink.reader"), app: t("set.highlightLink.app"), none: t("set.highlightLink.none") }
						: { reader: t("set.highlightLink.reader"), none: t("set.highlightLink.none") },
				},
				{ kind: "dropdown", key: "sourceMode", name: t("set.sourceMode"), desc: t("set.sourceMode.desc"), options: sourceOptions },
			],
		},
		{
			heading: t("set.group.reading"),
			rows: [
				{
					kind: "dropdown",
					key: "readerLocation",
					name: t("set.readerLocation"),
					desc: t("set.readerLocation.desc"),
					options: {
						split: t("set.readerLocation.split"),
						tab: t("set.readerLocation.tab"),
						sidebar: t("set.readerLocation.sidebar"),
					},
				},
				{
					kind: "dropdown",
					key: "libraryView",
					name: t("set.libraryView"),
					desc: t("set.libraryView.desc"),
					options: { simple: t("set.libraryView.simple"), calibre: t("set.libraryView.calibre") },
				},
			],
		},
		{
			heading: t("set.group.local"),
			desktopOnly: true,
			rows: [
				{ kind: "libraryPath", name: t("set.localPath"), desc: t("set.localPath.desc"), placeholder: "~/Calibre Library" },
				{
					kind: "dropdown",
					key: USER_TYPES_KEY,
					name: t("set.userTypes"),
					desc: t("set.userTypes.desc"),
					options: { both: t("set.userTypes.both"), local: t("set.userTypes.local"), web: t("set.userTypes.web") },
				},
			],
		},
		{
			heading: t("set.group.dev"),
			rows: [
				{ kind: "toggle", key: "devTools", name: t("set.devTools"), desc: t("set.devTools.desc") },
				{ kind: "text", key: "debugFolder", name: t("set.debugFolder"), desc: t("set.debugFolder.desc") },
			],
		},
	];
}

export class ExCalibreSettingTab extends PluginSettingTab {
	constructor(
		app: App,
		readonly plugin: ExCalibrePlugin,
	) {
		super(app, plugin);
	}

	/** Obsidian 1.13+ : 선언형 설정 (설정 검색에 나타남) */
	getSettingDefinitions(): SettingDefinitionItem[] {
		return layout().map((g) => ({
			type: "group" as const,
			heading: g.heading,
			visible: g.desktopOnly ? Platform.isDesktopApp : true,
			items: g.rows.map((r): SettingDefinitionItem => {
				switch (r.kind) {
					case "password":
						return { name: r.name, desc: r.desc, render: (setting: Setting) => this.addPassword(setting) };
					case "button":
						return { name: r.name, desc: r.desc, render: (setting: Setting) => this.addButton(setting, r) };
					case "folder":
						// 기본 폴더 칸 대신 직접 그린다: 칸을 누르기만 해도 폴더 목록이 뜨게
						return { name: r.name, desc: r.desc, render: (setting: Setting) => this.addFolder(setting, r) };
					case "libraryPath":
						return { name: r.name, desc: r.desc, render: (setting: Setting) => this.addLibraryPath(setting, r) };
					case "toggle":
						return { name: r.name, desc: r.desc, control: { type: "toggle", key: r.key } };
					case "dropdown":
						return { name: r.name, desc: r.desc, control: { type: "dropdown", key: r.key, options: r.options } };
					default:
						return { name: r.name, desc: r.desc, control: { type: "text", key: r.key, placeholder: r.placeholder } };
				}
			}),
		})) as SettingDefinitionItem[];
	}

	getControlValue(key: string): unknown {
		const s = this.plugin.settings;
		if (key === USER_TYPES_KEY) return userTypesChoice(s.localUserTypes);
		return s[key as keyof ExCalibreSettings];
	}

	async setControlValue(key: string, value: unknown): Promise<void> {
		this.apply(key, value);
		await this.plugin.saveSettings();
		// 1.13+는 Obsidian이 선언형 설정을 그리므로 예전 방식으로 다시 그리지 않는다 (설정 창을 다시 열면 바뀜)
		if (key === "libraryView") this.plugin.refreshLibraryViews();
		if (key === "language") this.plugin.onLanguageChanged(() => {
			if (!requireApiVersion("1.13.0")) this.display();
		});
	}

	/** 값 하나를 설정에 반영한다 (두 방식 공용) */
	private apply(key: string, value: unknown) {
		const s = this.plugin.settings;
		const str = typeof value === "string" ? value : "";
		if (key === USER_TYPES_KEY) s.localUserTypes = fromChoice(str as UserTypesChoice);
		else if (key === "language") s.language = str as LanguageSetting;
		else if (key === "sourceMode") s.sourceMode = str as SourceMode;
		else if (key === "readerLocation") s.readerLocation = str as ReaderLocation;
		else if (key === "libraryView") s.libraryView = str === "calibre" ? "calibre" : "simple";
		else if (key === "highlightLink") s.highlightLink = str === "app" || str === "none" ? str : "reader";
		else if (key === "debugFolder") s.debugFolder = str.trim() || DEFAULT_SETTINGS.debugFolder;
		else if (key === "noteFolder") s.noteFolder = str.trim().replace(/^\/+|\/+$/g, "") || DEFAULT_SETTINGS.noteFolder;
		else if (key === "localLibraryPath") s.localLibraryPath = str.trim();
		else if (key === "autoSync") s.autoSync = value === true;
		else if (key === "devTools") s.devTools = value === true;
		else if (isTextKey(key)) s[key] = str.trim();
	}

	private textValue(key: string): string {
		const v = this.getControlValue(key);
		return typeof v === "string" ? v : "";
	}

	private addButton(setting: Setting, r: ButtonDef) {
		setting.addButton((b) => b.setButtonText(r.text).onClick(() => r.run(this)));
	}

	private addPassword(setting: Setting) {
		setting.addText((text) => {
			text.inputEl.type = "password";
			text.setValue(this.plugin.settings.password).onChange(async (v) => {
				this.plugin.settings.password = v;
				await this.plugin.saveSettings();
			});
		});
	}

	private addFolder(setting: Setting, r: FolderDef) {
		setting.addText((text) => {
			if (r.placeholder) text.setPlaceholder(r.placeholder);
			text.setValue(this.textValue(r.key)).onChange((v) => this.setControlValue(r.key, v));
			new FolderSuggest(this.app, text.inputEl, (path) => void this.setControlValue(r.key, path));
		});
	}

	private addLibraryPath(setting: Setting, r: LibraryPathDef) {
		let field: TextComponent | null = null;
		const set = async (path: string) => {
			field?.setValue(path);
			await this.setControlValue("localLibraryPath", path);
			await this.plugin.confirmLocalLibrary();
		};
		setting.addText((text) => {
			field = text;
			if (r.placeholder) text.setPlaceholder(r.placeholder);
			text.setValue(this.plugin.settings.localLibraryPath).onChange((v) => this.setControlValue("localLibraryPath", v));
		});
		setting.addButton((b) =>
			b.setButtonText(t("set.localPath.browse")).onClick(async () => {
				const path = await this.plugin.browseLocalLibrary();
				if (path) await set(path);
			}),
		);
		setting.addButton((b) =>
			b.setButtonText(t("set.localPath.auto")).onClick(async () => {
				const path = await this.plugin.findLocalLibrary();
				if (path) await set(path);
			}),
		);
	}

	/** Obsidian 1.13 미만용 — getSettingDefinitions가 있으면 호출되지 않는다 */
	display(): void {
		const { containerEl } = this;
		containerEl.empty();
		for (const g of layout()) {
			if (g.desktopOnly && !Platform.isDesktopApp) continue;
			if (g.heading) new Setting(containerEl).setName(g.heading).setHeading();
			for (const r of g.rows) {
				const setting = new Setting(containerEl).setName(r.name).setDesc(r.desc);
				switch (r.kind) {
					case "password":
						this.addPassword(setting);
						break;
					case "button":
						this.addButton(setting, r);
						break;
					case "folder":
						this.addFolder(setting, r);
						break;
					case "libraryPath":
						this.addLibraryPath(setting, r);
						break;
					case "toggle":
						setting.addToggle((tg) => tg.setValue(this.plugin.settings[r.key]).onChange((v) => this.setControlValue(r.key, v)));
						break;
					case "dropdown":
						setting.addDropdown((d) =>
							d
								.addOptions(r.options)
								.setValue(this.textValue(r.key))
								.onChange((v) => this.setControlValue(r.key, v)),
						);
						break;
					default:
						setting.addText((text) => {
							if (r.placeholder) text.setPlaceholder(r.placeholder);
							text.setValue(this.textValue(r.key)).onChange((v) => this.setControlValue(r.key, v));
						});
				}
			}
		}
	}
}

function isTextKey(key: string): key is TextKey {
	return ["serverUrl", "libraryId", "username", "debugFolder"].includes(key);
}

function userTypesChoice(types: CalibreUserType[]): UserTypesChoice {
	return types.length === 1 ? types[0] : "both";
}

function fromChoice(c: UserTypesChoice): CalibreUserType[] {
	return c === "both" ? ["local", "web"] : [c];
}
