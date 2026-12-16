import { useEffect, useState } from "react";
import { api } from "../api";
import type { Engineer } from "../types";

type Props = {
  engineers: Engineer[];
  onHire: () => void;
};

export function AiTeam({ engineers, onHire }: Props) {
  const [cards, setCards] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    Promise.all(
      engineers.map(async (eng) => {
        const card = await api.agentCard(eng.id);
        return [eng.id, JSON.stringify(card, null, 2)] as const;
      }),
    )
      .then((rows) => {
        if (cancelled) return;
        setCards(Object.fromEntries(rows));
      })
      .catch((err: unknown) => {
        if (!cancelled) setError(err instanceof Error ? err.message : "Could not load A2A cards");
      });
    return () => {
      cancelled = true;
    };
  }, [engineers]);

  if (!engineers.length) {
    return (
      <div className="pane-body">
        <p className="pane-empty">No engineers. Hire one to extend the plugin team.</p>
        <button type="button" className="primary" onClick={onHire}>
          Hire Engineer
        </button>
      </div>
    );
  }

  return (
    <div className="pane-body">
      {error ? (
        <div className="banner" role="alert">
          {error}
        </div>
      ) : null}
      <div className="team-grid">
        {engineers.map((eng) => (
          <article className="team-card" key={eng.id}>
            <h3>{eng.name}</h3>
            <p>{eng.description}</p>
            <p>
              {eng.source} · {(eng.kinds || []).join(" ") || "no V-model kind"}
            </p>
            <pre>{cards[eng.id] || "Loading A2A card…"}</pre>
          </article>
        ))}
      </div>
    </div>
  );
}
