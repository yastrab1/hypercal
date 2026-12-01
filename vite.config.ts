import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
export default defineConfig({
  // Relative asset URLs resolve against index.html's <base href>, which the
  // server sets from BASE_PATH at request time (see server/base-path.mjs).
  base: "./",
  plugins: [react()],
  server: {
    proxy: {
      "/api": "http://127.0.0.1:3001",
      "/download": "http://127.0.0.1:3001",
      "/auth": "http://127.0.0.1:3001",
    },
  },
});
