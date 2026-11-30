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
interface ToggleDef {
	kind: "toggle";
	key: "autoSync";
	name: string;
	desc: string;
}
interface PasswordDef {
	kind: "password";
	name: string;
	desc: string;
}
type RowDef = TextDef | DropdownDef | ToggleDef | FolderDef | PasswordDef;
interface GroupDef {
	heading?: string;
	desktopOnly?: boolean;
	rows: RowDef[];
}

/**
 * 설정 항목 목록 — 1.13+의 선언형 설정(getSettingDefinitions)과
 * 예전 버전용 display()가 모두 이 목록 하나에서 만들어진다.
 */
function layout(): GroupDef[] {
	const sourceOptions: Record<string, string> = { auto: "자동", server: "Content Server만" };
	if (Platform.isDesktopApp) {
		sourceOptions.local = "로컬 DB만 (metadata.db)";
		sourceOptions.both = "둘 다 합치기";
	}
	return [
		{
			rows: [
				{
					kind: "dropdown",
					key: "sourceMode",
					name: "가져오기 방식",
					desc: "자동: 서버에 먼저 연결하고, 안 되면 데스크톱에서 로컬 DB를 읽습니다. 둘 다: 두 곳의 하이라이트를 합칩니다.",
					options: sourceOptions,
				},
			],
		},
		{
			heading: "책 열람",
			rows: [
				{
					kind: "dropdown",
					key: "readerLocation",
					name: "열람 위치",
					desc: "리본의 책 아이콘을 누르면 Calibre 서재가 열리는 곳. 휴대폰에서는 항상 새 탭으로 열립니다. Content Server가 켜져 있어야 합니다.",
					options: { split: "분할 화면 (오른쪽)", tab: "새 탭", sidebar: "오른쪽 사이드바" },
				},
			],
		},
		{
			heading: "하이라이트 노트",
			rows: [
				{
					kind: "toggle",
					key: "autoSync",
					name: "읽는 동안 자동 가져오기",
					desc: "Calibre 서재 창이 열려 있으면 10초마다 확인해서, 지금 읽는 책의 새 하이라이트를 노트에 바로 추가합니다.",
				},
				{
					kind: "folder",
					key: "noteFolder",
					name: "하이라이트 저장 위치",
					desc: "책마다 노트가 하나씩 만들어지는 vault 폴더입니다. 입력하면 폴더 목록에서 고를 수 있고, 없는 폴더는 처음 가져올 때 만들어집니다. 이미 만든 노트는 그 자리에 두어도(또는 옮겨도) 계속 이어서 기록됩니다.",
					placeholder: "ExCalibre",
				},
			],
		},
		{
			heading: "Content Server",
			rows: [
				{
					kind: "text",
					key: "serverUrl",
					name: "서버 주소",
					desc: "Calibre → 연결/공유 → 콘텐츠 서버 시작. NAS에 띄웠다면 그 주소를 넣으세요.",
					placeholder: "http://localhost:8080",
				},
				{
					kind: "text",
					key: "libraryId",
					name: "서재 ID",
					desc: "비우면 서버의 기본 서재를 씁니다. '연결 테스트' 명령으로 목록을 볼 수 있습니다.",
				},
				{
					kind: "text",
					key: "username",
					name: "사용자 이름",
					desc: "서버에 인증을 켰다면 입력하세요. 하이라이트는 이 사용자 기준으로 가져옵니다 (비우면 익명 '*').",
				},
				{ kind: "password", name: "비밀번호", desc: "vault의 플러그인 설정 파일(data.json)에 저장됩니다." },
			],
		},
		{
			heading: "로컬 DB (데스크톱 전용)",
			desktopOnly: true,
			rows: [
				{
					kind: "text",
					key: "localLibraryPath",
					name: "Calibre 서재 폴더",
					desc: "metadata.db가 들어 있는 폴더의 전체 경로. 읽기만 하고 절대 쓰지 않습니다.",
					placeholder: "/Users/me/Calibre Library",
				},
				{
					kind: "dropdown",
					key: USER_TYPES_KEY,
					name: "포함할 하이라이트",
					desc: "데스크톱 뷰어(local)와 웹 뷰어(web)의 하이라이트는 Calibre 안에서 따로 저장됩니다.",
					options: { both: "둘 다", local: "데스크톱 뷰어만", web: "웹 뷰어만" },
				},
			],
		},
		{
			heading: "개발용",
			rows: [
				{
					kind: "text",
					key: "debugFolder",
					name: "디버그 폴더",
					desc: "'하이라이트 원본 덤프' 명령이 JSON을 저장하는 vault 폴더",
				},
			],
		},
	];
}

export class ExCalibreSettingTab extends PluginSettingTab {
	constructor(app: App, private plugin: ExCalibrePlugin) {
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
		else if (isTextKey(key)) s[key] = str.trim();
	}

	private textValue(key: string): string {
		const v = this.getControlValue(key);
		return typeof v === "string" ? v : "";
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
