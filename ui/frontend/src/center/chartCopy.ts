export type CopyCard = {
  id: string;
  type?: string;
  label?: string;
  engineerId?: string | null;
  source?: "plugin" | "hired" | string;
  parentId?: string | null;
  x?: number;
  y?: number;
};

export type PastePlan = {
  layoutCopies: CopyCard[];
  notices: string[];
  hireNeeded: boolean;
};

export function isUniquePerson(card: CopyCard): boolean {
  return Boolean(card.engineerId);
}

export function classifyCopy(cards: CopyCard[]): { unique: CopyCard[]; layout: CopyCard[] } {
  return {
    unique: cards.filter((card) => isUniquePerson(card)),
    layout: cards.filter((card) => !isUniquePerson(card)),
  };
}

function nextCopyId(base: string, taken: Set<string>): string {
  let id = `${base}-copy`;
  let n = 2;
  while (taken.has(id)) {
    id = `${base}-copy-${n}`;
    n += 1;
  }
  taken.add(id);
  return id;
}

export function pastePlan(copied: CopyCard[], existingIds: Iterable<string>, offset = 32): PastePlan {
  const taken = new Set(existingIds);
  const copiedIds = new Set(copied.map((card) => card.id));
  const idMap = new Map<string, string>();
  const notices: string[] = [];
  const layoutCopies: CopyCard[] = [];
  let hireNeeded = false;

  for (const card of copied) {
    if (!isUniquePerson(card)) continue;
    const name = card.label || card.id;
    if (card.source === "plugin") {
      notices.push(`${name} is a plugin person and stays unique.`);
    } else {
      hireNeeded = true;
      notices.push(`${name} is a hired person. Use Hire to add another engineer.`);
    }
  }

  for (const card of copied) {
    if (isUniquePerson(card)) continue;
    const id = nextCopyId(card.id, taken);
    idMap.set(card.id, id);
  }

  for (const card of copied) {
    if (isUniquePerson(card)) continue;
    const id = idMap.get(card.id) as string;
    const parentCopied = card.parentId && copiedIds.has(card.parentId) ? idMap.get(card.parentId) : undefined;
    layoutCopies.push({
      ...card,
      id,
      parentId: parentCopied ?? card.parentId ?? null,
      x: (card.x ?? 0) + offset,
      y: (card.y ?? 0) + offset,
    });
  }

  if (!layoutCopies.length && copied.length && !notices.length) {
    notices.push("Nothing in the selection can be pasted.");
  }

  return { layoutCopies, notices, hireNeeded };
}

export function duplicatePlan(copied: CopyCard[], existingIds: Iterable<string>, offset = 32): PastePlan {
  return pastePlan(copied, existingIds, offset);
}
