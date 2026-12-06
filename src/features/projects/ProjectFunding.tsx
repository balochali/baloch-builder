import { formatDate } from "@/lib/dates";
import { Link, useSearchParams } from "react-router-dom";
import { useEffect, useState, type FormEvent } from "react";
import { feasibilitySchema, type MasterPartner, type MoneyEntry } from "@baloch/shared";
import { SalesDialog } from "./Sales";
import { toneStyle } from "@/lib/tone";
import { Input } from "@/components/ui/input";
import { api } from "@/data/api";
import { calculateFeasibility } from "./feasibilityCalc";
import { formatPercent } from "./feasibilityFormat";
import {
  ArrowDownLeft,
  ArrowUpRight,
  Ban,
  FileText,
  Plus,
  UserPlus,
  Users,
  Wallet,
} from "lucide-react";
import { FundingTable, JournalTable, Metrics, Money, downloadFundingFile } from "./FundingUI";
import {
  FundingSummary,
  PartnerCard,
  PartnersEmpty,
  ProfitSplit,
  type PartnerRow,
} from "./PartnerCards";
import {
  balance,
  bankLabel,
  commitmentFigures,
  isFunding,
  loanOutstanding,
  partnerTotals,
  payoutLabels,
  sum,
  validLines,
} from "./fundingView";
import { MoneyEntryForm, type FundingData } from "./MoneyEntryForm";
import { PartnerEditor } from "./PartnersMaster";

const sections = ["Partners", "Money in", "Money out"] as const;
const inflowLabels: Record<string, string> = {
  partner: "Partner",
  owner: "Owner",
  loan: "Loan",
  customer_booking: "Customer booking",
};
function direct(entry: MoneyEntry) {
  return "receivedInto" in entry.data && entry.data.receivedInto === "direct_payment";
}
function Statement({
  sheet,
  partner,
  close,
}: {
  sheet: FundingData;
  partner: FundingData["partners"][number];
  close: () => void;
}) {
  const rows = validLines(sheet.lines).filter(
    (l) => l.partnerId === partner.id && ["3000", "3100"].includes(l.accountCode),
  );
  let running = 0;
  const statementRows = [];
  for (const row of rows) {
    if (row.accountCode === "3000") running += row.credit - row.debit;
    statementRows.push({ row, running });
  }
  const paidIn = rows.reduce((s, r) => s + (r.credit || 0), 0);
  const paidOut = rows.reduce((s, r) => s + (r.debit || 0), 0);
  return (
    <SalesDialog
      title={`${partner.name} statement`}
      subtitle="Money this partner put in and took out on this project. The last column is what they still have in it."
      icon={<FileText size={18} />}
      tone="sky"
      className="funding-statement"
      close={close}
    >
      <div className="bk-statement">
        <div className="bk-statement-boxes">
          <div style={toneStyle("emerald")}>
            <ArrowDownLeft size={16} aria-hidden />
            <span>Put in</span>
            <b>
              <Money value={paidIn} />
            </b>
          </div>
          <div style={toneStyle("rose")}>
            <ArrowUpRight size={16} aria-hidden />
            <span>Taken out</span>
            <b>
              <Money value={paidOut} />
            </b>
          </div>
          <div style={toneStyle("indigo")}>
            <Wallet size={16} aria-hidden />
            <span>Still in the project</span>
            <b>
              <Money
                value={statementRows.length ? statementRows[statementRows.length - 1].running : 0}
              />
            </b>
          </div>
        </div>
        {!rows.length ? (
          <p className="sl-empty-note">No money entries yet.</p>
        ) : (
          <FundingTable
            headers={["Date", "Entry no.", "Details", "Money in", "Money out", "Running capital"]}
          >
            {statementRows.map(({ row, running }) => {
              return (
                <tr key={row.id}>
                  <td>{formatDate(row.date)}</td>
                  <td>{row.voucherId}</td>
                  <td>{row.narration}</td>
                  <td className="funding-numeric">
                    {row.credit ? <Money value={row.credit} /> : "—"}
                  </td>
                  <td className="funding-numeric">
                    {row.debit ? <Money value={row.debit} /> : "—"}
                  </td>
                  <td className="funding-numeric">
                    <Money value={running} />
                  </td>
                </tr>
              );
            })}
          </FundingTable>
        )}
      </div>
    </SalesDialog>
  );
}

