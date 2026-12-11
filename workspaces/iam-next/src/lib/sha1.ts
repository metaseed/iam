// SHA-1 of bytes, as lower case hex. `crypto.subtle` only exists in secure contexts (https, localhost): opened over plain
// http on the network (a phone on the dev server, `http://192.168.x.x:5180`) it is undefined, so `sha1Hex` falls back to
// this small pure implementation. Git blob shas need SHA-1; this is not for security.

function sha1Plain(data: Uint8Array): Uint8Array {
	const bitLength = data.length * 8;
	const padded = new Uint8Array(((data.length + 9 + 63) >> 6) << 6);
	padded.set(data);
	padded[data.length] = 0x80;
	const view = new DataView(padded.buffer);
	view.setUint32(padded.length - 8, Math.floor(bitLength / 0x1_0000_0000));
	view.setUint32(padded.length - 4, bitLength >>> 0);

	let h0 = 0x67452301, h1 = 0xefcdab89, h2 = 0x98badcfe, h3 = 0x10325476, h4 = 0xc3d2e1f0;
	const w = new Uint32Array(80);
	const rotl = (x: number, n: number) => (x << n) | (x >>> (32 - n));
	for (let i = 0; i < padded.length; i += 64) {
		for (let t = 0; t < 16; t++) w[t] = view.getUint32(i + t * 4);
		for (let t = 16; t < 80; t++) w[t] = rotl(w[t - 3]! ^ w[t - 8]! ^ w[t - 14]! ^ w[t - 16]!, 1);
		let a = h0, b = h1, c = h2, d = h3, e = h4;
		for (let t = 0; t < 80; t++) {
			let f: number, k: number;
			if (t < 20) { f = (b & c) | (~b & d); k = 0x5a827999; }
			else if (t < 40) { f = b ^ c ^ d; k = 0x6ed9eba1; }
			else if (t < 60) { f = (b & c) | (b & d) | (c & d); k = 0x8f1bbcdc; }
			else { f = b ^ c ^ d; k = 0xca62c1d6; }
			const tmp = (rotl(a, 5) + f + e + k + w[t]!) | 0;
			e = d; d = c; c = rotl(b, 30); b = a; a = tmp;
		}
		h0 = (h0 + a) | 0; h1 = (h1 + b) | 0; h2 = (h2 + c) | 0; h3 = (h3 + d) | 0; h4 = (h4 + e) | 0;
	}
	const out = new Uint8Array(20);
	const ov = new DataView(out.buffer);
	[h0, h1, h2, h3, h4].forEach((h, i) => ov.setUint32(i * 4, h >>> 0));
	return out;
}

export async function sha1Hex(data: Uint8Array): Promise<string> {
	const digest = globalThis.crypto?.subtle
		? new Uint8Array(await crypto.subtle.digest('SHA-1', data as BufferSource))
		: sha1Plain(data);
	return [...digest].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** Exposed for tests: the fallback on its own. */
export const sha1HexPlain = (data: Uint8Array): string => [...sha1Plain(data)].map((b) => b.toString(16).padStart(2, '0')).join('');
