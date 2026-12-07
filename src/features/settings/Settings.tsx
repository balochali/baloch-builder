import {
  BadgeCheck,
  Building2,
  Calculator,
  CalendarCheck,
  CalendarClock,
  CheckCircle2,
  Circle,
  HardHat,
  Hash,
  Lock,
  LockOpen,
  Mail,
  MapPin,
  Monitor,
  Moon,
  Pencil,
  Phone,
  Ruler,
  Settings as SettingsIcon,
  ShieldCheck,
  Store,
  Sun,
  User as UserIcon,
  UserPlus,
  Users as UsersIcon,
} from "lucide-react";
import { useState, type ReactNode } from "react";
import {
  can,
  conversionLine,
  formatLand,
  landUnits,
  roles,
  type AreaSettings,
  type LandUnit,
  type Role,
} from "@baloch/shared";
import { useAreaSettings, useAreaStore } from "@/stores/areaStore";
import { api } from "@/data/api";
import { formatDate } from "@/lib/dates";
import { toneStyle, type Tone } from "@/lib/tone";
import { ChangePassword } from "@/features/auth/ChangePassword";
import { DesktopData } from "./DesktopData";
import { BackupBoxes, DriveBackup, type DriveStatus } from "./DriveBackup";
import { Footer, Section, SalesDialog, friendlyError } from "@/features/projects/Sales";
import { Tile } from "@/features/projects/PartnerCards";
import { applyTheme, useThemeStore } from "@/stores/themeStore";
import { PageHeader, SectionTabs, useApi } from "@/features/money/MoneyUI";
import "@/features/projects/partners-look.css";
import "@/features/projects/sales-look.css";
import "./settings-look.css";

