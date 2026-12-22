import { useEffect, useState, type RefObject } from "react";
import type { WorkspaceImperativeHandle } from "react-resizable-panels";
import { SNAP_LABELS, SNAP_ZONES, snapLayout, zoneAt, type SnapZone } from "./snap";
import type { PaneTabData } from "./panes";

export function SnapOverlay({
  hostRef,
  workspaceRef,
  onSnapped,
}: {
  hostRef: RefObject<HTMLElement | null>;
  workspaceRef: RefObject<WorkspaceImperativeHandle<PaneTabData> | null>;
  onSnapped: () => void;
}) {
  const [active, setActive] = useState(false);
  const [zone, setZone] = useState<SnapZone | null>(null);

  useEffect(() => {
    function draggingTab(): HTMLElement | null {
      return document.querySelector("[data-tab-dragging]");
    }

    function onMove(event: PointerEvent) {
      const tab = draggingTab();
      const host = hostRef.current;
      if (!tab || !host) {
        setActive(false);
        setZone(null);
        return;
      }
      setActive(true);
      setZone(zoneAt(event.clientX, event.clientY, host.getBoundingClientRect()));
    }

    function onUp(event: PointerEvent) {
      const tab = draggingTab();
      const host = hostRef.current;
      const api = workspaceRef.current;
      setActive(false);
      setZone(null);
      if (!tab || !host || !api) return;
      const tabId = tab.getAttribute("data-tab-id");
      const next = zoneAt(event.clientX, event.clientY, host.getBoundingClientRect());
      if (!tabId || !next) return;
      window.requestAnimationFrame(() => {
        api.setModel(snapLayout(api.getModel(), tabId, next));
        onSnapped();
      });
    }

    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    return () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
    };
  }, [hostRef, workspaceRef, onSnapped]);

  if (!active) return null;
  return (
    <div className="snap-overlay" aria-hidden="true">
      {SNAP_ZONES.map((id) => (
        <div key={id} className={`snap-zone${zone === id ? " active" : ""}`}>
          {SNAP_LABELS[id]}
        </div>
      ))}
    </div>
  );
}
