import { type App, Notice, SuggestModal, debounce } from "obsidian";
import type { CalibreBook } from "../models";
import type { CalibreSource } from "../sources/CalibreSource";
import { describe } from "../sources/ServerSource";

/** 책 제목/저자로 검색해서 하나를 고르는 창 */
export class BookSuggestModal extends SuggestModal<CalibreBook> {
	private results: CalibreBook[] = [];
	private lastQuery = "\u0000";

	constructor(app: App, private source: CalibreSource, private onPick: (book: CalibreBook) => void) {
		super(app);
		this.setPlaceholder("Calibre 책 제목이나 저자로 검색");
		this.emptyStateText = "검색 결과 없음";
	}

	private refresh = debounce(
		async (query: string) => {
			try {
				this.results = await this.source.searchBooks(query, 30);
			} catch (e) {
				new Notice(`ExCalibre: ${describe(e)}`);
				this.results = [];
			}
			// 결과가 바뀌었으니 목록을 다시 그리도록 입력 이벤트를 흉내낸다
			this.inputEl.dispatchEvent(new Event("input"));
		},
		300,
		true,
	);

	getSuggestions(query: string): CalibreBook[] {
		if (query !== this.lastQuery) {
			this.lastQuery = query;
			this.refresh(query);
		}
		return this.results;
	}

	renderSuggestion(book: CalibreBook, el: HTMLElement) {
		el.addClass("excalibre-book-suggestion");
		el.createEl("div", { text: book.title });
		el.createEl("small", { text: `${book.authors.join(", ")} · ${book.formats.join("/") || "포맷 없음"} · #${book.id}` });
	}

	onChooseSuggestion(book: CalibreBook) {
		this.onPick(book);
	}
}
