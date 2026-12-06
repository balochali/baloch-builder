import {
  ArrowDownLeft,
  Banknote,
  Building2,
  CornerDownLeft,
  FileText,
  HandCoins,
  KeyRound,
  MapPin,
  Plus,
  ReceiptText,
  Search,
  UserPlus,
  Users,
  Wallet,
  type LucideIcon,
} from "lucide-react";
import type { ReactNode } from "react";
import { toneStyle, type Tone } from "@/lib/tone";
import { useEffect, useState } from "react";
import { useNavigate, useLocation } from "react-router-dom";
import { can, type Role, type Project } from "@baloch/shared";
import { api } from "@/data/api";
import { SalesDialog, AddCustomer, friendlyError } from "@/features/projects/Sales";
/** Icon and colour for each kind of search result. */
const resultLook: Record<string, { icon: LucideIcon; tone: Tone }> = {
  project: { icon: Building2, tone: "indigo" },
  unit: { icon: KeyRound, tone: "teal" },
  customer: { icon: Users, tone: "sky" },
  partner: { icon: Users, tone: "violet" },
  entry: { icon: FileText, tone: "amber" },
  land: { icon: MapPin, tone: "emerald" },
};

/** One big, coloured choice in the + Add menu. */
function AddChoice({
  icon,
  tone,
  title,
  hint,
  onClick,
}: {
  icon: ReactNode;
  tone: Tone;
  title: string;
  hint: string;
  onClick: () => void;
}) {
  return (
    <button type="button" className="ga-choice" style={toneStyle(tone)} onClick={onClick}>
      <span className="pt-icon">{icon}</span>
      <span>
        <b>{title}</b>
        <small>{hint}</small>
      </span>
    </button>
  );
}

