import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { defaultWorkspaceModel, tabsetIdForPane } from "../workspace/panes";
import {
  CURSOR_MISSING,
  INSTALL_COMMAND,
  OPENCODE_MISSING,
  terminalSocketUrl,
} from "./messages";

describe("terminal panel", () => {
  it("stays off the default layout", () => {
    const model = defaultWorkspaceModel(false);
    expect(tabsetIdForPane(model, "terminal")).toBeUndefined();
    expect(tabsetIdForPane(model, "projects")).toBe("tabset-center");
  });

  it("keeps the missing CLI messages and install command", () => {
    expect(CURSOR_MISSING).toBe("Cursor CLI is not installed. The Cursor app does not include it.");
    expect(OPENCODE_MISSING).toBe("OpenCode is not installed.");
    expect(INSTALL_COMMAND).toBe("curl -fsSL https://x.ai/cli/unified/install.sh | bash");
    const pane = readFileSync(new URL("./TerminalPane.tsx", import.meta.url), "utf8");
    expect(pane).toContain("Turn on for this session");
    expect(pane).toContain("CURSOR_MISSING");
    expect(pane).not.toContain("getIssueDrag");
    expect(pane).not.toContain("hideAttribution");
  });

  it("opens the socket on the page origin with no token in the URL", () => {
    expect(terminalSocketUrl({ protocol: "http:", host: "127.0.0.1:7777" })).toBe(
      "ws://127.0.0.1:7777/api/terminal/ws",
    );
    expect(terminalSocketUrl({ protocol: "http:", host: "127.0.0.1:7777" })).not.toContain("token=");
  });
});
