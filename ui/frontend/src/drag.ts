import type { DragEvent } from "react";
import type { Issue } from "./types";

const ISSUE_TYPE = "application/x-aid-issue";

export function setIssueDrag(event: DragEvent, issue: Pick<Issue, "number" | "title" | "kind">): void {
  const payload = JSON.stringify({
    number: issue.number,
    title: issue.title,
    kind: issue.kind,
  });
  event.dataTransfer.setData("text/plain", `#${issue.number} ${issue.title}`);
  event.dataTransfer.setData(ISSUE_TYPE, payload);
  event.dataTransfer.effectAllowed = "copy";
  if (event.currentTarget instanceof HTMLElement) {
    event.dataTransfer.setDragImage(event.currentTarget, 16, 16);
  }
}

export function getIssueDrag(event: DragEvent): Pick<Issue, "number" | "title" | "kind"> | null {
  const custom = event.dataTransfer.getData(ISSUE_TYPE);
  const plain = event.dataTransfer.getData("text/plain");
  const raw = custom || plain;
  if (!raw) return null;
  try {
    const data = JSON.parse(raw) as { number?: number; title?: string; kind?: Issue["kind"] };
    if (typeof data.number === "number") {
      return { number: data.number, title: data.title || "", kind: data.kind };
    }
  } catch {
    /* plain citation */
  }
  const cite = /^#(\d+)\s*(.*)$/.exec(plain);
  if (!cite) return null;
  return { number: Number(cite[1]), title: cite[2] || "", kind: undefined };
}
