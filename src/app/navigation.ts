import type { Tone } from "@/lib/tone";
import {
  LayoutDashboard,
  Building2,
  MapPin,
  Users,
  PlusCircle,
  BookOpen,
  Landmark,
  Wallet,
  Contact,
  ChartColumn,
  ListTree,
  Settings,
} from "lucide-react";
/**
 * The sidebar. Groups follow the business: the projects you build, the money that
 * moves, the people involved, your own money, and setup.
 */
export const navigation = [
  {
    label: "PROJECTS",
    items: [
      {
        to: "/",
        tone: "indigo" as Tone,
        label: "Dashboard",
        icon: LayoutDashboard,
        permission: "projects",
        tabs: [],
      },
      {
        to: "/projects",
        tone: "violet" as Tone,
        label: "Projects",
        icon: Building2,
        permission: "projects",
        tabs: [],
      },
      {
        to: "/land",
        tone: "emerald" as Tone,
        label: "All Land",
        icon: MapPin,
        permission: "projects",
        tabs: [
          { label: "Land List", slug: "land-list" },
          { label: "Purchases & Payments", slug: "purchases-payments" },
          { label: "Documents", slug: "documents" },
        ],
      },
    ],
  },
  {
    label: "MONEY",
    items: [
      {
        to: "/add-entry",
        tone: "orange" as Tone,
        label: "Add Entry",
        icon: PlusCircle,
        permission: "ledger",
        tabs: [],
      },
      {
        to: "/bank",
        tone: "cyan" as Tone,
        label: "Bank & Cash",
        icon: Landmark,
        permission: "ledger",
        tabs: [
          { label: "Business", slug: "builder" },
          { label: "Personal", slug: "personal" },
          { label: "Moves between accounts", slug: "transfers" },
        ],
      },
      {
        to: "/ledger",
        tone: "amber" as Tone,
        label: "All Entries",
        icon: BookOpen,
        permission: "ledger",
        tabs: [
          { label: "Cash", slug: "cash" },
          { label: "Bank", slug: "bank" },
          { label: "By account", slug: "all-accounts" },
          { label: "Entry by entry", slug: "journal" },
        ],
      },
      {
        to: "/reports",
        tone: "teal" as Tone,
        label: "Reports",
        icon: ChartColumn,
        permission: "ledger",
        tabs: [
          { label: "Account totals", slug: "trial-balance" },
          { label: "Profit & Loss", slug: "profit-loss" },
          { label: "What we own & owe", slug: "balance-sheet" },
          { label: "By Project", slug: "by-project" },
        ],
      },
    ],
  },
  {
    label: "PEOPLE",
    items: [
      {
        to: "/partners",
        tone: "sky" as Tone,
        label: "Partners",
        icon: Users,
        permission: "ledger",
        tabs: [
          { label: "Partner List", slug: "partner-list" },
          { label: "Money Put In", slug: "investments" },
          { label: "Profit Share", slug: "profit-share" },
          { label: "Statement", slug: "statement" },
        ],
      },
      {
        to: "/parties",
        tone: "rose" as Tone,
        label: "Buyers & Suppliers",
        icon: Contact,
        permission: "ledger",
        tabs: [
          { label: "Buyers", slug: "clients" },
          { label: "Suppliers", slug: "suppliers" },
          { label: "Thekedars", slug: "contractors" },
        ],
      },
    ],
  },
  {
    label: "MY OWN MONEY",
    items: [
      {
        to: "/personal",
        tone: "pink" as Tone,
        label: "Personal",
        icon: Wallet,
        permission: "personal",
        tabs: [
          { label: "Spending", slug: "expenses" },
          { label: "Money In", slug: "deposits" },
          { label: "Udhaar", slug: "udhaar" },
          { label: "Summary", slug: "summary" },
        ],
      },
    ],
  },
  {
    label: "SETUP",
    items: [
      {
        to: "/accounts",
        tone: "violet" as Tone,
        label: "Account List",
        icon: ListTree,
        permission: "accounts",
        tabs: [],
      },
      {
        to: "/settings",
        tone: "indigo" as Tone,
        label: "Settings",
        icon: Settings,
        permission: "projects",
        tabs: [
          { label: "Profile", slug: "profile" },
          { label: "Password", slug: "password" },
          { label: "Users", slug: "users" },
          { label: "Closing", slug: "closing" },
          { label: "Backup", slug: "backup" },
          { label: "Preferences", slug: "preferences" },
        ],
      },
    ],
  },
] as const;
