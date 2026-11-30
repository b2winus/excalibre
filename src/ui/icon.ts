import { addIcon } from "obsidian";

/** 책에 꽂힌 칼 — ExCalibre(엑스칼리버) 아이콘 */
export const EXCALIBRE_ICON = "excalibre-sword-book";

/**
 * Obsidian 아이콘 규격(100×100)에 맞춘 선 아이콘. 색은 테마 글자색(currentColor)을 따른다.
 *   칼: 둥근 손잡이 끝 · 손잡이 · 가드 · 칼날 (끝이 책에 꽂힘)
 *   책: 펼친 책 두 쪽
 */
const SVG = `<g fill="none" stroke="currentColor" stroke-width="7" stroke-linecap="round" stroke-linejoin="round">
<path d="M50 70 C40 63 26 62 10 65 V89 C26 86 40 87 50 93 C60 87 74 86 90 89 V65 C74 62 60 63 50 70"/>
<path d="M50 70 V93"/>
<path d="M44.5 27 V62 L50 70 L55.5 62 V27"/>
<path d="M33 27 H67"/>
<path d="M50 27 V13"/>
<circle cx="50" cy="8.5" r="4"/>
</g>`;

export function registerIcons() {
	addIcon(EXCALIBRE_ICON, SVG);
}
