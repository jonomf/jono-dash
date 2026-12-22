// Renders the PNG icons from public/icons/icon.svg with headless Chrome. Run: node scripts/icons.ts
import { readFileSync } from "node:fs";
import { chromium } from "playwright-core";

const svg = readFileSync("public/icons/icon.svg", "utf8");
const browser = await chromium.launch({ executablePath: process.env.CHROME ?? "/usr/bin/google-chrome" });
const page = await browser.newPage();
async function shot(size: number, file: string, maskable = false) {
  await page.setViewportSize({ width: size, height: size });
  // maskable: full-bleed background, the mark inside the 80% safe zone
  const inner = maskable
    ? `<div style="width:${size}px;height:${size}px;background:#2f5d7c;display:grid;place-items:center"><div style="width:${size * 0.8}px;height:${size * 0.8}px">${svg.replace('rx="112"', 'rx="0"')}</div></div>`
    : `<div style="width:${size}px;height:${size}px">${svg}</div>`;
  await page.setContent(`<html><body style="margin:0;background:transparent">${inner}<style>svg{width:100%;height:100%;display:block}</style></body></html>`);
  await page.screenshot({ path: file, omitBackground: true });
}
await shot(192, "public/icons/icon-192.png");
await shot(512, "public/icons/icon-512.png");
await shot(512, "public/icons/maskable-512.png", true);
await browser.close();
