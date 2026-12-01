// Shared layout of a book note's highlights, used by SuperLink and ExCalibre (same file in both repos).
//
//   ## Highlights          ← one section for every source
//   ### Supernote          ← each plugin owns only its own sub-section
//   ...
//   ### Calibre
//   #### Chapter 1         ← ExCalibre's chapters sit one level below
//   ...
//   ## 메모                 ← Bookdrop's own sections are never touched
//
// No Obsidian imports (testable in Node).

export interface SectionSpec {
	/** Shared section heading, e.g. "Highlights" */
	top: string;
	/** This plugin's sub-section heading, e.g. "Supernote" */
	sub: string;
	/** This plugin's older "## …" section names; their content moves into the sub-section */
	legacy: string[];
	/** A new top section is placed before the first of these "## …" headings (Bookdrop's notes area) */
	before: string[];
}

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/** Heading level and text of a line, or null (ignores lines inside ``` fences). */
function headings(lines: string[]): ({ level: number; text: string } | null)[] {
	let fenced = false;
	return lines.map((l) => {
		if (/^\s*(```|~~~)/.test(l)) {
			fenced = !fenced;
			return null;
		}
		if (fenced) return null;
		const m = /^(#{1,6})\s+(.*?)\s*#*\s*$/.exec(l);
		return m ? { level: m[1].length, text: m[2] } : null;
	});
}

function findH2(lines: string[], names: string[]): number {
	const hs = headings(lines);
	return hs.findIndex((h) => !!h && h.level === 2 && names.some((n) => same(h.text, n)));
}

/** Index of the next heading at `maxLevel` or above after `from`, or `limit`. */
function nextHeading(lines: string[], from: number, maxLevel: number, limit = lines.length): number {
	const hs = headings(lines);
	for (let i = from + 1; i < limit; i++) {
		const h = hs[i];
		if (h && h.level <= maxLevel) return i;
	}
	return limit;
}

function trimBlank(lines: string[]): string[] {
	let a = 0;
	let b = lines.length;
	while (a < b && !lines[a].trim()) a++;
	while (b > a && !lines[b - 1].trim()) b--;
	return lines.slice(a, b);
}

/** Inserts lines at `at`, keeping one blank line on each side. */
function insertBlock(lines: string[], at: number, block: string[]): string[] {
	const before = lines.slice(0, at);
	const after = lines.slice(at);
	while (before.length && !before[before.length - 1].trim()) before.pop();
	while (after.length && !after[0].trim()) after.shift();
	return [...before, ...(before.length ? [""] : []), ...block, ...(after.length ? ["", ...after] : [])];
}

export interface Subsection {
	head: string[];
	body: string[];
	tail: string[];
}

/** Finds this plugin's "### sub" inside "## top", creating either when missing. */
export function openSubsection(content: string, spec: SectionSpec): Subsection {
	let lines = content.replace(/\r\n?/g, "\n").split("\n");
	let top = findH2(lines, [spec.top]);
	if (top < 0) {
		const at = findH2(lines, spec.before);
		lines = insertBlock(lines, at < 0 ? lines.length : at, [`## ${spec.top}`]);
		top = findH2(lines, [spec.top]);
	}
	let topEnd = nextHeading(lines, top, 2);
	const hs = headings(lines);
	let sub = -1;
	for (let i = top + 1; i < topEnd; i++) {
		const h = hs[i];
		if (h && h.level === 3 && same(h.text, spec.sub)) {
			sub = i;
			break;
		}
	}
	if (sub < 0) {
		lines = insertBlock(lines, topEnd, [`### ${spec.sub}`]);
		topEnd = nextHeading(lines, top, 2);
		sub = headings(lines).findIndex((h, i) => i > top && i < topEnd && !!h && h.level === 3 && same(h.text, spec.sub));
	}
	const subEnd = nextHeading(lines, sub, 3, topEnd);
	return { head: lines.slice(0, sub + 1), body: lines.slice(sub + 1, subEnd), tail: lines.slice(subEnd) };
}

/** Joins a (possibly changed) sub-section back into the note. */
export function closeSubsection(s: Subsection): string {
	const body = trimBlank(s.body);
	const tail = [...s.tail];
	while (tail.length && !tail[0].trim()) tail.shift();
	const out = [...s.head, "", ...body, ...(tail.length ? ["", ...tail] : [])];
	let text = out.join("\n");
	if (!text.endsWith("\n")) text += "\n";
	return text;
}

/**
 * Moves this plugin's older section ("## Supernote Highlights", "## Calibre Highlights", …) into
 * "## top" › "### sub". Headings inside it go one level down (### chapter → #### chapter).
 * Returns the content unchanged when there is no older section.
 */
export function migrateLegacySection(content: string, spec: SectionSpec): string {
	let lines = content.replace(/\r\n?/g, "\n").split("\n");
	const at = findH2(lines, spec.legacy);
	if (at < 0) return content;
	const end = nextHeading(lines, at, 2);
	const hs = headings(lines);
	const moved = lines.slice(at + 1, end).map((l, k) => {
		const h = hs[at + 1 + k];
		return h && h.level >= 3 && h.level < 6 ? "#" + l : l;
	});
	lines = [...lines.slice(0, at), ...lines.slice(end)];
	// keep the shared section where the old one was, unless it already exists elsewhere
	if (findH2(lines, [spec.top]) < 0) lines = insertBlock(lines, at, [`## ${spec.top}`]);
	const s = openSubsection(lines.join("\n"), spec);
	return closeSubsection({ ...s, body: [...trimBlank(s.body), ...(trimBlank(s.body).length ? [""] : []), ...trimBlank(moved)] });
}

/** Appends `block` at the end of this plugin's sub-section (migrating an older section first). */
export function appendToSubsection(content: string, spec: SectionSpec, block: string): string {
	const s = openSubsection(migrateLegacySection(content, spec), spec);
	const body = trimBlank(s.body);
	return closeSubsection({ ...s, body: [...body, ...(body.length ? [""] : []), ...block.replace(/\n+$/, "").split("\n")] });
}
