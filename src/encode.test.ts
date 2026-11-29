import { expect, test } from "bun:test";
import { rgbToOklab } from "./color";
import { bitsToOklab, findOklabBits, packLQIP, quantizeCell } from "./encode";

test("every base color the decoder can render encodes back to its own bits", () => {
	for (let ll = 0; ll <= 0b11; ll++) {
		for (let aaa = 0; aaa <= 0b111; aaa++) {
			for (let bbb = 0; bbb <= 0b111; bbb++) {
				const bits = { ll, aaa, bbb };

				expect(findOklabBits(bitsToOklab(bits))).toEqual(bits);
			}
		}
	}
});

test("neutral colors get no color cast", () => {
	for (const level of [0, 50, 128, 200, 255]) {
		const bits = findOklabBits(rgbToOklab({ r: level, g: level, b: level }));
		const decoded = bitsToOklab(bits);

		expect(decoded.a).toBeCloseTo(0, 10);
		expect(decoded.b).toBeCloseTo(0, 10);
	}
});

test("base lightness rounds to the nearest level", () => {
	// Decoded lightness levels are 0.2, 0.4, 0.6 and 0.8
	expect(findOklabBits({ l: 0.29, a: 0, b: 0 }).ll).toBe(0);
	expect(findOklabBits({ l: 0.31, a: 0, b: 0 }).ll).toBe(1);
	expect(findOklabBits({ l: 0.55, a: 0, b: 0 }).ll).toBe(2);
	expect(findOklabBits({ l: 0.75, a: 0, b: 0 }).ll).toBe(3);
	expect(findOklabBits({ l: 1, a: 0, b: 0 }).ll).toBe(3);
});

test("the encoder's base color scale matches the CSS decoder", async () => {
	const css = await Bun.file(new URL("./css/lqip-decoder.css", import.meta.url)).text();
	const normalized = css.replace(/\s+/g, " ");

	// bitsToOklab() mirrors these expressions, they have to change together.
	expect(normalized).toContain("calc(var(--lqip-ll) / 3 * 0.6 + 0.2)");
	expect(normalized).toContain("calc(var(--lqip-aaa) / 8 * 0.7 - 0.35)");
	expect(normalized).toContain("calc((var(--lqip-bbb) + 1) / 8 * 0.7 - 0.35)");
});

test("cells are quantized relative to the base lightness", () => {
	expect(quantizeCell(0.1, 0.6)).toBe(0);
	expect(quantizeCell(0.5, 0.6)).toBe(1);
	expect(quantizeCell(0.7, 0.6)).toBe(2);
	expect(quantizeCell(1, 0.6)).toBe(3);

	// The same cell is dark against a light base and light against a dark base
	expect(quantizeCell(0.5, 0.8)).toBeLessThan(quantizeCell(0.5, 0.2));
});

test("transparent cells stay neutral", () => {
	expect(quantizeCell(0, 0.6, 0)).toBe(quantizeCell(0.6, 0.6));
	expect(quantizeCell(0, 0.6, 0.5)).toBeGreaterThan(quantizeCell(0, 0.6, 1));
});

test("values are packed into the documented bit layout", () => {
	const zero = { ll: 0, aaa: 0, bbb: 0 };
	const offset = 2 ** 19;

	expect(packLQIP([0, 0, 0, 0, 0, 0], zero)).toBe(-offset);
	expect(packLQIP([3, 3, 3, 3, 3, 3], { ll: 3, aaa: 7, bbb: 7 })).toBe(offset - 1);

	expect(packLQIP([1, 0, 0, 0, 0, 0], zero) + offset).toBe(1 << 18);
	expect(packLQIP([0, 0, 0, 0, 0, 1], zero) + offset).toBe(1 << 8);
	expect(packLQIP([0, 0, 0, 0, 0, 0], { ll: 1, aaa: 0, bbb: 0 }) + offset).toBe(1 << 6);
	expect(packLQIP([0, 0, 0, 0, 0, 0], { ll: 0, aaa: 1, bbb: 0 }) + offset).toBe(1 << 3);
	expect(packLQIP([0, 0, 0, 0, 0, 0], { ll: 0, aaa: 0, bbb: 1 }) + offset).toBe(1);
});
