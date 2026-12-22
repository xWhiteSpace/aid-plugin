import type { LinkDraft, ThreadItem, ThreadLink, ThreadType } from "./types";
import { linkKey } from "./flow";

export const TEAM_STRUCTURE = new Set(["leads", "member_of", "reports_to"]);
export const CANNOT_HIDE = new Set(["leads", "member_of", "reports_to", "in_stage", "blocks", "evidences"]);
export const WORKED_OUT = new Set(["derived", "code"]);

export type EditLink = ThreadLink & { draft?: boolean; draftOp?: string };

function recordKind(item: ThreadItem): string {
  if (item.type === "test") return "test";
  if (item.type === "evidence") return "evidence";
  if (item.type === "record") {
    const raw = item.id.startsWith("record:") ? item.id.slice(7) : item.id;
    const kind = String(item.data?.kind || raw.split("-")[0] || "");
    return kind ? `record:${kind}` : "record";
  }
  return item.type;
}

export function typeAllows(spec: ThreadType | undefined, ends: string[] | undefined, item: ThreadItem | undefined): boolean {
  if (!spec || !item) return false;
  const token = recordKind(item);
  for (const allowed of ends || []) {
    if (allowed === "*") return true;
    if (allowed === token || allowed === item.type) return true;
    if (allowed === "record" && (item.type === "record" || item.type === "test" || item.type === "evidence")) return true;
  }
  return false;
}

export function storedEnds(
  spec: ThreadType | undefined,
  a: string,
  b: string,
  items: Map<string, ThreadItem>,
): [string, string] | null {
  if (!spec) return null;
  const left = items.get(a);
  const right = items.get(b);
  if (typeAllows(spec, spec.from, left) && typeAllows(spec, spec.to, right)) return [a, b];
  if (typeAllows(spec, spec.from, right) && typeAllows(spec, spec.to, left)) return [b, a];
  return null;
}

export function canReverse(spec: ThreadType | undefined, link: ThreadLink, items: Map<string, ThreadItem>): boolean {
  if (!spec) return false;
  const swapped = storedEnds(spec, link.to_id, link.from_id, items);
  return !!swapped && swapped[0] === link.to_id && swapped[1] === link.from_id;
}

export function canHide(spec: ThreadType | undefined, type: string): boolean {
  if (CANNOT_HIDE.has(type)) return false;
  return !!spec?.can_hide;
}

export function canDelete(spec: ThreadType | undefined, link: ThreadLink): boolean {
  if (!spec) return false;
  if (WORKED_OUT.has(spec.store || "") || spec.store === "derived") return false;
  if (spec.store === "links") {
    return link.origin === "user" || link.type.startsWith("x:") || link.type === "relates_to" || link.type === "documents";
  }
  return spec.store === "github" || spec.store === "proposal" || spec.store === "hierarchy" || spec.store === "stages" || spec.store === "links";
}

export function canRetype(spec: ThreadType | undefined): boolean {
  if (!spec) return false;
  return !WORKED_OUT.has(spec.store || "") && spec.store !== "derived";
}

function parseLimit(text: string | undefined): { high: number | null } {
  const raw = text || "0..*";
  if (/^\d+$/.test(raw)) return { high: Number(raw) };
  const match = raw.match(/^(\d+)\.\.(\d+|\*)$/);
  if (!match) return { high: null };
  return { high: match[2] === "*" ? null : Number(match[2]) };
}

function projectOf(item: ThreadItem | undefined): string | null {
  if (!item) return null;
  const raw = item.id.startsWith("record:") ? item.id.slice(7) : item.id;
  const match = raw.match(/^(USR|REQ|FNC|API|CMP|INT|UNT|TST|TOL|RSH|STD|VOC|EVD)-([A-Z0-9]{2,5})-(\d{3,})$/);
  if (match) return match[2];
  const project = item.data?.project;
  return typeof project === "string" ? project : null;
}

function findLink(links: EditLink[], frm: string, typ: string, to: string): EditLink | undefined {
  return links.find((row) => row.from_id === frm && row.type === typ && row.to_id === to);
}

function circlePath(links: EditLink[], typ: string, frm: string, to: string): string[] | null {
  const adj = new Map<string, string[]>();
  for (const row of links) {
    if (row.type !== typ) continue;
    const list = adj.get(row.from_id) || [];
    list.push(row.to_id);
    adj.set(row.from_id, list);
  }
  const start = adj.get(frm) || [];
  start.push(to);
  adj.set(frm, start);
  const stack: Array<{ node: string; path: string[] }> = [{ node: to, path: [frm, to] }];
  const seen = new Set<string>();
  while (stack.length) {
    const current = stack.pop()!;
    if (current.node === frm) return current.path;
    if (seen.has(current.node)) continue;
    seen.add(current.node);
    for (const next of adj.get(current.node) || []) {
      stack.push({ node: next, path: current.path.concat(next) });
    }
  }
  return null;
}

