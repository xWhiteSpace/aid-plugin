import type { ChatMessage } from "../types";

export function conversationThread(
  messages: ChatMessage[],
  sending: boolean,
  live: { speaker: string; content: string },
): ChatMessage[] {
  if (!sending) return messages;
  return [
    ...messages,
    {
      id: "live-reply",
      role: "assistant",
      speaker: live.speaker,
      content: live.content || "Working",
    },
  ];
}

export function pinClipToLatest(el: { scrollHeight: number; clientHeight: number; scrollTop: number }): void {
  el.scrollTop = Math.max(0, el.scrollHeight - el.clientHeight);
}

export function drawerIsVisible(node: Element | null): boolean {
  if (!(node instanceof HTMLElement)) return false;
  if (node.closest("[hidden], [aria-hidden='true']")) return false;
  const style = window.getComputedStyle(node);
  if (style.display === "none" || style.visibility === "hidden") return false;
  const rect = node.getBoundingClientRect();
  return rect.width > 0 && rect.height > 0;
}

export function rightRailBusy(root: ParentNode = document): boolean {
  const nodes = root.querySelectorAll(".prop-drawer, .side-drawer");
  for (const node of nodes) {
    if (drawerIsVisible(node)) return true;
  }
  return false;
}
