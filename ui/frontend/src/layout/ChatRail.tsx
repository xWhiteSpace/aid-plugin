import { useEffect, useRef, useState, type DragEvent, type FormEvent, type KeyboardEvent } from "react";
import { api, issueRef } from "../api";
import { getFileDrag, getIssueDrag } from "../drag";
import { icons } from "../icons";
import type { ChatMessage, ChatMode, Engineer, Issue } from "../types";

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
  pendingRef?: Issue | null;
  pendingCite?: string | null;
  onPendingRefUsed?: () => void;
  onPendingCiteUsed?: () => void;
};

export function ChatRail({
  mode,
  onMode,
  engineers,
  issues,
  pendingRef,
  pendingCite,
  onPendingRefUsed,
  onPendingCiteUsed,
}: Props) {
  const [agentId, setAgentId] = useState(engineers[0]?.id || "req-guardian");
  const [model, setModel] = useState("default");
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
    if (engineers.length && !engineers.some((e) => e.id === agentId)) {
      setAgentId(engineers[0].id);
    }
  }, [engineers, agentId]);

  useEffect(() => {
    const thread = live.current;
    if (!thread) return;
    const last = thread.lastElementChild;
    if (last instanceof HTMLElement) last.scrollIntoView({ block: "start" });
    else thread.scrollTo({ top: thread.scrollHeight });
  }, [messages, sending]);

  useEffect(() => {
    if (!pendingRef) return;
    const token = issueRef(pendingRef);
    setDraft((cur) => (cur ? `${cur} ${token}` : token));
    box.current?.focus();
    onPendingRefUsed?.();
  }, [pendingRef, onPendingRefUsed]);

  useEffect(() => {
    if (!pendingCite) return;
    setDraft((cur) => (cur ? `${cur} ${pendingCite}` : pendingCite));
    box.current?.focus();
    onPendingCiteUsed?.();
  }, [pendingCite, onPendingCiteUsed]);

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
        model: model === "default" ? undefined : model,
        issueRefs: refs.map((i) => ({ number: i.number, title: i.title, kind: i.kind })),
      });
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

  return (
    <aside className="rail" aria-label="Cursor chat">
      <div className="thread" aria-live="polite" ref={live}>
        {messages.length === 0 ? (
          <p className="pane-empty">Ask a question. Drop an issue here to cite it.</p>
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
      <form
        className={`composer${drop ? " drop" : ""}`}
        onSubmit={onSubmit}
        onDragOver={(e) => {
          e.preventDefault();
          setDrop(true);
        }}
        onDragLeave={() => setDrop(false)}
        onDrop={(event: DragEvent) => {
          event.preventDefault();
          setDrop(false);
          const issue = getIssueDrag(event);
          if (issue) {
            const token = issueRef(issue);
            setDraft((cur) => (cur ? `${cur} ${token}` : token));
            box.current?.focus();
            return;
          }
          const path = getFileDrag(event);
          if (!path) return;
          const token = `@${path}`;
          setDraft((cur) => (cur ? `${cur} ${token}` : token));
          box.current?.focus();
        }}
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
          placeholder="Message. Shift+Enter for a new line."
        />
        <div className="composer-tools">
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
            <option value="default">Default</option>
            <option value="openai:gpt-4o-mini">openai:gpt-4o-mini</option>
            <option value="ollama:llama3">ollama:llama3</option>
          </select>
          <label className="sr-only" htmlFor="agent">
            Agent
          </label>
          <select id="agent" value={agentId} onChange={(e) => setAgentId(e.target.value)} aria-label="Agent">
            {engineers.map((eng) => (
              <option key={eng.id} value={eng.id}>
                {eng.name}
              </option>
            ))}
          </select>
        </div>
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