export function checkCreate(
  items: Map<string, ThreadItem>,
  types: Map<string, ThreadType>,
  links: EditLink[],
  frm: string,
  typ: string,
  to: string,
): string | null {
  const spec = types.get(typ);
  if (!spec) return `type not allowed: ${typ}`;
  if (typ.startsWith("x:") && spec.store && spec.store !== "links") return "a custom type cannot make work wait";
  const left = items.get(frm);
  const right = items.get(to);
  if (!left) return `missing item: ${frm}`;
  if (!right) return `missing item: ${to}`;
  if (frm === to) return "duplicate: a link cannot join an item to itself";
  if (!typeAllows(spec, spec.from, left) || !typeAllows(spec, spec.to, right)) {
    return `type not allowed: ${typ} cannot join ${frm} to ${to}`;
  }
  if (findLink(links, frm, typ, to)) return `duplicate: ${frm} ${typ} ${to} already exists`;
  const out = parseLimit(spec.out);
  const inn = parseLimit(spec.in);
  if (out.high !== null && links.filter((row) => row.from_id === frm && row.type === typ).length >= out.high) {
    return `limit: ${frm} already has ${out.high} outgoing ${typ}`;
  }
  if (inn.high !== null && links.filter((row) => row.to_id === to && row.type === typ).length >= inn.high) {
    return `limit: ${to} already has ${inn.high} incoming ${typ}`;
  }
  if (!spec.loops) {
    const path = circlePath(links, typ, frm, to);
    if (path) {
      if (typ === "blocks") return `circle: ${path.map((id) => id.replace("issue:", "#")).join(" blocks ")}`;
      return `circle: ${path.join(" → ")}`;
    }
  }
  const projA = projectOf(left);
  const projB = projectOf(right);
  if (projA && projB && projA !== projB) return `link across projects: ${projA} and ${projB}`;
  return null;
}

export function allowedTypes(
  items: Map<string, ThreadItem>,
  types: ThreadType[],
  _links: EditLink[],
  a: string,
  b: string,
): Array<{ spec: ThreadType; from: string; to: string }> {
  const itemMap = items;
  const out: Array<{ spec: ThreadType; from: string; to: string }> = [];
  for (const spec of types) {
    if (spec.store === "derived" || spec.store === "code") continue;
    const ends = storedEnds(spec, a, b, itemMap);
    if (!ends) continue;
    out.push({ spec, from: ends[0], to: ends[1] });
  }
  return out;
}

function asEdit(link: ThreadLink, draft = false, draftOp?: string): EditLink {
  return { ...link, draft, draftOp, state: draft ? "draft" : link.state };
}

