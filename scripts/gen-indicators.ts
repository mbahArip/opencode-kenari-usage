// Generates the step-quantized pill usage indicators under gui/icons/<indicator>/<step>.svg.
// Run with `bun run icon:generate`.
//
// OpenCode Desktop caps a plugin at 64 icons (and sanitizes each at <= 64 shapes).
// Three families x 21 steps (0..100 in 5% steps) + kenari.svg = 64 icons, exactly the cap.

import { mkdir, rm } from "node:fs/promises";
import { resolve } from "node:path";

const ICONS_DIR = resolve(import.meta.dir, "../gui/icons");
const STEPS = Array.from({ length: 21 }, (_, index) => index * 5);
const STROKE = 2.2;

function round(value: number): number {
  return Number(value.toFixed(2));
}

function arcPath(
  cx: number,
  cy: number,
  radius: number,
  startDeg: number,
  sweepDeg: number,
): string {
  const startRad = (startDeg * Math.PI) / 180;
  const endRad = ((startDeg + sweepDeg) * Math.PI) / 180;
  const x0 = round(cx + radius * Math.cos(startRad));
  const y0 = round(cy + radius * Math.sin(startRad));
  const x1 = round(cx + radius * Math.cos(endRad));
  const y1 = round(cy + radius * Math.sin(endRad));
  const large = sweepDeg > 180 ? 1 : 0;
  return `M${x0} ${y0}A${radius} ${radius} 0 ${large} 1 ${x1} ${y1}`;
}

function wrap(body: string): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16" width="16" height="16">${body}</svg>\n`;
}

function ringSvg(percent: number): string {
  const radius = 6.3;
  const track = `<circle cx="8" cy="8" r="${radius}" fill="none" stroke="currentColor" stroke-width="${STROKE}" opacity="0.25"/>`;
  if (percent <= 0) return wrap(track);
  const progress =
    percent >= 100
      ? `<circle cx="8" cy="8" r="${radius}" fill="none" stroke="currentColor" stroke-width="${STROKE}"/>`
      : `<path d="${arcPath(8, 8, radius, -90, 3.6 * percent)}" fill="none" stroke="currentColor" stroke-width="${STROKE}" stroke-linecap="round"/>`;
  return wrap(`${track}${progress}`);
}

function signalSvg(percent: number): string {
  const filledSections = Math.round(percent / 5);
  const parts: string[] = [];
  // 4 columns x 5 rows (4 wide, 5 tall), 20 sections of 5% each.
  // Square 14x14 content; fills sideways first — bottom row left to right, then up.
  for (let row = 0; row < 5; row += 1) {
    const y = 13 - row * 3;
    for (let bar = 0; bar < 4; bar += 1) {
      const index = row * 4 + bar;
      const x = 1 + bar * 4;
      const paint =
        index < filledSections ? `fill="currentColor"` : `fill="currentColor" opacity="0.25"`;
      parts.push(`<rect x="${x}" y="${y}" width="2" height="2" rx="0.5" ${paint}/>`);
    }
  }
  return wrap(parts.join(""));
}

function tankSvg(percent: number): string {
  const track = `<rect x="1" y="1" width="14" height="14" rx="4" fill="currentColor" opacity="0.25"/>`;
  if (percent <= 0) return wrap(track);
  const height = round((12 * percent) / 100);
  const y = round(14 - height);
  const rx = round(Math.min(3, height / 2));
  const fill = `<rect x="2" y="${y}" width="12" height="${height}" rx="${rx}" fill="currentColor"/>`;
  return wrap(`${track}${fill}`);
}

const FAMILIES: ReadonlyArray<{
  readonly name: string;
  readonly svg: (percent: number) => string;
}> = [
  { name: "ring", svg: ringSvg },
  { name: "bar", svg: signalSvg },
  { name: "tank", svg: tankSvg },
];

for (const family of FAMILIES) {
  const dir = resolve(ICONS_DIR, family.name);
  await rm(dir, { recursive: true, force: true });
  await mkdir(dir, { recursive: true });
  for (const step of STEPS) {
    await Bun.write(resolve(dir, `${step}.svg`), family.svg(step));
  }
  console.log(`Generated ${family.name}: ${STEPS.length} steps (${STEPS[0]}..${STEPS.at(-1)})`);
}
await rm(resolve(ICONS_DIR, "gauge"), { recursive: true, force: true });
