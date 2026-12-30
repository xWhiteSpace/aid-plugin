import { useCallback, useEffect, useRef, useState, type DragEvent, type FormEvent, type KeyboardEvent } from "react";
import { api } from "../api";
import { getFileDrag, getIssueDrag } from "../drag";
import { icons } from "../icons";
import type { ChatMessage, ChatMode, ChatTag, CursorModel, Engineer, Issue, OrgEdge, OrgNode, WorkspaceGraph } from "../types";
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
  focusTick?: number;
  workspaceView?: WorkspaceViewId;
  onGraphs?: (graphs: Record<string, WorkspaceGraph>) => void;
  onOrg?: (org: { nodes: OrgNode[]; edges?: OrgEdge[]; source?: string }) => void;
};

const OPENING: ChatMessage = {
  id: "aid-open",
  role: "assistant",
  speaker: "A.I.D",
  content: "I am A.I.D. Tag a card or drop a file, then tell me what to do.",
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
  focusTick = 0,
  workspaceView,
  onGraphs,
  onOrg,
}: Props) {
  const [agentId, setAgentId] = useState("aid");
  const [model, setModel] = useState("default");
  const [draft, setDraft] = useState("");
  const [tags, setTags] = useState<ChatTag[]>([]);
  const [messages, setMessages] = useState<ChatMessage[]>([OPENING]);
  const [line, setLine] = useState(0);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [drop, setDrop] = useState(false);
  const [listening, setListening] = useState(false);
  const [models, setModels] = useState<CursorModel[]>([]);
  const [cursorSignedIn, setCursorSignedIn] = useState(true);
  const live = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLTextAreaElement>(null);
  const dock = useRef<HTMLDivElement>(null);
  const hideTimer = useRef(0);
  const [open, setOpen] = useState(false);
  const Recog = speechEngine();

  const reveal = useCallback(() => {
    window.clearTimeout(hideTimer.current);
    setOpen(true);
  }, []);

  const scheduleHide = useCallback(() => {
    window.clearTimeout(hideTimer.current);
    hideTimer.current = window.setTimeout(() => {
      const root = dock.current;
      if (!root) return;
      if (root.matches(":hover") || root.contains(document.activeElement)) return;
      if (draft.trim() || tags.length || sending || listening) return;
      setOpen(false);
    }, 160);
  }, [draft, tags.length, sending, listening]);

  const addTag = useCallback((tag: ChatTag) => {
    setTags((current) => (current.some((item) => tagKey(item) === tagKey(tag)) ? current : [...current, tag]));
    box.current?.focus();
  }, []);

  const speakers = [{ id: "aid", name: "A.I.D", model: "inherit-parent" }, ...engineers];

  useEffect(() => {
    if (agentId !== "aid" && engineers.length && !engineers.some((e) => e.id === agentId)) {
      setAgentId("aid");
    }
  }, [engineers, agentId]);

  useEffect(() => {
    if (agentId === "aid") {
      setModel("inherit-parent");
      return;
    }
    const chosen = engineers.find((item) => item.id === agentId);
    if (chosen?.model) setModel(chosen.model);
  }, [agentId, engineers]);

  useEffect(() => {
    let cancelled = false;
    void api.models().then((payload) => {
      if (cancelled) return;
      setCursorSignedIn(payload.signedIn);
      setModels(payload.models || []);
    }).catch(() => {
      if (cancelled) return;
      setCursorSignedIn(false);
      setModels([]);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!focusTick) return;
    reveal();
  }, [focusTick, reveal]);

  useEffect(() => {
    if (!open || !focusTick) return;
    box.current?.focus();
  }, [open, focusTick]);

  useEffect(() => () => window.clearTimeout(hideTimer.current), []);

  useEffect(() => {
    setLine(Math.max(0, messages.length - 1));
  }, [messages.length]);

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
    const userMsg: ChatMessage = { id: `u-${Date.now()}`, role: "user", speaker: "You", content: text, tags };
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
        model: model === "default" || model === "inherit-parent" ? undefined : model,
        issueRefs: refs,
        workspaceView,
      });
      if (res.workspace?.graphs) onGraphs?.(res.workspace.graphs);
      if (res.org?.nodes) onOrg?.(res.org);
      const speaker = speakers.find((item) => item.id === agentId)?.name || "A.I.D";
      setMessages((m) => [
        ...m,
        { id: `a-${Date.now()}`, role: "assistant", speaker, content: res.content, adapter: res.adapter },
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

  const current = messages[Math.min(line, messages.length - 1)] || OPENING;

  return (
    <div
      ref={dock}
      className={`rpg-dock${open ? " is-open" : ""}`}
      onPointerEnter={reveal}
      onPointerLeave={scheduleHide}
      onFocusCapture={reveal}
      onBlurCapture={scheduleHide}
    >
      <button
        type="button"
        className="rpg-hotzone"
        aria-expanded={open}
        aria-controls="rpg-dialogue"
        onClick={reveal}
        onDragEnter={reveal}
      >
        <span className="sr-only">Show A.I.D dialogue</span>
      </button>
    <aside
      id="rpg-dialogue"
      className={`rpg-dialogue${open ? "" : " is-hidden"}`}
      aria-label="A.I.D dialogue"
      aria-hidden={!open}
    >
      <div className="rpg-stage" aria-live="polite" ref={live}>
        <div className="rpg-portrait" aria-hidden="true">{(current.speaker || "A.I.D").slice(0, 2).toUpperCase()}</div>
        <div className="rpg-line">
          <div className="rpg-speaker">{current.speaker || (current.role === "user" ? "You" : "A.I.D")}</div>
          {current.tags?.length ? (
            <div className="composer-tags">
              {current.tags.map((tag) => (
                <TagChip key={tag.id} tag={tag} />
              ))}
            </div>
          ) : null}
          <p>{sending && line === messages.length - 1 ? "…" : current.content}</p>
        </div>
        <div className="rpg-steps">
          <button type="button" className="composer-icon" aria-label="Previous line" disabled={line <= 0} onClick={() => setLine((value) => Math.max(0, value - 1))}>
            ‹
          </button>
          <button type="button" className="composer-icon" aria-label="Next line" disabled={line >= messages.length - 1} onClick={() => setLine((value) => Math.min(messages.length - 1, value + 1))}>
            ›
          </button>
        </div>
      </div>
      {error ? (
        <div className="banner" role="alert">
          <span>{error}</span>
          <button type="button" className="secondary" onClick={() => void send()}>
            Retry
          </button>
        </div>
      ) : null}
      {!cursorSignedIn ? (
        <p className="chat-key-status" role="status">
          Chat needs a Cursor API key from the same account.
        </p>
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
              {model === "inherit-parent" ? <option value="inherit-parent">inherit-parent</option> : null}
              {model !== "default" && model !== "inherit-parent" && !models.some((item) => item.id === model) ? (
                <option value={model}>{model}</option>
              ) : null}
              {models.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </select>
          </label>
          <label className="composer-pick" title="Agent">
            <span className="composer-pick-icon" aria-hidden="true">{icons.team}</span>
            <span className="sr-only">Agent</span>
            <select id="agent" value={agentId} onChange={(e) => setAgentId(e.target.value)} aria-label="Agent">
              {speakers.map((eng) => (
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
            disabled={messages.length < 2}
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
    </div>
  );
}
