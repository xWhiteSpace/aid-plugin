import type { DragEvent } from "react";
import type { Issue } from "./types";

const ISSUE_TYPE = "application/x-aid-issue";

export function setIssueDrag(event: DragEvent, issue: Pick<Issue, "number" | "title" | "kind">): void {
  const payload = JSON.stringify({
    number: issue.number,
    title: issue.title,
    kind: issue.kind,
  });
  event.dataTransfer.setData("text/plain", payload);
  event.dataTransfer.setData(ISSUE_TYPE, payload);
  event.dataTransfer.effectAllowed = "copy";
}

export function getIssueDrag(event: DragEvent): Pick<Issue, "number" | "title" | "kind"> | null {
  const raw = event.dataTransfer.getData(ISSUE_TYPE) || event.dataTransfer.getData("text/plain");
  if (!raw) return null;
  try {
    const data = JSON.parse(raw) as { number?: number; title?: string; kind?: Issue["kind"] };
    if (typeof data.number !== "number") return null;
    return { number: data.number, title: data.title || "", kind: data.kind };
  } catch {
    return null;
  }
}
