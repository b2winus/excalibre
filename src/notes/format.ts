import type { CalibreBook, CalibreHighlight } from "../models";
import { compareReadingOrder } from "../sources/normalize";
import { type Key, t } from "../i18n";
import { defaultHeaderTemplate, defaultHighlightTemplate, fingerprint, renderHeader, renderTemplate } from "./template";

/**
 * 독서 노트 모양 (Obsidian에 의존하지 않는 순수 함수 — 테스트 가능).
 *
 *   ---
 *   title: "책 제목"
 *   ...
 *   ---
 *
 *   ## 1장 사랑
 *
 *   > [!quote] 노랑 · 2026-11-20
 *   > Highlight 본문
 *   >
 *   > **메모:** Calibre에서 쓴 메모
 *   %% excalibre:<uuid> %%
 *
 * 맨 끝의 %% 주석 %%는 읽기 화면에서 보이지 않는다. 이미 가져온 Highlight인지 확인하는 표시다.
 */

/**
 * 블록 끝의 숨김 표시.
 *   %% excalibre:<uuid> %%                        ← 0.5까지 (예전 노트)
 *   %% excalibre:<uuid> n=<줄 수> h=<블록 지문> d=<데이터 지문> %%   ← 0.6부터
 * n·h로 "ExCalibre가 쓴 그대로인지(사용자가 안 고쳤는지)"를, d로 "Calibre 쪽 메모·색이 바뀌었는지"를 안다.
 */
const MARKER_RE = /%% excalibre:([^\s%]+)(?: [^%]*)? %%/g;
const MARKER_LINE_RE = /^%% excalibre:([^\s%]+)((?: \w+=[\w-]+)*) %%$/;

interface ColorStyle {
	callout: string;
	label: string;
}

/** Calibre 기본 Highlight 스타일 → 콜아웃 종류 */
const CALLOUTS: Record<string, string> = {
	yellow: "quote",
	green: "tip",
	blue: "info",
	red: "danger",
	purple: "example",
	underline: "note",
	wavy: "note",
	strikeout: "failure",
};

/** 색 이름은 화면 언어를 따른다 (노랑 / Yellow) */
export function colorStyle(color?: string): ColorStyle {
	const c = color ?? "yellow";
	const callout = CALLOUTS[c];
	if (callout) return { callout, label: t(`color.${c}` as Key) };
	return { callout: "note", label: color && color !== "custom" ? color : t("color.custom") };
}

/** 노트에 이미 들어 있는 Highlight uuid */
export function existingUuids(noteText: string): Set<string> {
	return new Set([...noteText.matchAll(MARKER_RE)].map((m) => m[1]));
}

export function chapterHeading(h: CalibreHighlight): string {
	const path = h.chapterPath.map((s) => s.replace(/\s+/g, " ").trim()).filter(Boolean);
	return path.length ? path.join(" › ") : t("note.noChapter");
}

