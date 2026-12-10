import { defineConfig } from "vite";
import { nodePolyfills } from "vite-plugin-node-polyfills";

export default defineConfig({
  plugins: [
    nodePolyfills({
      include: ["buffer", "crypto", "events", "process", "stream", "util"],
      protocolImports: true,
    }),
  ],
  build: { outDir: "web-dist" },
});
