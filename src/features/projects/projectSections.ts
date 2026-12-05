import {
  ArrowLeftRight,
  Building2,
  Calculator,
  FileText,
  Handshake,
  HardHat,
  KeyRound,
  LayoutDashboard,
  MapPin,
  type LucideIcon,
} from "lucide-react";

/** The colour names from the shared palette in styles/palette.css. */
export type Tone =
  "indigo" | "violet" | "emerald" | "sky" | "orange" | "rose" | "teal" | "amber" | "slate";

export type ProjectSection = {
  title: string;
  slug: string;
  icon: LucideIcon;
  tone: Tone;
  /** One plain sentence shown under the tabs so the page explains itself. */
  hint: string;
};

// Tabs follow the life of a project: plan, land, partners' money, building, spending, sales.
// Each section keeps the same colour everywhere it appears (tab, card, step).
export const projectSections: ProjectSection[] = [
  {
    title: "Overview",
    slug: "overview",
    icon: LayoutDashboard,
    tone: "indigo",
    hint: "A quick look at where this project stands and what to do next.",
  },
  {
    title: "Feasibility",
    slug: "feasibility",
    icon: Calculator,
    tone: "violet",
    hint: "Plan the costs, sales and profit before you start building.",
  },
  {
    title: "Land",
    slug: "land",
    icon: MapPin,
    tone: "emerald",
    hint: "The plots for this project, their size and what is still owed to the seller.",
  },
  {
    title: "Partners",
    slug: "partners",
    icon: Handshake,
    tone: "sky",
    hint: "Who is putting money in, how much they promised and how much they have paid.",
  },
  {
    title: "Building",
    slug: "building",
    icon: Building2,
    tone: "orange",
    hint: "The floors, flats and shops planned in the building.",
  },
  {
    title: "Spending & thekedars",
    slug: "parties",
    icon: HardHat,
    tone: "rose",
    hint: "Money spent on the site and what each thekedar or supplier is owed.",
  },
  {
    title: "Sales",
    slug: "sales",
    icon: KeyRound,
    tone: "teal",
    hint: "Flats and shops for sale, their buyers and instalments.",
  },
  {
    title: "Money in & out",
    slug: "transactions",
    icon: ArrowLeftRight,
    tone: "amber",
    hint: "Every amount that came into or went out of this project.",
  },
  {
    title: "Documents",
    slug: "documents",
    icon: FileText,
    tone: "slate",
    hint: "Agreements, receipts and other papers kept for this project.",
  },
];

export const toneOf = (slug: string): Tone =>
  projectSections.find((s) => s.slug === slug)?.tone ?? "indigo";

/** Inline style that sets the --tone colour used by the colourful components. */
export const toneStyle = (tone: Tone) =>
  ({ "--tone": `var(--c-${tone})`, "--tone-soft": `var(--c-${tone}-soft)` }) as React.CSSProperties;
