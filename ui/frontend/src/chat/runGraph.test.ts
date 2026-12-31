import { describe, expect, it } from "vitest";
import {
  applyToolEvent,
  decorateRunEdges,
  emptyRunGraph,
  filePathForTool,
  finishRunGraph,
  isReadTool,
  isWriteTool,
  memberNodeId,
  placeRunNodes,
  runFlowEdges,
} from "./runGraph";

describe("run graph mapping", () => {
  it("turns a read event into a tool node, a file node, a spawn edge, and a read edge", () => {
    const graph = applyToolEvent(emptyRunGraph(), { name: "read", path: ".aid/ai-team.json", status: "running" }, "adept");
    expect(graph.nodes.map((node) => node.kind)).toEqual(["tool", "file"]);
    expect(graph.nodes[0]).toMatchObject({ id: "run-tool-c1", tool: "read", status: "running" });
    expect(graph.nodes[1]).toMatchObject({ kind: "file", path: ".aid/ai-team.json", status: "running" });
    expect(graph.edges).toEqual([
      { id: "run-spawn-c1", source: "adept", target: "run-tool-c1", kind: "spawn", status: "running", callId: "c1" },
      { id: "run-read-c1", source: "run-file-c1", target: "run-tool-c1", kind: "read", status: "running", callId: "c1" },
    ]);
  });

  it("points write edges from the tool to the file", () => {
    const graph = applyToolEvent(emptyRunGraph(), { name: "edit", path: ".aid/workspace/prototype.json", status: "running" }, "aid");
    expect(isWriteTool("edit")).toBe(true);
    expect(graph.edges.find((edge) => edge.kind === "write")).toEqual({
      id: "run-write-c1",
      source: "run-tool-c1",
      target: "run-file-c1",
      kind: "write",
      status: "running",
      callId: "c1",
    });
  });

  it("treats grep, glob, and ls as reads", () => {
    for (const name of ["grep", "glob", "ls"]) {
      expect(isReadTool(name)).toBe(true);
      const graph = applyToolEvent(emptyRunGraph(), { name, path: "ui/frontend/src", status: "running" }, "aid");
      expect(graph.edges.some((edge) => edge.kind === "read" && edge.source.startsWith("run-file-") && edge.target === "run-tool-c1")).toBe(true);
    }
  });

  it("spawns a shell tool node and adds a file node only when a path is present", () => {
    const command = applyToolEvent(emptyRunGraph(), { name: "shell", path: "npm test --watch", status: "running" }, "aid");
    expect(command.nodes.map((node) => node.kind)).toEqual(["tool"]);
    expect(filePathForTool("shell", "npm test --watch")).toBe("");
    const withFile = applyToolEvent(emptyRunGraph(), { name: "shell", path: "ui/frontend/src/App.tsx", status: "running" }, "aid");
    expect(withFile.nodes.map((node) => node.kind)).toEqual(["tool", "file"]);
  });

  it("updates the same tool and file nodes when the next tool starts", () => {
    const first = applyToolEvent(emptyRunGraph(), { name: "read", path: "a.json", status: "running" }, "aid");
    const next = applyToolEvent(first, { name: "edit", path: "b.json", status: "running" }, "aid");
    expect(next.nodes.filter((node) => node.kind === "tool")).toHaveLength(1);
    expect(next.nodes.filter((node) => node.kind === "file")).toHaveLength(1);
    expect(next.nodes.find((node) => node.kind === "tool")).toMatchObject({ id: "run-tool-c1", tool: "edit", path: "b.json", status: "running" });
    expect(next.nodes.find((node) => node.kind === "file")).toMatchObject({ id: "run-file-c1", path: "b.json", status: "running" });
    expect(next.edges.find((edge) => edge.id === "run-spawn-c1")?.status).toBe("running");
    expect(next.edges.find((edge) => edge.kind === "write")).toEqual({
      id: "run-write-c1",
      source: "run-tool-c1",
      target: "run-file-c1",
      kind: "write",
      status: "running",
      callId: "c1",
    });
    expect(next.edges.some((edge) => edge.kind === "read")).toBe(false);
  });

  it("collapses repeated reads into one tool node and one file node", () => {
    let graph = applyToolEvent(emptyRunGraph(), { name: "read", path: "a.json", status: "running" }, "aid");
    graph = applyToolEvent(graph, { name: "read", path: "a.json", status: "completed" }, "aid");
    graph = applyToolEvent(graph, { name: "read", path: "b.json", status: "running" }, "aid");
    graph = applyToolEvent(graph, { name: "read", path: "b.json", status: "completed" }, "aid");
    expect(graph.nodes.filter((node) => node.kind === "tool")).toHaveLength(1);
    expect(graph.nodes.filter((node) => node.kind === "file").map((node) => node.path)).toEqual(["b.json"]);
    expect(graph.nodes.find((node) => node.kind === "tool")).toMatchObject({ id: "run-tool-c1", tool: "read", path: "b.json", status: "done" });
    expect(graph.nodes.find((node) => node.kind === "file")).toMatchObject({ id: "run-file-c1", path: "b.json", status: "done" });
    expect(graph.edges.filter((edge) => edge.kind === "spawn")).toHaveLength(1);
    expect(graph.edges.filter((edge) => edge.kind === "read")).toHaveLength(1);
  });

  it("keeps one tool node and one file node across a read glob shell edit sequence", () => {
    let graph = applyToolEvent(emptyRunGraph(), { name: "read", path: "a.json", status: "running" }, "aid");
    graph = applyToolEvent(graph, { name: "read", path: "a.json", status: "completed" }, "aid");
    graph = applyToolEvent(graph, { name: "glob", path: "src", status: "running" }, "aid");
    graph = applyToolEvent(graph, { name: "glob", path: "src", status: "completed" }, "aid");
    graph = applyToolEvent(graph, { name: "shell", path: "npm test --watch", status: "running" }, "aid");
    expect(graph.nodes.map((node) => node.kind)).toEqual(["tool"]);
    expect(graph.nodes[0]).toMatchObject({ id: "run-tool-c1", tool: "shell", path: "", status: "running" });
    graph = applyToolEvent(graph, { name: "shell", path: "npm test --watch", status: "completed" }, "aid");
    graph = applyToolEvent(graph, { name: "edit", path: "b.json", status: "running" }, "aid");
    expect(graph.nodes.filter((node) => node.kind === "tool")).toHaveLength(1);
    expect(graph.nodes.filter((node) => node.kind === "file")).toHaveLength(1);
    expect(graph.nodes.find((node) => node.kind === "tool")).toMatchObject({ id: "run-tool-c1", tool: "edit", path: "b.json", status: "running" });
    expect(graph.nodes.find((node) => node.kind === "file")).toMatchObject({ id: "run-file-c1", path: "b.json", label: "b.json", status: "running" });
    expect(graph.tool).toBe("edit");
    expect(graph.path).toBe("b.json");
    expect(graph.edges.map((edge) => edge.kind)).toEqual(["spawn", "write"]);
  });

  it("updates the same call when the stream reports completed", () => {
    const started = applyToolEvent(emptyRunGraph(), { name: "read", path: "a.json", status: "running" }, "aid");
    const finished = applyToolEvent(started, { name: "read", path: "a.json", status: "completed" }, "aid");
    expect(finished.nodes.filter((node) => node.kind === "tool")).toHaveLength(1);
    expect(finished.nodes.every((node) => node.status === "done")).toBe(true);
    expect(finished.toolStatus).toBe("done");
  });

  it("does not spawn a second tool node when completed is repeated", () => {
    let graph = emptyRunGraph();
    for (const status of ["running", "running", "completed", "completed"]) {
      graph = applyToolEvent(graph, { name: "glob", path: "", status }, "aid");
    }
    expect(graph.nodes.filter((node) => node.kind === "tool")).toHaveLength(1);
    expect(graph.nodes[0].status).toBe("done");
  });

  it("marks the run done or error at the end", () => {
    const live = applyToolEvent(emptyRunGraph(), { name: "grep", path: "src", status: "running" }, "aid");
    const done = finishRunGraph(live, "done");
    expect(done.nodes.every((node) => node.status === "done")).toBe(true);
    const failed = finishRunGraph(live, "error");
    expect(failed.nodes.every((node) => node.status === "error")).toBe(true);
    expect(failed.edges.every((edge) => edge.status === "error")).toBe(true);
  });

  it("places run nodes beside the cooking member without moving that member", () => {
    const graph = applyToolEvent(emptyRunGraph(), { name: "read", path: "chart.json", status: "running" }, "adept");
    const member = { id: "role-adept", x: 40, y: 80, w: 292, h: 268 };
    const placed = placeRunNodes(member, graph.nodes);
    expect(placed[0].position.x).toBeGreaterThan(member.x + member.w);
    expect(placed[1].position.x).toBeGreaterThan(placed[0].position.x);
    expect(member).toEqual({ id: "role-adept", x: 40, y: 80, w: 292, h: 268 });
  });

  it("rewrites spawn edges onto the member chart id and keeps read versus write direction", () => {
    const read = applyToolEvent(emptyRunGraph(), { name: "read", path: "a.json", status: "running" }, "adept");
    const write = applyToolEvent(emptyRunGraph(), { name: "edit", path: "b.json", status: "running" }, "adept");
    const readEdges = runFlowEdges(read.edges, "role-adept", "adept");
    const writeEdges = runFlowEdges(write.edges, "role-adept", "adept");
    expect(readEdges.find((edge) => edge.id === "run-spawn-c1")).toMatchObject({ source: "role-adept", target: "run-tool-c1" });
    expect(readEdges.find((edge) => edge.id === "run-read-c1")).toMatchObject({
      source: "run-file-c1",
      target: "run-tool-c1",
    });
    expect(writeEdges.find((edge) => edge.id === "run-write-c1")).toMatchObject({
      source: "run-tool-c1",
      target: "run-file-c1",
    });
  });

  it("finds the cooking member card from the engineer id", () => {
    expect(memberNodeId([{ id: "role-adept", data: { engineerId: "adept" } }], "adept")).toBe("role-adept");
    expect(memberNodeId([{ id: "org-aid", data: { engineerId: "aid" } }], "aid")).toBe("org-aid");
  });

  it("animates a running spawn edge and leaves a finished read edge still", () => {
    const live = decorateRunEdges([
      { id: "run-spawn-c1", source: "role-adept", target: "run-tool-c1", data: { kind: "spawn", status: "running" } },
      { id: "run-read-c1", source: "run-file-c1", target: "run-tool-c1", data: { kind: "read", status: "done" } },
    ]);
    expect(live[0].animated).toBe(true);
    expect(live[1].animated).toBe(false);
    expect(live[0].label).toBe("spawn");
    expect(live[1].label).toBe("read");
  });
});
