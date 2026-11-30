import { addIcon } from "obsidian";

/** 책에 꽂힌 칼 — ExCalibre(엑스칼리버) 아이콘 */
export const EXCALIBRE_ICON = "excalibre-sword-book";

/**
 * Obsidian 기본 아이콘(lucide)과 같은 규격으로 그렸다: 24칸 격자, 선 두께 2, 둥근 끝.
 * addIcon은 100×100 좌표를 쓰므로 4.1667배로 키운다. 색은 테마 글자색(currentColor)을 따른다.
 *   칼: 손잡이 · 가드 · 뾰족한 칼날 (끝이 책에 꽂힘)
 *   책: 펼친 책 두 쪽
 */
const SVG = `<g transform="scale(4.1667)" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
<path d="M12 21.5 C10 20.3 7.4 19.9 3.5 20.1 V14.3 C6.4 14 8.6 14.3 10.5 15.1"/>
<path d="M12 21.5 C14 20.3 16.6 19.9 20.5 20.1 V14.3 C17.6 14 15.4 14.3 13.5 15.1"/>
<path d="M10.5 7 V16.4 L12 18.6 L13.5 16.4 V7"/>
<path d="M8 7 H16"/>
<path d="M12 7 V2.5"/>
</g>`;

export function registerIcons() {
	addIcon(EXCALIBRE_ICON, SVG);
}