export function GlobalActions({ role }: { role: Role }) {
  const [search, setSearch] = useState(false),
    [add, setAdd] = useState(false),
    [customer, setCustomer] = useState(false),
    [q, setQ] = useState(""),
    [results, setResults] = useState<{ id: string; kind: string; label: string; url: string }[]>(
      [],
    ),
    [projects, setProjects] = useState<Project[]>([]),
    [project, setProject] = useState(""),
    [error, setError] = useState("");
  const navigate = useNavigate();
  const location = useLocation();
  const current = location.pathname.match(/^\/projects\/([^/]+)/)?.[1];
  useEffect(() => {
    const fn = (e: globalThis.KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setSearch((v) => !v);
      }
    };
    window.addEventListener("keydown", fn);
    return () => window.removeEventListener("keydown", fn);
  }, []);
  useEffect(() => {
    if (!search) return;
    let live = true;
    const timer = setTimeout(
      () =>
        api<typeof results>(`search?q=${encodeURIComponent(q)}`)
          .then((r) => {
            if (live) setResults(r);
          })
          .catch((e) => {
            if (live) setError(friendlyError(e));
          }),
      180,
    );
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [q, search]);
  useEffect(() => {
    if (add)
      api<Project[] | { projects: Project[] }>("projects")
        .then((p) => setProjects(Array.isArray(p) ? p : p.projects))
        .catch((e) => setError(friendlyError(e)));
  }, [add]);
  function go(tab: string, action: string) {
    const id = current || project;
    if (!id) {
      setError("Choose a project first.");
      return;
    }
    navigate(`/projects/${id}/${tab}?action=${action}`);
    setAdd(false);
  }
  return (
    <>
      <button
        className="workspace-search"
        onClick={() => setSearch(true)}
        aria-label="Search workspace (Ctrl+K)"
      >
        <Search size={18} aria-hidden="true" />
        <span>
          Search <kbd>Ctrl+K</kbd>
        </span>
      </button>
      {can(role, "manageProjects") && (
        <button className="projects-primary" onClick={() => setAdd(true)}>
          + Add
        </button>
      )}
      {search && (
        <SalesDialog
          title="Search"
          subtitle="Find a project, unit, customer, partner or entry by name or number."
          icon={<Search size={18} />}
          tone="indigo"
          size="medium"
          className="ga-dialog"
          close={() => setSearch(false)}
        >
          <label className="ga-search-box">
            <Search size={18} aria-hidden />
            <input
              aria-label="Find a project, unit, customer, partner or entry"
              autoFocus
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Start typing, e.g. a customer name or unit number"
            />
            <kbd>Ctrl+K</kbd>
          </label>
          {error && <p role="alert">{error}</p>}
          {results.length > 0 && (
            <ul className="global-search-results ga-results">
              {results.map((r) => {
                const look = resultLook[r.kind] ?? { icon: FileText, tone: "slate" as Tone };
                const Icon = look.icon;
                return (
                  <li key={r.kind + r.id} style={toneStyle(look.tone)}>
                    <button
                      onClick={() => {
                        navigate(r.url);
                        setSearch(false);
                      }}
                    >
                      <span className="pt-icon">
                        <Icon size={16} aria-hidden />
                      </span>
                      <span className="ga-result-label">{r.label}</span>
                      <small>{r.kind}</small>
                      <CornerDownLeft size={14} aria-hidden className="ga-result-go" />
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
          {q.length < 2 && !results.length && (
            <p className="ga-empty">
              <Search size={20} aria-hidden />
              Type at least two letters to see matches.
            </p>
          )}
          {q.length >= 2 && !results.length && (
            <p className="ga-empty">
              <Search size={20} aria-hidden />
              No matches. Try a name or number.
            </p>
          )}
          <div className="sl-dialog-spacer" />
        </SalesDialog>
      )}
      {add && (
        <SalesDialog
          title="What do you want to add?"
          subtitle="Pick what happened. You go straight to the right form."
          icon={<Plus size={18} />}
          tone="violet"
          size="medium"
          className="ga-dialog"
          close={() => setAdd(false)}
        >
          <section className="sl-section">
            <h4>
              <b>1</b>For a project
            </h4>
            {!current ? (
              <label className="ga-project">
                Which project?
                <select value={project} onChange={(e) => setProject(e.target.value)}>
                  <option value="">Choose project</option>
                  {projects.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </label>
            ) : (
              <p className="sl-section-hint">For the project you have open.</p>
            )}
            <div className="ga-choices">
              <AddChoice
                icon={<HandCoins size={18} />}
                tone="emerald"
                title="Receive payment"
                hint="A buyer paid for a flat, shop or plot"
                onClick={() => go("sales", "receive")}
              />
              <AddChoice
                icon={<Wallet size={18} />}
                tone="teal"
                title="Pay seller"
                hint="Paying for land bought for the project"
                onClick={() => go("land", "pay-seller")}
              />
              <AddChoice
                icon={<ArrowDownLeft size={18} />}
                tone="sky"
                title="Money in"
                hint="A partner, owner or lender put money in"
                onClick={() => go("partners", "money-in")}
              />
            </div>
            {error && <p role="alert">{error}</p>}
          </section>
          <section className="sl-section">
            <h4>
              <b>2</b>Anywhere
            </h4>
            <div className="ga-choices">
              <AddChoice
                icon={<UserPlus size={18} />}
                tone="indigo"
                title="Add customer"
                hint="A buyer you can sell units or land to"
                onClick={() => {
                  setAdd(false);
                  setCustomer(true);
                }}
              />
              {can(role, "ledger") && (
                <>
                  <AddChoice
                    icon={<Banknote size={18} />}
                    tone="rose"
                    title="Spent money"
                    hint="Paid today in cash or from the bank"
                    onClick={() => {
                      setAdd(false);
                      navigate("/add-entry?type=expense");
                    }}
                  />
                  <AddChoice
                    icon={<ReceiptText size={18} />}
                    tone="amber"
                    title="Bill to pay later"
                    hint="A thekedar or supplier bill not paid yet"
                    onClick={() => {
                      setAdd(false);
                      navigate("/add-entry?type=bill");
                    }}
                  />
                </>
              )}
            </div>
          </section>
          <div className="sl-dialog-spacer" />
        </SalesDialog>
      )}
      {customer && <AddCustomer close={() => setCustomer(false)} done={() => setCustomer(false)} />}
    </>
  );
}
