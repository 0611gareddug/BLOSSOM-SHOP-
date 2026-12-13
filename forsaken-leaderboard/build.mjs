// src/ (원본) → public/ (난독화 배포본)
import { readFile, writeFile, mkdir, rm } from "node:fs/promises";
import JavaScriptObfuscator from "javascript-obfuscator";
import { minify } from "html-minifier-terser";

const API_URL = process.env.API_URL || "https://forsaken-level-board.netlify.app/api/board";
await rm("public", { recursive: true, force: true });
await mkdir("public", { recursive: true });

const js = (await readFile("src/app.js", "utf8")).replace("__API_URL__", API_URL);
const ob = JavaScriptObfuscator.obfuscate(js, {
  compact: true, controlFlowFlattening: true, controlFlowFlatteningThreshold: 0.4,
  deadCodeInjection: false, stringArray: true, stringArrayEncoding: ["base64"], stringArrayThreshold: 0.75,
  identifierNamesGenerator: "hexadecimal", renameGlobals: false, selfDefending: true, disableConsoleOutput: true,
  unicodeEscapeSequence: false,
});
await writeFile("public/app.js", ob.getObfuscatedCode());

const css = await readFile("src/style.css", "utf8");
const html = (await readFile("src/index.html", "utf8"))
  .replace('<link rel="stylesheet" href="style.css">', "<style>" + css + "</style>");
await writeFile("public/index.html", await minify(html, { collapseWhitespace: true, removeComments: true, minifyCSS: true }));
console.log("built public/ →", API_URL);
