import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  // allowedHosts: lets you test inside real Teams through a dev tunnel / ngrok before deploying
  server: { port: 3000, strictPort: true, host: true, allowedHosts: [".devtunnels.ms", ".ngrok-free.app", ".ngrok.io"] },
  preview: { port: 3000 },
  build: {
    target: "es2020",
    chunkSizeWarningLimit: 1500,
    rollupOptions: {
      output: {
        // Split big vendor libraries into separately cached chunks.
        manualChunks(id) {
          if (!id.includes("node_modules")) return undefined;
          if (/[\\/]@microsoft[\\/]teams-js[\\/]/.test(id)) return "teams"; // loaded only inside Teams
          if (/[\\/](@fluidframework|fluid-framework|@microsoft[\\/]live-share)[\\/]/.test(id)) return "fluid";
          // React, Fluent UI and framer-motion stay together to avoid cross-chunk init-order cycles.
          return "vendor";
        },
      },
    },
  },
  test: { environment: "node", include: ["src/**/*.test.ts"] },
} as any);
