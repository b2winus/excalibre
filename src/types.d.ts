declare module "*.wasm" {
	const bytes: Uint8Array;
	export default bytes;
}
declare module "sql.js/dist/sql-wasm-browser.js" {
	const initSqlJs: unknown;
	export default initSqlJs;
}
