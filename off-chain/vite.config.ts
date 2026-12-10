import { defineConfig } from "vite";
import { nodePolyfills } from "vite-plugin-node-polyfills";

export default defineConfig(({ mode }) => ({
  plugins: mode === "test" ? [] : [
    nodePolyfills({
      include: ["buffer", "crypto", "events", "process", "stream", "util"],
      protocolImports: true,
    }),
  ],
  build: { outDir: "web-dist" },
}));
