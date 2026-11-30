import { type App, Platform, PluginSettingTab, Setting, type SettingDefinitionItem } from "obsidian";
import type ExCalibrePlugin from "./main";
import type { SourceMode } from "./sources/resolveSource";
import type { CalibreUserType } from "./models";
import { FolderSuggest } from "./ui/FolderSuggest";

export interface ExCalibreSettings {
	sourceMode: SourceMode;
	serverUrl: string;
	libraryId: string;
	username: string;
	password: string;
	localLibraryPath: string;
	localUserTypes: CalibreUserType[];
	debugFolder: string;
	readerLocation: ReaderLocation;
	noteFolder: string;
	autoSync: boolean;
	devTools: boolean;
}

export type ReaderLocation = "split" | "tab" | "sidebar";

export const DEFAULT_SETTINGS: ExCalibreSettings = {
	sourceMode: "auto",
	serverUrl: "http://localhost:8080",
	libraryId: "",
	username: "",
	password: "",
	localLibraryPath: "",
	localUserTypes: ["local", "web"],
	debugFolder: "ExCalibre/_debug",
	readerLocation: "split",
	noteFolder: "ExCalibre",
	autoSync: true,
	devTools: false,
};

/** 설정 화면에서만 쓰는 가상 키 — localUserTypes 배열을 드롭다운 하나로 보여 준다 */
const USER_TYPES_KEY = "localUserTypesChoice";
type UserTypesChoice = "both" | CalibreUserType;

type TextKey = "serverUrl" | "libraryId" | "username" | "localLibraryPath" | "debugFolder";

interface TextDef {
	kind: "text";
	key: TextKey;
	name: string;
	desc: string;
	placeholder?: string;
}
interface DropdownDef {
	kind: "dropdown";
	key: "sourceMode" | "readerLocation" | typeof USER_TYPES_KEY;
	name: string;
	desc: string;
	options: Record<string, string>;
}
interface FolderDef {
	kind: "folder";
	key: "noteFolder";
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
type RowDef = TextDef | DropdownDef | ToggleDef | FolderDef | PasswordDef | ButtonDef;
interface GroupDef {
	heading?: string;
	desktopOnly?: boolean;
	rows: RowDef[];
}

/**
 * 설정 항목 목록 — 1.13+의 선언형 설정(getSettingDefinitions)과
 * 예전 버전용 display()가 모두 이 목록 하나에서 만들어진다.
 * 순서: 자주 손대는 것 → 거의 안 손대는 것
 */
function layout(): GroupDef[] {
	const sourceOptions: Record<string, string> = { auto: "자동 (추천)", server: "Calibre 서버" };
	if (Platform.isDesktopApp) {
		sourceOptions.local = "내 컴퓨터의 Calibre 서재 파일";
		sourceOptions.both = "둘 다 합치기";
	}
	return [
		{
			heading: "Calibre 연결",
			rows: [
				{
					kind: "text",
					key: "serverUrl",
					name: "서버 주소",
					desc: "Calibre에서 Connect/share → Start Content server를 누른 뒤 그 주소. 같은 컴퓨터면 보통 http://localhost:8080",
					placeholder: "http://localhost:8080",
				},
				{
					kind: "text",
					key: "username",
					name: "사용자 이름",
					desc: "Calibre 서버에 로그인을 켰을 때만 입력하세요. 비워 두면 로그인 없이 연결합니다.",
				},
				{ kind: "password", name: "비밀번호", desc: "이 플러그인의 설정 파일(data.json)에 저장됩니다." },
				{
					kind: "button",
					name: "연결 테스트",
					desc: "Calibre에 연결되는지, 웹 리더에서 칠한 하이라이트가 Calibre에 저장되는지 확인합니다.",
					text: "테스트",
					run: (tab) => void tab.plugin.testConnection(),
				},
				{
					kind: "text",
					key: "libraryId",
					name: "서재 ID",
					desc: "Calibre 서재가 여러 개일 때만. 비우면 기본 서재를 씁니다.",
				},
			],
		},
		{
			heading: "하이라이트",
			rows: [
				{
					kind: "folder",
					key: "noteFolder",
					name: "저장 위치",
					desc: "책마다 노트가 하나씩 만들어지는 vault 폴더. 없는 폴더는 처음 가져올 때 만들어집니다. 만든 노트는 옮겨도 계속 이어서 기록됩니다.",
					placeholder: "ExCalibre",
				},
				{
					kind: "toggle",
					key: "autoSync",
					name: "읽는 동안 자동 가져오기",
					desc: "Calibre 서재 창에서 책을 읽는 동안, 새 하이라이트를 10초 안팎으로 노트에 바로 추가합니다.",
				},
				{
					kind: "dropdown",
					key: "sourceMode",
					name: "하이라이트를 가져올 곳",
					desc: "자동: Calibre 서버에서 가져오고, 서버가 꺼져 있으면 (데스크톱에서) 내 컴퓨터의 Calibre 서재 파일을 읽습니다.",
					options: sourceOptions,
				},
			],
		},
		{
			heading: "책 읽기",
			rows: [
				{
					kind: "dropdown",
					key: "readerLocation",
					name: "서재 창 위치",
					desc: "리본의 책 아이콘을 누르면 열리는 곳. 휴대폰에서는 항상 새 탭으로 열립니다.",
					options: { split: "분할 화면 (오른쪽)", tab: "새 탭", sidebar: "오른쪽 사이드바" },
				},
			],
		},
		{
			heading: "내 컴퓨터의 Calibre 서재 (데스크톱)",
			desktopOnly: true,
			rows: [
				{
					kind: "text",
					key: "localLibraryPath",
					name: "Calibre 서재 폴더",
					desc: "metadata.db가 들어 있는 폴더. 설정하면 Calibre 데스크톱 뷰어에서 칠한 하이라이트도 가져옵니다. 읽기만 하고 절대 고치지 않습니다.",
					placeholder: "~/Calibre Library",
				},
				{
					kind: "dropdown",
					key: USER_TYPES_KEY,
					name: "포함할 하이라이트",
					desc: "Calibre 데스크톱 뷰어와 웹 리더의 하이라이트는 Calibre 안에서 따로 저장됩니다.",
					options: { both: "둘 다", local: "데스크톱 뷰어만", web: "웹 리더만" },
				},
			],
		},
		{
			heading: "개발자",
			rows: [
				{
					kind: "toggle",
					key: "devTools",
					name: "개발자 도구",
					desc: "명령 팔레트에 '하이라이트 원본 덤프'를 보여 줍니다. 문제를 알릴 때만 필요합니다.",
				},
				{
					kind: "text",
					key: "debugFolder",
					name: "덤프 폴더",
					desc: "원본 덤프 JSON을 저장하는 vault 폴더",
				},
			],
		},
	];
}

export class ExCalibreSettingTab extends PluginSettingTab {
	constructor(app: App, readonly plugin: ExCalibrePlugin) {
		super(app, plugin);
	}