function dateOf(iso: string): string {
	const d = new Date(iso);
	if (isNaN(d.getTime()) || d.getTime() === 0) return "";
	// 사용자 시간대 기준 날짜
	const pad = (n: number) => String(n).padStart(2, "0");
	return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** Highlight에 붙일 "책에서 보기" 링크 주소 (없으면 링크 없음) */
export type LinkFor = (h: CalibreHighlight) => string | undefined;

function linkText(url: string): string {
	return `[${t("note.openInBook")}](${url})`;
}

/** 노트 모양 설정 (비어 있으면 기본값) */
export interface NoteOptions {
	linkFor?: LinkFor;
	/** Highlight 한 개의 템플릿 — 비우면 기본 콜아웃 */
	highlightTemplate?: string;
	/** 새 노트 머리말 템플릿 — 비우면 기본 frontmatter */
	headerTemplate?: string;
	/** 챕터 제목 단계: 2 = ##, 3 = ###, 0 = 챕터로 묶지 않음 */
	chapterLevel?: 0 | 2 | 3 | 4;
	/** 다른 플러그인(Bookdrop)의 책 노트에 쓸 때: 이 이름의 ## 섹션 안에만 쓴다 */
	section?: string;
	/** Calibre에서 바뀐 메모·색을 (사용자가 안 고친) 블록에 반영 */
	syncEdits?: boolean;
}

/** 예전 호출(링크 함수만 넘기던 방식)도 받는다 */
type OptionsArg = NoteOptions | LinkFor | undefined;
function resolve(o: OptionsArg): Required<Omit<NoteOptions, "linkFor" | "section">> & { linkFor?: LinkFor } {
	const n: NoteOptions = typeof o === "function" ? { linkFor: o } : (o ?? {});
	return {
		linkFor: n.linkFor,
		highlightTemplate: n.highlightTemplate?.trim() ? n.highlightTemplate : defaultHighlightTemplate(),
		headerTemplate: n.headerTemplate?.trim() ? n.headerTemplate : defaultHeaderTemplate(),
		chapterLevel: n.chapterLevel ?? 2,
		syncEdits: n.syncEdits ?? true,
	};
}

/** 템플릿에 넣는 값들 */
export function highlightVars(h: CalibreHighlight, url: string | undefined, book?: { title: string; authors: string[] }): Record<string, string | undefined> {
	const { callout, label } = colorStyle(h.color);
	return {
		text: h.text,
		note: h.notes,
		color: label,
		colorName: h.color ?? "yellow",
		callout,
		date: dateOf(h.timestamp),
		chapter: chapterHeading(h),
		link: url ? linkText(url) : undefined,
		url,
		title: book?.title,
		author: book?.authors.join(", "),
	};
}

/** Calibre 쪽 데이터 지문 — 본문·메모·색·링크 중 하나라도 바뀌면 달라진다 */
function dataPrint(h: CalibreHighlight, url: string | undefined): string {
	return fingerprint([h.text, h.notes ?? "", h.color ?? "", url ?? ""].join("\u0000"));
}

/** Highlight 한 개 → 블록 줄들 (끝 표시 포함) */
function renderBlock(h: CalibreHighlight, o: ReturnType<typeof resolve>, book?: { title: string; authors: string[] }): string[] {
	const url = o.linkFor?.(h);
	const body = renderTemplate(o.highlightTemplate, highlightVars(h, url, book))
		.split("\n")
		.map((l) => l.replace(/\s+$/, (m) => (l.trim() === ">" ? "" : m)));
	while (body.length && !body[0].trim()) body.shift();
	while (body.length && !body[body.length - 1].trim()) body.pop();
	const marker = `%% excalibre:${h.uuid} n=${body.length} h=${fingerprint(body.join("\n"))} d=${dataPrint(h, url)} %%`;
	return [...body, marker];
}

/** Highlight 한 개 → 블록 (끝 표시 포함) */
export function renderHighlight(h: CalibreHighlight, options?: OptionsArg): string {
	return renderBlock(h, resolve(options)).join("\n");
}

/**
 * 0.5까지의 예전 블록: 링크가 없는 것에 "책에서 보기"를 붙인다.
 * ExCalibre가 만든 콜아웃 제목 줄(표시 줄 위의 "> [!종류]" 줄)만 건드리고, 사용자가 쓴 글은 그대로 둔다.
 */
function addMissingLinks(lines: string[], highlights: CalibreHighlight[], linkFor: LinkFor): number {
	const byUuid = new Map(highlights.map((h) => [h.uuid, h]));
	let changed = 0;
	for (let i = 0; i < lines.length; i++) {
		const m = MARKER_LINE_RE.exec(lines[i].trim());
		if (!m || m[2]) continue; // 새 형식 표시는 아래 refreshBlocks가 맡는다
		const h = byUuid.get(m[1]);
		const url = h && linkFor(h);
		if (!url) continue;
		for (let j = i - 1; j >= 0 && j > i - 400; j--) {
			if (/^%% excalibre:/.test(lines[j].trim())) break; // 이전 블록까지 올라가면 멈춤
			if (/^> \[![a-z]+\]/.test(lines[j])) {
				if (!lines[j].includes("](")) {
					lines[j] = `${lines[j]} · ${linkText(url)}`;
					changed++;
				}
				break;
			}
		}
	}
	return changed;
}

/**
 * 0.6부터의 블록: Calibre에서 메모·색이 바뀌었으면 다시 그린다.
 * 단, 블록이 ExCalibre가 쓴 그대로일 때만 (h 지문이 같을 때만) — 사용자가 고친 블록은 건드리지 않는다.
 */
function refreshBlocks(lines: string[], highlights: CalibreHighlight[], o: ReturnType<typeof resolve>, book?: { title: string; authors: string[] }): CalibreHighlight[] {
	const byUuid = new Map(highlights.map((h) => [h.uuid, h]));
	const updated: CalibreHighlight[] = [];
	for (let i = lines.length - 1; i >= 0; i--) {
		const m = MARKER_LINE_RE.exec(lines[i].trim());
		if (!m || !m[2]) continue;
		const f = Object.fromEntries([...m[2].matchAll(/(\w+)=([\w-]+)/g)].map((x) => [x[1], x[2]]));
		const h = byUuid.get(m[1]);
		const n = Number(f.n);
		if (!h || !Number.isInteger(n) || n <= 0 || i - n < 0) continue;
		if (dataPrint(h, o.linkFor?.(h)) === f.d) continue; // Calibre 쪽 변화 없음
		const current = lines.slice(i - n, i).join("\n");
		if (fingerprint(current) !== f.h) continue; // 사용자가 고친 블록
		lines.splice(i - n, n + 1, ...renderBlock(h, o, book));
		updated.push(h);
	}
	return updated;
}

/** 새 노트의 첫 부분 (머리말 템플릿) */
export function renderFrontmatter(book: CalibreBook, options?: OptionsArg): string {
	const o = resolve(options);
	const vars = {
		title: book.title,
		author: book.authors.join(", "),
		isbn: book.isbn,
		calibre_id: String(book.id),
		calibre_uuid: book.uuid,
		date: dateOf(new Date().toISOString()),
	};
	return renderHeader(o.headerTemplate, vars, { calibre_id: book.id, calibre_uuid: book.uuid, source: "calibre" });
}

export interface MergeResult {
	text: string;
	added: CalibreHighlight[];
	/** Calibre에서 바뀐 메모·색을 반영해 다시 그린 Highlight */
	updated: CalibreHighlight[];
}

/**
 * 노트에 Highlight를 반영한다.
 *  - 새 Highlight: 같은 챕터 제목이 있으면 그 절의 끝에, 없으면 노트 끝에 새 제목과 함께 추가
 *  - 이미 있는 Highlight: Calibre에서 바뀌었고 사용자가 안 고쳤으면 다시 그림 (옵션)
 *  - 사용자가 쓴 내용은 바꾸지 않는다
 */
export function mergeIntoNote(noteText: string, highlights: CalibreHighlight[], options?: OptionsArg, book?: { title: string; authors: string[] }): MergeResult {
	if (typeof options === "object" && options.section) return mergeIntoSection(noteText, highlights, options, book);
	const o = resolve(options);
	const have = existingUuids(noteText);
	const fresh = highlights.filter((h) => !have.has(h.uuid)).sort(compareReadingOrder);
	let lines = noteText.replace(/\r\n?/g, "\n").split("\n");
	const linked = o.linkFor ? addMissingLinks(lines, highlights, o.linkFor) : 0;
	const updated = o.syncEdits ? refreshBlocks(lines, highlights, o, book) : [];
	if (!fresh.length) return { text: linked || updated.length ? lines.join("\n") : noteText, added: [], updated };

	const blocksOf = (hs: CalibreHighlight[]) => hs.flatMap((h, i) => [...(i ? [""] : []), ...renderBlock(h, o, book)]);

	if (o.chapterLevel === 0) {
		// 챕터로 묶지 않음: 노트 끝에 읽는 순서대로
		while (lines.length && lines[lines.length - 1].trim() === "") lines.pop();
		lines.push("", ...blocksOf(fresh));
	} else {
		const hashes = "#".repeat(o.chapterLevel);
		const sameOrHigher = new RegExp(`^#{1,${o.chapterLevel}}\\s`);
		const groups = new Map<string, CalibreHighlight[]>();
		for (const h of fresh) {
			const key = chapterHeading(h);
			if (!groups.has(key)) groups.set(key, []);
			groups.get(key)!.push(h);
		}
		for (const [heading, hs] of groups) {
			const blocks = blocksOf(hs);
			// 챕터 없는 Highlight의 제목은 0.7.0까지 한국어로 "Highlight"였다 — 있던 제목에 이어서 쓴다
			const names = heading === t("note.noChapter") ? [heading, "하이라이트"] : [heading];
			const at = lines.findIndex((l) => names.some((n) => l.trim() === `${hashes} ${n}`));
			if (at >= 0) {
				// 다음 같은 수준 이상의 제목 바로 앞 (빈 줄은 건너뛰고 내용 뒤에 붙임)
				let end = lines.findIndex((l, i) => i > at && sameOrHigher.test(l));
				if (end < 0) end = lines.length;
				let insertAt = end;
				while (insertAt > at + 1 && lines[insertAt - 1].trim() === "") insertAt--;
				const tail = end < lines.length ? [""] : [];
				lines = [...lines.slice(0, insertAt), "", ...blocks, ...tail, ...lines.slice(end)];
			} else {
				while (lines.length && lines[lines.length - 1].trim() === "") lines.pop();
				lines.push("", `${hashes} ${heading}`, "", ...blocks);
			}
		}
	}
	let text = lines.join("\n");
	if (!text.endsWith("\n")) text += "\n";
	return { text, added: fresh, updated };
}

/** 섹션 제목으로 인정하는 이름들 — 첫 번째가 지금 이름, 나머지는 0.7.0의 이름 (있으면 그 섹션에 이어서 쓴다) */
export const SECTION_NAMES = ["Calibre Highlights", "Calibre 하이라이트", "Calibre highlights"];
/** 새 섹션은 이 제목들 앞에 넣는다 (Bookdrop의 "메모" — 사용자가 글을 쓰는 곳 — 보다 위에) */
const BEFORE_HEADINGS = ["메모", "Notes"];

/**
 * 다른 플러그인이 만든 책 노트에 쓸 때: "## Calibre Highlight" 섹션 안만 고친다.
 * 섹션 밖(책 정보, 인용, 메모 등)은 한 글자도 바꾸지 않는다.
 */
function mergeIntoSection(noteText: string, highlights: CalibreHighlight[], options: NoteOptions, book?: { title: string; authors: string[] }): MergeResult {
	const lines = noteText.replace(/\r\n?/g, "\n").split("\n");
	const isSection = (l: string) => {
		const m = /^##\s+(.+?)\s*$/.exec(l);
		return !!m && (m[1] === options.section || SECTION_NAMES.includes(m[1]));
	};
	const nextH2 = (from: number) => {
		const i = lines.findIndex((l, j) => j > from && /^#{1,2}\s/.test(l));
		return i < 0 ? lines.length : i;
	};
	// 섹션 안에서는 챕터 제목을 한 단계 내린다 (## 섹션 > ### 챕터)
	const inner: NoteOptions = { ...options, section: undefined, chapterLevel: options.chapterLevel === 0 ? 0 : options.chapterLevel === 3 ? 4 : 3 };
	const start = lines.findIndex(isSection);
	if (start >= 0) {
		const end = nextH2(start);
		const body = lines.slice(start + 1, end).join("\n");
		const r = mergeIntoNote(body, highlights, inner, book);
		if (r.text === body) return { text: noteText, added: [], updated: [] };
		const bodyLines = r.text.replace(/\n+$/, "").split("\n");
		const tail = end < lines.length ? [""] : [];
		const text = [...lines.slice(0, start + 1), ...bodyLines, ...tail, ...lines.slice(end)].join("\n");
		return { text: text.endsWith("\n") ? text : text + "\n", added: r.added, updated: r.updated };
	}
	const r = mergeIntoNote("", highlights, inner, book);
	if (!r.added.length) return { text: noteText, added: [], updated: [] };
	const sectionLines = [`## ${options.section ?? SECTION_NAMES[0]}`, ...r.text.replace(/^\n+|\n+$/g, "").split("\n").filter((_, i, a) => i > 0 || a[0] !== "")];
	const before = lines.findIndex((l) => {
		const m = /^##\s+(.+?)\s*$/.exec(l);
		return !!m && BEFORE_HEADINGS.includes(m[1]);
	});
	let out: string[];
	if (before >= 0) {
		out = [...lines.slice(0, before), ...sectionLines.slice(0, 1), "", ...sectionLines.slice(1), "", ...lines.slice(before)];
	} else {
		const head = [...lines];
		while (head.length && head[head.length - 1].trim() === "") head.pop();
		out = [...head, "", sectionLines[0], "", ...sectionLines.slice(1)];
	}
	const text = out.join("\n");
	return { text: text.endsWith("\n") ? text : text + "\n", added: r.added, updated: r.updated };
}

/** 새 노트 전체 */
export function renderNewNote(book: CalibreBook, highlights: CalibreHighlight[], options?: OptionsArg): MergeResult {
	return mergeIntoNote(renderFrontmatter(book, options), highlights, options, book);
}

/** 파일 이름으로 쓸 수 없는 문자 제거 */
export function safeFileName(title: string): string {
	return (
		title
			.replace(/[\\/:*?"<>|#^[\]]/g, " ")
			.replace(/\s+/g, " ")
			.trim()
			.slice(0, 100) || t("note.untitled")
	);
}
