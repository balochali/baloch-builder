import { PageHero } from "@/components/PageHero";
import { ProjectOverview, BuildingSalesSummary } from "./ProjectOverview";
import { Sales } from "./Sales";
import { ProjectFunding } from "./ProjectFunding";
import { useCallback, useEffect, useState } from "react";
import { Link, NavLink, Navigate, useOutletContext, useParams } from "react-router-dom";
import { ArrowLeft, Building2, KeyRound, MapPin } from "lucide-react";
import { formatLand } from "@baloch/shared";
import { useAreaSettings } from "@/stores/areaStore";
import { projectSections as sections, toneStyle } from "./projectSections";
import { pageToneStyle } from "@/lib/tone";
import "./project-detail.css";
import { can, type Project, type Role } from "@baloch/shared";
import { api } from "@/data/api";
import { ProjectParties } from "./ProjectParties";
import { DocumentsPanel } from "@/features/money/Documents";
import "@/features/money/money.css";
import { Feasibility } from "./Feasibility";
import { ProjectWizard } from "./ProjectWizard";
import { ProjectLand } from "./ProjectLand";
import { ProjectBuilding } from "./ProjectBuilding";
import { totalLandSqft, type SiteData } from "./projectSite";
import "./projects.css";
import "./project-site.css";

export function ProjectDetail({ role }: { role: Role }) {
  const { id, tab = "overview" } = useParams();
  const setTitle = useOutletContext<((title: string | undefined) => void) | undefined>();
  const [project, setProject] = useState<Project>();
  const [error, setError] = useState("");
  const [edit, setEdit] = useState(false);
  const [site, setSite] = useState<SiteData>();
  const [siteError, setSiteError] = useState("");
  const [feasibilityPending, setFeasibilityPending] = useState(true);
  const [salesRevision, setSalesRevision] = useState(0);
  const [buildingOpened, setBuildingOpened] = useState(tab === "building");
  const updateSite = useCallback(
    (update: (site: SiteData) => SiteData) =>
      setSite((current) => (current ? update(current) : current)),
    [],
  );
  useEffect(() => {
    let active = true;
    api<SiteData>(`projects/${id}/site`)
      .then((data) => {
        if (active) setSite(data);
      })
      .catch((cause) => {
        if (active) setSiteError(String(cause));
      });
    return () => {
      active = false;
    };
  }, [id]);

  const areaSettings = useAreaSettings();
  const manage = can(role, "manageProjects");
  useEffect(() => {
    let active = true;
    api<Project>(`projects/${id}`)
      .then((result) => {
        if (active) setProject(result);
      })
      .catch((cause) => {
        if (active) setError(String(cause));
      });
    return () => {
      active = false;
    };
  }, [id]);
  const name = project?.name;
  useEffect(() => {
    setTitle?.(name);
    return () => setTitle?.(undefined);
  }, [name, setTitle]);
  const base = `/projects/${id}`;
  const section = sections.find((item) => item.slug === tab);
  if (!section) return <Navigate to={base} replace />;
  return (
    <section className="builder-projects" style={pageToneStyle(section?.tone ?? "indigo")}>
      <Link className="project-back" to="/projects">
        <ArrowLeft size={16} /> Projects
      </Link>
      {error && (
        <p role="alert" className="project-save-error">
          {error}
        </p>
      )}
      {!project ? (
        !error && <p role="status">Loading project...</p>
      ) : (
        <>
          <PageHero
            art="building"
            tone="vivid"
            icon={<Building2 size={16} />}
            eyebrow={`Project ${project.id}${project.city ? " · " + project.city : ""}`}
            title={project.name}
            actions={
              manage && (
                <button className="projects-primary" onClick={() => setEdit(true)}>
                  {project.draft ? "Resume setup" : "Edit project"}
                </button>
              )
            }
          >
            <ul className="pd-hero-facts" aria-label="Project at a glance">
              <li className="project-status">
                {project.status}
                {project.draft ? " / Draft" : ""}
              </li>
              {site && (
                <>
                  <li>
                    <MapPin size={14} aria-hidden="true" />
                    {formatLand(totalLandSqft(site.parcels), areaSettings)}
                  </li>
                  <li>
                    <Building2 size={14} aria-hidden="true" />
                    {site.building.floors.length} floors
                  </li>
                  <li>
                    <KeyRound size={14} aria-hidden="true" />
                    {site.building.units.reduce((n, u) => n + u.count, 0)} flats and shops
                  </li>
                </>
              )}
            </ul>
          </PageHero>
          <nav className="pd-tabs" aria-label="Project sections">
            {sections.map((item) => (
              <NavLink
                key={item.title}
                end
                title={item.hint}
                style={toneStyle(item.tone)}
                onClick={() => {
                  if (item.title === "Building") setBuildingOpened(true);
                }}
                to={item.slug === "overview" ? base : base + "/" + item.slug}
              >
                <span className="pd-tab-icon" aria-hidden="true">
                  <item.icon size={18} />
                </span>
                <span className="pd-tab-label">{item.title}</span>
              </NavLink>
            ))}
          </nav>
          <p className="pd-tab-intro" style={toneStyle(section.tone)}>
            <section.icon size={18} aria-hidden="true" />
            <strong>{section.title}</strong>
            <span>{section.hint}</span>
          </p>
          {tab === "sales" &&
            (can(role, "ledger") ? (
              <Sales id={project.id} manage={manage} />
            ) : (
              <p>You do not have access to sales finances.</p>
            ))}
          {tab === "overview" && (
            <ProjectOverview project={project} site={site} ledger={can(role, "ledger")} />
          )}
          {tab === "parties" &&
            (can(role, "ledger") ? (
              <ProjectParties code={project.id} />
            ) : (
              <p>You do not have access to project financial records.</p>
            ))}
          {tab === "documents" && (
            <div className="money-page">
              <DocumentsPanel
                query={"project=" + project.id}
                manage={manage}
                parcels={(site?.parcels ?? []).map((p) => ({
                  id: p.id,
                  name: p.name,
                  projectCode: project.id,
                }))}
                defaults={{ project: project.id }}
              />
            </div>
          )}
          {(tab === "partners" || tab === "transactions") &&
            (can(role, "ledger") ? (
              <ProjectFunding key={tab} id={project.id} tab={tab} manage={manage} />
            ) : (
              <p>You do not have access to project financial records.</p>
            ))}
          {["land", "building"].includes(tab) && !site && (
            <p role={siteError ? "alert" : "status"}>{siteError || "Loading project site..."}</p>
          )}
          {site && tab === "land" && (
            <ProjectLand
              project={project}
              site={site}
              manage={manage}
              ledger={can(role, "ledger")}
              onSite={updateSite}
            />
          )}
          {site && (tab === "building" || buildingOpened) && (
            <div hidden={tab !== "building"}>
              <ProjectBuilding
                salesSummary={
                  can(role, "ledger") && (
                    <BuildingSalesSummary id={project.id} building={site.building} />
                  )
                }
                project={project}
                site={site}
                manage={manage}
                onSite={updateSite}
                feasibilityPending={feasibilityPending}
                onSynced={() => setSalesRevision((v) => v + 1)}
              />
            </div>
          )}
          <div hidden={tab !== "feasibility"}>
            <Feasibility
              key={salesRevision}
              id={project.id}
              manage={manage}
              projectPartners={project.partners}
              onPendingChange={setFeasibilityPending}
            />
          </div>
          {edit && (
            <ProjectWizard
              initial={project}
              onClose={() => setEdit(false)}
              onSaved={setProject}
              onComplete={setProject}
            />
          )}
        </>
      )}
    </section>
  );
}
