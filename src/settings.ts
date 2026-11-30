import { type App, Platform, PluginSettingTab, Setting } from "obsidian";
import type ExCalibrePlugin from "./main";
import type { SourceMode } from "./sources/resolveSource";
import type { CalibreUserType } from "./models";

export interface ExCalibreSettings {
	sourceMode: SourceMode;
	serverUrl: string;
	libraryId: string;
	username: string;
	password: string;
	localLibraryPath: string;
	localUserTypes: CalibreUserType[];
	debugFolder: string;
}

export const DEFAULT_SETTINGS: ExCalibreSettings = {
	sourceMode: "auto",
	serverUrl: "http://localhost:8080",
	libraryId: "",
	username: "",
	password: "",
	localLibraryPath: "",
	localUserTypes: ["local", "web"],
	debugFolder: "ExCalibre/_debug",
};

export class ExCalibreSettingTab extends PluginSettingTab {
	constructor(app: App, private plugin: ExCalibrePlugin) {
		super(app, plugin);
	}

	display(): void {
		const { containerEl } = this;
		const s = this.plugin.settings;
		const save = () => this.plugin.saveSettings();
		containerEl.empty();

		new Setting(containerEl)
			.setName("가져오기 방식")
			.setDesc("자동: 서버에 먼저 연결하고, 안 되면 데스크톱에서 로컬 DB를 읽습니다. 둘 다: 두 곳의 하이라이트를 합칩니다.")
			.addDropdown((d) => {
				d.addOption("auto", "자동");
				d.addOption("server", "Content Server만");
				if (Platform.isDesktopApp) {
					d.addOption("local", "로컬 DB만 (metadata.db)");
					d.addOption("both", "둘 다 합치기");
				}
				d.setValue(s.sourceMode).onChange(async (v) => {
					s.sourceMode = v as SourceMode;
					await save();
				});
			});

		new Setting(containerEl).setName("Content Server").setHeading();

		new Setting(containerEl)
			.setName("서버 주소")
			.setDesc("Calibre → 연결/공유 → 콘텐츠 서버 시작. NAS에 띄웠다면 그 주소를 넣으세요.")
			.addText((t) =>
				t.setPlaceholder("http://localhost:8080").setValue(s.serverUrl).onChange(async (v) => {
					s.serverUrl = v.trim();
					await save();
				}),
			);

		new Setting(containerEl)
			.setName("서재 ID")
			.setDesc("비우면 서버의 기본 서재를 씁니다. '연결 테스트' 명령으로 목록을 볼 수 있습니다.")
			.addText((t) =>
				t.setValue(s.libraryId).onChange(async (v) => {
					s.libraryId = v.trim();
					await save();
				}),
			);

		new Setting(containerEl)
			.setName("사용자 이름")
			.setDesc("서버에 인증을 켰다면 입력하세요. 하이라이트는 이 사용자 기준으로 가져옵니다 (비우면 익명 '*').")
			.addText((t) =>
				t.setValue(s.username).onChange(async (v) => {
					s.username = v.trim();
					await save();
				}),
			);

		new Setting(containerEl)
			.setName("비밀번호")
			.setDesc("vault의 플러그인 설정 파일(data.json)에 저장됩니다.")
			.addText((t) => {
				t.inputEl.type = "password";
				t.setValue(s.password).onChange(async (v) => {
					s.password = v;
					await save();
				});
			});

		if (Platform.isDesktopApp) {
			new Setting(containerEl).setName("로컬 DB (데스크톱 전용)").setHeading();

			new Setting(containerEl)
				.setName("Calibre 서재 폴더")
				.setDesc("metadata.db가 들어 있는 폴더의 전체 경로. 읽기만 하고 절대 쓰지 않습니다.")
				.addText((t) =>
					t.setPlaceholder("/Users/me/Calibre Library").setValue(s.localLibraryPath).onChange(async (v) => {
						s.localLibraryPath = v.trim();
						await save();
					}),
				);

			new Setting(containerEl)
				.setName("포함할 하이라이트")
				.setDesc("데스크톱 뷰어(local)와 웹 뷰어(web)의 하이라이트는 Calibre 안에서 따로 저장됩니다.")
				.addDropdown((d) =>
					d
						.addOption("both", "둘 다")
						.addOption("local", "데스크톱 뷰어만")
						.addOption("web", "웹 뷰어만")
						.setValue(s.localUserTypes.length === 2 ? "both" : s.localUserTypes[0])
						.onChange(async (v) => {
							s.localUserTypes = v === "both" ? ["local", "web"] : [v as CalibreUserType];
							await save();
						}),
				);
		}

		new Setting(containerEl).setName("개발용").setHeading();
		new Setting(containerEl)
			.setName("디버그 폴더")
			.setDesc("'하이라이트 원본 덤프' 명령이 JSON을 저장하는 vault 폴더")
			.addText((t) =>
				t.setValue(s.debugFolder).onChange(async (v) => {
					s.debugFolder = v.trim() || DEFAULT_SETTINGS.debugFolder;
					await save();
				}),
			);
	}
}
