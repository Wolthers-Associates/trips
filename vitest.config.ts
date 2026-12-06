import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import path from "path";

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "src"),
      // As Next resolves it in the app directory. The package's own entry is the pages router's, which swallows a
      // failed import; the app's throws it to the page's error boundary, and the tests must see that.
      "next/dynamic": "next/dist/shared/lib/app-dynamic",
    },
  },
  test: {
    environment: "jsdom",
    setupFiles: ["./vitest.setup.ts"],
    include: ["src/**/*.test.{ts,tsx}"],
  },
});
