import type { RunLog } from "./runlog";
// The digest JSON contract (PRD §6, schema v1.1 as shipped).
// digests.data is stored whole; these types describe it, they never reshape it.

export type DigestKind = "daily" | "weekly";

export const TAGS = ["shift", "lesson", "technique", "debate", "landscape"] as const;
export type Tag = (typeof TAGS)[number];

export const TOPICS = ["prompting", "models", "agents", "tooling", "research", "industry"] as const;
export type Topic = (typeof TOPICS)[number];

export const ACTION_KINDS = ["none", "change", "read"] as const;

export type Action =
  | { kind: "none" }
  | {
      kind: "change";
      target: string;
      steps: string[];
      before?: string;
      after?: string;
      est_minutes?: number;
    }
  | {
      kind: "read";
      url: string;
      est_minutes?: number;
      highlights: string[];
      why_read_anyway?: string;
    };

export interface Source {
  name: string;
  url: string;
  date?: string;
}

export interface Media {
  kind: "video";
  url: string;
  thumb: string; // data URI
  minutes: number;
  channel: string;
}

/** Patch 2: a daily may attach one diagram to the item whose prose it
 *  replaces. No mode — mode belongs to the weekly's synthesis diagram. */
export interface ItemDiagram {
  alt: string;
  caption: string;
  svg: string;
}

export interface Item {
  id: string;
  tag: Tag;
  headline: string;
  why_it_matters: string;
  topic: Topic;
  tier: 1 | 1.5 | 2; // pipeline plumbing — never rendered
  convergence: number;
  primer?: { term: string; text: string[] } | null;
  media?: Media | null;
  sources: Source[];
  action: Action;
  diagram: ItemDiagram | null; // weekly: always null; daily: at most one item carries one (§4.1)
  quiz_worthy: boolean;
  /** the canonical concept a quiz-worthy item teaches — the skills map's unit (2026-10-16) */
  concept?: string | null;
  first_seen: string;
  carry_count: number;
  mastery: "unseen" | "seen" | "acted" | "verified";
}

export interface ShippedEntry {
  id?: string;
  line: string;
  action?: Action | null;
  sources: Source[];
}

export interface HeldEntry {
  id: string;
  note: string;
}

export interface Diagram {
  mode: "week" | "concept";
  concept: string | null;
  alt: string;
  caption: string;
  svg: string;
}

export interface QuizQuestion {
  item: string;
  type: "mc" | "short";
  prompt: string;
  options?: string[];
  answer: number | string | null; // mc: option index; short: graded by model
  explanation: string;
}

export interface Task {
  title: string;
  est_minutes: number;
  verifies: string[];
  steps: string[];
  keeps: string;
}

export interface Digest {
  id: string;
  type: DigestKind;
  date: string;
  items: Item[];
  shipped: ShippedEntry[];
  held: HeldEntry[];
  footer_note: string | null;
  run_log?: RunLog | string | null; // string = editions before 2026-10-16
  // weekly only
  diagram?: Diagram | null;
  quiz?: QuizQuestion[] | null;
  task?: Task | null;
}
