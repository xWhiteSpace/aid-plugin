import http from "node:http";
import net from "node:net";
import { createServer as createViteServer } from "vite";

const port = 5173;
const hosts = ["127.0.0.1", "::1"];

function listen(server, host) {
  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, host, () => resolve(server));
  });
}

function proxyUpgrade(req, socket, head) {
  const upstream = net.connect(port, "127.0.0.1", () => {
    const lines = [`${req.method} ${req.url} HTTP/1.1`];
    for (const [key, value] of Object.entries(req.headers)) {
      if (value === undefined) continue;
      lines.push(`${key}: ${Array.isArray(value) ? value.join(", ") : value}`);
    }
    upstream.write(`${lines.join("\r\n")}\r\n\r\n`);
    if (head?.length) upstream.write(head);
    socket.pipe(upstream);
    upstream.pipe(socket);
  });
  upstream.on("error", () => socket.destroy());
  socket.on("error", () => upstream.destroy());
}

const servers = hosts.map(() => http.createServer());

const vite = await createViteServer({
  configFile: new URL("./vite.config.ts", import.meta.url).pathname,
  server: {
    middlewareMode: true,
    // Keep the live-update socket on the same port as the page.
    hmr: { server: servers[0] },
  },
  appType: "spa",
});

for (const server of servers) {
  server.on("request", vite.middlewares);
}

// Vite attaches the live-update socket to the IPv4 server.
// localhost can resolve to IPv6, so that server forwards the socket.
servers[1].on("upgrade", proxyUpgrade);

for (const [index, host] of hosts.entries()) {
  await listen(servers[index], host);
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
