import type { CalibreBook, CalibreHighlight } from "../models";
import { compareReadingOrder } from "../sources/normalize";
import { type Key, t } from "../i18n";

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
 *   > 하이라이트 본문
 *   >
 *   > **메모:** Calibre에서 쓴 메모
 *   %% excalibre:<uuid> %%
 *
 * 맨 끝의 %% 주석 %%는 읽기 화면에서 보이지 않는다. 이미 가져온 하이라이트인지 확인하는 표시다.
 */

const MARKER_RE = /%% excalibre:([^\s%]+) %%/g;

interface ColorStyle {
	callout: string;
	label: string;
}

/** Calibre 기본 하이라이트 스타일 → 콜아웃 종류 */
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

/** 노트에 이미 들어 있는 하이라이트 uuid */
export function existingUuids(noteText: string): Set<string> {
	return new Set([...noteText.matchAll(MARKER_RE)].map((m) => m[1]));
}

export function chapterHeading(h: CalibreHighlight): string {
	const path = h.chapterPath.map((s) => s.replace(/\s+/g, " ").trim()).filter(Boolean);
	return path.length ? path.join(" › ") : t("note.noChapter");
}

function quoteLines(text: string): string[] {
	return text
		.replace(/\r\n?/g, "\n")
		.trim()
		.split("\n")
		.map((l) => (l.trim() ? `> ${l}` : ">"));
}

function dateOf(iso: string): string {
	const d = new Date(iso);
	if (isNaN(d.getTime()) || d.getTime() === 0) return "";
	// 사용자 시간대 기준 날짜
	const pad = (n: number) => String(n).padStart(2, "0");
	return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** 하이라이트에 붙일 "책에서 보기" 링크 주소 (없으면 링크 없음) */
export type LinkFor = (h: CalibreHighlight) => string | undefined;

function linkText(url: string): string {
	return `[${t("note.openInBook")}](${url})`;
}

/** 하이라이트 한 개 → 콜아웃 블록 */
export function renderHighlight(h: CalibreHighlight, linkFor?: LinkFor): string {
	const { callout, label } = colorStyle(h.color);
	const date = dateOf(h.timestamp);
	const url = linkFor?.(h);
	const title = [date ? `${label} · ${date}` : label, url ? linkText(url) : ""].filter(Boolean).join(" · ");
	const lines = [`> [!${callout}] ${title}`, ...quoteLines(h.text)];
	if (h.notes) {
		const note = quoteLines(h.notes);
		note[0] = note[0].replace(/^> ?/, `> **${t("note.memo")}:** `);
		lines.push(">", ...note);
	}
	lines.push(`%% excalibre:${h.uuid} %%`);
	return lines.join("\n");
}

/**
 * 이미 들어 있는 하이라이트 중 링크가 없는 것에 "책에서 보기"를 붙인다.
 * ExCalibre가 만든 콜아웃 제목 줄(표시 줄 바로 위의 "> [!종류]" 줄)만 건드리고, 사용자가 쓴 글은 그대로 둔다.
 */
function addMissingLinks(lines: string[], highlights: CalibreHighlight[], linkFor: LinkFor): number {
	const byUuid = new Map(highlights.map((h) => [h.uuid, h]));
	let changed = 0;
	for (let i = 0; i < lines.length; i++) {
		const m = /^%% excalibre:([^\s%]+) %%$/.exec(lines[i].trim());
		if (!m) continue;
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

function yamlString(s: string): string {
	return JSON.stringify(s); // JSON 문자열은 그대로 YAML 큰따옴표 문자열이 된다
}

/** 새 노트의 첫 부분 (frontmatter) */
export function renderFrontmatter(book: CalibreBook): string {
	const lines = ["---", `title: ${yamlString(book.title)}`];
	if (book.authors.length) lines.push(`author: ${yamlString(book.authors.join(", "))}`);
	if (book.isbn) lines.push(`isbn: ${yamlString(book.isbn)}`);
	lines.push(`calibre_id: ${book.id}`);
	if (book.uuid) lines.push(`calibre_uuid: ${yamlString(book.uuid)}`);
	lines.push("source: calibre", "---", "");
	return lines.join("\n");
}

export interface MergeResult {
	text: string;
	added: CalibreHighlight[];
}

/**
 * 노트 본문에 새 하이라이트만 끼워 넣는다.
 *  - 이미 있는 uuid는 건너뛴다 (중복 방지)
 *  - 같은 챕터 제목(## …)이 있으면 그 절의 끝에, 없으면 노트 끝에 새 제목과 함께 추가
 *  - 사용자가 쓴 내용은 한 글자도 바꾸지 않는다 (추가만 한다)
 */
export function mergeIntoNote(noteText: string, highlights: CalibreHighlight[], linkFor?: LinkFor): MergeResult {
	const have = existingUuids(noteText);
	const fresh = highlights.filter((h) => !have.has(h.uuid)).sort(compareReadingOrder);
	let lines = noteText.replace(/\r\n?/g, "\n").split("\n");
	const linked = linkFor ? addMissingLinks(lines, highlights, linkFor) : 0;
	if (!fresh.length) return { text: linked ? lines.join("\n") : noteText, added: [] };

	// 챕터별로 묶기 (읽는 순서 유지)
	const groups = new Map<string, CalibreHighlight[]>();
	for (const h of fresh) {
		const key = chapterHeading(h);
		if (!groups.has(key)) groups.set(key, []);
		groups.get(key)!.push(h);
	}

	for (const [heading, hs] of groups) {
		const blocks = hs.map((h) => renderHighlight(h, linkFor)).join("\n\n").split("\n");
		const at = lines.findIndex((l) => l.trim() === `## ${heading}`);
		if (at >= 0) {
			// 다음 같은 수준 이상의 제목 바로 앞 (빈 줄은 건너뛰고 내용 뒤에 붙임)
			let end = lines.findIndex((l, i) => i > at && /^#{1,2}\s/.test(l));
			if (end < 0) end = lines.length;
			let insertAt = end;
			while (insertAt > at + 1 && lines[insertAt - 1].trim() === "") insertAt--;
			const tail = end < lines.length ? [""] : [];
			lines = [...lines.slice(0, insertAt), "", ...blocks, ...tail, ...lines.slice(end)];
		} else {
			while (lines.length && lines[lines.length - 1].trim() === "") lines.pop();
			lines.push("", `## ${heading}`, "", ...blocks);
		}
	}
	let text = lines.join("\n");
	if (!text.endsWith("\n")) text += "\n";
	return { text, added: fresh };
}

/** 새 노트 전체 */
export function renderNewNote(book: CalibreBook, highlights: CalibreHighlight[], linkFor?: LinkFor): MergeResult {
	return mergeIntoNote(renderFrontmatter(book), highlights, linkFor);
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
