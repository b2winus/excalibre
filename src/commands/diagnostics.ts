import { type App, Modal, Notice, TFile, normalizePath, setIcon } from "obsidian";
import type { CalibreBook, ConnectionReport } from "../models";
import type { CalibreSource } from "../sources/CalibreSource";
import { describe } from "../sources/ServerSource";

/** 연결 테스트 결과를 보여 주는 창 */
export class ReportModal extends Modal {
	constructor(app: App, private reports: ConnectionReport[], private chosen: CalibreSource | null) {
		super(app);
	}
	onOpen() {
		const { contentEl } = this;
		contentEl.createEl("h3", { text: "ExCalibre 연결 테스트" });
		for (const r of this.reports) {
			const p = contentEl.createEl("p");
			const title = p.createEl("strong", { cls: "excalibre-report-title" });
			setIcon(title.createSpan({ cls: "excalibre-report-icon" }), r.ok ? "check" : "x");
			title.appendText(r.source === "server" ? "Content Server" : "로컬 DB");
			p.createEl("br");
			p.appendText(r.message);
			if (r.libraries) {
				p.createEl("br");
				const libs = Object.entries(r.libraries.libraries)
					.map(([id, name]) => `${id}${id === r.libraries?.defaultLibrary ? " (기본)" : ""}${name !== id ? ` = ${name}` : ""}`)
					.join(", ");
				p.appendText(`서재: ${libs}`);
			}
		}
		contentEl.createEl("p", {
			text: this.chosen ? `사용할 소스: ${this.chosen.kind === "server" ? "Content Server" : "로컬 DB"}` : "사용할 수 있는 소스가 없습니다.",
			cls: "mod-warning",
		});
	}
	onClose() {
		this.contentEl.empty();
	}
}

/** 고른 책의 원본 응답과 정규화 결과를 vault에 JSON으로 저장 */
export async function dumpHighlights(app: App, source: CalibreSource, book: CalibreBook, folder: string) {
	try {
		const [raw, highlights] = await Promise.all([source.getRawAnnotations(book), source.getHighlights(book)]);
		const payload = {
			excalibre: "phase0-dump",
			dumpedAt: new Date().toISOString(),
			source: source.kind,
			book,
			highlightCount: highlights.length,
			normalized: highlights,
			raw,
		};
		const dir = normalizePath(folder);
		if (!app.vault.getAbstractFileByPath(dir)) await app.vault.createFolder(dir).catch(() => undefined);
		const safeTitle = book.title.replace(/[\\/:*?"<>|#^[\]]/g, " ").slice(0, 60).trim();
		const path = normalizePath(`${dir}/${book.id} - ${safeTitle}.json`);
		const text = JSON.stringify(payload, null, 2);
		// getFileByPath는 1.5.7부터라서 minAppVersion(1.5.0)에서도 되는 방식으로 찾는다
		const existing = app.vault.getAbstractFileByPath(path);
		if (existing instanceof TFile) await app.vault.modify(existing, text);
		else await app.vault.create(path, text);
		new Notice(`ExCalibre: 하이라이트 ${highlights.length}개 → ${path}`);
		if (highlights.length === 0) {
			new Notice(
				"하이라이트가 0개입니다. 서버 방식은 웹 뷰어(로그인 사용자) 하이라이트만 받습니다. 데스크톱 뷰어 하이라이트는 로컬 DB 방식이나 뷰어의 '서버 사용자와 동기화' 설정이 필요합니다.",
				12000,
			);
		}
	} catch (e) {
		new Notice(`ExCalibre: ${describe(e)}`, 8000);
	}
}
