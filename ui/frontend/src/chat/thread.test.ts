import { describe, expect, it } from "vitest";
import { conversationThread, pinClipToLatest } from "./thread";
import type { ChatMessage } from "../types";

const OPENING: ChatMessage = {
  id: "aid-open",
  role: "assistant",
  speaker: "A.I.D",
  content: "I am A.I.D.",
};

describe("conversationThread", () => {
  it("keeps every stored line when idle", () => {
    expect(conversationThread([OPENING], false, { speaker: "A.I.D", content: "live" })).toEqual([OPENING]);
  });

  it("appends the live reply while a run is streaming", () => {
    const user: ChatMessage = { id: "u-1", role: "user", speaker: "You", content: "what is A.I.D up to?" };
    expect(conversationThread([OPENING, user], true, { speaker: "A.I.D", content: "Reading the team file." })).toEqual([
      OPENING,
      user,
      { id: "live-reply", role: "assistant", speaker: "A.I.D", content: "Reading the team file." },
    ]);
  });
});

describe("pinClipToLatest", () => {
  it("pins a clipped reply to the latest text", () => {
    const el = { scrollHeight: 240, clientHeight: 88, scrollTop: 0 };
    pinClipToLatest(el);
    expect(el.scrollTop).toBe(152);
  });

  it("stays at the start when the reply fits", () => {
    const el = { scrollHeight: 44, clientHeight: 88, scrollTop: 12 };
    pinClipToLatest(el);
    expect(el.scrollTop).toBe(0);
  });
});
