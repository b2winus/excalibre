import { t } from "../i18n";

/**
 * 아주 작은 템플릿 엔진 (Mustache 비슷하게).
 *   {{name}}             값 넣기
 *   {{#name}} … {{/name}}  값이 있을 때만 넣기 (여러 줄 가능)
 *   {{^name}} … {{/name}}  값이 없을 때만 넣기
 *
 * 여러 줄 값은 그 줄의 인용 접두어(">", 들여쓰기)를 다음 줄에도 붙이고, 목록("- ")이면 들여써서
 * 콜아웃·인용문·목록 안에서 줄이 끊기지 않게 한다.
 */

export type Vars = Record<string, string | undefined>;

const SECTION_RE = /\{\{([#^])\s*([\w.]+)\s*\}\}([\s\S]*?)\{\{\/\s*\2\s*\}\}/g;
const VAR_RE = /\{\{\s*([\w.]+)\s*\}\}/g;

export function renderTemplate(template: string, vars: Vars): string {
	// 1) 조건 구역 (안쪽부터 되풀이해서 중첩도 처리)
	let s = template.replace(/\r\n?/g, "\n");
	for (let i = 0; i < 5; i++) {
		const next = s.replace(SECTION_RE, (_m, kind: string, name: string, body: string) => {
			const has = !!vars[name]?.trim();
			return (kind === "#" ? has : !has) ? body : "";
		});
		if (next === s) break;
		s = next;
	}
	// 2) 값 넣기 — 줄 단위로, 여러 줄 값은 접두어 유지
	return s
		.split("\n")
		.map((line) => {
			// 다음 줄 접두어: 인용(">")은 그대로, 목록 표시("- ", "1. ")는 같은 너비의 들여쓰기로
			const m = /^(\s*(?:>\s?)*)(?:([-*+]|\d+\.)(\s+))?/.exec(line);
			const prefix = (m?.[1] ?? "") + (m?.[2] ? " ".repeat(m[2].length + (m[3]?.length ?? 1)) : "");
			return line.replace(VAR_RE, (_m, name: string) => {
				const value = (vars[name] ?? "").replace(/\r\n?/g, "\n").trim();
				return value
					.split("\n")
					.map((l, i) => (i === 0 ? l : l.trim() ? `${prefix}${l}` : prefix.trimEnd()))
					.join("\n");
			});
		})
		.join("\n");
}

/**
 * 머리말(frontmatter) 템플릿.
 * frontmatter 안의 "key: {{값}}" 줄은 값을 YAML 따옴표 문자열로 넣고, 값이 없으면 그 줄을 뺀다.
 * ExCalibre가 노트를 다시 찾는 데 필요한 키(source, calibre_id, calibre_uuid)는 빠져 있으면 채운다.
 */
/** frontmatter에 숫자로 넣는 값 (나머지는 모두 따옴표 문자열 — ISBN 앞자리 0이 사라지지 않게) */
const NUMERIC_VARS = new Set(["calibre_id"]);

export function renderHeader(template: string, vars: Vars, required: Record<string, string | number | undefined>): string {
	const lines = template.replace(/\r\n?/g, "\n").split("\n");
	const fmEnd = lines[0]?.trim() === "---" ? lines.findIndex((l, i) => i > 0 && l.trim() === "---") : -1;
	const out: string[] = [];
	lines.forEach((line, i) => {
		const inFm = fmEnd > 0 && i > 0 && i < fmEnd;
		const m = inFm ? /^(\s*[\w-]+:\s*)\{\{\s*([\w.]+)\s*\}\}\s*$/.exec(line) : null;
		if (m) {
			const value = vars[m[2]]?.trim();
			if (value) out.push(`${m[1]}${NUMERIC_VARS.has(m[2]) && /^\d+$/.test(value) ? value : JSON.stringify(value)}`);
			return;
		}
		out.push(inFm ? renderTemplate(line, yamlSafe(vars)) : renderTemplate(line, vars));
	});

	// 필수 키 채우기
	let text = out.join("\n");
	const missing = Object.entries(required).filter(([k, v]) => v !== undefined && !new RegExp(`^${k}\\s*:`, "m").test(frontmatterOf(text)));
	const lines2 = missing.map(([k, v]) => `${k}: ${typeof v === "number" ? v : JSON.stringify(v)}`);
	if (lines2.length) {
		if (fmEnd > 0) {
			const parts = text.split("\n");
			const end = parts.findIndex((l, i) => i > 0 && l.trim() === "---");
			parts.splice(end, 0, ...lines2);
			text = parts.join("\n");
		} else {
			text = ["---", ...lines2, "---", text].join("\n");
		}
	}
	return text.replace(/\s+$/, "") + "\n";
}

function frontmatterOf(text: string): string {
	const m = /^---\n([\s\S]*?)\n---/.exec(text);
	return m ? m[1] : "";
}

/** frontmatter 안에서 문장 중간에 들어가는 값은 줄바꿈을 없앤다 */
function yamlSafe(vars: Vars): Vars {
	const out: Vars = {};
	for (const [k, v] of Object.entries(vars)) out[k] = v?.replace(/\s*\n\s*/g, " ");
	return out;
}

/** 짧은 지문 (FNV-1a 32비트) — 블록이 그대로인지, Calibre 데이터가 바뀌었는지 비교용 */
export function fingerprint(s: string): string {
	let h = 0x811c9dc5;
	for (let i = 0; i < s.length; i++) {
		h ^= s.charCodeAt(i);
		h = Math.imul(h, 0x01000193);
	}
	return (h >>> 0).toString(36);
}

// ── 기본 템플릿 (설정이 비어 있으면 이것 — 0.5까지의 노트 모양과 같다) ──────────

export function defaultHeaderTemplate(): string {
	return ["---", "title: {{title}}", "author: {{author}}", "isbn: {{isbn}}", "calibre_id: {{calibre_id}}", "calibre_uuid: {{calibre_uuid}}", "source: calibre", "---", ""].join("\n");
}

export function defaultHighlightTemplate(): string {
	return [
		"> [!{{callout}}] {{color}}{{#date}} · {{date}}{{/date}}{{#link}} · {{link}}{{/link}}{{#tag}} {{tag}}{{/tag}}",
		"> {{text}}",
		"{{#note}}>",
		`> **${t("note.memo")}:** {{note}}{{/note}}`,
	].join("\n");
}

/** 설정 화면의 변수 설명 */
export const HIGHLIGHT_VARS = ["text", "note", "color", "colorName", "callout", "date", "chapter", "link", "url", "title", "author", "tag"] as const;
export const HEADER_VARS = ["title", "author", "isbn", "calibre_id", "calibre_uuid", "date"] as const;
