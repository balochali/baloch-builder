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
      { to: "/", label: "Dashboard", icon: LayoutDashboard, permission: "projects", tabs: [] },
      {
        to: "/projects",
        label: "Projects",
        icon: Building2,
        permission: "projects",
        tabs: [],
      },
      {
        to: "/land",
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
      { to: "/add-entry", label: "Add Entry", icon: PlusCircle, permission: "ledger", tabs: [] },
      {
        to: "/bank",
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
        label: "Account List",
        icon: ListTree,
        permission: "accounts",
        tabs: [],
      },
      {
        to: "/settings",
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
