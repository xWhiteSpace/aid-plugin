import type { Engineer } from "../types";

export function portraitInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return "AI";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0] || ""}${parts[1][0] || ""}`.toUpperCase();
}

export function portraitHue(id: string): number {
  let hash = 0;
  for (const char of id) hash = (hash * 31 + char.charCodeAt(0)) % 360;
  return hash;
}

export function formatStamp(value?: string): string {
  if (!value) return "Unknown";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toISOString().slice(0, 16).replace("T", " ");
}

export function cardSkills(engineer: Engineer): string[] {
  if (engineer.skills?.length) return engineer.skills;
  return engineer.description ? [engineer.description] : [];
}

export function cardTools(engineer: Engineer): string[] {
  return engineer.tools?.length ? engineer.tools : [];
}
