// Calibration oracles: not CSS. They show what an unquantised W×H colour grid, smoothly
// upscaled, would score, which is the ceiling for any grid-based CSS scheme of that resolution.
export function gridOracle(columns, rows) {
	return {
		id: `oracle-grid-${columns}x${rows}`,
		description: `calibration: unquantised ${columns}×${rows} RGB grid (sized for landscape; transposed for portrait), bicubic upscale`,
		async renderPixels(imagePath, width, height, { sharp }) {
			const [c, r] = width >= height ? [columns, rows] : [rows, columns];
			const small = await sharp(imagePath)
				.resize({ width: c, height: r, fit: "fill" })
				.png()
				.toBuffer();
			return sharp(small).resize({ width, height, fit: "fill", kernel: "cubic" });
		},
	};
}
export function blurOracle(sigmaPercent) {
	return {
		id: `oracle-blur-${sigmaPercent}`,
		description: `calibration: source blurred with a Gaussian of sigma ${sigmaPercent}% of the longest side`,
		async renderPixels(imagePath, width, height, { sharp }) {
			return sharp(imagePath)
				.resize({ width, height, fit: "fill" })
				.blur((Math.max(width, height) * sigmaPercent) / 100);
		},
	};
}