export function applyDrafts(
  base: ThreadLink[],
  hidden: ThreadLink[],
  drafts: LinkDraft[],
  items: Map<string, ThreadItem>,
  types: Map<string, ThreadType>,
): { links: EditLink[]; hidden: EditLink[]; error: string | null } {
  let links: EditLink[] = base.map((row) => asEdit(row));
  let hiddenLinks: EditLink[] = hidden.map((row) => asEdit(row));
  for (const draft of drafts) {
    const spec = types.get(draft.type);
    if (draft.op === "create") {
      const reason = checkCreate(items, types, links.concat(hiddenLinks), draft.from, draft.type, draft.to);
      if (reason) return { links, hidden: hiddenLinks, error: reason };
      links.push(asEdit({
        from_id: draft.from,
        type: draft.type,
        to_id: draft.to,
        origin: "user",
        state: "draft",
        label: spec?.label || draft.type,
        reverse: spec?.reverse || draft.type,
        flow: spec?.flow || "none",
        store: spec?.store,
        look: spec?.look,
      }, true, "create"));
    } else if (draft.op === "delete") {
      const link = findLink(links, draft.from, draft.type, draft.to) || findLink(hiddenLinks, draft.from, draft.type, draft.to);
      if (!link) return { links, hidden: hiddenLinks, error: `missing item: link ${draft.from} ${draft.type} ${draft.to}` };
      if (!canDelete(spec, link)) return { links, hidden: hiddenLinks, error: "worked-out link: only Hide is offered" };
      links = links.filter((row) => linkKey(row) !== linkKey(link));
      hiddenLinks = hiddenLinks.filter((row) => linkKey(row) !== linkKey(link));
    } else if (draft.op === "hide") {
      if (!canHide(spec, draft.type)) return { links, hidden: hiddenLinks, error: `cannot hide ${draft.type}` };
      const link = findLink(links, draft.from, draft.type, draft.to);
      if (!link) return { links, hidden: hiddenLinks, error: `missing item: link ${draft.from} ${draft.type} ${draft.to}` };
      links = links.filter((row) => linkKey(row) !== linkKey(link));
      hiddenLinks.push(asEdit({ ...link, hidden: 1 }, true, "hide"));
    } else if (draft.op === "show") {
      const link = findLink(hiddenLinks, draft.from, draft.type, draft.to);
      if (link) {
        hiddenLinks = hiddenLinks.filter((row) => linkKey(row) !== linkKey(link));
        links.push(asEdit({ ...link, hidden: 0 }, true, "show"));
      }
    } else if (draft.op === "retype") {
      const link = findLink(links, draft.from, draft.type, draft.to);
      if (!link) return { links, hidden: hiddenLinks, error: `missing item: link ${draft.from} ${draft.type} ${draft.to}` };
      if (!canRetype(spec)) return { links, hidden: hiddenLinks, error: "worked-out link: only Hide is offered" };
      const nextType = draft.new_type || "";
      const nextSpec = types.get(nextType);
      links = links.filter((row) => linkKey(row) !== linkKey(link));
      const ends = storedEnds(nextSpec, draft.from, draft.to, items);
      if (!ends) return { links, hidden: hiddenLinks, error: `type not allowed: ${nextType} cannot join ${draft.from} to ${draft.to}` };
      const reason = checkCreate(items, types, links.concat(hiddenLinks), ends[0], nextType, ends[1]);
      if (reason) return { links, hidden: hiddenLinks, error: reason };
      links.push(asEdit({
        from_id: ends[0],
        type: nextType,
        to_id: ends[1],
        origin: "user",
        state: "draft",
        label: nextSpec?.label || nextType,
        reverse: nextSpec?.reverse || nextType,
        flow: nextSpec?.flow || "none",
        store: nextSpec?.store,
        look: nextSpec?.look,
      }, true, "retype"));
    } else if (draft.op === "reverse") {
      const link = findLink(links, draft.from, draft.type, draft.to);
      if (!link) return { links, hidden: hiddenLinks, error: `missing item: link ${draft.from} ${draft.type} ${draft.to}` };
      if (!canRetype(spec)) return { links, hidden: hiddenLinks, error: "worked-out link: only Hide is offered" };
      if (!canReverse(spec, link, items)) return { links, hidden: hiddenLinks, error: `reverse is not allowed for ${draft.type}` };
      links = links.filter((row) => linkKey(row) !== linkKey(link));
      const reason = checkCreate(items, types, links.concat(hiddenLinks), draft.to, draft.type, draft.from);
      if (reason) return { links, hidden: hiddenLinks, error: reason };
      links.push(asEdit({
        ...link,
        from_id: draft.to,
        to_id: draft.from,
        origin: "user",
        state: "draft",
      }, true, "reverse"));
    } else if (draft.op === "reconnect") {
      const link = findLink(links, draft.from, draft.type, draft.to);
      if (!link) return { links, hidden: hiddenLinks, error: `missing item: link ${draft.from} ${draft.type} ${draft.to}` };
      if (!canRetype(spec)) return { links, hidden: hiddenLinks, error: "worked-out link: only Hide is offered" };
      const nextFrom = draft.new_from || draft.from;
      const nextTo = draft.new_to || draft.to;
      links = links.filter((row) => linkKey(row) !== linkKey(link));
      const ends = storedEnds(spec, nextFrom, nextTo, items);
      if (!ends) return { links, hidden: hiddenLinks, error: `type not allowed: ${draft.type} cannot join ${nextFrom} to ${nextTo}` };
      const reason = checkCreate(items, types, links.concat(hiddenLinks), ends[0], draft.type, ends[1]);
      if (reason) return { links, hidden: hiddenLinks, error: reason };
      links.push(asEdit({
        ...link,
        from_id: ends[0],
        to_id: ends[1],
        origin: "user",
        state: "draft",
      }, true, "reconnect"));
    } else {
      return { links, hidden: hiddenLinks, error: `unknown edit: ${draft.op}` };
    }
  }
  return { links, hidden: hiddenLinks, error: null };
}

export function draftFromLink(op: LinkDraft["op"], link: ThreadLink, extra: Partial<LinkDraft> = {}): LinkDraft {
  return { op, from: link.from_id, type: link.type, to: link.to_id, ...extra };
}
