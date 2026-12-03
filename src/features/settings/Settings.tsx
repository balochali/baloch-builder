import { Settings as SettingsIcon } from "lucide-react";
import { useState } from "react";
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
import { ChangePassword } from "@/features/auth/ChangePassword";
import { DesktopData } from "./DesktopData";
import { SalesDialog, friendlyError } from "@/features/projects/Sales";
import { applyTheme, useThemeStore } from "@/stores/themeStore";
import { PageHeader, SectionTabs, Select, Stat, Text, useApi } from "@/features/money/MoneyUI";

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

function Profile({ admin }: { admin: boolean }) {
  const { data, error, refresh } = useApi<Company>("settings/company");
  const [form, setForm] = useState<Company["profile"]>();
  const [status, setStatus] = useState("");
  if (!data) return <p role={error ? "alert" : "status"}>{error || "Loading…"}</p>;
  const f = form ?? data.profile;
  const set = (key: keyof Company["profile"]) => (v: string) => setForm({ ...f, [key]: v });
  return (
    <form
      className="money-card money-form money-report"
      onSubmit={async (e) => {
        e.preventDefault();
        try {
          await api("settings/company", "PUT", f);
          setStatus("Company profile saved.");
          refresh();
        } catch (err) {
          setStatus(friendlyError(err));
        }
      }}
    >
      <h2>Company profile</h2>
      <p className="money-hint">Shown on receipts and printed reports.</p>
      <fieldset disabled={!admin} className="sales-fields">
        <Text label="Company name" value={f.companyName} onChange={set("companyName")} />
        <Text
          label="Owner / administrator"
          value={f.administratorName}
          onChange={set("administratorName")}
        />
        <Text label="Address" value={f.address} onChange={set("address")} />
        <Text label="Phone" value={f.phone} onChange={set("phone")} />
        <Text label="Email" value={f.email} onChange={set("email")} />
        <Text label="NTN / tax number" value={f.taxNumber} onChange={set("taxNumber")} />
      </fieldset>
      {status && <p role="status">{status}</p>}
      {admin && <button className="projects-primary">Save profile</button>}
    </form>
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
  return (
    <SalesDialog title={user ? `Edit ${user.username}` : "Add user"} close={close}>
      <form
        className="money-form"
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
        <div className="sales-fields">
          {!user && (
            <>
              <Text label="Username" value={username} onChange={setUsername} />
              <Text label="Email" value={email} onChange={setEmail} />
            </>
          )}
          <Select label="Role" value={role} onChange={(v) => setRole(v as Role)}>
            {roles.map((r) => (
              <option key={r} value={r}>
                {roleLabels[r]}
              </option>
            ))}
          </Select>
          <Text
            label={user ? "New password (leave empty to keep)" : "Password (12+ characters)"}
            type="password"
            value={password}
            onChange={setPassword}
          />
          {user && (
            <label>
              <span>
                <input
                  type="checkbox"
                  checked={active}
                  onChange={(e) => setActive(e.target.checked)}
                />{" "}
                Can sign in
              </span>
            </label>
          )}
        </div>
        {error && <p role="alert">{error}</p>}
        <button
          className="projects-primary"
          disabled={busy || (!user && (!username || !email || password.length < 12))}
        >
          {user ? "Save user" : "Add user"}
        </button>
      </form>
    </SalesDialog>
  );
}

function Users() {
  const { data, error, refresh } = useApi<User[]>("users");
  const [editing, setEditing] = useState<User | null>();
  if (!data) return <p role={error ? "alert" : "status"}>{error || "Loading users…"}</p>;
  return (
    <section className="money-section">
      <div className="money-section-head">
        <h2>Users</h2>
        <button className="projects-primary" onClick={() => setEditing(null)}>
          Add user
        </button>
      </div>
      <div className="money-table-scroll">
        <table className="money-table">
          <thead>
            <tr>
              <th>Username</th>
              <th>Email</th>
              <th>Role</th>
              <th>Status</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {data.map((u) => (
              <tr key={u.id} className={u.active ? "" : "sales-void"}>
                <td>{u.username}</td>
                <td>{u.email}</td>
                <td>{roleLabels[u.role]}</td>
                <td>
                  {u.active ? "Active" : "Disabled"}
                  {u.twoFactor ? " · 2FA" : ""}
                </td>
                <td>
                  <button onClick={() => setEditing(u)}>Edit</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="money-hint">
        Changing a role, disabling a user or resetting a password signs that user out.
      </p>
      {editing !== undefined && (
        <UserDialog
          user={editing ?? undefined}
          close={() => setEditing(undefined)}
          saved={refresh}
        />
      )}
    </section>
  );
}

function Closing({ allowed }: { allowed: boolean }) {
  const { data, error, refresh } = useApi<Company>("settings/company");
  const [date, setDate] = useState<string>();
  const [status, setStatus] = useState("");
  if (!data) return <p role={error ? "alert" : "status"}>{error || "Loading…"}</p>;
  const value = date ?? data.lockDate ?? "";
  const save = async (lockDate: string | null) => {
    try {
      await api("settings/lock-date", "PUT", { lockDate });
      setStatus(lockDate ? `Books closed up to ${lockDate}.` : "Books reopened.");
      setDate(undefined);
      refresh();
    } catch (err) {
      setStatus(friendlyError(err));
    }
  };
  return (
    <div className="money-card money-form money-report">
      <h2>Close the books</h2>
      <p className="money-hint">
        After closing, nothing can be posted on or before the closing date. Voiding an older entry
        posts its reversal on today's date instead. Use this after a month or year is checked.
      </p>
      <div className="money-stats">
        <Stat label="Books closed up to" value={data.lockDate ?? "Not closed"} />
      </div>
      {allowed ? (
        <>
          <Text label="Close up to and including" type="date" value={value} onChange={setDate} />
          <div className="sales-actions">
            <button className="projects-primary" disabled={!value} onClick={() => void save(value)}>
              Close books
            </button>
            {data.lockDate && <button onClick={() => void save(null)}>Reopen all periods</button>}
          </div>
        </>
      ) : (
        <p>Only administrators and accountants can close periods.</p>
      )}
      {status && <p role="status">{status}</p>}
    </div>
  );
}

function AreaUnits({ admin }: { admin: boolean }) {
  const saved = useAreaSettings();
  const save = useAreaStore((st) => st.save);
  const [form, setForm] = useState<AreaSettings>();
  const [status, setStatus] = useState("");
  const f = form ?? saved;
  const example = 20 * f.marlaSqft;
  return (
    <form
      className="money-card money-form money-report"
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
      <h2>Area units</h2>
      <p className="money-hint">
        Land is shown in this unit everywhere, with square feet beside it. Flats and shops are
        always measured in square feet.
      </p>
      <fieldset disabled={!admin} className="sales-fields">
        <Select
          label="Land unit"
          value={f.landUnit}
          onChange={(v) => setForm({ ...f, landUnit: v as LandUnit })}
        >
          {landUnits.map((u) => (
            <option key={u} value={u}>
              {u === "Sq yard" ? "Square yards (sq yd)" : u === "Sq ft" ? "Square feet (sq ft)" : u}
            </option>
          ))}
        </Select>
        <Select
          label="Size of 1 Marla"
          value={String(f.marlaSqft)}
          onChange={(v) => setForm({ ...f, marlaSqft: Number(v) as AreaSettings["marlaSqft"] })}
        >
          <option value="225">225 sq ft (LDA, DHA and most societies)</option>
          <option value="250">250 sq ft</option>
          <option value="272.25">272.25 sq ft (old revenue marla)</option>
        </Select>
      </fieldset>
      <p className="money-hint">
        Example: with this marla size, 1 Kanal is {conversionLine(example, f.marlaSqft)}, and it is
        shown as {formatLand(example, f)}. Plots already saved in Marla or Kanal keep the marla size
        they were entered with.
      </p>
      {status && <p role="status">{status}</p>}
      {admin && <button className="projects-primary">Save area units</button>}
    </form>
  );
}

function Preferences() {
  const { theme, setTheme } = useThemeStore();
  return (
    <div className="money-card money-form money-report">
      <h2>Preferences</h2>
      <Select
        label="Appearance"
        value={theme}
        onChange={(v) => {
          const t = v as typeof theme;
          setTheme(t);
          applyTheme(t);
        }}
      >
        <option value="light">Light</option>
        <option value="dark">Dark</option>
        <option value="system">Same as Windows</option>
      </Select>
      <p className="money-hint">
        Amounts are whole Pakistani rupees. The financial year runs July to June. Grid columns and
        widths are remembered per user on this computer.
      </p>
    </div>
  );
}

export function Settings({ role, tab }: { role: Role; tab: SettingsTab }) {
  const admin = role === "admin";
  return (
    <section className="builder-projects money-page">
      <PageHeader
        eyebrow="SETUP"
        icon={<SettingsIcon size={16} />}
        art="settings"
        title="Settings"
        description="Company details, users, passwords, closing the books and backups."
      />
      <SectionTabs to="/settings" />
      {tab === "profile" && <Profile admin={admin} />}
      {tab === "password" && (
        <div className="money-card money-report">
          <ChangePassword />
        </div>
      )}
      {tab === "users" &&
        (admin ? <Users /> : <p role="alert">Only the administrator manages users.</p>)}
      {tab === "closing" && <Closing allowed={can(role, "periods")} />}
      {tab === "backup" &&
        (admin ? (
          <div className="money-card">
            <h2>Backup and restore</h2>
            <p className="money-hint">
              Backups are available in the installed Windows app. They copy the whole database to
              the app's data folder.
            </p>
            <DesktopData />
          </div>
        ) : (
          <p role="alert">Only the administrator manages backups.</p>
        ))}
      {tab === "preferences" && (
        <>
          <Preferences />
          <AreaUnits admin={admin} />
        </>
      )}
    </section>
  );
}
