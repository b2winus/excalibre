import {
	type App,
	Platform,
	PluginSettingTab,
	Setting,
	type SettingDefinitionItem,
	type TextAreaComponent,
	type TextComponent,
	requireApiVersion,
} from "obsidian";
import type { BlockPrint } from "./notes/format";
import type ExCalibrePlugin from "./main";
import type { SourceMode } from "./sources/resolveSource";
import type { CalibreUserType } from "./models";
import { FolderSuggest } from "./ui/FolderSuggest";
import { t } from "./i18n";
import { HEADER_VARS, HIGHLIGHT_VARS, defaultHeaderTemplate, defaultHighlightTemplate } from "./notes/template";
import { renderNewNote } from "./notes/format";
import { readerHighlightLink } from "./reader/urls";
import type { CalibreHighlight } from "./models";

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
	chapterLevel: 0 | 2 | 3;
	syncEdits: boolean;
	/** 출처 태그 ("#" 없이), 비우면 없음 */
	sourceTag: string;
	/** 쓴 블록의 변화 감지 값 (uuid별) — 설정 화면에는 나오지 않는다 */
	blockPrints: Record<string, BlockPrint>;
	headerTemplate: string;
	highlightTemplate: string;
	noteFolder: string;
	autoSync: boolean;
	bookdropNotes: boolean;
	/** 책 노트가 없는 책은 Bookdrop으로 책 노트를 만든다 (Bookdrop 0.7+) */
	bookdropCreate: boolean;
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
	chapterLevel: 2,
	syncEdits: true,
	sourceTag: "calibre",
	blockPrints: {},
	headerTemplate: "",
	highlightTemplate: "",
	noteFolder: "ExCalibre",
	autoSync: true,
	bookdropNotes: true,
	bookdropCreate: true,
	devTools: false,
};

/** 설정 화면에서만 쓰는 가상 키 — localUserTypes 배열을 드롭다운 하나로 보여 준다 */
const USER_TYPES_KEY = "localUserTypesChoice";
type UserTypesChoice = "both" | CalibreUserType;

type TextKey = "serverUrl" | "libraryId" | "username" | "debugFolder" | "sourceTag";

