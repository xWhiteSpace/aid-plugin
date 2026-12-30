import type { RibbonCommand } from "../types";

export type LeaderSettingsView = "profiles" | "hierarchy" | "edges";

export const LEADER_SETTINGS_COMMANDS: RibbonCommand[] = ["leaders", "edges"];

export function leaderSettingsView(command: RibbonCommand): LeaderSettingsView | null {
  if (command === "leaders") return "profiles";
  if (command === "edges") return "edges";
  return null;
}

export function opensLeaderSettings(command: RibbonCommand): boolean {
  return leaderSettingsView(command) !== null;
}
