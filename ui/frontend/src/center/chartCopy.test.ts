import { describe, expect, it } from "vitest";
import { classifyCopy, duplicatePlan, pastePlan } from "./chartCopy";

describe("copy uniqueness", () => {
  it("separates unique people from layout cards", () => {
    const split = classifyCopy([
      { id: "dept-build", label: "Build" },
      { id: "role-adept", label: "Adept", engineerId: "adept", source: "plugin" },
    ]);
    expect(split.layout.map((card) => card.id)).toEqual(["dept-build"]);
    expect(split.unique.map((card) => card.id)).toEqual(["role-adept"]);
  });

  it("pastes layout cards with an offset and refuses plugin people", () => {
    const plan = pastePlan(
      [
        { id: "dept-build", label: "Build", x: 10, y: 20 },
        { id: "role-adept", label: "Adept", engineerId: "adept", source: "plugin", x: 40, y: 80 },
      ],
      ["dept-build", "role-adept"],
    );
    expect(plan.layoutCopies).toHaveLength(1);
    expect(plan.layoutCopies[0]?.id).toBe("dept-build-copy");
    expect(plan.layoutCopies[0]?.x).toBe(42);
    expect(plan.notices[0]).toMatch(/plugin person/);
    expect(plan.hireNeeded).toBe(false);
  });

  it("asks for hire instead of cloning a hired engineer", () => {
    const plan = duplicatePlan(
      [{ id: "role-heat", label: "Heat", engineerId: "heat", source: "hired" }],
      ["role-heat"],
    );
    expect(plan.layoutCopies).toEqual([]);
    expect(plan.hireNeeded).toBe(true);
    expect(plan.notices[0]).toMatch(/Hire/);
  });
});
