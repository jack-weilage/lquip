// Could the same generator fill the 10-17 wire-byte gap? Model-side scores (no browser; the lab's eval.mjs) of
// two-number sorted configs with shorter numbers, plus their real wire cost (critic's page, marginal bytes).
// The harness score of s96-n8x6 (6.99) calibrates the model-side number. Nothing here is a harness result.
//   bun bench/lab/verify/tchigh-report/gap.mjs
import { marginal } from "../../critic/wire.mjs";
import { evaluate } from "../../tchigh/eval.mjs";
for (const [digits, nodes] of [[[14, 15], [8, 6]], [[12, 13], [8, 6]], [[11, 12], [8, 6]], [[10, 11], [8, 6]], [[9, 10], [8, 6]], [[9, 10], [6, 5]], [[8, 9], [6, 5]]]) {
	const r = await evaluate({ digits, nodes });
	const items = r.rows.map((row) => ({ name: row.name, attrs: `l="${r.codec.wrap(row.idx).attrs.l}"`, inner: "", wrapper: false }));
	const w = marginal(items, "img");
	console.log(`digits ${JSON.stringify(digits)} nodes ${nodes.join("x")}: ${r.codec.bits.toFixed(1)} bits, model-side corpus dE ${r.dE.toFixed(2)} ssim ${r.ssim.toFixed(3)} | raw ${w.raw.toFixed(1)} br11 ${w.br11.toFixed(1)} br5 ${w.br5.toFixed(1)} gz9 ${w.gz9.toFixed(1)} | css ${r.codec.css.length} B`);
}
