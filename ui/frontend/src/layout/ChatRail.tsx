import { useCallback, useEffect, useRef, useState, type DragEvent, type FormEvent, type KeyboardEvent } from "react";
import { api } from "../api";
import { getFileDrag, getIssueDrag } from "../drag";
import { icons } from "../icons";
import type { ChatMessage, ChatMode, ChatTag, Engineer, Issue } from "../types";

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

function tagKey(tag: Pick<ChatTag, "kind" | "label">): string {
  return `${tag.kind}:${tag.label}`;
}

function tagText(tag: ChatTag): string {
  if (tag.kind === "issue") return `#${tag.issueNumber} ${tag.issueTitle || tag.label}`.trim();
  return `@${tag.label}`;
}

function TagChip({ tag, onRemove }: { tag: ChatTag; onRemove?: () => void }) {
  return (
    <span className={`composer-tag composer-tag-${tag.kind}`}>
      <span className="composer-tag-icon" aria-hidden="true">
        {tag.kind === "file" ? icons.file : tag.kind === "issue" ? icons.issues : icons.ai}
      </span>
      <span className="composer-tag-label">{tag.label}</span>
      {onRemove ? (
        <button type="button" className="composer-tag-remove" aria-label={`Remove ${tag.label}`} onClick={onRemove}>
          {icons.close}
        </button>
      ) : null}
    </span>
  );
}

type Props = {
  mode: ChatMode;
  onMode: (mode: ChatMode) => void;
  engineers: Engineer[];
  issues: Issue[];
  pendingRef?: Issue | null;
  pendingCite?: ChatTag | null;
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
  const [tags, setTags] = useState<ChatTag[]>([]);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [drop, setDrop] = useState(false);
  const [listening, setListening] = useState(false);
  const live = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLTextAreaElement>(null);
  const Recog = speechEngine();

  const addTag = useCallback((tag: ChatTag) => {
    setTags((current) => (current.some((item) => tagKey(item) === tagKey(tag)) ? current : [...current, tag]));
    box.current?.focus();
  }, []);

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
    addTag({
      id: `issue-${pendingRef.number}-${Date.now()}`,
      kind: "issue",
      label: `#${pendingRef.number} ${pendingRef.title}`.trim(),
      issueNumber: pendingRef.number,
      issueTitle: pendingRef.title,
      issueKind: pendingRef.kind,
    });
    onPendingRefUsed?.();
  }, [pendingRef, onPendingRefUsed, addTag]);

  useEffect(() => {
    if (!pendingCite) return;
    addTag(pendingCite);
    onPendingCiteUsed?.();
  }, [pendingCite, onPendingCiteUsed, addTag]);

  async function send() {
    const text = draft.trim();
    if ((!text && !tags.length) || sending) return;
    const cited = tags.map(tagText).join(" ");
    const message = [text, cited].filter(Boolean).join("\n");
    const refs = [
      ...tags
        .filter((tag) => tag.kind === "issue" && tag.issueNumber)
        .map((tag) => ({ number: tag.issueNumber as number, title: tag.issueTitle || tag.label, kind: tag.issueKind })),
      ...issues
        .filter((issue) => text.includes(`#${issue.number}`))
        .map((issue) => ({ number: issue.number, title: issue.title, kind: issue.kind })),
    ];
    const userMsg: ChatMessage = { id: `u-${Date.now()}`, role: "user", content: text, tags };
    setMessages((m) => [...m, userMsg]);
    setDraft("");
    setTags([]);
    setSending(true);
    setError(null);
    try {
      const res = await api.chat({
        message,
        mode,
        agentId,
        model: model === "default" ? undefined : model,
        issueRefs: refs,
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
    if (event.key === "Backspace" && !draft && tags.length) {
      event.preventDefault();
      setTags((current) => current.slice(0, -1));
      return;
    }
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
          <p className="pane-empty">Ask a question. Tag a node or drop a file here.</p>
        ) : (
          messages.map((msg) => (
            <div key={msg.id} className={`bubble ${msg.role}`}>
              {msg.tags?.length ? (
                <div className="composer-tags">
                  {msg.tags.map((tag) => (
                    <TagChip key={tag.id} tag={tag} />
                  ))}
                </div>
              ) : null}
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
            addTag({
              id: `issue-${issue.number}-${Date.now()}`,
              kind: "issue",
              label: `#${issue.number} ${issue.title}`.trim(),
              issueNumber: issue.number,
              issueTitle: issue.title,
              issueKind: issue.kind,
            });
            return;
          }
          const path = getFileDrag(event);
          if (!path) return;
          addTag({ id: `file-${path}-${Date.now()}`, kind: "file", label: path });
        }}
      >
        {tags.length ? (
          <div className="composer-tags" aria-label="Tagged items">
            {tags.map((tag) => (
              <TagChip key={tag.id} tag={tag} onRemove={() => setTags((current) => current.filter((item) => item.id !== tag.id))} />
            ))}
          </div>
        ) : null}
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
          <div className="seg seg-icons" role="group" aria-label="Mode">
            <button type="button" aria-pressed={mode === "chat"} aria-label="Chat" title="Chat" onClick={() => onMode("chat")}>
              {icons.chat}
            </button>
            <button type="button" aria-pressed={mode === "plan"} aria-label="Plan" title="Plan" onClick={() => onMode("plan")}>
              {icons.plan}
            </button>
          </div>
          <label className="composer-pick" title="Model">
            <span className="composer-pick-icon" aria-hidden="true">{icons.model}</span>
            <span className="sr-only">Model</span>
            <select id="model" value={model} onChange={(e) => setModel(e.target.value)} aria-label="Model">
              <option value="default">Default</option>
              <option value="openai:gpt-4o-mini">openai:gpt-4o-mini</option>
              <option value="ollama:llama3">ollama:llama3</option>
            </select>
          </label>
          <label className="composer-pick" title="Agent">
            <span className="composer-pick-icon" aria-hidden="true">{icons.team}</span>
            <span className="sr-only">Agent</span>
            <select id="agent" value={agentId} onChange={(e) => setAgentId(e.target.value)} aria-label="Agent">
              {engineers.map((eng) => (
                <option key={eng.id} value={eng.id}>
                  {eng.name}
                </option>
              ))}
            </select>
          </label>
          <button
            type="button"
            className="composer-icon"
            aria-label="Voice input"
            aria-pressed={listening}
            disabled={!Recog}
            title={Recog ? "Voice input" : "Speech Recognition is not available in this browser"}
            onClick={toggleMic}
          >
            {icons.mic}
          </button>
          <button
            type="button"
            className="composer-icon"
            aria-label="Speak"
            title="Speak"
            onClick={speakLast}
            disabled={!messages.length}
          >
            {icons.speak}
          </button>
          <button
            type="submit"
            className="composer-icon composer-send"
            aria-label="Send"
            title="Send"
            disabled={sending || (!draft.trim() && !tags.length)}
          >
            {icons.send}
          </button>
        </div>
      </form>
    </aside>
  );
}
