// Fetches the Kenari favicon into the GUI plugin's icons folder.
// Run manually with `bun run icon:sync`; hooks/CI also run it on push and pull.
//
// The site favicon is pixel art made of 66 <rect> elements, but OpenCode's
// icon sanitizer caps icons at 64 shapes (`SvgLimits::MAX_SHAPES`), so the
// sync normalizes the rects into one <path> per colour (7 shapes).

import { mkdir } from "node:fs/promises";
import { dirname, relative, resolve } from "node:path";

const SOURCE = "https://kenari.id/favicon.svg";
const TARGET = resolve(import.meta.dir, "../gui/icons/kenari.svg");
const MAX_SHAPES = 64;
const MAX_PATH_BYTES = 16 * 1024;
const MAX_PATH_COMMANDS = 1024;

interface RectShape {
  readonly fill: string;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

function readAttr(attrs: string, name: string): string | undefined {
  return new RegExp(`\\b${name}="([^"]*)"`).exec(attrs)?.[1];
}

function numText(value: number): string {
  return Number.isInteger(value) ? String(value) : String(Number(value.toFixed(4)));
}

const response = await fetch(SOURCE);
if (!response.ok) {
  throw new Error(`Failed to fetch Kenari favicon: ${response.status} ${response.statusText}`);
}
const raw = (await response.text()).trim();
if (!raw.startsWith("<svg")) {
  throw new Error(`Kenari favicon response is not an SVG document: ${SOURCE}`);
}

const rootAttrs = /<svg\b([^>]*)>/.exec(raw)?.[1] ?? "";
const viewBox = readAttr(rootAttrs, "viewBox") ?? "0 0 16 16";
const width = readAttr(rootAttrs, "width") ?? "16";
const height = readAttr(rootAttrs, "height") ?? "16";

const rects = [...raw.matchAll(/<rect\b([^>]*)\/>/g)].map((match) => match[1] ?? "");
const shapes: RectShape[] = rects.map((attrs) => {
  const fill = readAttr(attrs, "fill");
  const x = Number(readAttr(attrs, "x") ?? "0");
  const y = Number(readAttr(attrs, "y") ?? "0");
  const w = Number(readAttr(attrs, "width") ?? "0");
  const h = Number(readAttr(attrs, "height") ?? "0");
  if (!fill || !/^#[0-9a-fA-F]{3,8}$/.test(fill)) {
    throw new Error(`Unexpected Kenari favicon rect fill: ${fill ?? "(missing)"}`);
  }
  if (![x, y, w, h].every(Number.isFinite) || w <= 0 || h <= 0) {
    throw new Error(`Unexpected Kenari favicon rect geometry in: <rect ${attrs}/>`);
  }
  return { fill, x, y, width: w, height: h };
});
if (shapes.length === 0) {
  throw new Error(`Kenari favicon has no <rect> shapes to normalize: ${SOURCE}`);
}

const byFill = new Map<string, RectShape[]>();
for (const shape of shapes) {
  const list = byFill.get(shape.fill);
  if (list) list.push(shape);
  else byFill.set(shape.fill, [shape]);
}

const paths = [...byFill].map(([fill, list]) => {
  const d = list
    .map(
      (rect) =>
        `M${numText(rect.x)} ${numText(rect.y)}h${numText(rect.width)}v${numText(rect.height)}h-${numText(rect.width)}z`,
    )
    .join("");
  if (d.length > MAX_PATH_BYTES) {
    throw new Error(`Normalized Kenari icon path exceeds ${MAX_PATH_BYTES} bytes`);
  }
  return `<path fill="${fill}" d="${d}"/>`;
});
if (paths.length > MAX_SHAPES) {
  throw new Error(`Normalized Kenari icon has ${paths.length} shapes, limit is ${MAX_SHAPES}`);
}
if (shapes.length * 5 > MAX_PATH_COMMANDS) {
  throw new Error(`Normalized Kenari icon exceeds ${MAX_PATH_COMMANDS} path commands`);
}

const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewBox}" width="${width}" height="${height}" shape-rendering="crispEdges">${paths.join("")}</svg>`;

const target = Bun.file(TARGET);
const current = (await target.exists()) ? (await target.text()).trim() : "";
if (current === svg) {
  console.log(`Kenari icon is up to date: ${relative(process.cwd(), TARGET)}`);
} else {
  await mkdir(dirname(TARGET), { recursive: true });
  await Bun.write(TARGET, `${svg}\n`);
  console.log(
    `Updated ${relative(process.cwd(), TARGET)} from ${SOURCE} (${shapes.length} rects -> ${paths.length} paths)`,
  );
}
