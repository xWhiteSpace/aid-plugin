import type { ReactElement } from "react";
import {
  CircleAlert,
  ClipboardList,
  Columns3,
  FolderGit2,
  Image,
  MessageSquare,
  Mic,
  Network,
  Pencil,
  Trash2,
  UserPlus,
  Users,
} from "lucide-react";

const stroke = 1.5;

export const icons: Record<string, ReactElement> = {
  repo: <FolderGit2 aria-hidden="true" strokeWidth={stroke} />,
  issues: <CircleAlert aria-hidden="true" strokeWidth={stroke} />,
  projects: <Columns3 aria-hidden="true" strokeWidth={stroke} />,
  preview: <Image aria-hidden="true" strokeWidth={stroke} />,
  chat: <MessageSquare aria-hidden="true" strokeWidth={stroke} />,
  plan: <ClipboardList aria-hidden="true" strokeWidth={stroke} />,
  team: <Users aria-hidden="true" strokeWidth={stroke} />,
  hire: <UserPlus aria-hidden="true" strokeWidth={stroke} />,
  edit: <Pencil aria-hidden="true" strokeWidth={stroke} />,
  trash: <Trash2 aria-hidden="true" strokeWidth={stroke} />,
  hierarchy: <Network aria-hidden="true" strokeWidth={stroke} />,
  mic: <Mic aria-hidden="true" strokeWidth={stroke} />,
};
