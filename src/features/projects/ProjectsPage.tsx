import { useEffect, useState } from "react";
import {
  ArrowRight,
  Building2,
  HardHat,
  MapPin,
  Plus,
  RefreshCw,
  Search,
  TrendingDown,
  TrendingUp,
  Wallet,
  type LucideIcon,
} from "lucide-react";
import { formatSummaryPKR } from "./feasibilityFormat";
import { toneStyle, type Tone } from "@/lib/tone";
import { can, projectStatuses, type Project, type Role } from "@baloch/shared";
import { api } from "@/data/api";
import { Link, useNavigate } from "react-router-dom";
import { Input } from "@/components/ui/input";
import { BuildingDrawing } from "./BuildingDrawing";
import { ProjectWizard } from "./ProjectWizard";
import { ProjectFigures } from "./ProjectFigures";
import "./projects.css";
import "./projects-list.css";
import { PageHero } from "@/components/PageHero";

export function ProjectsPage({ role }: { role: Role }) {
  const [projects, setProjects] = useState<Project[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("");
  const [reload, setReload] = useState(0);
  const navigate = useNavigate();
  const filtered = projects.filter(
    (project) =>
      (!status || (project.status ?? "Planning") === status) &&
      [project.name, project.id, project.city].some((value) =>
        value?.toLowerCase().includes(search.trim().toLowerCase()),
      ),
  );
  useEffect(() => {
    let active = true;
    api<Project[]>("projects")
      .then((rows) => {
        if (active) setProjects(rows);
      })
      .catch((e) => {
        if (active) setError(String(e));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [reload]);
  const [figures, setFigures] = useState<
    Record<string, { revenue?: number; costs?: number; cash?: number }>
  >({});
  useEffect(() => {
    let active = true;
    api<{ projects: { code: string; revenue?: number; costs?: number; cash?: number }[] }>(
      "dashboard",
    )
      .then((d) => {
        if (active) setFigures(Object.fromEntries(d.projects.map((p) => [p.code, p])));
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [reload]);
  const start = () => setOpen(true);
  const known = Object.keys(figures).length > 0;
  const totals = Object.values(figures).reduce<{ revenue: number; costs: number; cash: number }>(
    (t, f) => ({
      revenue: t.revenue + (f.revenue ?? 0),
      costs: t.costs + (f.costs ?? 0),
      cash: t.cash + (f.cash ?? 0),
    }),
    { revenue: 0, costs: 0, cash: 0 },
  );
  return (
    <section className="builder-projects" aria-labelledby="projects-heading">
      <PageHero
        art="photo"
        headingId="projects-heading"
        icon={<HardHat size={16} />}
        eyebrow="All your developments"
        title="Projects"
        description="Every building you are planning, building or selling. Open a project to see its land, building, partners and sales."
        actions={
          can(role, "manageProjects") && (
            <button className="projects-primary" onClick={start} disabled={loading}>
              <Plus size={18} /> New project
            </button>
          )
        }
      />
      {!loading && !error && projects.length > 0 && (
        <div className="pl-summary">
          <SummaryTile
            tone="violet"
            icon={Building2}
            label="Projects"
            value={String(projects.length)}
            note={projectStatuses
              .map(
                (s) => [s, projects.filter((p) => (p.status ?? "Planning") === s).length] as const,
              )
              .filter(([, n]) => n > 0)
              .map(([s, n]) => `${n} ${s.toLowerCase()}`)
              .join(" · ")}
          />
          <SummaryTile
            tone="emerald"
            icon={TrendingUp}
            label="Income so far"
            value={known ? formatSummaryPKR(totals.revenue) : "—"}
            note="Money earned from sales, all projects"
          />
          <SummaryTile
            tone="orange"
            icon={TrendingDown}
            label="Costs so far"
            value={known ? formatSummaryPKR(totals.costs) : "—"}
            note="Money spent on all projects"
          />
          <SummaryTile
            tone="sky"
            icon={Wallet}
            label="Cash and bank in projects"
            value={known ? formatSummaryPKR(totals.cash) : "—"}
            note="Project money in your accounts now"
          />
        </div>
      )}
      <div className="pl-toolbar">
        <h2 id="projects-list-heading">
          Your projects <span>{loading ? "—" : projects.length}</span>
        </h2>
        {!loading && !error && projects.length > 0 && (
          <div className="pl-filters">
            <label className="pl-search">
              <Search size={16} aria-hidden="true" />
              <span className="sr-only">Search projects</span>
              <Input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search by name, ID or city"
              />
            </label>
            <div className="pl-chips" role="group" aria-label="Status">
              {["", ...projectStatuses].map((value) => (
                <button
                  key={value || "all"}
                  type="button"
                  aria-pressed={status === value}
                  onClick={() => setStatus(value)}
                >
                  {value || "All"}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
      {loading ? (
        <div className="projects-loading" role="status">
          Loading your projects…
        </div>
      ) : error ? (
        <div className="projects-empty">
          <p role="alert">{error}</p>
          <button
            className="projects-secondary"
            onClick={() => {
              setLoading(true);
              setError("");
              setReload((v) => v + 1);
            }}
          >
            <RefreshCw size={16} /> Try again
          </button>
        </div>
      ) : projects.length && !filtered.length ? (
        <div className="projects-empty">No projects match your filters.</div>
      ) : projects.length ? (
        <div className="pl-grid">
          {filtered.map((project, index) => (
            <Link
              className="pl-card"
              key={project.id}
              to={`/projects/${project.id}`}
              style={toneStyle(cardTones[index % cardTones.length])}
            >
              <div className={`pl-card-art project-card-art project-card-art-${index % 4}`}>
                <span className="project-draft-badge">
                  {project.status ?? "Planning"}
                  {project.draft ? " · Draft" : ""}
                </span>
                <BuildingDrawing variant={index} />
              </div>
              <div className="pl-card-body">
                <h3>{project.name}</h3>
                <ul className="pl-card-facts">
                  <li>{project.id}</li>
                  <li>
                    <Building2 size={13} aria-hidden="true" /> {project.type ?? "Type not set"}
                  </li>
                  <li>
                    <MapPin size={13} aria-hidden="true" /> {project.city || "City not set"}
                  </li>
                </ul>
                <ProjectFigures {...figures[project.id]} />
                <span className="pl-card-open">
                  Open project <ArrowRight size={15} aria-hidden="true" />
                </span>
              </div>
            </Link>
          ))}
          {can(role, "manageProjects") && !search && !status && (
            <button type="button" className="pl-card pl-card-new" onClick={start}>
              <span className="pl-card-new-icon" aria-hidden="true">
                <Plus size={26} />
              </span>
              <strong>Start a new project</strong>
              <span>Give it a name, then add land, partners and the building step by step.</span>
            </button>
          )}
        </div>
      ) : (
        <div className="projects-empty projects-empty-layout">
          <div className="projects-empty-copy">
            <span className="projects-empty-icon">
              <Building2 size={32} strokeWidth={1.4} />
            </span>
            <h3>A blank canvas for your next landmark.</h3>
            <p>
              {can(role, "manageProjects")
                ? "Create your first project. Start with a name — we’ll build from there."
                : "Your saved projects will appear here once an administrator creates them."}
            </p>
            {can(role, "manageProjects") && (
              <button className="projects-secondary" onClick={start}>
                <Plus size={17} /> Create your first project
              </button>
            )}
          </div>
          <div className="projects-empty-plan" aria-hidden="true">
            <BuildingDrawing variant={1} />
            <span>01 / CONCEPT STUDY</span>
          </div>
        </div>
      )}
      {open && (
        <ProjectWizard
          onClose={() => setOpen(false)}
          onSaved={(project) => {
            setProjects((rows) =>
              rows.some((row) => row.id === project.id)
                ? rows.map((row) => (row.id === project.id ? project : row))
                : [project, ...rows],
            );
          }}
          onComplete={(project) => navigate(`/projects/${project.id}`)}
        />
      )}
    </section>
  );
}

const cardTones: Tone[] = ["violet", "teal", "orange", "sky"];

function SummaryTile({
  tone,
  icon: Icon,
  label,
  value,
  note,
}: {
  tone: Tone;
  icon: LucideIcon;
  label: string;
  value: string;
  note: string;
}) {
  return (
    <div className="pl-tile" style={toneStyle(tone)}>
      <span className="pl-tile-icon" aria-hidden="true">
        <Icon size={20} />
      </span>
      <span>
        <small>{label}</small>
        <strong>{value}</strong>
        <em>{note}</em>
      </span>
    </div>
  );
}
