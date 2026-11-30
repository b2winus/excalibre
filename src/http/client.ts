import { md5 } from "./md5";

/**
 * HTTP 요청 추상화. Obsidian에서는 requestUrl(CORS 무시, 모바일 지원),
 * 테스트에서는 Node fetch를 꽂는다.
 */
export interface HttpRequest {
	url: string;
	method?: "GET" | "POST";
	headers?: Record<string, string>;
}
export interface HttpResponse {
	status: number;
	headers: Record<string, string>; // 키는 소문자
	text: string;
	/** 본문 바이트 (표지 이미지 등) */
	bytes?: ArrayBuffer;
}
export type Fetcher = (req: HttpRequest) => Promise<HttpResponse>;

export interface Credentials {
	username: string;
	password: string;
}

/**
 * Calibre Content Server 인증 처리.
 * Calibre 기본값(auth_mode=auto)은 SSL이 없으면 Digest, 있으면 Basic.
 * 첫 401 응답의 WWW-Authenticate를 보고 방식을 정한 뒤, 이후 요청에 재사용한다.
 */
export class AuthClient {
	private challenge: DigestChallenge | null = null;
	private scheme: "none" | "basic" | "digest" = "none";
	private nc = 0;

	constructor(private fetcher: Fetcher, private creds: Credentials | null) {}

	async get(url: string): Promise<HttpResponse> {
		let res = await this.send(url);
		if (res.status === 401 && this.creds) {
			const www = res.headers["www-authenticate"] ?? "";
			this.learn(www);
			if (this.scheme !== "none") res = await this.send(url);
		}
		return res;
	}

	/**
	 * GET은 다시 보내도 안전하므로, 연결 오류면 한 번만 다시 시도한다.
	 * (서버가 쉬고 있던 연결을 닫는 순간 그 연결을 재사용하면 '연결 끊김'이 나는 경우가 있다)
	 */
	private async send(url: string): Promise<HttpResponse> {
		try {
			return await this.fetcher({ url, method: "GET", headers: this.authHeader("GET", url) });
		} catch {
			await sleep(300);
			return this.fetcher({ url, method: "GET", headers: this.authHeader("GET", url) });
		}
	}

	private learn(www: string) {
		if (/^\s*digest/i.test(www)) {
			this.challenge = parseDigestChallenge(www);
			this.scheme = "digest";
			this.nc = 0;
		} else if (/^\s*basic/i.test(www)) {
			this.scheme = "basic";
		}
	}

	private authHeader(method: string, url: string): Record<string, string> {
		if (!this.creds || this.scheme === "none") return {};
		if (this.scheme === "basic") {
			return { Authorization: "Basic " + base64(`${this.creds.username}:${this.creds.password}`) };
		}
		const ch = this.challenge!;
		const uri = pathOf(url);
		const ha1 = md5(`${this.creds.username}:${ch.realm}:${this.creds.password}`);
		const ha2 = md5(`${method}:${uri}`);
		const parts: string[] = [
			`username="${this.creds.username}"`,
			`realm="${ch.realm}"`,
			`nonce="${ch.nonce}"`,
			`uri="${uri}"`,
			`algorithm=MD5`,
		];
		let response: string;
		if (ch.qop?.split(",").map((s) => s.trim()).includes("auth")) {
			this.nc += 1;
			const nc = this.nc.toString(16).padStart(8, "0");
			const cnonce = randomHex(16);
			response = md5(`${ha1}:${ch.nonce}:${nc}:${cnonce}:auth:${ha2}`);
			parts.push(`qop=auth`, `nc=${nc}`, `cnonce="${cnonce}"`);
		} else {
			response = md5(`${ha1}:${ch.nonce}:${ha2}`);
		}
		parts.push(`response="${response}"`);
		if (ch.opaque) parts.push(`opaque="${ch.opaque}"`);
		return { Authorization: "Digest " + parts.join(", ") };
	}
}

interface DigestChallenge {
	realm: string;
	nonce: string;
	qop?: string;
	opaque?: string;
}

export function parseDigestChallenge(header: string): DigestChallenge {
	const out: Record<string, string> = {};
	const re = /(\w+)=("([^"]*)"|[^,\s]+)/g;
	let m: RegExpExecArray | null;
	while ((m = re.exec(header))) out[m[1].toLowerCase()] = m[3] ?? m[2];
	return { realm: out.realm ?? "", nonce: out.nonce ?? "", qop: out.qop, opaque: out.opaque };
}

function pathOf(url: string): string {
	const u = new URL(url);
	return u.pathname + u.search;
}

function base64(s: string): string {
	const bytes = new TextEncoder().encode(s);
	let bin = "";
	bytes.forEach((b) => (bin += String.fromCharCode(b)));
	return btoa(bin);
}

function randomHex(n: number): string {
	const arr = new Uint8Array(n / 2);
	crypto.getRandomValues(arr);
	return [...arr].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function sleep(ms: number): Promise<void> {
	return new Promise((r) => window.setTimeout(r, ms));
}
