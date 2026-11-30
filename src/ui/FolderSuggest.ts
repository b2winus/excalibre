import { AbstractInputSuggest, type App, TFolder } from "obsidian";

/** 텍스트 칸에 입력하면 vault의 폴더를 골라 쓸 수 있게 목록을 띄운다 (Obsidian 1.13 미만 설정 화면용) */
export class FolderSuggest extends AbstractInputSuggest<TFolder> {
	constructor(app: App, private input: HTMLInputElement, private onPick: (path: string) => void) {
		super(app, input);
		this.limit = 200;
		// 칸을 누르기만 해도 폴더 목록이 바로 뜨게 (입력하면 좁혀짐)
		const show = () => input.dispatchEvent(new Event("input"));
		input.addEventListener("focus", show);
		input.addEventListener("click", show);
	}

	getSuggestions(query: string): TFolder[] {
		const q = query.trim().toLowerCase();
		return this.app.vault
			.getAllLoadedFiles()
			.filter((f): f is TFolder => f instanceof TFolder && !f.isRoot())
			.filter((f) => !q || f.path.toLowerCase().includes(q))
			.sort((a, b) => a.path.localeCompare(b.path))
			.slice(0, 200);
	}

	renderSuggestion(folder: TFolder, el: HTMLElement) {
		el.setText(folder.path);
	}

	selectSuggestion(folder: TFolder) {
		this.setValue(folder.path);
		this.onPick(folder.path);
		this.close();
	}
}
