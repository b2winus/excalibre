/** ISBN 비교용: 숫자와 X만 남기고, ISBN-10은 ISBN-13으로 바꾼다 (Calibre와 Bookdrop이 다른 형식을 써도 같게) */
export function normalizeIsbn(value: unknown): string | null {
	if (typeof value !== "string" && typeof value !== "number") return null;
	const s = String(value).toUpperCase().replace(/[^0-9X]/g, "");
	if (/^97[89]\d{10}$/.test(s)) return s;
	if (/^\d{9}[\dX]$/.test(s)) {
		const core = "978" + s.slice(0, 9);
		let sum = 0;
		for (let i = 0; i < 12; i++) sum += Number(core[i]) * (i % 2 ? 3 : 1);
		return core + String((10 - (sum % 10)) % 10);
	}
	return null;
}

/** frontmatter의 isbn 값들 (Bookdrop은 isbn, 다른 템플릿은 isbn13·isbn10을 쓰기도 한다) */
export function isbnsOf(fm: Record<string, unknown>): string[] {
	return ["isbn", "isbn13", "isbn10"].map((k) => normalizeIsbn(fm[k])).filter((v): v is string => !!v);
}
