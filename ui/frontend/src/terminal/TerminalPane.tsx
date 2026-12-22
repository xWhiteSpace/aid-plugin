import { FitAddon } from "@xterm/addon-fit";
import { Terminal } from "@xterm/xterm";
import { useCallback, useEffect, useRef, useState } from "react";
import { api, getSessionToken } from "../api";
import {
  CURSOR_MISSING,
  FREE_PLAN_NOTE,
  INSTALL_COMMAND,
  OPENCODE_MISSING,
  OPENCODE_PRIVACY,
  SIGN_IN_NOTE,
  terminalSocketUrl,
  type TerminalProgram,
  type TerminalStatus,
} from "./messages";
import "@xterm/xterm/css/xterm.css";

export function TerminalPane() {
  const [status, setStatus] = useState<TerminalStatus | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [program, setProgram] = useState<TerminalProgram | null>(null);
  const [allowGithubToken, setAllowGithubToken] = useState(false);
  const [opencodeAck, setOpencodeAck] = useState(false);
  const [pendingOpencode, setPendingOpencode] = useState(false);
  const host = useRef<HTMLDivElement>(null);
  const termRef = useRef<Terminal | null>(null);
  const fitRef = useRef<FitAddon | null>(null);
  const socketRef = useRef<WebSocket | null>(null);

  const refresh = useCallback(async () => {
    try {
      const next = await api.terminal();
      setStatus(next);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Terminal status failed");
    }
  }, []);

  const stopSocket = useCallback(() => {
    const socket = socketRef.current;
    socketRef.current = null;
    if (socket && socket.readyState === WebSocket.OPEN) socket.close();
    else if (socket) socket.close();
    termRef.current?.dispose();
    termRef.current = null;
    fitRef.current = null;
  }, []);

  useEffect(() => {
    void refresh();
    return () => {
      stopSocket();
      void api.terminalDisable().catch(() => undefined);
    };
  }, [refresh, stopSocket]);

  useEffect(() => {
    if (!program || !status?.enabled || !host.current) return;
    const term = new Terminal({
      convertEol: true,
      cursorBlink: true,
      fontFamily: "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace",
      fontSize: 13,
      theme: { background: "#141414", foreground: "#f0f0f0" },
    });
    const fit = new FitAddon();
    term.loadAddon(fit);
    term.open(host.current);
    fit.fit();
    termRef.current = term;
    fitRef.current = fit;

    let closed = false;
    void getSessionToken().then((token) => {
      if (closed) return;
      const socket = new WebSocket(terminalSocketUrl());
      socket.binaryType = "arraybuffer";
      socketRef.current = socket;
      socket.addEventListener("open", () => {
        socket.send(
          JSON.stringify({
            token,
            program,
            cols: term.cols,
            rows: term.rows,
            allowGithubToken,
          }),
        );
        term.focus();
      });
      socket.addEventListener("message", (event) => {
        if (typeof event.data === "string") {
          try {
            const payload = JSON.parse(event.data) as { type?: string; message?: string };
            if (payload.type === "missing" && payload.message) {
              setError(payload.message);
              return;
            }
          } catch {
            term.write(event.data);
            return;
          }
          term.write(event.data);
          return;
        }
        term.write(new Uint8Array(event.data as ArrayBuffer));
      });
      socket.addEventListener("close", () => {
        if (!closed) setProgram(null);
      });
      term.onData((data) => {
        if (socket.readyState === WebSocket.OPEN) socket.send(data);
      });
      term.onResize(({ cols, rows }) => {
        if (socket.readyState === WebSocket.OPEN) {
          socket.send(JSON.stringify({ type: "resize", cols, rows }));
        }
      });
    });

    const onResize = () => fit.fit();
    window.addEventListener("resize", onResize);
    return () => {
      closed = true;
      window.removeEventListener("resize", onResize);
      stopSocket();
    };
  }, [program, status?.enabled, allowGithubToken, stopSocket]);

  async function enable() {
    try {
      const next = await api.terminalEnable();
      setStatus(next);
      setError(null);
      setProgram("shell");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not turn on the terminal");
    }
  }

  async function disable() {
    stopSocket();
    setProgram(null);
    try {
      const next = await api.terminalDisable();
      setStatus(next);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not turn off the terminal");
    }
  }

  function openProgram(next: TerminalProgram) {
    setError(null);
    if (next === "cursor" && status && !status.cursor.found) {
      return;
    }
    if (next === "opencode" && status && !status.opencode.found) {
      return;
    }
    if (next === "opencode" && !opencodeAck) {
      setPendingOpencode(true);
      return;
    }
    setPendingOpencode(false);
    setProgram(next);
  }

  async function copyInstall() {
    try {
      await navigator.clipboard.writeText(INSTALL_COMMAND);
    } catch {
      setError("Copy the install command from the field.");
    }
  }

  const enabled = !!status?.enabled;
  const cursorMissing = !!status && !status.cursor.found;
  const opencodeMissing = !!status && !status.opencode.found;

  return (
    <div className="pane-body terminal-pane">
      {!enabled ? (
        <div className="terminal-off">
          <p>The terminal is off.</p>
          <button type="button" className="primary" onClick={() => void enable()}>
            Turn on for this session
          </button>
        </div>
      ) : (
        <>
          <div className="terminal-toolbar">
            <button type="button" className="secondary" aria-pressed={program === "shell"} onClick={() => openProgram("shell")}>
              Shell
            </button>
            <button
              type="button"
              className="secondary"
              aria-pressed={program === "cursor"}
              onClick={() => openProgram("cursor")}
            >
              Cursor CLI
            </button>
            <button
              type="button"
              className="secondary"
              aria-pressed={program === "opencode"}
              onClick={() => openProgram("opencode")}
            >
              OpenCode
            </button>
            <label className="terminal-token">
              <input
                type="checkbox"
                checked={allowGithubToken}
                onChange={(event) => setAllowGithubToken(event.target.checked)}
              />
              Allow GitHub token
            </label>
            <button type="button" className="secondary" onClick={() => void refresh()}>
              Check again
            </button>
            <button type="button" className="secondary" onClick={() => void disable()}>
              Turn off
            </button>
          </div>
          {status && !status.bindOk ? <p className="pane-error">The terminal stays on this computer only.</p> : null}
          {cursorMissing ? (
            <div className="terminal-missing" role="status">
              <p>{status?.cursor.message || CURSOR_MISSING}</p>
              <label>
                Install command
                <input aria-label="Cursor CLI install command" readOnly value={INSTALL_COMMAND} />
              </label>
              <button type="button" className="secondary" onClick={() => void copyInstall()}>
                Copy
              </button>
              <p>{SIGN_IN_NOTE}</p>
              <p>{FREE_PLAN_NOTE}</p>
            </div>
          ) : null}
          {opencodeMissing ? (
            <p className="terminal-missing" role="status">
              {status?.opencode.message || OPENCODE_MISSING}
            </p>
          ) : null}
          {pendingOpencode ? (
            <div className="terminal-missing" role="dialog" aria-label="OpenCode privacy">
              <p>{OPENCODE_PRIVACY}</p>
              <button
                type="button"
                className="primary"
                onClick={() => {
                  setOpencodeAck(true);
                  setPendingOpencode(false);
                  setProgram("opencode");
                }}
              >
                Continue
              </button>
            </div>
          ) : null}
          {error ? <p className="pane-error">{error}</p> : null}
          <div className="terminal-host" ref={host} hidden={!program} />
        </>
      )}
    </div>
  );
}
