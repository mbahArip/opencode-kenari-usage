// ponytail: SVG documents as strings. The host draws declared icons in
// currentColor, so the quota threshold colors are baked into each chart icon.
import { quotaColor } from "../lib/view.js";

const KENARI_LOGO = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40">
<rect width="40" height="40" rx="9" fill="#FBF6EE"/>
<text x="9.5" y="30" font-family="Archivo, Helvetica, Arial, sans-serif" font-weight="800" font-size="27" letter-spacing="-1" fill="#241F1B">k</text>
<rect x="24.7" y="25.3" width="4.6" height="4.6" fill="#B5362A"/>
</svg>`;

const LOADER = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16" fill="none">
<circle cx="8" cy="8" r="6" stroke="currentColor" stroke-opacity="0.25" stroke-width="2"/>
<path d="M8 2A6 6 0 0 1 14 8" stroke="currentColor" stroke-width="2" stroke-linecap="round">
<animateTransform attributeName="transform" type="rotate" from="0 8 8" to="360 8 8" dur="1s" repeatCount="indefinite"/>
</path>
</svg>`;

function chartIcon(percent: number): string {
  const color = quotaColor(percent / 100) ?? "#f87171";
  const arc =
    percent > 0
      ? `<circle cx="8" cy="8" r="6.5" pathLength="100" stroke-dasharray="${percent} 100" stroke-linecap="round" stroke="${color}" stroke-width="2.5" transform="rotate(-90 8 8)"/>`
      : "";
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16" fill="none">
<circle cx="8" cy="8" r="6.5" stroke="currentColor" stroke-opacity="0.18" stroke-width="2.5"/>
${arc}
</svg>`;
}

/** Icon keys the plugin declares; the chart keys are a 1% bucket each. */
export type KenariIconName = "kenari" | "loader" | `chart${number}`;

export const kenariIcons: Record<KenariIconName, string> = {
  kenari: KENARI_LOGO,
  loader: LOADER,
  ...Object.fromEntries(
    Array.from({ length: 101 }, (_, index) => {
      const percent = index;
      return [`chart${percent}`, chartIcon(percent)];
    }),
  ),
};
