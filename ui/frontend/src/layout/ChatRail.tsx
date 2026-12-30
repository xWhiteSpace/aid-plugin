import { useEffect, useRef, useState, type DragEvent, type FormEvent, type KeyboardEvent } from "react";
import { api, issueRef } from "../api";
import { getIssueDrag } from "../drag";
import { icons } from "../icons";
import type { ChatMessage, ChatMode, Engineer, Issue, WorkspaceGraph } from "../types";
import type { WorkspaceViewId } from "../workspace/views";

type Recog = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  start: () => void;
  stop: () => void;
  onresult: ((ev: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onend: (() => void) | null;
  onerror: (() => void) | null;
};

function speechEngine(): (new () => Recog) | null {
  const w = window as Window & { SpeechRecognition?: new () => Recog; webkitSpeechRecognition?: new () => Recog };
  return w.SpeechRecognition || w.webkitSpeechRecognition || null;
}

type Props = {
  mode: ChatMode;
  onMode: (mode: ChatMode) => void;
  engineers: Engineer[];
  issues: Issue[];
  selectedIssue?: number | null;
  pendingRef?: Issue | null;
  onPendingRefUsed?: () => void;
  workspaceView: WorkspaceViewId;
  onGraphs?: (graphs: Record<string, WorkspaceGraph>) => void;
};

export function ChatRail({
  mode,
  onMode,
  engineers,
  issues,
  selectedIssue,
  pendingRef,
  onPendingRefUsed,
  workspaceView,
  onGraphs,
}: Props) {
  const [agentId, setAgentId] = useState("aid");
  const [model, setModel] = useState("stub");
  const [draft, setDraft] = useState("");
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [drop, setDrop] = useState(false);
  const [listening, setListening] = useState(false);
  const live = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLTextAreaElement>(null);
  const Recog = speechEngine();

  useEffect(() => {
    if (agentId === "aid") return;
    if (engineers.length && !engineers.some((e) => e.id === agentId)) {
      setAgentId("aid");
    }
  }, [engineers, agentId]);

  useEffect(() => {
    if (!pendingRef) return;
    const token = issueRef(pendingRef);
    setDraft((cur) => (cur ? `${cur} ${token}` : token));
    box.current?.focus();
    onPendingRefUsed?.();
  }, [pendingRef, onPendingRefUsed]);

  function insertIssue(issue: Pick<Issue, "number" | "title" | "kind">) {
    const token = issueRef(issue);
    setDraft((cur) => (cur ? `${cur} ${token}` : token));
    box.current?.focus();
  }

  function onDrop(event: DragEvent) {
    event.preventDefault();
    setDrop(false);
    const issue = getIssueDrag(event);
    if (!issue) return;
    insertIssue(issue);
  }

  async function send() {
    const text = draft.trim();
    if (!text || sending) return;
    const refs = issues.filter((issue) => text.includes(`#${issue.number}`));
    const userMsg: ChatMessage = { id: `u-${Date.now()}`, role: "user", content: text };
    setMessages((m) => [...m, userMsg]);
    setDraft("");
    setSending(true);
    setError(null);
    try {
      const res = await api.chat({
        message: text,
        mode,
        agentId,
        model: model === "stub" ? undefined : model,
        issueRefs: refs.map((i) => ({ number: i.number, title: i.title, kind: i.kind })),
        workspaceView,
      });
      if (res.workspace?.graphs) onGraphs?.(res.workspace.graphs);
      setMessages((m) => [
        ...m,
        { id: `a-${Date.now()}`, role: "assistant", content: res.content, adapter: res.adapter },
      ]);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Chat failed");
    } finally {
      setSending(false);
    }
  }

  function onComposerKey(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      void send();
    }
  }

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    void send();
  }

  function toggleMic() {
    if (!Recog) return;
    const rec = new Recog();
    rec.lang = "en-US";
    rec.continuous = false;
    rec.interimResults = false;
    rec.onresult = (ev) => {
      const said = ev.results[0]?.[0]?.transcript || "";
      setDraft((cur) => (cur ? `${cur} ${said}` : said));
    };
    rec.onend = () => setListening(false);
    rec.onerror = () => setListening(false);
    if (listening) {
      rec.stop();
      setListening(false);
      return;
    }
    setListening(true);
    rec.start();
  }

  function speakLast() {
    const last = [...messages].reverse().find((m) => m.role === "assistant");
    if (!last || !window.speechSynthesis) return;
    window.speechSynthesis.cancel();
    window.speechSynthesis.speak(new SpeechSynthesisUtterance(last.content));
  }

  const visible = issues.slice(0, 8);

  return (
    <aside className="rail" aria-label="Cursor chat">
      <div className="pane-head">
        <h2>Cursor</h2>
      </div>
      <div className="rail-toolbar">
        <div className="seg" role="group" aria-label="Mode">
          <button type="button" aria-pressed={mode === "chat"} onClick={() => onMode("chat")}>
            Chat
          </button>
          <button type="button" aria-pressed={mode === "plan"} onClick={() => onMode("plan")}>
            Plan
          </button>
        </div>
        <label className="sr-only" htmlFor="model">
          Model
        </label>
        <select id="model" value={model} onChange={(e) => setModel(e.target.value)} aria-label="Model">
          <option value="stub">stub</option>
          <option value="openai:gpt-4o-mini">openai:gpt-4o-mini</option>
          <option value="ollama:llama3">ollama:llama3</option>
        </select>
        <label className="sr-only" htmlFor="agent">
          Engineer
        </label>
        <select id="agent" value={agentId} onChange={(e) => setAgentId(e.target.value)} aria-label="Engineer">
          <option value="aid">A.I.D</option>
          {engineers.map((eng) => (
            <option key={eng.id} value={eng.id}>
              {eng.name}
            </option>
          ))}
        </select>
      </div>
      <div className="thread" aria-live="polite" ref={live}>
        {messages.length === 0 ? (
          <p className="pane-empty">Tell A.I.D the idea, the test, or the product. Drop an issue here.</p>
        ) : (
          messages.map((msg) => (
            <div key={msg.id} className={`bubble ${msg.role}`}>
              {msg.content}
            </div>
          ))
        )}
        {sending ? <p className="pane-loading">Sending</p> : null}
      </div>
      {error ? (
        <div className="banner" role="alert">
          <span>{error}</span>
          <button type="button" className="secondary" onClick={() => void send()}>
            Retry
          </button>
        </div>
      ) : null}
      <div className="chips" aria-label="Visible issues">
        {visible.map((issue) => (
          <button
            key={issue.number}
            type="button"
            aria-pressed={selectedIssue === issue.number}
            onClick={() => insertIssue(issue)}
          >
            #{issue.number} {issue.title}
          </button>
        ))}
      </div>
      <form
        className={`composer${drop ? " drop" : ""}`}
        onSubmit={onSubmit}
        onDragOver={(e) => {
          e.preventDefault();
          setDrop(true);
        }}
        onDragLeave={() => setDrop(false)}
        onDrop={onDrop}
      >
        <label className="sr-only" htmlFor="composer">
          Message
        </label>
        <textarea
          id="composer"
          ref={box}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={onComposerKey}
          placeholder="Message. Shift+Enter for a new line. Drop an issue to cite it."
        />
        <div className="composer-row">
          <button
            type="button"
            className="secondary"
            aria-label="Voice input"
            aria-pressed={listening}
            disabled={!Recog}
            title={Recog ? "Voice input" : "Speech Recognition is not available in this browser"}
            onClick={toggleMic}
          >
            {icons.mic}
          </button>
          <button type="button" className="secondary" onClick={speakLast} disabled={!messages.length}>
            Speak
          </button>
          <button type="submit" className="primary" disabled={sending || !draft.trim()}>
            Send
          </button>
        </div>
      </form>
    </aside>
  );
}