export function ProjectFunding({
  id,
  tab,
  manage,
}: {
  id: string;
  tab: "partners" | "transactions";
  manage: boolean;
}) {
  const endpoint = `projects/${id}/funding`;
  const [sheet, setSheet] = useState<FundingData>();
  const [error, setError] = useState("");
  const [reload, setReload] = useState(0);
  const [search] = useSearchParams();
  const [section, setSection] = useState<(typeof sections)[number]>(
    search.get("section") === "money-in" || search.get("action") === "money-in"
      ? "Money in"
      : search.get("action") === "money-out"
        ? "Money out"
        : "Partners",
  );
  const [entryForm, setEntryForm] = useState<
    { direction: "in" | "out"; entry?: MoneyEntry } | undefined
  >(
    search.get("action") === "money-in"
      ? { direction: "in" }
      : search.get("action") === "money-out"
        ? { direction: "out" }
        : undefined,
  );
  const [statement, setStatement] = useState<FundingData["partners"][number]>();
  const [link, setLink] = useState(false);
  const [partnerId, setPartnerId] = useState("");
  const [quick, setQuick] = useState(false);
  const [voiding, setVoiding] = useState<MoneyEntry>();
  const [busy, setBusy] = useState(false);
  const [dialogError, setDialogError] = useState("");
  const refresh = () => setReload((value) => value + 1);
  useEffect(() => {
    let active = true;
    api<FundingData>(endpoint)
      .then((value) => {
        if (active) {
          setSheet(value);
          setError("");
        }
      })
      .catch((cause) => {
        if (active) setError(String(cause));
      });
    return () => {
      active = false;
    };
  }, [endpoint, reload]);
  async function linkPartner(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || !partnerId) return;
    setBusy(true);
    setDialogError("");
    try {
      await api(endpoint + "/partners", "POST", { partnerId });
      setLink(false);
      refresh();
    } catch (cause) {
      setDialogError(String(cause));
    } finally {
      setBusy(false);
    }
  }
  async function voidEntry(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!voiding || busy) return;
    const reason = String(new FormData(event.currentTarget).get("reason") ?? "").trim();
    if (!reason) {
      setDialogError("Enter a reason.");
      return;
    }
    setBusy(true);
    setDialogError("");
    try {
      await api(endpoint + `/${voiding.id}/void`, "POST", { reason });
      setVoiding(undefined);
      refresh();
    } catch (cause) {
      setDialogError(String(cause));
    } finally {
      setBusy(false);
    }
  }
  function addPartner(partner: MasterPartner) {
    setSheet((current) =>
      current ? { ...current, partners: [...current.partners, partner] } : current,
    );
    setPartnerId(partner.id);
  }
  if (!sheet)
    return <p role={error ? "alert" : "status"}>{error || "Loading project funding..."}</p>;
  if (tab === "transactions")
    return (
      <>
        {error && <p role="alert">{error}</p>}
        <JournalTable
          lines={
            search.get("voucher")
              ? sheet.lines.filter((line) => line.voucherId === search.get("voucher"))
              : sheet.lines
          }
          actions={
            manage ? (
              <>
                <Link
                  className="projects-secondary"
                  to={`/projects/${id}/partners?action=money-out`}
                >
                  <ArrowUpRight size={16} /> Record money out
                </Link>
                <Link className="projects-primary" to={`/projects/${id}/partners?action=money-in`}>
                  <ArrowDownLeft size={16} /> Record money in
                </Link>
              </>
            ) : undefined
          }
          emptyAction={
            manage ? (
              <Link className="projects-primary" to={`/projects/${id}/partners?section=money-in`}>
                Record funding
              </Link>
            ) : undefined
          }
        />
      </>
    );

  const parsed = sheet.plan ? feasibilitySchema.safeParse(sheet.plan) : undefined;
  const plan = parsed?.success ? parsed.data : null;
  const forecast = plan ? calculateFeasibility(plan) : null;
  const active = validLines(sheet.lines);
  const totals = partnerTotals(active);
  const committed = sum(plan?.partners.map((p) => p.capital) ?? []);
  const planPartner = (id: string, name: string) =>
    plan?.partners
      .map((row, i) => ({ row, i }))
      .filter(
        ({ row }) =>
          row.partnerId === id ||
          (!row.partnerId && row.name.trim().toLowerCase() === name.trim().toLowerCase()),
      ) ?? [];
  const linked = sheet.partners.filter(
    (p) =>
      sheet.links.includes(p.id) ||
      active.some((l) => l.partnerId === p.id) ||
      planPartner(p.id, p.name).length,
  );
  const pendingByPartner = linked.map((partner) => {
    const planned = planPartner(partner.id, partner.name);
    return commitmentFigures(
      planned.length ? sum(planned.map(({ row }) => row.capital)) : null,
      partnerTotals(active, partner.id).contributed,
    );
  });
  const direction = section === "Money in" ? "in" : "out";
  const entries = sheet.entries.filter((entry) => entry.direction === direction);
  const posted = entries.filter((entry) => entry.status === "posted");
  const voided = entries.filter((entry) => entry.status === "void");
  function entryName(entry: MoneyEntry) {
    const partner = sheet!.partners.find((p) => p.id === entry.data.partnerId);
    if (partner) return partner.name;
    if (isFunding(entry))
      return sheet!.lenders.find((l) => l.id === entry.data.lenderPartyId)?.name ?? "—";
    return sheet!.lines.find((l) => l.voucherId === entry.voucherId && l.party)?.party ?? "—";
  }
  function entryTable(rows: MoneyEntry[]) {
    const inflow = direction === "in";
    const headers = [
      "Date",
      inflow ? "Source type" : "Kind",
      inflow ? "Source name" : "Paid to",
      "Amount",
      ...(inflow ? ["Purpose"] : []),
      inflow ? "Received into" : "Paid from",
      "Reference",
      "Status",
      "Actions",
    ];
    return (
      <FundingTable headers={headers}>
        {rows.map((entry) => (
          <tr key={entry.id} className={entry.status === "void" ? "funding-void" : undefined}>
            <td>{formatDate(entry.data.date)}</td>
            <td>
              {isFunding(entry)
                ? (inflowLabels[entry.data.sourceType] ?? entry.data.sourceType)
                : payoutLabels[
                    (entry.data as MoneyEntry["data"] & { kind: keyof typeof payoutLabels }).kind
                  ]}
            </td>
            <td>{entryName(entry)}</td>
            <td className="funding-numeric">
              <Money value={entry.data.amount} />
            </td>
            {inflow && <td>{isFunding(entry) ? entry.data.purpose : "—"}</td>}
            <td>{direct(entry) ? "Paid directly" : bankLabel(entry.data.account)}</td>
            <td>{entry.data.refNo || "—"}</td>
            <td>
              <span className="project-status">
                {entry.status === "void" ? "Cancelled" : direct(entry) ? "Paid directly" : "Saved"}
              </span>
            </td>
            <td>
              <div className="funding-actions">
                {entry.attachmentId && (
                  <button
                    className="projects-secondary"
                    onClick={() =>
                      void downloadFundingFile(`projects/${id}/files/${entry.attachmentId}`).catch(
                        (cause) => setError(String(cause)),
                      )
                    }
                  >
                    Attachment
                  </button>
                )}
                {manage && entry.status === "posted" && !direct(entry) && (
                  <>
                    <button
                      className="projects-secondary"
                      onClick={() => setEntryForm({ direction, entry })}
                    >
                      Edit
                    </button>
                    <button
                      className="projects-secondary"
                      onClick={() => {
                        setVoiding(entry);
                        setDialogError("");
                      }}
                    >
                      Cancel entry
                    </button>
                  </>
                )}
              </div>
            </td>
          </tr>
        ))}
      </FundingTable>
    );
  }
  const loans = sheet.entries.filter(
    (entry) => entry.status === "posted" && isFunding(entry) && entry.data.sourceType === "loan",
  );
  const inflows = posted.filter(isFunding);
  const rows: PartnerRow[] = linked.map((partner) => {
    const expected = planPartner(partner.id, partner.name);
    const share = expected.length ? sum(expected.map(({ i }) => forecast!.returns[i].share)) : null;
    const capital = expected.length ? sum(expected.map(({ row }) => row.capital)) : null;
    const actual = partnerTotals(active, partner.id);
    const { pending, extra } = commitmentFigures(capital, actual.contributed);
    return {
      partner,
      share,
      committed: capital,
      contributed: actual.contributed,
      returned: actual.returned,
      profit: actual.profit,
      pending,
      extra,
      worst: forecast && share !== null ? (forecast.profit.worst * share) / 100 : null,
      best: forecast && share !== null ? (forecast.profit.best * share) / 100 : null,
    };
  });
  const openLink = () => {
    setLink(true);
    setPartnerId("");
    setDialogError("");
  };
  const sectionIcons = { Partners: Users, "Money in": ArrowDownLeft, "Money out": ArrowUpRight };
  return (
    <section className="project-site pt-page">
      <div className="pt-head">
        <div>
          <h2>Partners & funding</h2>
          <p>Who put money into this project, what they promised, and what they get back.</p>
        </div>
        {manage && (
          <button className="projects-primary" onClick={openLink}>
            <Plus size={16} /> Add partner to project
          </button>
        )}
      </div>
      {error && (
        <p role="alert" className="project-save-error">
          {error}
        </p>
      )}
      <FundingSummary
        id={id}
        partners={linked.length}
        planned={rows.filter((row) => row.committed !== null).length}
        committed={committed}
        contributed={totals.contributed}
        pending={
          pendingByPartner.length ? sum(pendingByPartner.map((row) => row.pending ?? 0)) : null
        }
        extra={pendingByPartner.length ? sum(pendingByPartner.map((row) => row.extra ?? 0)) : null}
        returned={totals.returned}
        loans={-balance(active, "2300")}
        advances={-balance(active, "2200")}
        available={balance(active, "1000") + balance(active, "1010")}
      />
      <div className="funding-pills pt-pills" aria-label="Funding sections">
        {sections.map((name) => {
          const Icon = sectionIcons[name];
          return (
            <button
              className="projects-secondary"
              aria-pressed={name === section}
              key={name}
              onClick={() => setSection(name)}
            >
              <Icon size={16} /> {name}
            </button>
          );
        })}
      </div>
      {section === "Partners" ? (
        !linked.length ? (
          <PartnersEmpty manage={manage} onAdd={openLink} />
        ) : (
          <>
            <ProfitSplit rows={rows} />
            <div className="pt-cards">
              {rows.map((row, index) => (
                <PartnerCard
                  key={row.partner.id}
                  row={row}
                  index={index}
                  manage={manage}
                  onStatement={() => setStatement(linked[index])}
                  onRecord={() => {
                    setSection("Money in");
                    setEntryForm({ direction: "in" });
                  }}
                />
              ))}
            </div>
            <p className="pt-tip">Open a partner’s statement to see every payment in and out.</p>
          </>
        )
      ) : (
        <section className="pt-panel">
          <div className="pt-panel-head">
            <span className="pt-icon">
              {direction === "in" ? <ArrowDownLeft size={18} /> : <ArrowUpRight size={18} />}
            </span>
            <div>
              <h3>{section}</h3>
              <p>
                {direction === "in"
                  ? "Money that came into the project from partners, the owner, loans or buyers."
                  : "Money the project paid back: capital, profit shares and loan repayments."}
              </p>
            </div>
            {manage && (
              <button className="projects-primary" onClick={() => setEntryForm({ direction })}>
                <Plus size={16} /> Add money {direction}
              </button>
            )}
          </div>
          {posted.length ? (
            entryTable(posted)
          ) : (
            <p className="pt-empty-line">No money {direction} recorded yet.</p>
          )}
          {direction === "in" && inflows.length > 0 && (
            <div className="funding-footer">
              <Metrics
                values={["partner", "owner", "loan"].map((type) => [
                  inflowLabels[type],
                  <Money
                    value={sum(
                      inflows.filter((e) => e.data.sourceType === type).map((e) => e.data.amount),
                    )}
                  />,
                ])}
              />
              <Metrics
                values={["Land", "Construction", "General"].map((purpose) => [
                  purpose,
                  <Money
                    value={sum(
                      inflows.filter((e) => e.data.purpose === purpose).map((e) => e.data.amount),
                    )}
                  />,
                ])}
              />
            </div>
          )}
          {direction === "in" && loans.length > 0 && (
            <>
              <h3 className="pt-sub-title">Loans</h3>
              <FundingTable
                headers={[
                  "Lender",
                  "Loan type",
                  "Principal",
                  "Still to repay",
                  "Annual markup",
                  "Due date",
                ]}
              >
                {loans.filter(isFunding).map((loan) => (
                  <tr key={loan.id}>
                    <td>{entryName(loan)}</td>
                    <td>{loan.data.loanTerms?.loanType ?? "—"}</td>
                    <td className="funding-numeric">
                      <Money value={loan.data.amount} />
                    </td>
                    <td className="funding-numeric">
                      <Money
                        value={loanOutstanding(
                          sheet.entries,
                          sheet.lines,
                          loan.data.loanKey ?? loan.id,
                        )}
                      />
                    </td>
                    <td>{formatPercent(loan.data.loanTerms?.markupPercent ?? null)}</td>
                    <td>{loan.data.loanTerms?.dueDate || "—"}</td>
                  </tr>
                ))}
              </FundingTable>
            </>
          )}
          {voided.length > 0 && (
            <details className="funding-details">
              <summary>Cancelled entries ({voided.length})</summary>
              {entryTable(voided)}
            </details>
          )}
        </section>
      )}
      {entryForm && (
        <MoneyEntryForm
          endpoint={endpoint}
          direction={entryForm.direction}
          entry={entryForm.entry}
          sheet={sheet}
          close={() => setEntryForm(undefined)}
          onSaved={refresh}
          onLender={(lender) =>
            setSheet((current) =>
              current ? { ...current, lenders: [...current.lenders, lender] } : current,
            )
          }
        />
      )}
      {statement && (
        <Statement sheet={sheet} partner={statement} close={() => setStatement(undefined)} />
      )}
      {link && (
        <SalesDialog
          title="Add partner to project"
          subtitle="Pick someone from your partner list, or add a new person first."
          icon={<UserPlus size={18} />}
          tone="sky"
          size="small"
          close={() => {
            if (!busy) setLink(false);
          }}
        >
          <form onSubmit={linkPartner}>
            <label>
              Partner
              <select
                value={partnerId}
                onChange={(event) => setPartnerId(event.target.value)}
                required
              >
                <option value="">Select partner</option>
                {sheet.partners
                  .filter((p) => p.status === "Active" && !linked.some((l) => l.id === p.id))
                  .map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
              </select>
            </label>
            {dialogError && <p role="alert">{dialogError}</p>}
            <div className="project-modal-actions">
              <button
                type="button"
                className="projects-secondary"
                disabled={busy}
                onClick={() => setQuick(true)}
              >
                Quick-add partner
              </button>
              <button className="projects-primary" disabled={busy || !partnerId}>
                Add to project
              </button>
            </div>
          </form>
        </SalesDialog>
      )}
      {quick && <PartnerEditor close={() => setQuick(false)} onSaved={addPartner} />}
      {voiding && (
        <SalesDialog
          title={`Cancel entry ${voiding.voucherId}`}
          subtitle="The money is put back as if it never happened. The entry stays in the history, crossed out."
          icon={<Ban size={18} />}
          tone="rose"
          size="small"
          close={() => {
            if (!busy) setVoiding(undefined);
          }}
        >
          <form onSubmit={voidEntry}>
            <label>
              Reason
              <Input name="reason" required autoFocus maxLength={250} />
            </label>
            {dialogError && <p role="alert">{dialogError}</p>}
            <div className="project-modal-actions">
              <button
                type="button"
                className="projects-secondary"
                disabled={busy}
                onClick={() => setVoiding(undefined)}
              >
                Keep it
              </button>
              <button className="projects-primary sl-danger-fill" disabled={busy}>
                Cancel this entry
              </button>
            </div>
          </form>
        </SalesDialog>
      )}
    </section>
  );
}
