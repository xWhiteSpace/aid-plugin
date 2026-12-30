import { describe, expect, it } from "vitest";
import { cardSkills, formatStamp, portraitHue, portraitInitials } from "./agentCard";

describe("agent card", () => {
  it("builds readable initials and a stable portrait hue", () => {
    expect(portraitInitials("Req Guardian")).toBe("RG");
    expect(portraitInitials("Adept")).toBe("AD");
    expect(portraitHue("adept")).toBe(portraitHue("adept"));
  });

  it("formats stamps and falls back to the role description for skills", () => {
    expect(formatStamp("2026-12-22T16:38:00Z")).toBe("2026-12-22 16:38");
    expect(cardSkills({
      id: "adept",
      name: "Adept",
      description: "Writes code.",
      instructions: "",
      kinds: ["UNT"],
      source: "plugin",
    })).toEqual(["Writes code."]);
  });
});
