/**
 * Digest 인증용 MD5 (UTF-8 문자열 → 소문자 hex).
 * Web Crypto는 MD5를 지원하지 않고, 모바일에는 Node crypto가 없어서 직접 구현한다.
 */
export function md5(input: string): string {
	const bytes = new TextEncoder().encode(input);
	const len = bytes.length;
	const nBlocks = ((len + 8) >>> 6) + 1;
	const words = new Uint32Array(nBlocks * 16);
	for (let i = 0; i < len; i++) words[i >> 2] |= bytes[i] << ((i % 4) * 8);
	words[len >> 2] |= 0x80 << ((len % 4) * 8);
	const bitLen = len * 8;
	words[nBlocks * 16 - 2] = bitLen >>> 0;
	words[nBlocks * 16 - 1] = Math.floor(bitLen / 0x100000000);

	let a = 0x67452301, b = 0xefcdab89, c = 0x98badcfe, d = 0x10325476;
	for (let i = 0; i < words.length; i += 16) {
		const [oa, ob, oc, od] = [a, b, c, d];
		for (let j = 0; j < 64; j++) {
			let f: number, g: number;
			if (j < 16) { f = (b & c) | (~b & d); g = j; }
			else if (j < 32) { f = (d & b) | (~d & c); g = (5 * j + 1) % 16; }
			else if (j < 48) { f = b ^ c ^ d; g = (3 * j + 5) % 16; }
			else { f = c ^ (b | ~d); g = (7 * j) % 16; }
			const tmp = d;
			d = c;
			c = b;
			const sum = (a + f + K[j] + words[i + g]) | 0;
			b = (b + ((sum << S[j]) | (sum >>> (32 - S[j])))) | 0;
			a = tmp;
		}
		a = (a + oa) | 0; b = (b + ob) | 0; c = (c + oc) | 0; d = (d + od) | 0;
	}
	return [a, b, c, d].map(toHexLE).join("");
}

function toHexLE(n: number): string {
	let s = "";
	for (let i = 0; i < 4; i++) s += ((n >>> (i * 8)) & 0xff).toString(16).padStart(2, "0");
	return s;
}

const S = [
	7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22,
	5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20,
	4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23,
	6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21,
];
const K = Array.from({ length: 64 }, (_, i) => Math.floor(Math.abs(Math.sin(i + 1)) * 0x100000000) | 0);
