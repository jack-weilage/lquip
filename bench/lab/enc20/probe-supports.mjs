// Which @supports queries detect @function support in the local Chromium?
import { chromium } from "./chrome.mjs";
const browser = await chromium.launch();
const page = await browser.newPage();
console.log(await browser.version());
const out = await page.evaluate(() => {
	const q = {
		"(background:--g(1))": CSS.supports("(background:--g(1))"),
		"(background:nope(1))": CSS.supports("(background:nope(1))"),
		"(color:--c())": CSS.supports("(color:--c())"),
		"at-rule(@function)": CSS.supports("at-rule(@function)"),
		"(x:attr(l type(*)))": CSS.supports("(x:attr(l type(*)))"),
		"(width:attr(l type(*)))": CSS.supports("(width:attr(l type(*)))"),
		"(width:attr(l px))": CSS.supports("(width:attr(l px))"),
		"(color:if(else:red))": CSS.supports("(color:if(else:red))"),
		"(background:image(red))": CSS.supports("(background:image(red))"),
	};
	return q;
});
console.log(out);
await browser.close();
