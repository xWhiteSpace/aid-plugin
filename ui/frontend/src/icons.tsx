import type { ReactElement } from "react";
import {
  ChevronDown,
  ChevronRight,
  CircleAlert,
  ClipboardList,
  Columns3,
  File,
  Folder,
  FolderGit2,
  Image,
  Maximize2,
  MessageSquare,
  Mic,
  Minimize2,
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
  expand: <ChevronDown aria-hidden="true" strokeWidth={stroke} />,
  chevron: <ChevronRight aria-hidden="true" strokeWidth={stroke} />,
  folder: <Folder aria-hidden="true" strokeWidth={stroke} />,
  file: <File aria-hidden="true" strokeWidth={stroke} />,
  maximize: <Maximize2 aria-hidden="true" strokeWidth={stroke} />,
  restore: <Minimize2 aria-hidden="true" strokeWidth={stroke} />,
};
