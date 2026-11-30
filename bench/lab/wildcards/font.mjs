// Minimal TrueType + COLRv0/CPAL writer (no dependencies), for the "font as decoder" experiments.
//
// buildFont({ glyphs, palette, unitsPerEm, ascent, descent })
//   glyphs: [{ char?: "A", advance: 1000, rects?: [[x0,y0,x1,y1],...], layers?: [{ glyph: index, colour: paletteIndex }] }]
//     glyph 0 must be .notdef. `rects` are filled axis-aligned rectangles (font units, y up).
//     `layers` makes the glyph a COLR base glyph whose layers reference other glyph indices.
//   palette: [[r,g,b,a], ...]  (0..255)
// Returns a Buffer holding a .ttf.

const u16 = (v) => { const b = Buffer.alloc(2); b.writeUInt16BE(v & 0xffff); return b; };
const i16 = (v) => { const b = Buffer.alloc(2); b.writeInt16BE(v); return b; };
const u32 = (v) => { const b = Buffer.alloc(4); b.writeUInt32BE(v >>> 0); return b; };
const cat = (...parts) => Buffer.concat(parts.flat(Infinity));
const pad4 = (b) => (b.length % 4 ? Buffer.concat([b, Buffer.alloc(4 - (b.length % 4))]) : b);
function checksum(buf) {
	const b = pad4(buf);
	let sum = 0;
	for (let i = 0; i < b.length; i += 4) sum = (sum + b.readUInt32BE(i)) >>> 0;
	return sum;
}

function glyfFor(rects) {
	if (!rects || !rects.length) return { data: Buffer.alloc(0), bbox: null, points: 0, contours: 0 };
	let xMin = Infinity, yMin = Infinity, xMax = -Infinity, yMax = -Infinity;
	const pts = [];
	const ends = [];
	for (const [x0, y0, x1, y1] of rects) {
		// clockwise in y-up space (TrueType fill convention for outer contours)
		pts.push([x0, y0], [x0, y1], [x1, y1], [x1, y0]);
		ends.push(pts.length - 1);
		xMin = Math.min(xMin, x0); xMax = Math.max(xMax, x1); yMin = Math.min(yMin, y0); yMax = Math.max(yMax, y1);
	}
	const parts = [i16(ends.length), i16(xMin), i16(yMin), i16(xMax), i16(yMax)];
	for (const e of ends) parts.push(u16(e));
	parts.push(u16(0)); // no instructions
	parts.push(Buffer.alloc(pts.length, 0x01)); // on-curve, 16-bit deltas
	let px = 0, py = 0;
	for (const [x] of pts) { parts.push(i16(x - px)); px = x; }
	for (const [, y] of pts) { parts.push(i16(y - py)); py = y; }
	return { data: pad4(cat(parts)), bbox: [xMin, yMin, xMax, yMax], points: pts.length, contours: ends.length };
}

function cmapTable(glyphs) {
	const map = [];
	glyphs.forEach((g, gid) => { if (g.char != null) map.push([g.char.codePointAt(0), gid]); });
	map.sort((a, b) => a[0] - b[0]);
	const segs = [];
	for (const [code, gid] of map) {
		const last = segs[segs.length - 1];
		if (last && last.end + 1 === code && last.delta === gid - code) last.end = code;
		else segs.push({ start: code, end: code, delta: gid - code });
	}
	segs.push({ start: 0xffff, end: 0xffff, delta: 1 });
	const n = segs.length;
	const entrySelector = Math.floor(Math.log2(n));
	const searchRange = 2 * 2 ** entrySelector;
	const sub = cat(
		u16(4), u16(16 + n * 8), u16(0), u16(n * 2), u16(searchRange), u16(entrySelector), u16(n * 2 - searchRange),
		segs.map((s) => u16(s.end)), u16(0), segs.map((s) => u16(s.start)), segs.map((s) => u16(s.delta & 0xffff)), segs.map(() => u16(0)),
	);
	return cat(u16(0), u16(1), u16(3), u16(1), u32(12), sub);
}

function nameTable(family) {
	const strings = [[1, family], [2, "Regular"], [3, `${family}-1`], [4, family], [5, "Version 1.0"], [6, family]];
	const enc = strings.map(([, s]) => { const b = Buffer.alloc(s.length * 2); for (let i = 0; i < s.length; i++) b.writeUInt16BE(s.charCodeAt(i), i * 2); return b; });
	let off = 0;
	const recs = strings.map(([id], i) => { const r = cat(u16(3), u16(1), u16(0x409), u16(id), u16(enc[i].length), u16(off)); off += enc[i].length; return r; });
	return cat(u16(0), u16(strings.length), u16(6 + strings.length * 12), recs, enc);
}

