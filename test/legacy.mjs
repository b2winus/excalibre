// 0.5 노트 모양 흉내: 첫 줄 끝 "%%ec:…%%" 대신 블록 다음 줄에 "%% excalibre:<uuid> %%"
export function toLegacy05(core, text, uuids) {
  const lines = text.split("\n");
  for (const u of uuids) {
    const tag = ` %%ec:${core.shortId(u)}%%`;
    const i = lines.findIndex((l) => l.includes(tag));
    if (i < 0) continue;
    lines[i] = lines[i].replace(tag, "");
    let end = i;
    while (end + 1 < lines.length && lines[end + 1].trim() && !/^#/.test(lines[end + 1])) end++;
    lines.splice(end + 1, 0, `%% excalibre:${u} %%`);
  }
  return lines.join("\n");
}
