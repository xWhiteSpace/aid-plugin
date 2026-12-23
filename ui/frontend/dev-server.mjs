import http from "node:http";
import { createServer as createViteServer } from "vite";

const port = 5173;
const hosts = ["127.0.0.1", "::1"];

const vite = await createViteServer({
  configFile: new URL("./vite.config.ts", import.meta.url).pathname,
  server: {
    middlewareMode: true,
    hmr: { host: "127.0.0.1" },
  },
  appType: "spa",
});

function listen(host) {
  const server = http.createServer(vite.middlewares);
  server.on("upgrade", (req, socket, head) => {
    vite.ws.handleUpgrade(req, socket, head);
  });
  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, host, () => resolve(server));
  });
}

const servers = [];
for (const host of hosts) {
  servers.push(await listen(host));
}

console.log(`A.I.D UI dev server`);
console.log(`  http://127.0.0.1:${port}/`);
console.log(`  http://localhost:${port}/`);
console.log(`API stays on http://127.0.0.1:7777`);

async function shutdown() {
  await vite.close();
  for (const server of servers) {
    server.close();
  }
  process.exit(0);
}

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
