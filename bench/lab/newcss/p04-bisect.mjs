// Probe 4: which golf steps break pixel identity with the shipped decoder?
import { compare } from "./ident.mjs";
import { shipped, fnPlain, fnSafe, fnGolf, fnAttr } from "./decoders.mjs";
const B = `@function --b(--d,--m:4){result:mod(round(down,(var(--lqip) + 524288)/var(--d)),var(--m))}`;
const SEL = `[style*="--lqip:"]`;
const stops = (c) => [[98, 10], [92, 20], [82, 30], [68, 40], [32, 60], [18, 70], [8, 80], [2, 90]].map(([a, p]) => `rgb(from ${c} r g b/${a}%) ${p}%`).join(",");
const G = (grey, stopList = stops("var(--c)"), last = "transparent") => `@function --g(--d,--p){--c:${grey};result:radial-gradient(50% 75% at var(--p),var(--c),${stopList},${last})}`;
const layers = `--g(262144,16.67% 25%),--g(65536,50% 25%),--g(16384,83.33% 25%),--g(4096,16.67% 75%),--g(1024,50% 75%),--g(256,83.33% 75%)`;
const greyOrig = `hsl(0 0% calc(--b(var(--d))/3*60% + 20%))`;
const baseOrig = `oklab(calc(--b(64)/3*.6 + .2) calc(--b(8,8)/8*.7 - .35) calc((--b(1,8) + 1)/8*.7 - .35))`;
const baseGolf = `oklab(calc(--b(64)*.2 + .2) calc(--b(8,8)*.0875 - .35) calc(--b(1,8)*.0875 - .2625))`;
const img7 = (base) => `${SEL}{background-blend-mode:hard-light,hard-light,hard-light,hard-light,hard-light,hard-light,normal;background-image:${layers},linear-gradient(0deg,${base} 0 0)}`;
const cands = {
	fnPlain,
	"grey *20%": B + G(`hsl(0 0% calc(--b(var(--d))*20% + 20%))`) + img7(baseOrig),
	"grey hsl(0 0 X) no %": B + G(`hsl(0 0 calc(--b(var(--d))*20% + 20%))`) + img7(baseOrig),
	"base *.0875": B + G(greyOrig) + img7(baseGolf),
	"last #0000": B + G(greyOrig, undefined, "#0000") + img7(baseOrig),
	"blend list single hard-light, img base": B + G(greyOrig) + `${SEL}{background-blend-mode:hard-light;background-image:${layers},linear-gradient(0deg,${baseOrig} 0 0)}`,
	"base as background-color": B + G(greyOrig) + `${SEL}{background-blend-mode:hard-light;background-image:${layers};background-color:${baseOrig}}`,
	"base as image(color)": B + G(greyOrig) + `${SEL}{background-blend-mode:hard-light;background-image:${layers},image(${baseOrig})}`,
	"base lin-grad(c,c)": B + G(greyOrig) + `${SEL}{background-blend-mode:hard-light;background-image:${layers},linear-gradient(${baseOrig},${baseOrig})}`,
	"base conic(c 0 0)": B + G(greyOrig) + `${SEL}{background-blend-mode:hard-light;background-image:${layers},conic-gradient(${baseOrig} 0 0)}`,
	"alpha decimals .98": B + G(greyOrig, [[.98, 10], [.92, 20], [.82, 30], [.68, 40], [.32, 60], [.18, 70], [.08, 80], [.02, 90]].map(([a, p]) => `rgb(from var(--c) r g b/${String(a).replace(/^0/, "")}) ${p}%`).join(",")) + img7(baseOrig),
	"implicit positions +50% stop": B + G(greyOrig, [98, 92, 82, 68, 50, 32, 18, 8, 2].map((a) => `rgb(from var(--c) r g b/${a}%)`).join(",")) + img7(baseOrig),
	"hsl(0 0 L/A) stops": B + `@function --g(--d,--p){--l:calc(--b(var(--d))/3*60% + 20%);result:radial-gradient(50% 75% at var(--p),hsl(0 0 var(--l)),${[[98, 10], [92, 20], [82, 30], [68, 40], [32, 60], [18, 70], [8, 80], [2, 90]].map(([a, p]) => `hsl(0 0 var(--l)/${a}%) ${p}%`).join(",")},transparent)}` + img7(baseOrig),
	fnSafe, fnGolf,
	fnAttr: { css: fnAttr, opts: { carrier: (v) => `q="${v}"` } },
	"fnAttr type(<number>)": { css: fnAttr.replace("attr(q number)", "attr(q type(<number>))"), opts: { carrier: (v) => `q="${v}"` } },
};
await compare(shipped, cands, { n: 512 });
