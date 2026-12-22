import { describe, expect, it } from "vitest";
import { edgeMoves, highlightItem, highlightLink, linkKey } from "./flow";
import type { ThreadLink, ThreadType } from "./types";

const types: ThreadType[] = [
  { id: "delivers", label: "delivers", reverse: "is delivered by", flow: "forward" },
  { id: "derives", label: "comes from", reverse: "leads to", flow: "reverse" },
  { id: "implements", label: "fulfils", reverse: "is fulfilled by", flow: "reverse" },
  { id: "refines", label: "details", reverse: "is detailed by", flow: "reverse" },
  { id: "coded_in", label: "is coded in", reverse: "contains the code of", flow: "forward" },
  { id: "verifies", label: "checks", reverse: "is checked by", flow: "reverse" },
  { id: "tested_in", label: "is written in", reverse: "contains the test", flow: "forward" },
  { id: "evidences", label: "proves", reverse: "is proven by", flow: "reverse" },
  { id: "closes", label: "closes", reverse: "is closed by", flow: "reverse" },
  { id: "changes", label: "changes", reverse: "is changed by", flow: "forward" },
  { id: "in_stage", label: "is in stage", reverse: "contains", flow: "none" },
  { id: "relates_to", label: "relates to", reverse: "relates to", flow: "none" },
  { id: "blocks", label: "blocks", reverse: "waits for", flow: "forward" },
];

function link(from_id: string, type: string, to_id: string, extra: Partial<ThreadLink> = {}): ThreadLink {
  const spec = types.find((row) => row.id === type);
  return {
    from_id,
    type,
    to_id,
    origin: "published",
    state: "live",
    label: spec?.label || type,
    reverse: spec?.reverse || type,
    flow: spec?.flow || "none",
    ...extra,
  };
}

const example: ThreadLink[] = [
  link("pr:57", "closes", "issue:42"),
  link("pr:57", "changes", "file:src/login.py"),
  link("issue:42", "delivers", "record:USR-ACME-007"),
  link("issue:42", "delivers", "record:REQ-ACME-012"),
  link("issue:42", "delivers", "record:FNC-ACME-020"),
  link("issue:42", "delivers", "record:UNT-ACME-031"),
  link("issue:42", "delivers", "record:TST-ACME-044"),
  link("record:REQ-ACME-012", "derives", "record:USR-ACME-007"),
  link("record:FNC-ACME-020", "implements", "record:REQ-ACME-012"),
  link("record:UNT-ACME-031", "refines", "record:FNC-ACME-020"),
  link("record:UNT-ACME-031", "coded_in", "file:src/login.py"),
  link("record:TST-ACME-044", "verifies", "record:REQ-ACME-012"),
  link("record:TST-ACME-044", "tested_in", "file:tests/test_login.py"),
  link("record:EVD-ACME-009", "evidences", "record:TST-ACME-044"),
  link("issue:42", "in_stage", "stage:SWE.3"),
  link("issue:42", "relates_to", "issue:43"),
  link("issue:42", "blocks", "issue:43", { waiting: true }),
];

describe("flow highlight", () => {
  it("follows a need to its evidence and back", () => {
    const lit = highlightItem("record:USR-ACME-007", example, types);
    for (const id of [
      "record:USR-ACME-007",
      "record:REQ-ACME-012",
      "record:FNC-ACME-020",
      "record:UNT-ACME-031",
      "file:src/login.py",
      "record:TST-ACME-044",
      "file:tests/test_login.py",
      "record:EVD-ACME-009",
    ]) {
      expect(lit.nodes.has(id)).toBe(true);
    }
    const back = highlightItem("record:EVD-ACME-009", example, types);
    expect(back.nodes.has("record:USR-ACME-007")).toBe(true);
  });

  it("does not follow relates to or in stage", () => {
    const lit = highlightItem("issue:42", example, types);
    expect(lit.nodes.has("stage:SWE.3")).toBe(false);
    expect(lit.nodes.has("issue:43")).toBe(true);
    const onlyRelated = highlightItem("issue:43", [
      link("issue:42", "relates_to", "issue:43"),
      link("issue:42", "in_stage", "stage:SWE.3"),
    ], types);
    expect(onlyRelated.nodes.has("issue:42")).toBe(false);
    expect(onlyRelated.nodes.has("stage:SWE.3")).toBe(false);
  });

  it("stops after six links each way", () => {
    const chain: ThreadLink[] = [];
    for (let i = 0; i < 8; i += 1) {
      chain.push(link(`n${i}`, "delivers", `n${i + 1}`));
    }
    const lit = highlightItem("n0", chain, types, 6);
    expect(lit.nodes.has("n6")).toBe(true);
    expect(lit.nodes.has("n7")).toBe(false);
  });

  it("lights both ends of a clicked link and the path around it", () => {
    const derives = example.find((row) => row.type === "derives")!;
    const lit = highlightLink(derives, example, types);
    expect(lit.nodes.has("record:USR-ACME-007")).toBe(true);
    expect(lit.nodes.has("record:REQ-ACME-012")).toBe(true);
    expect(lit.nodes.has("record:EVD-ACME-009")).toBe(true);
    expect(lit.edges.has(linkKey(derives))).toBe(true);
  });

  it("moves a waiting blocks link and leaves a cleared one still", () => {
    expect(edgeMoves(link("issue:42", "blocks", "issue:43", { waiting: true }), types)).toBe(true);
    expect(edgeMoves(link("issue:42", "blocks", "issue:43", { waiting: false }), types)).toBe(false);
    expect(edgeMoves(link("issue:42", "relates_to", "issue:43"), types)).toBe(false);
  });
});
