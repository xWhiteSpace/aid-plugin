export const CURSOR_MISSING = "Cursor CLI is not installed. The Cursor app does not include it.";
export const OPENCODE_MISSING = "OpenCode is not installed.";
export const INSTALL_COMMAND = "curl -fsSL https://x.ai/cli/unified/install.sh | bash";
export const SIGN_IN_NOTE = "Sign in once after installing.";
export const FREE_PLAN_NOTE = "The free plan has a usage limit.";
export const OPENCODE_PRIVACY =
  "Some OpenCode free models keep prompts and may use them to improve the model. Do not send confidential data.";

export type TerminalProgram = "shell" | "cursor" | "opencode";

export type TerminalCli = {
  found: boolean;
  path?: string | null;
  message?: string | null;
  install?: string;
};

export type TerminalStatus = {
  enabled: boolean;
  running: boolean;
  bindOk: boolean;
  shell: string;
  cursor: TerminalCli;
  opencode: TerminalCli;
};

export function terminalSocketUrl(loc: { protocol: string; host: string } = window.location): string {
  const proto = loc.protocol === "https:" ? "wss:" : "ws:";
  return `${proto}//${loc.host}/api/terminal/ws`;
}
