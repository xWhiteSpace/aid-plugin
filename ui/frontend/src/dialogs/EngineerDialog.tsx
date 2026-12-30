import { useEffect, useRef, useState } from "react";
import { VMODEL_KINDS, type Engineer, type VKind } from "../types";

type Mode = "hire" | "edit" | "delete";

type Props = {
  mode: Mode | null;
  engineers: Engineer[];
  focusId?: string | null;
  onClose: () => void;
  onHire: (payload: {
    id: string;
    name: string;
    description: string;
    instructions: string;
    kinds: VKind[];
    cloneOf?: string;
  }) => Promise<void>;
  onEdit: (id: string, payload: Partial<Engineer>) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
};

export function EngineerDialog({ mode, engineers, focusId, onClose, onHire, onEdit, onDelete }: Props) {
  const [id, setId] = useState("");
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [instructions, setInstructions] = useState("");
  const [kinds, setKinds] = useState<VKind[]>([]);
  const [target, setTarget] = useState(engineers[0]?.id || "");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const autosaveTimer = useRef<number | null>(null);
  const skipAutosave = useRef(true);
  const onEditRef = useRef(onEdit);
  onEditRef.current = onEdit;

  useEffect(() => {
    if (!mode) return;
    setError(null);
    if (mode === "hire") {
      setId("");
      setName("");
      setDescription("");
      setInstructions("");
      setKinds([]);
      return;
    }
    const pool = mode === "delete" ? engineers.filter((e) => e.source === "hired") : engineers;
    const wanted = pool.find((e) => e.id === focusId) || pool[0];
    if (wanted) setTarget(wanted.id);
  }, [mode, engineers, focusId]);

  useEffect(() => {
    if (!mode || mode === "hire") return;
    const current = engineers.find((e) => e.id === target);
    if (!current) return;
    skipAutosave.current = true;
    setName(current.name);
    setDescription(current.description);
    setInstructions(current.instructions);
    setKinds(current.kinds || []);
  }, [mode, engineers, target]);

  useEffect(() => {
    if (mode !== "edit" || !target) return;
    if (skipAutosave.current) {
      skipAutosave.current = false;
      return;
    }
    if (autosaveTimer.current) window.clearTimeout(autosaveTimer.current);
    autosaveTimer.current = window.setTimeout(() => {
      autosaveTimer.current = null;
      void onEditRef.current(target, { name, description, instructions, kinds }).catch((err: unknown) => {
        setError(err instanceof Error ? err.message : "Could not autosave profile");
      });
    }, 400);
    return () => {
      if (autosaveTimer.current) window.clearTimeout(autosaveTimer.current);
    };
  }, [mode, target, name, description, instructions, kinds]);

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  if (!mode) return null;

  const hired = engineers.filter((e) => e.source === "hired");
  const title = mode === "hire" ? "Hire Engineer" : mode === "edit" ? "Edit Engineer" : "Delete Engineer";

  async function submit() {
    setBusy(true);
    setError(null);
    try {
      if (mode === "hire") {
        if (!name.trim()) throw new Error("Name is required");
        await onHire({
          id: id || name,
          name: name.trim(),
          description,
          instructions,
          kinds,
        });
      } else if (mode === "edit") {
        await onEdit(target, { name, description, instructions, kinds });
      } else {
        await onDelete(target);
      }
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Request failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="modal-back" onClick={onClose} role="presentation">
      <div
        className="modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="eng-dialog-title"
        onClick={(e) => e.stopPropagation()}
      >
        <h2 id="eng-dialog-title">{title}</h2>
        {mode !== "hire" ? (
          <div className="field">
            <label htmlFor="eng-target">Engineer</label>
            <select
              id="eng-target"
              autoFocus
              value={target}
              onChange={(e) => setTarget(e.target.value)}
            >
              {(mode === "delete" ? hired : engineers).map((eng) => (
                <option key={eng.id} value={eng.id}>
                  {eng.name} ({eng.source})
                </option>
              ))}
            </select>
          </div>
        ) : (
          <>
            <div className="field">
              <label htmlFor="eng-id">Id</label>
              <input id="eng-id" autoFocus value={id} onChange={(e) => setId(e.target.value)} />
            </div>
            <div className="field">
              <label htmlFor="eng-name">Name</label>
              <input id="eng-name" value={name} onChange={(e) => setName(e.target.value)} required />
            </div>
          </>
        )}
        {mode !== "delete" ? (
          <>
            {mode === "edit" ? (
              <div className="field">
                <label htmlFor="eng-name-edit">Name</label>
                <input id="eng-name-edit" value={name} onChange={(e) => setName(e.target.value)} />
              </div>
            ) : null}
            <div className="field">
              <label htmlFor="eng-desc">Description</label>
              <input id="eng-desc" value={description} onChange={(e) => setDescription(e.target.value)} />
            </div>
            <div className="field">
              <label htmlFor="eng-ins">Instructions</label>
              <textarea id="eng-ins" value={instructions} onChange={(e) => setInstructions(e.target.value)} />
            </div>
            <fieldset className="field">
              <legend>V-model kinds</legend>
              {VMODEL_KINDS.map((kind) => (
                <label key={kind}>
                  <input
                    type="checkbox"
                    checked={kinds.includes(kind)}
                    onChange={(e) => {
                      setKinds((cur) => (e.target.checked ? [...cur, kind] : cur.filter((k) => k !== kind)));
                    }}
                  />{" "}
                  {kind}
                </label>
              ))}
            </fieldset>
          </>
        ) : (
          <p>
            {hired.length
              ? "Plugin agents from agents/*.md cannot be deleted. This removes a hired engineer."
              : "No hired engineers to delete. Plugin agents stay on disk."}
          </p>
        )}
        {error ? (
          <div className="banner" role="alert">
            {error}
          </div>
        ) : null}
        <div className="modal-actions">
          <button type="button" className="secondary" onClick={onClose}>
            Cancel
          </button>
          <button
            type="button"
            className={mode === "delete" ? "danger" : "primary"}
            onClick={() => void submit()}
            disabled={busy || (mode === "hire" && !name.trim()) || (mode === "delete" && !hired.length)}
          >
            {mode === "delete" ? "Delete" : "Save"}
          </button>
        </div>
      </div>
    </div>
  );
}
