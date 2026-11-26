import { gui } from "@opencode/plugin/gui/vite";
import tailwindcss from "@tailwindcss/vite";
import { defineConfig } from "vite";

export default defineConfig(({ mode }) => ({
  plugins: [tailwindcss(), gui()],
  // dev only: skip JS/CSS minify + gzip-size report for fast rebuilds.
  // Output path is unchanged so the host loads it the same way.
  build:
    mode === "development" ? { minify: false, cssMinify: false, reportCompressedSize: false } : {},
}));
