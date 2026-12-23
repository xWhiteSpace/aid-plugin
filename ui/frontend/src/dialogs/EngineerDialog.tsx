import { useEffect, useState } from "react";
import type { Engineer } from "../types";

type Mode = "hire" | "edit" | "delete";

type InstructionKey = "instructionsOrg" | "instructionsOrgCustom" | "instructionsProj" | "instructionsTeam" | "instructionsExpertise";

const INSTRUCTION_FIELDS: Array<{ key: InstructionKey; label: string }> = [
  { key: "instructionsOrg", label: "Org" },
  { key: "instructionsOrgCustom", label: "Org custom" },
  { key: "instructionsProj", label: "Project" },
  { key: "instructionsTeam", label: "Team" },
  { key: "instructionsExpertise", label: "Known expertise" },
];

type Props = {
  mode: Mode | null;
  engineers: Engineer[];
  focusId?: string | null;
  onClose: () => void;
  onHire: (payload: {
    id: string;
    name: string;
    description: string;
    instructionsOrg: string;
    instructionsOrgCustom: string;
    instructionsProj: string;
    instructionsTeam: string;
    instructionsExpertise: string;
    model: string;
  }) => Promise<void>;
  onEdit: (id: string, payload: Partial<Engineer>) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
};

function emptyInstructions() {
  return {
    instructionsOrg: "",
    instructionsOrgCustom: "",
    instructionsProj: "",
    instructionsTeam: "",
    instructionsExpertise: "",
  };
}

export function EngineerDialog({ mode, engineers, focusId, onClose, onHire, onEdit, onDelete }: Props) {
  const [id, setId] = useState("");
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [fields, setFields] = useState(emptyInstructions);
  const [model, setModel] = useState("inherit-parent");
  const [target, setTarget] = useState(engineers[0]?.id || "");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!mode) return;
    setError(null);
    if (mode === "hire") {
      setId("");
      setName("");
      setDescription("");
      setFields(emptyInstructions());
      setModel("inherit-parent");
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
    setName(current.name);
    setDescription(current.description);
    setFields({
      instructionsOrg: current.instructionsOrg || "",
      instructionsOrgCustom: current.instructionsOrgCustom || "",
      instructionsProj: current.instructionsProj || "",
      instructionsTeam: current.instructionsTeam || "",
      instructionsExpertise: current.instructionsExpertise || current.instructions || "",
    });
    setModel(current.model || "inherit-parent");
  }, [mode, engineers, target]);

  useEffect(() => {
    if (!mode) return;
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [mode, onClose]);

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
          ...fields,
          model,
        });
      } else if (mode === "edit") {
        await onEdit(target, { name, description, model, ...fields });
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
    <aside className="side-drawer" role="dialog" aria-labelledby="eng-dialog-title">
      <header className="side-drawer-head">
        <h2 id="eng-dialog-title">{title}</h2>
        <button type="button" className="secondary" onClick={onClose}>
          Close
        </button>
      </header>
      {mode !== "hire" ? (
        <div className="field">
          <label htmlFor="eng-target">Engineer</label>
          <select id="eng-target" value={target} onChange={(e) => setTarget(e.target.value)}>
            {(mode === "delete" ? hired : engineers).map((eng) => (
              <option key={eng.id} value={eng.id}>
                {eng.name}
              </option>
            ))}
          </select>
        </div>
      ) : (
        <>
          <div className="field">
            <label htmlFor="eng-id">Id</label>
            <input id="eng-id" value={id} onChange={(e) => setId(e.target.value)} />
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
            <label htmlFor="eng-model">Model</label>
            <input id="eng-model" value={model} onChange={(e) => setModel(e.target.value)} />
          </div>
          {INSTRUCTION_FIELDS.map((field) => (
            <div className="field" key={field.key}>
              <label htmlFor={field.key}>{field.label}</label>
              <textarea
                id={field.key}
                value={fields[field.key]}
                onChange={(e) => setFields((cur) => ({ ...cur, [field.key]: e.target.value }))}
              />
            </div>
          ))}
        </>
      ) : (
        <p>
          {hired.length
            ? "This removes a hired engineer. Plugin agents stay on disk."
            : "No hired engineers to delete."}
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
    </aside>
  );
}
