import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  server: {
    host: "localhost",
    port: 5173,
    proxy: {
      "/api": { target: "http://127.0.0.1:7777", ws: true },
      "/a2a": "http://127.0.0.1:7777",
      "/.well-known": "http://127.0.0.1:7777",
      "/agents": "http://127.0.0.1:7777",
      "/teams": "http://127.0.0.1:7777",
    },
  },
});
