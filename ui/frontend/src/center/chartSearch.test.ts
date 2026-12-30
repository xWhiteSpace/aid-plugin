import { describe, expect, it } from "vitest";
import { firstCardMatch, matchCards } from "./chartSearch";

const cards = [
  { id: "role-adept", data: { label: "Adept", engineerId: "adept" } },
  { id: "dept-build", data: { label: "Build" } },
  { id: "role-heat", data: { name: "Heat Engineer", engineerId: "heat" } },
];

describe("chart search", () => {
  it("matches a card by name or id", () => {
    expect(matchCards(cards, "adept").map((card) => card.id)).toEqual(["role-adept"]);
    expect(firstCardMatch(cards, "heat")?.id).toBe("role-heat");
    expect(matchCards(cards, "BUILD")[0]?.id).toBe("dept-build");
  });

  it("returns nothing for an empty query", () => {
    expect(matchCards(cards, "  ")).toEqual([]);
  });
});