export function buildFont({ glyphs, palette = [], unitsPerEm = 1000, ascent = 1000, descent = 0, family = "lq" }) {
	const outlines = glyphs.map((g) => glyfFor(g.rects));
	const loca = [];
	let off = 0;
	for (const o of outlines) { loca.push(off); off += o.data.length; }
	loca.push(off);
	const glyf = off ? Buffer.concat(outlines.map((o) => o.data)) : Buffer.alloc(4);
	let xMin = 0, yMin = 0, xMax = 0, yMax = 0, maxPoints = 0, maxContours = 0;
	for (const o of outlines) if (o.bbox) {
		xMin = Math.min(xMin, o.bbox[0]); yMin = Math.min(yMin, o.bbox[1]); xMax = Math.max(xMax, o.bbox[2]); yMax = Math.max(yMax, o.bbox[3]);
		maxPoints = Math.max(maxPoints, o.points); maxContours = Math.max(maxContours, o.contours);
	}
	const advMax = Math.max(...glyphs.map((g) => g.advance));
	const tables = {};
	tables.head = cat(u32(0x00010000), u32(0x00010000), u32(0), u32(0x5f0f3cf5), u16(0x000b), u16(unitsPerEm), u32(0), u32(0xd0000000), u32(0), u32(0xd0000000),
		i16(xMin), i16(yMin), i16(xMax), i16(yMax), u16(0), u16(8), i16(2), i16(1), i16(0));
	tables.hhea = cat(u32(0x00010000), i16(ascent), i16(-descent), i16(0), u16(advMax), i16(xMin), i16(0), i16(xMax), i16(1), i16(0), i16(0), i16(0), i16(0), i16(0), i16(0), i16(0), u16(glyphs.length));
	tables.maxp = cat(u32(0x00010000), u16(glyphs.length), u16(maxPoints), u16(maxContours), u16(0), u16(0), u16(2), u16(0), u16(0), u16(0), u16(0), u16(0), u16(0), u16(0), u16(0));
	const codes = glyphs.filter((g) => g.char != null).map((g) => g.char.codePointAt(0));
	tables["OS/2"] = cat(u16(3), i16(advMax), u16(400), u16(5), u16(0),
		i16(650), i16(600), i16(0), i16(75), i16(650), i16(600), i16(0), i16(350), i16(50), i16(300), i16(0), Buffer.alloc(10),
		u32(1), u32(0), u32(0), u32(0), Buffer.from("lqip"), u16(0x40), u16(Math.min(...codes)), u16(Math.max(...codes)),
		i16(ascent), i16(-descent), i16(0), u16(ascent), u16(descent), u32(1), u32(0), i16(500), i16(700), u16(0), u16(32), u16(0));
	tables.hmtx = cat(glyphs.map((g, i) => [u16(g.advance), i16(outlines[i].bbox ? outlines[i].bbox[0] : 0)]));
	tables.cmap = cmapTable(glyphs);
	tables.loca = cat(loca.map((o) => u32(o)));
	tables.glyf = glyf;
	tables.name = nameTable(family);
	tables.post = cat(u32(0x00030000), u32(0), i16(-100), i16(50), u32(1), u32(0), u32(0), u32(0), u32(0));
	const bases = glyphs.map((g, gid) => ({ g, gid })).filter(({ g }) => g.layers?.length);
	if (bases.length) {
		const layerRecs = [];
		const baseRecs = [];
		for (const { g, gid } of bases) {
			baseRecs.push(cat(u16(gid), u16(layerRecs.length), u16(g.layers.length)));
			for (const l of g.layers) layerRecs.push(cat(u16(l.glyph), u16(l.colour)));
		}
		tables.COLR = cat(u16(0), u16(baseRecs.length), u32(14), u32(14 + baseRecs.length * 6), u16(layerRecs.length), baseRecs, layerRecs);
		tables.CPAL = cat(u16(0), u16(palette.length), u16(1), u16(palette.length), u32(14), u16(0), palette.map(([r, g, b, a = 255]) => Buffer.from([b, g, r, a])));
	}
	const tags = Object.keys(tables).sort();
	const n = tags.length;
	const es = Math.floor(Math.log2(n));
	const header = cat(u32(0x00010000), u16(n), u16(16 * 2 ** es), u16(es), u16(n * 16 - 16 * 2 ** es));
	let offset = 12 + n * 16;
	const records = [];
	const bodies = [];
	let headOffset = 0;
	for (const tag of tags) {
		const data = tables[tag];
		if (tag === "head") headOffset = offset;
		records.push(cat(Buffer.from(tag.padEnd(4)), u32(checksum(data)), u32(offset), u32(data.length)));
		const padded = pad4(data);
		bodies.push(padded);
		offset += padded.length;
	}
	const font = cat(header, records, bodies);
	font.writeUInt32BE((0xb1b0afba - checksum(font)) >>> 0, headOffset + 8);
	return font;
}

/** The 90 attribute-safe printable ASCII characters (no space, ", &, <, >). */
export const ALPHABET = Array.from({ length: 94 }, (_, i) => String.fromCharCode(0x21 + i)).filter((c) => !'"&<>'.includes(c));
