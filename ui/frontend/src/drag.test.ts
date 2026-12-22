import { describe, expect, it } from "vitest";
import { getFileDrag, getIssueDrag, setFileDrag, setIssueDrag } from "./drag";
import type { DragEvent } from "react";

class FakeTransfer {
  store = new Map<string, string>();
  effectAllowed = "";
  setData(type: string, value: string) {
    this.store.set(type, value);
  }
  getData(type: string) {
    return this.store.get(type) || "";
  }
}

function fakeEvent(transfer: FakeTransfer): DragEvent {
  return { dataTransfer: transfer } as unknown as DragEvent;
}

describe("issue drag", () => {
  it("writes text/plain so Safari can drop", () => {
    const transfer = new FakeTransfer();
    setIssueDrag(fakeEvent(transfer), { number: 7, title: "Ship", kind: "USR" });
    expect(transfer.getData("text/plain")).toContain('"number":7');
    expect(transfer.getData("application/x-aid-issue")).toContain("Ship");
    const issue = getIssueDrag(fakeEvent(transfer));
    expect(issue).toEqual({ number: 7, title: "Ship", kind: "USR" });
  });

  it("reads Safari text/plain when custom type is empty", () => {
    const transfer = new FakeTransfer();
    transfer.setData("text/plain", JSON.stringify({ number: 3, title: "Only plain" }));
    expect(getIssueDrag(fakeEvent(transfer))).toEqual({
      number: 3,
      title: "Only plain",
      kind: undefined,
    });
  });
});

describe("file drag", () => {
  it("writes the path for chat drops", () => {
    const transfer = new FakeTransfer();
    setFileDrag(fakeEvent(transfer), "README.md");
    expect(getFileDrag(fakeEvent(transfer))).toBe("README.md");
    expect(getIssueDrag(fakeEvent(transfer))).toBeNull();
  });
});
