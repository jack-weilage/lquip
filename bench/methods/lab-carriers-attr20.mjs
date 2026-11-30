// Carrier demo: EXACTLY the baseline's 20-bit payload and rendering, but carried in a raw-substituted
// attribute (`l="123456"`, read with attr(l type(*))) and decoded with @function instead of 5.5 KB of
// hand-unrolled custom properties. Shows the pure carrier/decoder saving at identical pixels.
import { generateLQIP } from "../../src/index.ts";

export const id = "lab-carriers-attr20";
export const description = "baseline pixels; payload in l=\"N\" via attr(l type(*)); @function decoder";
export const bits = 20;
export const css = `@function --b(--n,--d,--m){result:mod(round(down,var(--n)/var(--d)),var(--m))}
@function --r(--v,--p){--c:hsl(0 0% calc(var(--v)*20% + 20%));result:radial-gradient(50% 75% at var(--p),var(--c),rgb(from var(--c) r g b/98%) 10%,rgb(from var(--c) r g b/92%) 20%,rgb(from var(--c) r g b/82%) 30%,rgb(from var(--c) r g b/68%) 40%,rgb(from var(--c) r g b/32%) 60%,rgb(from var(--c) r g b/18%) 70%,rgb(from var(--c) r g b/8%) 80%,rgb(from var(--c) r g b/2%) 90%,#0000)}
[l]{--n:attr(l type(*));background:--r(--b(var(--n),262144,4),16.67% 25%),--r(--b(var(--n),65536,4),50% 25%),--r(--b(var(--n),16384,4),83.33% 25%),--r(--b(var(--n),4096,4),16.67% 75%),--r(--b(var(--n),1024,4),50% 75%),--r(--b(var(--n),256,4),83.33% 75%) oklab(calc(--b(var(--n),64,4)*.2 + .2) calc(--b(var(--n),8,8)*.0875 - .35) calc(--b(var(--n),1,8)*.0875 - .2625));background-blend-mode:hard-light}`;

export async function encode(imagePath) {
	return { attrs: { l: String((await generateLQIP(imagePath)) + 2 ** 19) } };
}
