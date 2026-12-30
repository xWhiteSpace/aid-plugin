import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Viewport } from "@xyflow/react";
import { openChartChannel, peerSenderId, type ChartPeerMessage } from "./chartBroadcast";
import {
  defaultChartLocal,
  patchChartLocal,
  readChartLocal,
  type ChartLocal,
  type ChartStroke,
  type EdgeShape,
} from "./chartLocal";

export function useChartSession(chartId: string) {
  const [local, setLocal] = useState<ChartLocal>(() => readChartLocal(chartId));
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [draw, setDraw] = useState(false);
  const [erase, setErase] = useState(false);
  const [menu, setMenu] = useState<{ x: number; y: number; kind: "node" | "edge" | "pane"; id?: string } | null>(null);
  const sender = useRef(peerSenderId());
  const localRef = useRef(local);
  localRef.current = local;

  const save = useCallback(
    (patch: Partial<ChartLocal>) => {
      const next = patchChartLocal(chartId, { ...localRef.current, ...patch });
      setLocal(next);
    },
    [chartId],
  );

  useEffect(() => {
    setLocal(readChartLocal(chartId));
  }, [chartId]);

  const setViewport = useCallback((viewport: Viewport) => save({ viewport }), [save]);
  const setMinimap = useCallback((minimap: boolean) => save({ minimap }), [save]);
  const setSnap = useCallback((snap: boolean) => save({ snap }), [save]);
  const setEdgeShape = useCallback((edgeShape: EdgeShape) => save({ edgeShape }), [save]);
  const setCollapsed = useCallback((collapsed: string[]) => save({ collapsed }), [save]);
  const setSize = useCallback(
    (id: string, size: { width: number; height: number }) => {
      save({ sizes: { ...localRef.current.sizes, [id]: size } });
    },
    [save],
  );
  const setRotation = useCallback(
    (id: string, degrees: number) => {
      save({ rotations: { ...localRef.current.rotations, [id]: degrees } });
    },
    [save],
  );
  const setStrokes = useCallback((strokes: ChartStroke[]) => save({ strokes }), [save]);

  const toggleCollapse = useCallback(
    (id: string) => {
      const current = localRef.current.collapsed;
      const next = current.includes(id) ? current.filter((item) => item !== id) : [...current, id];
      setCollapsed(next);
    },
    [setCollapsed],
  );

  return useMemo(
    () => ({
      local,
      shortcutsOpen,
      setShortcutsOpen,
      draw,
      setDraw,
      erase,
      setErase,
      menu,
      setMenu,
      sender: sender.current,
      setViewport,
      setMinimap,
      setSnap,
      setEdgeShape,
      setCollapsed,
      toggleCollapse,
      setSize,
      setRotation,
      setStrokes,
      defaults: defaultChartLocal(),
    }),
    [
      local,
      shortcutsOpen,
      draw,
      erase,
      menu,
      setViewport,
      setMinimap,
      setSnap,
      setEdgeShape,
      setCollapsed,
      toggleCollapse,
      setSize,
      setRotation,
      setStrokes,
    ],
  );
}

export function useChartPeers(
  chartId: string,
  sender: string,
  onRemote: (positions: Record<string, { x: number; y: number }>) => void,
) {
  const onRemoteRef = useRef(onRemote);
  onRemoteRef.current = onRemote;
  const channelRef = useRef<BroadcastChannel | null>(null);

  useEffect(() => {
    const channel = openChartChannel(chartId);
    channelRef.current = channel;
    if (!channel) return;
    const onMessage = (event: MessageEvent<ChartPeerMessage>) => {
      const data = event.data;
      if (!data || data.chartId !== chartId || data.sender === sender) return;
      onRemoteRef.current(data.positions);
    };
    channel.addEventListener("message", onMessage);
    return () => {
      channel.removeEventListener("message", onMessage);
      channel.close();
      channelRef.current = null;
    };
  }, [chartId, sender]);

  return useCallback(
    (positions: Record<string, { x: number; y: number }>) => {
      channelRef.current?.postMessage({ chartId, sender, positions } satisfies ChartPeerMessage);
    },
    [chartId, sender],
  );
}
