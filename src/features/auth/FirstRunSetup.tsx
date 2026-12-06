import { useState, type FormEvent, type ReactNode } from "react";
import {
  ArrowRight,
  AtSign,
  Building2,
  CheckCircle2,
  Circle,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  ShieldCheck,
  Sparkles,
  User,
  UserCircle2,
} from "lucide-react";
import { api } from "@/data/api";
import { AuthShell } from "./AuthPage";

function Field({
  name,
  label,
  icon,
  type = "text",
  placeholder,
  autoComplete = "off",
  minLength,
  value,
  onChange,
  hint,
}: {
  name: string;
  label: string;
  icon: ReactNode;
  type?: string;
  placeholder: string;
  autoComplete?: string;
  minLength?: number;
  value?: string;
  onChange?: (v: string) => void;
  hint?: string;
}) {
  return (
    <label className="setup-field">
      <span className="setup-label">{label}</span>
      <span className="setup-input">
        {icon}
        <input
          name={name}
          required
          type={type}
          placeholder={placeholder}
          autoComplete={autoComplete}
          minLength={minLength}
          {...(onChange ? { value, onChange: (e) => onChange(e.target.value) } : {})}
        />
      </span>
      {hint && <small>{hint}</small>}
    </label>
  );
}

/** The very first screen on a new computer: company name plus the administrator's login. */
export function FirstRunSetup({
  onDone,
}: {
  onDone: (username: string, password: string) => Promise<void>;
}) {
  const [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [password, setPassword] = useState(""),
    [confirm, setConfirm] = useState(""),
    [show, setShow] = useState(false);
  const long = password.length >= 12;
  const match = password.length > 0 && password === confirm;
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = Object.fromEntries(new FormData(e.currentTarget));
    if (data.password !== data.confirm) {
      setError("Passwords do not match.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      await api("setup", "POST", data);
      await onDone(String(data.username), String(data.password));
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }
  const type = show ? "text" : "password";
  return (
    <AuthShell
      wide
      headline="Welcome. Let's set up your workspace."
      intro="Two quick steps and you're ready: tell us your company name, then create the administrator login."
    >
      <div className="auth-panel setup-panel">
        <div className="auth-form-icon">
          <Sparkles aria-hidden="true" />
        </div>
        <span className="auth-form-eyebrow">FIRST TIME ON THIS COMPUTER</span>
        <h1>Welcome to Baloch Builder</h1>
        <p className="auth-form-intro">
          Create your administrator account. Your records stay on this computer.
        </p>
        <ol className="setup-steps" aria-hidden="true">
          <li>
            <b>1</b> Your company
          </li>
          <li>
            <b>2</b> Your login
          </li>
          <li>
            <b>
              <CheckCircle2 />
            </b>{" "}
            Start working
          </li>
        </ol>
        <form onSubmit={submit}>
          <section className="setup-section">
            <h2>
              <b>1</b> Your company
            </h2>
            <p>Printed on receipts and reports. You can change it later in Settings.</p>
            <div className="setup-grid">
              <Field
                name="companyName"
                label="Company name"
                icon={<Building2 aria-hidden="true" />}
                placeholder="e.g. Baloch Builders & Developers"
              />
              <Field
                name="fullName"
                label="Your full name"
                icon={<UserCircle2 aria-hidden="true" />}
                placeholder="e.g. Ali Baloch"
              />
            </div>
          </section>
          <section className="setup-section">
            <h2>
              <b>2</b> Your login
            </h2>
            <p>You are the administrator: you can add other people later.</p>
            <div className="setup-grid">
              <Field
                name="username"
                label="Username"
                icon={<User aria-hidden="true" />}
                placeholder="e.g. ali"
                autoComplete="username"
                hint="Letters, numbers, dot, dash or underscore."
              />
              <Field
                name="email"
                label="Email"
                type="email"
                icon={<AtSign aria-hidden="true" />}
                placeholder="e.g. ali@company.pk"
              />
              <Field
                name="password"
                label="Password"
                type={type}
                icon={<KeyRound aria-hidden="true" />}
                placeholder="At least 12 characters"
                autoComplete="new-password"
                minLength={12}
                value={password}
                onChange={setPassword}
              />
              <Field
                name="confirm"
                label="Confirm password"
                type={type}
                icon={<Lock aria-hidden="true" />}
                placeholder="Type it again"
                autoComplete="new-password"
                value={confirm}
                onChange={setConfirm}
              />
            </div>
            <div className="setup-checks">
              <span className={long ? "is-ok" : ""}>
                {long ? <CheckCircle2 aria-hidden="true" /> : <Circle aria-hidden="true" />}
                At least 12 characters
              </span>
              <span className={match ? "is-ok" : ""}>
                {match ? <CheckCircle2 aria-hidden="true" /> : <Circle aria-hidden="true" />}
                Both passwords match
              </span>
              <button type="button" onClick={() => setShow((v) => !v)}>
                {show ? <EyeOff aria-hidden="true" /> : <Eye aria-hidden="true" />}
                {show ? "Hide" : "Show"}
              </button>
            </div>
            <p className="setup-note">Use at least 12 characters for your password.</p>
          </section>
          {error && (
            <p role="alert" className="auth-error">
              {error}
            </p>
          )}
          <button className="setup-submit" disabled={busy}>
            {busy ? "Creating your account…" : "Create administrator"}
            {!busy && <ArrowRight aria-hidden="true" />}
          </button>
        </form>
        <div className="auth-form-footer">
          <ShieldCheck aria-hidden="true" />
          <span>Your records stay on this device.</span>
        </div>
      </div>
    </AuthShell>
  );
}
