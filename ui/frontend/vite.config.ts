import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  server: {
    host: "::",
    port: 5173,
    strictPort: true,
    proxy: {
      "/api": "http://127.0.0.1:7777",
      "/a2a": "http://127.0.0.1:7777",
      "/.well-known": "http://127.0.0.1:7777",
      "/agents": "http://127.0.0.1:7777",
      "/teams": "http://127.0.0.1:7777",
    },
  },
});