export type SettingsTab = "profile" | "password" | "users" | "closing" | "backup" | "preferences";
type Company = {
  profile: {
    companyName: string;
    administratorName: string;
    address: string;
    phone: string;
    email: string;
    taxNumber: string;
  };
  lockDate: string | null;
};
type User = {
  id: string;
  username: string;
  email: string;
  role: Role;
  active: boolean;
  twoFactor: boolean;
  createdAt: string;
};
const roleLabels: Record<Role, string> = {
  admin: "Administrator (everything)",
  accountant: "Accountant (books, entries, reports)",
  sales: "Sales (projects only)",
  construction: "Construction (projects only)",
};
const roleInfo: Record<Role, { name: string; tone: Tone; icon: ReactNode; does: string }> = {
  admin: {
    name: "Administrator",
    tone: "violet",
    icon: <ShieldCheck size={18} />,
    does: "Everything: projects, money, people, users, backups and settings.",
  },
  accountant: {
    name: "Accountant",
    tone: "teal",
    icon: <Calculator size={18} />,
    does: "Money entries, accounts, reports and closing the books.",
  },
  sales: {
    name: "Sales",
    tone: "amber",
    icon: <Store size={18} />,
    does: "Projects only: units, buyers and instalments. No company money.",
  },
  construction: {
    name: "Construction",
    tone: "orange",
    icon: <HardHat size={18} />,
    does: "Projects only: building work and spending. No company money.",
  },
};
const initials = (name: string) =>
  name
    .split(/[\s._-]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join("") || "?";

/** A white panel with a coloured top line, an icon, a title and a one-line explanation. */
export function Panel({
  tone,
  icon,
  title,
  hint,
  action,
  className = "",
  children,
}: {
  tone: Tone;
  icon: ReactNode;
  title: string;
  hint?: ReactNode;
  action?: ReactNode;
  className?: string;
  children: ReactNode;
}) {
  return (
    <section className={"pt-panel st-panel " + className} style={toneStyle(tone)}>
      <div className="pt-panel-head">
        <span className="pt-icon">{icon}</span>
        <div>
          <h2>{title}</h2>
          {hint && <p>{hint}</p>}
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}

/** A labelled text box with an icon inside it. */
export function SField({
  label,
  icon,
  value,
  onChange,
  type = "text",
  placeholder,
  hint,
  wide = false,
}: {
  label: string;
  icon: ReactNode;
  value: string;
  onChange: (v: string) => void;
  type?: string;
  placeholder?: string;
  hint?: string;
  wide?: boolean;
}) {
  return (
    <label className={"st-field" + (wide ? " st-wide" : "")}>
      <span className="st-label">{label}</span>
      <span className="st-input">
        {icon}
        <input
          type={type}
          value={value}
          placeholder={placeholder}
          onChange={(e) => onChange(e.target.value)}
        />
      </span>
      {hint && <small>{hint}</small>}
    </label>
  );
}

/** A row of big buttons where exactly one is chosen. */
export function Choices<T extends string>({
  label,
  value,
  onChange,
  options,
  disabled = false,
  columns,
}: {
  label: string;
  value: T;
  onChange: (v: T) => void;
  options: { value: T; title: string; hint?: string; icon?: ReactNode; tone?: Tone }[];
  disabled?: boolean;
  columns?: number;
}) {
  return (
    <div
      className="st-choices"
      role="radiogroup"
      aria-label={label}
      style={columns ? { gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` } : undefined}
    >
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={value === o.value}
          disabled={disabled}
          style={o.tone ? toneStyle(o.tone) : undefined}
          onClick={() => onChange(o.value)}
        >
          {o.icon && <span className="st-choice-icon">{o.icon}</span>}
          <span className="st-choice-text">
            <b>{o.title}</b>
            {o.hint && <small>{o.hint}</small>}
          </span>
          {value === o.value ? (
            <CheckCircle2 size={18} className="st-choice-tick" aria-hidden />
          ) : (
            <Circle size={18} className="st-choice-tick" aria-hidden />
          )}
        </button>
      ))}
    </div>
  );
}

/** A short numbered list that explains how something works. */
export function Steps({ items }: { items: ReactNode[] }) {
  return (
    <ol className="st-steps">
      {items.map((item, i) => (
        <li key={i}>
          <b>{i + 1}</b>
          <span>{item}</span>
        </li>
      ))}
    </ol>
  );
}

function Notice({ text }: { text: string }) {
  if (!text) return null;
  const bad = !/saved|closed|reopened/i.test(text);
  return (
    <p role="status" className={"st-notice" + (bad ? " is-bad" : "")}>
      {bad ? null : <BadgeCheck size={16} aria-hidden />}
      {text}
    </p>
  );
}

function Loading({ error, what = "Loading…" }: { error?: string; what?: string }) {
  return (
    <p role={error ? "alert" : "status"} className="pt-empty-line">
      {error || what}
    </p>
  );
}

/** Four boxes at the top: company, users, books, land unit. */
function Overview({ admin, role }: { admin: boolean; role: Role }) {
  const company = useApi<Company>("settings/company");
  const users = useApi<User[]>(admin ? "users" : null);
  const area = useAreaSettings();
  const name = company.data?.profile.companyName || "Not set yet";
  const active = users.data?.filter((u) => u.active).length ?? 0;
  const lock = company.data?.lockDate;
  const unitName =
    area.landUnit === "Sq yard"
      ? "Square yards"
      : area.landUnit === "Sq ft"
        ? "Square feet"
        : area.landUnit;
  return (
    <div className="pt-summary st-summary">
      <Tile
        tone="indigo"
        icon={<Building2 size={18} />}
        label="Company"
        value={company.data ? name : "…"}
        hint="Printed on receipts and reports"
      />
      {admin ? (
        <Tile
          tone="sky"
          icon={<UsersIcon size={18} />}
          label="People who sign in"
          value={
            users.data ? `${users.data.length} ${users.data.length === 1 ? "user" : "users"}` : "…"
          }
          hint={users.data ? `${active} can sign in now` : "Loading users"}
        />
      ) : (
        <Tile
          tone={roleInfo[role].tone}
          icon={roleInfo[role].icon}
          label="Your role"
          value={roleInfo[role].name}
          hint={roleInfo[role].does}
        />
      )}
      <Tile
        tone="amber"
        icon={lock ? <Lock size={18} /> : <LockOpen size={18} />}
        label="Books closed up to"
        value={company.data ? (lock ? formatDate(lock) : "All open") : "…"}
        hint={lock ? "Entries on or before this date are locked" : "Any date can still be changed"}
      />
      <Tile
        tone="emerald"
        icon={<Ruler size={18} />}
        label="Land is measured in"
        value={unitName}
        hint={`1 Marla = ${area.marlaSqft} sq ft`}
      />
    </div>
  );
}

function Profile({ admin, changed: told }: { admin: boolean; changed: () => void }) {
  const { data, error, refresh } = useApi<Company>("settings/company");
  const [form, setForm] = useState<Company["profile"]>();
  const [status, setStatus] = useState("");
  if (!data) return <Loading error={error} />;
  const f = form ?? data.profile;
  const set = (key: keyof Company["profile"]) => (v: string) => setForm({ ...f, [key]: v });
  const changed = form !== undefined && JSON.stringify(form) !== JSON.stringify(data.profile);
  return (
    <div className="st-grid">
      <Panel
        tone="indigo"
        icon={<Building2 size={18} />}
        title="Company profile"
        hint="Your business details. They are printed at the top of receipts and reports."
      >
        <form
          className="st-form"
          onSubmit={async (e) => {
            e.preventDefault();
            try {
              await api("settings/company", "PUT", f);
              setStatus("Company profile saved.");
              setForm(undefined);
              refresh();
              told();
            } catch (err) {
              setStatus(friendlyError(err));
            }
          }}
        >
          <fieldset disabled={!admin}>
            <h4 className="st-group">
              <b>1</b> Business
            </h4>
            <div className="st-fields">
              <SField
                label="Company name"
                icon={<Building2 size={16} />}
                value={f.companyName}
                onChange={set("companyName")}
                placeholder="e.g. Baloch Builders & Developers"
              />
              <SField
                label="Owner / administrator"
                icon={<UserIcon size={16} />}
                value={f.administratorName}
                onChange={set("administratorName")}
                placeholder="Your full name"
              />
            </div>
            <h4 className="st-group">
              <b>2</b> How to reach you
            </h4>
            <div className="st-fields">
              <SField
                label="Phone"
                icon={<Phone size={16} />}
                value={f.phone}
                onChange={set("phone")}
                placeholder="e.g. 0300 1234567"
              />
              <SField
                label="Email"
                icon={<Mail size={16} />}
                value={f.email}
                onChange={set("email")}
                placeholder="e.g. office@company.pk"
              />
              <SField
                wide
                label="Address"
                icon={<MapPin size={16} />}
                value={f.address}
                onChange={set("address")}
                placeholder="Office address, city"
              />
            </div>
            <h4 className="st-group">
              <b>3</b> Tax
            </h4>
            <div className="st-fields">
              <SField
                label="NTN / tax number"
                icon={<Hash size={16} />}
                value={f.taxNumber}
                onChange={set("taxNumber")}
                placeholder="Leave empty if you don't have one"
              />
            </div>
          </fieldset>
          <div className="st-savebar">
            <Notice text={status} />
            {admin ? (
              <>
                {changed && (
                  <button type="button" onClick={() => setForm(undefined)}>
                    Undo changes
                  </button>
                )}
                <button className="projects-primary" disabled={!changed}>
                  Save profile
                </button>
              </>
            ) : (
              <span className="st-muted">Only the administrator can change these details.</span>
            )}
          </div>
        </form>
      </Panel>
      <Panel
        tone="violet"
        icon={<BadgeCheck size={18} />}
        title="How it will look"
        hint="The top of a receipt, as your buyers will see it."
        className="st-aside"
      >
        <div className="st-receipt">
          <span className="st-receipt-logo">{initials(f.companyName || "B B")}</span>
          <strong>{f.companyName || "Your company name"}</strong>
          <span>{f.address || "Office address"}</span>
          <span>{[f.phone, f.email].filter(Boolean).join(" · ") || "Phone · Email"}</span>
          {f.taxNumber && <span>NTN {f.taxNumber}</span>}
          <i />
          <em>RECEIPT</em>
        </div>
        <p className="st-muted">Empty boxes are simply left off the receipt.</p>
        <h4 className="st-group">Where these details appear</h4>
        <ul className="st-facts">
          <li>
            <b>Receipts</b>
            <span>Every payment a buyer makes on a flat, shop or plot.</span>
          </li>
          <li>
            <b>Reports</b>
            <span>Printed profit and loss, totals and statements.</span>
          </li>
        </ul>
      </Panel>
    </div>
  );
}

function RoleCards({ users }: { users?: User[] }) {
  return (
    <div className="st-roles">
      {roles.map((r) => {
        const info = roleInfo[r];
        const count = users?.filter((u) => u.role === r).length ?? 0;
        return (
          <div key={r} className="st-role" style={toneStyle(info.tone)}>
            <span className="pt-icon">{info.icon}</span>
            <div>
              <b>
                {info.name} <em>{count}</em>
              </b>
              <small>{info.does}</small>
            </div>
          </div>
        );
      })}
    </div>
  );
}

function UserDialog({ user, close, saved }: { user?: User; close: () => void; saved: () => void }) {
  const [username, setUsername] = useState(user?.username ?? ""),
    [email, setEmail] = useState(user?.email ?? ""),
    [role, setRole] = useState<Role>(user?.role ?? "accountant"),
    [active, setActive] = useState(user?.active ?? true),
    [password, setPassword] = useState(""),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  const short = password.length > 0 && password.length < 12;
  const reason = !user
    ? !username
      ? "Type a username."
      : !email
        ? "Type an email address."
        : password.length < 12
          ? "The password needs at least 12 characters."
          : ""
    : short
      ? "A new password needs at least 12 characters."
      : "";
  return (
    <SalesDialog
      title={user ? `Edit ${user.username}` : "Add user"}
      subtitle={
        user
          ? "Change what this person can do, reset their password or stop them signing in."
          : "Give someone their own login. They only see the parts of the app their role allows."
      }
      icon={user ? <Pencil size={20} /> : <UserPlus size={20} />}
      tone="sky"
      size="medium"
      close={close}
    >
      <form
        className="st-dialog-form"
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          setError("");
          try {
            if (user)
              await api(`users/${user.id}`, "PUT", {
                role,
                active,
                ...(password ? { password } : {}),
              });
            else await api("users", "POST", { username, email, role, password });
            saved();
            close();
          } catch (err) {
            setError(friendlyError(err));
          } finally {
            setBusy(false);
          }
        }}
      >
        <div className="st-dialog-body">
          {!user ? (
            <Section n={1} title="Who is it?" hint="They type the username to sign in.">
              <div className="st-fields">
                <SField
                  label="Username"
                  icon={<UserIcon size={16} />}
                  value={username}
                  onChange={setUsername}
                  placeholder="e.g. kashif"
                />
                <SField
                  label="Email"
                  icon={<Mail size={16} />}
                  value={email}
                  onChange={setEmail}
                  placeholder="e.g. kashif@company.pk"
                />
              </div>
            </Section>
          ) : (
            <div className="st-user-strip" style={toneStyle(roleInfo[user.role].tone)}>
              <span className="st-avatar">{initials(user.username)}</span>
              <div>
                <b>{user.username}</b>
                <small>{user.email}</small>
              </div>
            </div>
          )}
          <Section
            n={user ? 1 : 2}
            title="What can they do?"
            hint="Pick one role. You can change it later."
          >
            <Choices<Role>
              label="Role"
              value={role}
              onChange={setRole}
              columns={2}
              options={roles.map((r) => ({
                value: r,
                title: roleInfo[r].name,
                hint: roleInfo[r].does,
                icon: roleInfo[r].icon,
                tone: roleInfo[r].tone,
              }))}
            />
          </Section>
          <Section
            n={user ? 2 : 3}
            title={user ? "Password and access" : "Their password"}
            hint={
              user
                ? "Leave the password empty to keep the current one."
                : "Tell them this password; they can change it in Settings."
            }
          >
            <div className="st-fields">
              <SField
                label={user ? "New password (leave empty to keep)" : "Password (12+ characters)"}
                icon={<Lock size={16} />}
                type="password"
                value={password}
                onChange={setPassword}
                placeholder="At least 12 characters"
                hint={
                  password
                    ? password.length >= 12
                      ? "Long enough."
                      : `${12 - password.length} more characters needed.`
                    : undefined
                }
              />
              {user && (
                <label className="st-switch">
                  <input
                    type="checkbox"
                    checked={active}
                    onChange={(e) => setActive(e.target.checked)}
                  />
                  <span className="st-switch-track" aria-hidden />
                  <span>
                    <b>Can sign in</b>
                    <small>
                      {active ? "This person can use the app." : "Signing in is blocked."}
                    </small>
                  </span>
                </label>
              )}
            </div>
          </Section>
          {error && (
            <p role="alert" className="st-notice is-bad">
              {error}
            </p>
          )}
        </div>
        <Footer reason={reason}>
          <button type="button" className="projects-secondary" onClick={close}>
            Cancel
          </button>
          <button className="projects-primary" disabled={busy || Boolean(reason)}>
            {user ? "Save user" : "Add user"}
          </button>
        </Footer>
      </form>
    </SalesDialog>
  );
}

function Users({ changed }: { changed: () => void }) {
  const { data, error, refresh } = useApi<User[]>("users");
  const [editing, setEditing] = useState<User | null>();
  if (!data) return <Loading error={error} what="Loading users…" />;
  return (
    <div className="st-stack">
      <Panel
        tone="sky"
        icon={<UsersIcon size={18} />}
        title="Users"
        hint="Everyone who can sign in to this computer's records."
        action={
          <button className="projects-primary st-add" onClick={() => setEditing(null)}>
            <UserPlus size={16} /> Add user
          </button>
        }
      >
        <div className="st-table-wrap">
          <table className="st-table">
            <thead>
              <tr>
                <th>Person</th>
                <th>Role</th>
                <th>Status</th>
                <th>Added</th>
                <th aria-label="Actions" />
              </tr>
            </thead>
            <tbody>
              {data.map((u) => {
                const info = roleInfo[u.role];
                return (
                  <tr key={u.id} className={u.active ? "" : "is-off"}>
                    <td>
                      <div className="st-person" style={toneStyle(info.tone)}>
                        <span className="st-avatar">{initials(u.username)}</span>
                        <div>
                          <b>{u.username}</b>
                          <small>{u.email}</small>
                        </div>
                      </div>
                    </td>
                    <td>
                      <span
                        className="st-pill"
                        style={toneStyle(info.tone)}
                        title={roleLabels[u.role]}
                      >
                        {info.icon}
                        {info.name}
                      </span>
                    </td>
                    <td>
                      <span className={"st-status" + (u.active ? " is-on" : "")}>
                        <i />
                        {u.active ? "Active" : "Disabled"}
                      </span>
                      {u.twoFactor && <span className="st-pill st-pill-plain">2FA</span>}
                    </td>
                    <td className="st-muted">{formatDate(u.createdAt?.slice(0, 10))}</td>
                    <td className="st-actions">
                      <button onClick={() => setEditing(u)}>
                        <Pencil size={14} /> Edit
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <p className="st-muted st-foot-note">
          Changing a role, disabling a user or resetting a password signs that user out.
        </p>
      </Panel>
      <Panel
        tone="violet"
        icon={<ShieldCheck size={18} />}
        title="What each role can do"
        hint="The number shows how many people have that role."
      >
        <RoleCards users={data} />
      </Panel>
      {editing !== undefined && (
        <UserDialog
          user={editing ?? undefined}
          close={() => setEditing(undefined)}
          saved={() => {
            refresh();
            changed();
          }}
        />
      )}
    </div>
  );
}

const iso = (d: Date) => d.toLocaleDateString("en-CA");
const closePresets = () => {
  const now = new Date();
  const lastMonthEnd = new Date(now.getFullYear(), now.getMonth(), 0);
  const fyYear = now.getMonth() >= 6 ? now.getFullYear() : now.getFullYear() - 1;
  return [
    { label: "End of last month", value: iso(lastMonthEnd) },
    { label: "End of last financial year", value: `${fyYear}-06-30` },
  ];
};

function Closing({ allowed, changed }: { allowed: boolean; changed: () => void }) {
  const { data, error, refresh } = useApi<Company>("settings/company");
  const [date, setDate] = useState<string>();
  const [status, setStatus] = useState("");
  if (!data) return <Loading error={error} />;
  const value = date ?? data.lockDate ?? "";
  const save = async (lockDate: string | null) => {
    try {
      await api("settings/lock-date", "PUT", { lockDate });
      setStatus(lockDate ? `Books closed up to ${formatDate(lockDate)}.` : "Books reopened.");
      setDate(undefined);
      refresh();
      changed();
    } catch (err) {
      setStatus(friendlyError(err));
    }
  };
  return (
    <div className="st-grid">
      <Panel
        tone="amber"
        icon={<CalendarCheck size={18} />}
        title="Close the books"
        hint="Lock a finished month or year so nobody changes it by mistake."
      >
        <div className={"st-lock" + (data.lockDate ? " is-locked" : "")}>
          <span className="st-lock-icon">
            {data.lockDate ? <Lock size={22} /> : <LockOpen size={22} />}
          </span>
          <div>
            <small>Books closed up to</small>
            <strong>{data.lockDate ? formatDate(data.lockDate) : "Not closed"}</strong>
            <span>
              {data.lockDate
                ? "Entries on or before this date can't be added or changed."
                : "Every date is open. Entries can be added for any day."}
            </span>
          </div>
        </div>
        {allowed ? (
          <div className="st-form">
            <h4 className="st-group">
              <b>1</b> Pick the last day to lock
            </h4>
            <div className="st-quick">
              {closePresets().map((p) => (
                <button
                  key={p.label}
                  type="button"
                  aria-pressed={value === p.value}
                  onClick={() => setDate(p.value)}
                >
                  <CalendarClock size={14} /> {p.label} <small>{formatDate(p.value)}</small>
                </button>
              ))}
            </div>
            <div className="st-fields">
              <SField
                label="Close up to and including"
                icon={<CalendarCheck size={16} />}
                type="date"
                value={value}
                onChange={setDate}
              />
            </div>
            <h4 className="st-group">
              <b>2</b> Close
            </h4>
            <div className="st-savebar st-savebar-left">
              <button
                className="projects-primary"
                disabled={!value || value === data.lockDate}
                onClick={() => void save(value)}
              >
                <Lock size={15} /> Close books
              </button>
              {data.lockDate && (
                <button onClick={() => void save(null)}>
                  <LockOpen size={15} /> Reopen all periods
                </button>
              )}
              <Notice text={status} />
            </div>
          </div>
        ) : (
          <p className="pt-empty-line">Only administrators and accountants can close periods.</p>
        )}
      </Panel>
      <Panel
        tone="teal"
        icon={<BadgeCheck size={18} />}
        title="How closing works"
        hint="Safe to use: you can reopen at any time."
        className="st-aside"
      >
        <Steps
          items={[
            <>Check the month or year: bank, cash and bills all match.</>,
            <>Pick its last day and press Close books.</>,
            <>Nothing can be posted on or before that day any more.</>,
            <>
              To fix an older mistake, cancel the entry: its reversal is posted on today's date
              instead.
            </>,
          ]}
        />
      </Panel>
    </div>
  );
}

function Backup({ drive }: { drive: Parameters<typeof DriveBackup>[0]["drive"] }) {
  return (
    <>
      <DriveBackup drive={drive} />
      <div className="st-grid">
        <DesktopData />
        <Panel
          tone="teal"
          icon={<ShieldCheck size={18} />}
          title="Good habits"
          hint="A backup is only useful if it is somewhere safe."
          className="st-aside"
        >
          <Steps
            items={[
              <>The app also keeps the newest 14 copies on this computer.</>,
              <>Once a month, copy the newest one to a USB drive as well.</>,
              <>Before restoring, make sure nobody else is entering records.</>,
            ]}
          />
        </Panel>
      </div>
    </>
  );
}

function AreaUnits({ admin }: { admin: boolean }) {
  const saved = useAreaSettings();
  const save = useAreaStore((st) => st.save);
  const [form, setForm] = useState<AreaSettings>();
  const [status, setStatus] = useState("");
  const f = form ?? saved;
  const example = 20 * f.marlaSqft;
  const changed =
    form !== undefined && (form.landUnit !== saved.landUnit || form.marlaSqft !== saved.marlaSqft);
  const unitHint: Record<LandUnit, string> = {
    "Sq yard": "Gaz. Usual for plots in cities",
    Marla: "Common for houses and plots",
    Kanal: "20 Marla. Bigger land",
    "Sq ft": "Smallest unit",
    Acre: "8 Kanal. Farm land",
  };
  return (
    <Panel
      tone="emerald"
      icon={<Ruler size={18} />}
      title="Area units"
      hint="Land is shown in this unit everywhere, with square feet beside it. Flats and shops are always measured in square feet."
    >
      <form
        className="st-form"
        onSubmit={async (e) => {
          e.preventDefault();
          try {
            await save(f);
            setForm(undefined);
            setStatus("Area units saved.");
          } catch (err) {
            setStatus(friendlyError(err));
          }
        }}
      >
        <h4 className="st-group">
          <b>1</b> Land unit
        </h4>
        <Choices<LandUnit>
          label="Land unit"
          value={f.landUnit}
          disabled={!admin}
          onChange={(v) => setForm({ ...f, landUnit: v })}
          options={landUnits.map((u) => ({
            value: u,
            title: u === "Sq yard" ? "Square yards" : u === "Sq ft" ? "Square feet" : u,
            hint: unitHint[u],
          }))}
        />
        <h4 className="st-group">
          <b>2</b> Size of 1 Marla
        </h4>
        <Choices<string>
          label="Size of 1 Marla"
          value={String(f.marlaSqft)}
          disabled={!admin}
          onChange={(v) => setForm({ ...f, marlaSqft: Number(v) as AreaSettings["marlaSqft"] })}
          options={[
            { value: "225", title: "225 sq ft", hint: "LDA, DHA and most societies" },
            { value: "250", title: "250 sq ft", hint: "Some private schemes" },
            { value: "272.25", title: "272.25 sq ft", hint: "Old revenue marla" },
          ]}
        />
        <div className="st-example">
          <span>Example</span>
          <p>
            With this marla size, 1 Kanal is <b>{conversionLine(example, f.marlaSqft)}</b>, and it
            is shown as <b>{formatLand(example, f)}</b>.
          </p>
          <small>
            Plots already saved in Marla or Kanal keep the marla size they were entered with.
          </small>
        </div>
        <div className="st-savebar">
          <Notice text={status} />
          {admin ? (
            <button className="projects-primary" disabled={!changed}>
              Save area units
            </button>
          ) : (
            <span className="st-muted">Only the administrator can change area units.</span>
          )}
        </div>
      </form>
    </Panel>
  );
}

function Preferences() {
  const { theme, setTheme } = useThemeStore();
  return (
    <Panel
      tone="violet"
      icon={<Sun size={18} />}
      title="Preferences"
      hint="How the app looks on this computer. It changes straight away."
    >
      <h4 className="st-group">
        <b>1</b> Appearance
      </h4>
      <Choices<typeof theme>
        label="Appearance"
        value={theme}
        onChange={(t) => {
          setTheme(t);
          applyTheme(t);
        }}
        options={[
          {
            value: "light",
            title: "Light",
            hint: "White pages",
            icon: <Sun size={18} />,
            tone: "amber",
          },
          {
            value: "dark",
            title: "Dark",
            hint: "Easy on the eyes at night",
            icon: <Moon size={18} />,
            tone: "indigo",
          },
          {
            value: "system",
            title: "Same as Windows",
            hint: "Follows your computer",
            icon: <Monitor size={18} />,
            tone: "sky",
          },
        ]}
      />
      <h4 className="st-group">
        <b>2</b> Good to know
      </h4>
      <ul className="st-facts">
        <li>
          <b>PKR</b>
          <span>Amounts are whole Pakistani rupees.</span>
        </li>
        <li>
          <b>Jul–Jun</b>
          <span>The financial year runs July to June.</span>
        </li>
        <li>
          <b>Tables</b>
          <span>Column order and widths are remembered for each user on this computer.</span>
        </li>
      </ul>
    </Panel>
  );
}

export function Settings({ role, tab }: { role: Role; tab: SettingsTab }) {
  const admin = role === "admin";
  const [revision, setRevision] = useState(0);
  const changed = () => setRevision((n) => n + 1);
  const drive = useApi<DriveStatus>(tab === "backup" && admin ? "drive" : null);
  return (
    <section className="builder-projects money-page st-page">
      <PageHeader
        eyebrow="SETUP"
        icon={<SettingsIcon size={16} />}
        art="settings"
        title="Settings"
        description="Company details, users, passwords, closing the books and backups."
      />
      {tab === "backup" && admin ? (
        <BackupBoxes drive={drive} />
      ) : (
        <Overview key={revision} admin={admin} role={role} />
      )}
      <SectionTabs to="/settings" />
      {tab === "profile" && <Profile admin={admin} changed={changed} />}
      {tab === "password" && (
        <div className="st-grid">
          <Panel
            tone="rose"
            icon={<Lock size={18} />}
            title="Change password"
            hint="Type your current password once, then the new one twice."
          >
            <ChangePassword />
          </Panel>
          <Panel
            tone="teal"
            icon={<ShieldCheck size={18} />}
            title="A strong password"
            hint="Long and easy to remember beats short and clever."
            className="st-aside"
          >
            <Steps
              items={[
                <>Use at least 12 characters. A short sentence works well.</>,
                <>Don't reuse your email or bank password.</>,
                <>After the change, every computer signed in as you is signed out.</>,
              ]}
            />
          </Panel>
        </div>
      )}
      {tab === "users" &&
        (admin ? (
          <Users changed={changed} />
        ) : (
          <p role="alert" className="pt-empty-line">
            Only the administrator manages users.
          </p>
        ))}
      {tab === "closing" && <Closing allowed={can(role, "periods")} changed={changed} />}
      {tab === "backup" &&
        (admin ? (
          <Backup drive={drive} />
        ) : (
          <p role="alert" className="pt-empty-line">
            Only the administrator manages backups.
          </p>
        ))}
      {tab === "preferences" && (
        <div className="st-grid st-grid-even">
          <Preferences />
          <AreaUnits admin={admin} />
        </div>
      )}
    </section>
  );
}