	/** Obsidian 1.13+ : 선언형 설정 (설정 검색에 나타남) */
	getSettingDefinitions(): SettingDefinitionItem[] {
		return layout().map((g) => ({
			type: "group" as const,
			heading: g.heading,
			visible: g.desktopOnly ? Platform.isDesktopApp : true,
			items: g.rows.map((r): SettingDefinitionItem => {
				if (r.kind === "password") {
					return { name: r.name, desc: r.desc, render: (setting: Setting) => this.addPassword(setting) };
				}
				if (r.kind === "button") {
					return { name: r.name, desc: r.desc, render: (setting: Setting) => this.addButton(setting, r) };
				}
				if (r.kind === "dropdown") {
					return { name: r.name, desc: r.desc, control: { type: "dropdown", key: r.key, options: r.options } };
				}
				if (r.kind === "toggle") {
					return { name: r.name, desc: r.desc, control: { type: "toggle", key: r.key } };
				}
				if (r.kind === "folder") {
					return { name: r.name, desc: r.desc, control: { type: "folder", key: r.key, placeholder: r.placeholder } };
				}
				return { name: r.name, desc: r.desc, control: { type: "text", key: r.key, placeholder: r.placeholder } };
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
	}

	/** 값 하나를 설정에 반영한다 (두 방식 공용) */
	private apply(key: string, value: unknown) {
		const s = this.plugin.settings;
		const str = typeof value === "string" ? value : "";
		if (key === USER_TYPES_KEY) s.localUserTypes = fromChoice(str as UserTypesChoice);
		else if (key === "sourceMode") s.sourceMode = str as SourceMode;
		else if (key === "readerLocation") s.readerLocation = str as ReaderLocation;
		else if (key === "debugFolder") s.debugFolder = str.trim() || DEFAULT_SETTINGS.debugFolder;
		else if (key === "noteFolder") s.noteFolder = str.trim().replace(/^\/+|\/+$/g, "") || DEFAULT_SETTINGS.noteFolder;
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
		setting.addText((t) => {
			t.inputEl.type = "password";
			t.setValue(this.plugin.settings.password).onChange(async (v) => {
				this.plugin.settings.password = v;
				await this.plugin.saveSettings();
			});
		});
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
				if (r.kind === "password") {
					this.addPassword(setting);
				} else if (r.kind === "button") {
					this.addButton(setting, r);
				} else if (r.kind === "folder") {
					setting.addText((t) => {
						if (r.placeholder) t.setPlaceholder(r.placeholder);
						t.setValue(this.textValue(r.key)).onChange((v) => this.setControlValue(r.key, v));
						new FolderSuggest(this.app, t.inputEl, (path) => void this.setControlValue(r.key, path));
					});
				} else if (r.kind === "toggle") {
					setting.addToggle((t) =>
						t.setValue(this.plugin.settings[r.key]).onChange((v) => this.setControlValue(r.key, v)),
					);
				} else if (r.kind === "dropdown") {
					setting.addDropdown((d) =>
						d
							.addOptions(r.options)
							.setValue(this.textValue(r.key))
							.onChange((v) => this.setControlValue(r.key, v)),
					);
				} else {
					setting.addText((t) => {
						if (r.placeholder) t.setPlaceholder(r.placeholder);
						t.setValue(this.textValue(r.key)).onChange((v) => this.setControlValue(r.key, v));
					});
				}
			}
		}
	}
}

function isTextKey(key: string): key is TextKey {
	return ["serverUrl", "libraryId", "username", "localLibraryPath", "debugFolder"].includes(key);
}

function userTypesChoice(types: CalibreUserType[]): UserTypesChoice {
	return types.length === 1 ? types[0] : "both";
}

function fromChoice(c: UserTypesChoice): CalibreUserType[] {
	return c === "both" ? ["local", "web"] : [c];
}
