import { useEffect, type ReactNode } from "react";
import { icons } from "../icons";

type Props = {
  open: boolean;
  title?: string;
  onClose: () => void;
  children: ReactNode;
};

export function PropertyDrawer({ open, title = "Properties", onClose, children }: Props) {
  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      if (document.querySelector(".side-drawer")) return;
      onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <aside className="prop-drawer" role="complementary" aria-label={title}>
      <div className="prop-drawer-head">
        <h2>{title}</h2>
        <button type="button" className="icon-btn" aria-label="Hide properties" onClick={onClose}>
          {icons.hide}
        </button>
      </div>
      {children}
    </aside>
  );
}
