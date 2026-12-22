import { spawn, spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { HTML_PREVIEW_SANDBOX } from "./previewSandbox";

function chromeBin(): string | null {
  for (const bin of ["google-chrome", "chromium", "chromium-browser"]) {
    const found = spawnSync("which", [bin], { encoding: "utf8" });
    if (found.status === 0 && found.stdout.trim()) return found.stdout.trim();
  }
  return null;
}

function dumpDom(chrome: string, page: string): Promise<string> {
  const profile = mkdtempSync(join(tmpdir(), "aid-chrome-"));
  return new Promise((resolve, reject) => {
    const child = spawn(
      chrome,
      [
        "--headless=new",
        "--disable-gpu",
        "--no-sandbox",
        "--disable-dev-shm-usage",
        "--remote-debugging-port=0",
        `--user-data-dir=${profile}`,
        "--virtual-time-budget=2000",
        "--dump-dom",
        "file://" + page,
      ],
      { stdio: ["ignore", "pipe", "pipe"] },
    );
    let stdout = "";
    const timer = setTimeout(() => {
      child.kill("SIGKILL");
    }, 8000);
    child.stdout.on("data", (chunk: Buffer) => {
      stdout += chunk.toString("utf8");
      if (stdout.includes("</html>")) child.kill("SIGKILL");
    });
    child.on("error", (err) => {
      clearTimeout(timer);
      reject(err);
    });
    child.on("close", () => {
      clearTimeout(timer);
      resolve(stdout);
    });
  });
}

describe("HTML preview sandbox", () => {
  it("keeps the iframe sandbox empty so scripts cannot run", () => {
    expect(HTML_PREVIEW_SANDBOX).toBe("");
    expect(HTML_PREVIEW_SANDBOX.includes("allow-scripts")).toBe(false);
    expect(HTML_PREVIEW_SANDBOX.includes("allow-same-origin")).toBe(false);
    const pane = readFileSync(new URL("./PreviewPane.tsx", import.meta.url), "utf8");
    expect(pane).toContain("sandbox={HTML_PREVIEW_SANDBOX}");
    expect(pane).not.toContain("allow-scripts");
  });

  it("does not run a script inside an issue preview", async () => {
    const chrome = chromeBin();
    expect(chrome).toBeTruthy();
    const dir = mkdtempSync(join(tmpdir(), "aid-preview-"));
    const sandboxed = join(dir, "sandboxed.html");
    const open = join(dir, "open.html");
    const srcdoc = "<p>Issue preview text</p><script>top.document.title='pwned'</script>";
    writeFileSync(
      sandboxed,
      `<!doctype html><title>safe</title><iframe title="HTML preview" sandbox="${HTML_PREVIEW_SANDBOX}" srcdoc="${srcdoc}"></iframe>`,
    );
    writeFileSync(
      open,
      `<!doctype html><title>safe</title><iframe title="HTML preview" srcdoc="${srcdoc}"></iframe>`,
    );
    const blocked = await dumpDom(chrome as string, sandboxed);
    const ran = await dumpDom(chrome as string, open);
    expect(blocked).toMatch(/<title>\s*safe\s*<\/title>/i);
    expect(blocked).not.toMatch(/<title>\s*pwned\s*<\/title>/i);
    expect(ran).toMatch(/<title>\s*pwned\s*<\/title>/i);
  }, 20000);
});
