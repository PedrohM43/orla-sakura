// Keep the React runtime out of ordinary websites. Serialize only bundled
// icon artwork at build time. No URL, user data or remote icon lookup.
import { tsImport } from "tsx/esm/api";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import {
  House,
  Clapperboard,
  Pencil,
  Folder,
  FolderOpen,
  MessagesSquare,
  BriefcaseBusiness,
  ArrowLeftRight,
  Save,
  Check,
  Trash2,
  Layers,
  Gauge,
  ShieldCheck,
  Puzzle,
  PanelsTopLeft,
  ChevronsLeft,
  ChevronsRight,
  History,
  Settings,
  Plus,
  PanelLeftClose,
  PanelRightClose,
  Columns2,
  Minimize2,
  ChevronRight,
  ChevronUp,
  ChevronDown,
  Square,
  PanelTopOpen,
  PictureInPicture2,
  Music2,
  AudioLines,
  Play,
  Pause,
  X,
  Volume2,
  VolumeX,
  Maximize2,
  RotateCcw,
  PanelLeft,
  Settings2,
  ListVideo,
  ArrowUpLeft,
  MoveDiagonal,
  Download,
} from "lucide-react";

export async function railIcons() {
  const { AppIcon, Wave } = await tsImport("../ui/glyphs.tsx", import.meta.url);
  const components = {
    home: House,
    scenes: Clapperboard,
    folder: Folder,
    folderOpen: FolderOpen,
    spaces: Layers,
    control: Gauge,
    shield: ShieldCheck,
    extensions: Puzzle,
    panel: PanelsTopLeft,
    video: PictureInPicture2,
    music: Music2,
    beats: AudioLines,
    hideLeft: ChevronsLeft,
    hideRight: ChevronsRight,
    history: History,
    options: Settings,
    add: Plus,
    wave: Wave,
    up: ChevronUp,
    down: ChevronDown,
    toggle: PanelLeftClose,
    left: PanelLeftClose,
    right: PanelRightClose,
    divide: Columns2,
    release: PanelTopOpen,
    restore: Square,
    collapse: Minimize2,
    show: ChevronRight,
  };
  const icons = {};
  for (const [key, Component] of Object.entries(components))
    icons[key] = renderToStaticMarkup(createElement(Component));
  for (const id of [
    "whatsapp",
    "instagram",
    "discord",
    "x",
    "telegram",
    "muse",
  ])
    icons["app-" + id] = renderToStaticMarkup(
      createElement(AppIcon, { id, name: id }),
    ).replaceAll("_R_0_", "orla_" + id);
  return icons;
}

export function playerIcons() {
  const icons = {
    edit: Pencil,
    chat: MessagesSquare,
    work: BriefcaseBusiness,
    cinema: Clapperboard,
    flip: ArrowLeftRight,
    save: Save,
    done: Check,
    add: Plus,
    remove: Trash2,
    download: Download,
    video: PictureInPicture2,
    play: Play,
    pause: Pause,
    close: X,
    volume: Volume2,
    quiet: VolumeX,
    enlarge: Maximize2,
    rewind: RotateCcw,
    dock: PanelLeft,
    gear: Settings,
    settings: Settings2,
    pages: PanelsTopLeft,
    chapters: ListVideo,
    origin: ArrowUpLeft,
    resize: MoveDiagonal,
    more: ChevronDown,
    divide: Columns2,
    compact: Minimize2,
  };
  return Object.fromEntries(
    Object.entries(icons).map(([key, Icon]) => [
      key,
      renderToStaticMarkup(createElement(Icon)),
    ]),
  );
}
