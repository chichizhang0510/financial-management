import path from "node:path";
import { configDefaults, defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",
    include: ["tests/**/*.test.ts"],
    // This repo sits on exFAT. macOS writes AppleDouble sidecars named `._*`
    // beside each file, and Vitest globs with dot:true, so `*.test.ts` also
    // matches those binary sidecars. esbuild then fails the whole run.
    exclude: [...configDefaults.exclude, "**/._*"],
  },
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "src"),
    },
  },
});
