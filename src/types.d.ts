declare module "*.wasm" {
	const bytes: Uint8Array;
	export default bytes;
}
declare module "sql.js/dist/sql-wasm-browser.js" {
	import type { SqlJsStatic } from "sql.js";
	const initSqlJs: (config?: { wasmBinary?: Uint8Array; locateFile?: (file: string) => string }) => Promise<SqlJsStatic>;
	export default initSqlJs;
}
declare module "electron" {
	export const webUtils: { getPathForFile(file: File): string } | undefined;
}
