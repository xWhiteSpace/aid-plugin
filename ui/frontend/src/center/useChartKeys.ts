import { useEffect } from "react";

type Handlers = {
  enabled?: () => boolean;
  onFind?: () => void;
  onSelectAll?: () => void;
  onUndo?: () => void;
  onRedo?: () => void;
  onCopy?: () => void;
  onPaste?: () => void;
  onDuplicate?: () => void;
  onFitSelection?: () => void;
  onShortcuts?: () => void;
  onEscape?: () => void;
};

function typingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || target.isContentEditable;
}

export function useChartKeys(handlers: Handlers) {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (handlers.enabled && !handlers.enabled()) return;
      if (event.key === "Escape") {
        handlers.onEscape?.();
        return;
      }
      if (event.key === "?" && !typingTarget(event.target)) {
        event.preventDefault();
        handlers.onShortcuts?.();
        return;
      }
      if (typingTarget(event.target)) return;
      const meta = event.metaKey || event.ctrlKey;
      if (meta && event.key.toLowerCase() === "f") {
        event.preventDefault();
        handlers.onFind?.();
        return;
      }
      if (meta && event.key.toLowerCase() === "a") {
        event.preventDefault();
        handlers.onSelectAll?.();
        return;
      }
      if (meta && event.key.toLowerCase() === "z" && event.shiftKey) {
        event.preventDefault();
        handlers.onRedo?.();
        return;
      }
      if (meta && event.key.toLowerCase() === "z") {
        event.preventDefault();
        handlers.onUndo?.();
        return;
      }
      if (meta && event.key.toLowerCase() === "c") {
        event.preventDefault();
        handlers.onCopy?.();
        return;
      }
      if (meta && event.key.toLowerCase() === "v") {
        event.preventDefault();
        handlers.onPaste?.();
        return;
      }
      if (meta && event.key.toLowerCase() === "d") {
        event.preventDefault();
        handlers.onDuplicate?.();
        return;
      }
      if (event.shiftKey && event.key === "1") {
        event.preventDefault();
        handlers.onFitSelection?.();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });
}
