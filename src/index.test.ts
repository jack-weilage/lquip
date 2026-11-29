import { expect, test } from "bun:test";
import sharp from "sharp";
import { bitsToOklab } from "./encode";
import { generateLQIP } from "./index";

/** Unpacks an LQIP integer the same way the CSS decoder does. */
function decode(lqip: number) {
	const value = lqip + 2 ** 19;
	const cells = [18, 16, 14, 12, 10, 8].map((shift) => (value >> shift) & 0b11);
	const base = bitsToOklab({
		ll: (value >> 6) & 0b11,
		aaa: (value >> 3) & 0b111,
		bbb: value & 0b111,
	});

	return { cells, base };
}

function solid(r: number, g: number, b: number, width = 300, height = 200) {
	return sharp({ create: { width, height, channels: 3, background: { r, g, b } } })
		.png()
		.toBuffer();
}

function svg(width: number, height: number, body: string) {
	return Buffer.from(
		`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">${body}</svg>`,
	);
}

test("returns an integer in the 20-bit range", async () => {
	for (const color of [0, 128, 255]) {
		const lqip = await generateLQIP(await solid(color, color, color));

		expect(Number.isInteger(lqip)).toBe(true);
		expect(lqip).toBeGreaterThanOrEqual(-(2 ** 19));
		expect(lqip).toBeLessThan(2 ** 19);
	}
});

test("grey images get a neutral base color at the nearest lightness", async () => {
	const { base, cells } = decode(await generateLQIP(await solid(128, 128, 128)));

	expect(base.a).toBeCloseTo(0, 10);
	expect(base.b).toBeCloseTo(0, 10);
	// Oklab L of #808080 is 0.6
	expect(base.l).toBeCloseTo(0.6, 10);

	// A flat image has no cell that is much lighter or darker than its base
	for (const cell of cells) {
		expect([1, 2]).toContain(cell);
	}
});

test("flat images are not darkened or lightened by their cells", async () => {
	for (const [r, g, b] of [
		[20, 20, 20],
		[240, 240, 240],
		[200, 50, 40],
		[110, 170, 230],
	] as const) {
		const { cells } = decode(await generateLQIP(await solid(r, g, b)));

		for (const cell of cells) {
			expect([1, 2]).toContain(cell);
		}
	}
});

test("base color follows the hue of the image", async () => {
	const red = decode(await generateLQIP(await solid(200, 50, 40))).base;
	const green = decode(await generateLQIP(await solid(40, 160, 60))).base;
	const blue = decode(await generateLQIP(await solid(40, 70, 200))).base;
	const yellow = decode(await generateLQIP(await solid(230, 210, 50))).base;

	expect(red.a).toBeGreaterThan(0.1);
	expect(green.a).toBeLessThan(-0.1);
	expect(blue.b).toBeLessThan(-0.1);
	expect(yellow.b).toBeGreaterThan(0.1);
});

test("cells follow the lightness structure of the image", async () => {
	const leftToRight = await sharp(
		svg(
			300,
			200,
			`<defs><linearGradient id="g"><stop offset="0" stop-color="#000"/><stop offset="1" stop-color="#fff"/></linearGradient></defs><rect width="300" height="200" fill="url(#g)"/>`,
		),
	)
		.png()
		.toBuffer();
	const [a, b, c, d, e, f] = decode(await generateLQIP(leftToRight)).cells as [
		number,
		number,
		number,
		number,
		number,
		number,
	];

	expect(a).toBeLessThanOrEqual(b);
	expect(b).toBeLessThanOrEqual(c);
	expect(a).toBeLessThan(c);
	expect([d, e, f]).toEqual([a, b, c]);

	const topToBottom = await sharp(
		svg(
			300,
			200,
			`<rect width="300" height="100" fill="#fff"/><rect y="100" width="300" height="100" fill="#000"/>`,
		),
	)
		.png()
		.toBuffer();
	const cells = decode(await generateLQIP(topToBottom)).cells;

	expect(new Set(cells.slice(0, 3)).size).toBe(1);
	expect(new Set(cells.slice(3)).size).toBe(1);
	expect(cells[0]).toBeGreaterThan(cells[3] as number);
});

test("EXIF orientation is applied", async () => {
	// A portrait image, white on top and black on the bottom. The halves are unequal, so that
	// the dominant color is not a tie.
	const upright = await sharp(
		svg(
			200,
			300,
			`<rect width="200" height="180" fill="#fff"/><rect y="180" width="200" height="120" fill="#000"/>`,
		),
	)
		.png()
		.toBuffer();
	// The same image as a camera would store it: rotated, with an orientation tag to undo it
	const stored = await sharp(upright)
		.rotate(-90)
		.withMetadata({ orientation: 6 })
		.png()
		.toBuffer();

	expect((await sharp(stored).metadata()).orientation).toBe(6);
	expect(await generateLQIP(stored)).toBe(await generateLQIP(upright));
	expect(await generateLQIP(stored, { fast: false })).toBe(await generateLQIP(upright));

	const { cells } = decode(await generateLQIP(stored));

	expect(cells[1]).toBeGreaterThan(cells[4] as number);
});

test("fast mode gives the same result on simple images", async () => {
	const image = await sharp(
		svg(
			1200,
			800,
			`<rect width="1200" height="800" fill="#2a6fb0"/><rect y="500" width="1200" height="300" fill="#1c3d1c"/>`,
		),
	)
		.png()
		.toBuffer();

	expect(await generateLQIP(image, { fast: true })).toBe(
		await generateLQIP(image, { fast: false }),
	);
});

test("images smaller than the grid are supported", async () => {
	for (const fast of [true, false]) {
		const { base, cells } = decode(
			await generateLQIP(await solid(255, 255, 255, 2, 1), { fast }),
		);

		expect(base.l).toBeCloseTo(0.8, 10);
		expect(new Set(cells).size).toBe(1);
	}
});

test("greyscale images are supported", async () => {
	const grey = await sharp(await solid(128, 128, 128))
		.greyscale()
		.jpeg()
		.toBuffer();

	expect(await generateLQIP(grey)).toBe(await generateLQIP(await solid(128, 128, 128)));
});

test("an opaque alpha channel does not change the result", async () => {
	const rgb = await solid(200, 50, 40);
	const rgba = await sharp(rgb).ensureAlpha().png().toBuffer();

	expect(await generateLQIP(rgba)).toBe(await generateLQIP(rgb));
});

test("transparent images use the color of what is visible", async () => {
	const circle = await sharp(svg(300, 200, `<circle cx="150" cy="100" r="60" fill="#d22"/>`))
		.png()
		.toBuffer();

	for (const fast of [true, false]) {
		const { base, cells } = decode(await generateLQIP(circle, { fast }));

		// Red, rather than the black hiding behind the transparent pixels
		expect(base.a).toBeGreaterThan(0.1);
		expect(base.l).toBeGreaterThan(0.3);

		// The corners are mostly transparent, so they must not be rendered as dark
		for (const corner of [0, 2, 3, 5]) {
			expect(cells[corner]).toBeGreaterThanOrEqual(1);
		}
	}
});

test("fully transparent images are supported", async () => {
	const empty = await sharp({
		create: { width: 10, height: 10, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } },
	})
		.png()
		.toBuffer();
	const { cells } = decode(await generateLQIP(empty));

	expect(new Set(cells).size).toBe(1);
});