interface TextDef {
	kind: "text";
	key: TextKey;
	name: string;
	desc: string;
	placeholder?: string;
}
interface DropdownDef {
	kind: "dropdown";
	key: "language" | "sourceMode" | "readerLocation" | "libraryView" | "highlightLink" | "chapterLevel" | typeof USER_TYPES_KEY;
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
	key: "autoSync" | "devTools" | "syncEdits" | "bookdropNotes" | "bookdropCreate";
	name: string;
	desc: string;
}
/** 여러 줄 템플릿 편집 칸 + 기본값 버튼 */
interface TemplateDef {
	kind: "template";
	key: "headerTemplate" | "highlightTemplate";
	name: string;
	desc: string;
	vars: readonly string[];
	fallback: () => string;
}
/** 템플릿 미리보기 */
interface PreviewDef {
	kind: "preview";
	name: string;
	desc: string;
}
interface PasswordDef {
	kind: "password";
	name: string;
	desc: string;
}
type RowDef = TextDef | DropdownDef | ToggleDef | FolderDef | LibraryPathDef | PasswordDef | ButtonDef | TemplateDef | PreviewDef;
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
				{ kind: "toggle", key: "bookdropNotes", name: t("set.bookdropNotes"), desc: t("set.bookdropNotes.desc") },
				{ kind: "toggle", key: "bookdropCreate", name: t("set.bookdropCreate"), desc: t("set.bookdropCreate.desc") },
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
			heading: t("set.group.noteFormat"),
			rows: [
				{
					kind: "dropdown",
					key: "chapterLevel",
					name: t("set.chapterLevel"),
					desc: t("set.chapterLevel.desc"),
					options: { "2": "## …", "3": "### …", "0": t("set.chapterLevel.none") },
				},
				{ kind: "toggle", key: "syncEdits", name: t("set.syncEdits"), desc: t("set.syncEdits.desc") },
				{ kind: "text", key: "sourceTag", name: t("set.sourceTag"), desc: t("set.sourceTag.desc"), placeholder: "calibre" },
				{
					kind: "template",
					key: "highlightTemplate",
					name: t("set.highlightTemplate"),
					desc: t("set.highlightTemplate.desc"),
					vars: HIGHLIGHT_VARS,
					fallback: defaultHighlightTemplate,
				},
				{
					kind: "template",
					key: "headerTemplate",
					name: t("set.headerTemplate"),
					desc: t("set.headerTemplate.desc"),
					vars: HEADER_VARS,
					fallback: defaultHeaderTemplate,
				},
				{ kind: "preview", name: t("set.template.preview"), desc: t("set.template.preview.desc") },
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
	private previewEl: HTMLElement | null = null;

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
					case "template":
						return { name: r.name, desc: r.desc, render: (setting: Setting) => this.addTemplate(setting, r) };
					case "preview":
						return { name: r.name, desc: r.desc, render: (setting: Setting) => this.addPreview(setting) };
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
		if (key === "chapterLevel") return String(s.chapterLevel);
		return s[key as keyof ExCalibreSettings];
	}

	async setControlValue(key: string, value: unknown): Promise<void> {
		this.apply(key, value);
		await this.plugin.saveSettings();
		if (["chapterLevel", "headerTemplate", "highlightTemplate", "highlightLink", "language", "sourceTag"].includes(key)) this.refreshPreview();
		if (key === "libraryView") this.plugin.refreshLibraryViews();
		// 1.13+는 Obsidian이 선언형 설정을 그리므로 예전 방식으로 다시 그리지 않는다 (설정 창을 다시 열면 바뀜)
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
		else if (key === "chapterLevel") s.chapterLevel = str === "3" ? 3 : str === "0" ? 0 : 2;
		else if (key === "syncEdits") s.syncEdits = value === true;
		else if (key === "headerTemplate" || key === "highlightTemplate") s[key] = str;
		else if (key === "highlightLink") s.highlightLink = str === "app" || str === "none" ? str : "reader";
		else if (key === "debugFolder") s.debugFolder = str.trim() || DEFAULT_SETTINGS.debugFolder;
		else if (key === "noteFolder") s.noteFolder = str.trim().replace(/^\/+|\/+$/g, "") || DEFAULT_SETTINGS.noteFolder;
		else if (key === "localLibraryPath") s.localLibraryPath = str.trim();
		else if (key === "autoSync") s.autoSync = value === true;
		else if (key === "bookdropNotes") s.bookdropNotes = value === true;
		else if (key === "bookdropCreate") s.bookdropCreate = value === true;
		else if (key === "devTools") s.devTools = value === true;
		else if (key === "sourceTag") s.sourceTag = str.replace(/^#+/, "").trim();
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

	/** 템플릿 편집 칸: 비어 있으면 기본값을 보여 주고, 기본값과 같게 고치면 다시 '기본값'으로 저장 */
	private addTemplate(setting: Setting, r: TemplateDef) {
		setting.settingEl.addClass("excalibre-template-setting");
		setting.descEl.createDiv({ cls: "excalibre-template-vars", text: `${t("set.template.vars")}: ${r.vars.map((v) => `{{${v}}}`).join(" ")}` });
		let area: TextAreaComponent | null = null;
		setting.addTextArea((ta) => {
			area = ta;
			ta.inputEl.rows = r.key === "highlightTemplate" ? 5 : 9;
			ta.inputEl.addClass("excalibre-template-input");
			ta.inputEl.spellcheck = false;
			ta.setValue(this.plugin.settings[r.key] || r.fallback()).onChange((v) => {
				void this.setControlValue(r.key, v.trim() === r.fallback().trim() ? "" : v);
			});
		});
		setting.addButton((b) =>
			b.setButtonText(t("set.template.reset")).onClick(() => {
				area?.setValue(r.fallback());
				void this.setControlValue(r.key, "");
			}),
		);
	}

	/** 지금 설정으로 만든 예시 노트 */
	private addPreview(setting: Setting) {
		setting.settingEl.addClass("excalibre-template-setting");
		this.previewEl = setting.settingEl.createEl("pre", { cls: "excalibre-template-preview" });
		this.refreshPreview();
	}

	private refreshPreview() {
		if (!this.previewEl) return;
		const s = this.plugin.settings;
		const book = { id: 12, uuid: "8f3c…", title: t("sample.title"), authors: [t("sample.author")], formats: ["EPUB"] };
		const base: Omit<CalibreHighlight, "uuid" | "text" | "chapterPath"> = {
			bookId: 12,
			format: "EPUB",
			spineIndex: 2,
			startCfi: "/4/2/1:0",
			timestamp: new Date().toISOString(),
			source: "server",
			userType: "web",
			user: "*",
		};
		const sample: CalibreHighlight[] = [
			{ ...base, uuid: "sample-1", text: t("sample.text1"), notes: t("sample.note1"), color: "green", chapterPath: [t("sample.ch1")] },
			{ ...base, uuid: "sample-2", text: t("sample.text2"), color: "yellow", chapterPath: [t("sample.ch2")], spineIndex: 9 },
		];
		const { text } = renderNewNote(book, sample, {
			linkFor: s.highlightLink === "none" ? undefined : (h) => readerHighlightLink(h)?.replace(/\?.*/, "?…"),
			highlightTemplate: s.highlightTemplate,
			headerTemplate: s.headerTemplate,
			chapterLevel: s.chapterLevel,
			sourceTag: s.sourceTag,
		});
		this.previewEl.setText(text);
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
					case "template":
						this.addTemplate(setting, r);
						break;
					case "preview":
						this.addPreview(setting);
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
