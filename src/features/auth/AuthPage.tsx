import { useState, type FormEvent, type ReactNode } from "react";
import { invoke } from "@tauri-apps/api/core";
import {
  ArrowRight,
  Building2,
  Eye,
  EyeOff,
  HandCoins,
  LandPlot,
  LockKeyhole,
  ShieldCheck,
  Users,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import towersImage from "@/assets/auth/residential-towers.png";
import "./auth-page.css";

interface AuthPageProps {
  mode: "setup" | "login";
  onSuccess: () => void;
  authenticate?: (username: string, password: string, totp?: string) => Promise<void>;
}

const features = [
  { icon: <LandPlot aria-hidden="true" />, title: "Land & projects", tone: "emerald" },
  { icon: <Building2 aria-hidden="true" />, title: "Building & sales", tone: "orange" },
  { icon: <HandCoins aria-hidden="true" />, title: "Money & reports", tone: "amber" },
  { icon: <Users aria-hidden="true" />, title: "Partners & people", tone: "sky" },
];

/** The two-sided sign-in screen: a photo with the brand on the left, the form on the right. */
export function AuthShell({
  children,
  wide = false,
  headline = "Every project begins with a clear plan.",
  intro = "Keep your land, buildings, sales, partners and money together in one place.",
}: {
  children: ReactNode;
  wide?: boolean;
  headline?: string;
  intro?: string;
}) {
  return (
    <main className="auth-page">
      <div className={"auth-shell" + (wide ? " is-wide" : "")}>
        <section className="auth-visual" aria-label="Modern residential buildings">
          <img src={towersImage} alt="Tall residential towers in warm evening light" />
          <div className="auth-visual-shade" />
          <div className="auth-visual-top">
            <span className="auth-visual-logo">
              <Building2 aria-hidden="true" />
            </span>
            <span>
              <strong>BALOCH</strong>
              <small>BUILDERS & DEVELOPERS</small>
            </span>
          </div>
          <div className="auth-visual-copy">
            <span className="auth-visual-eyebrow">BUILT FOR THE WAY YOU BUILD</span>
            <h2>{headline}</h2>
            <p>{intro}</p>
            <ul className="auth-features">
              {features.map((f) => (
                <li key={f.title} className={"tone-" + f.tone}>
                  <span>{f.icon}</span>
                  {f.title}
                </li>
              ))}
            </ul>
          </div>
          <span className="auth-visual-caption">YOUR BUILDING WORKSPACE</span>
        </section>

        <section className="auth-form-side">
          <div className="auth-mobile-brand">
            <Building2 aria-hidden="true" /> BALOCH <span>BUILDERS & DEVELOPERS</span>
          </div>
          {children}
          <p className="auth-side-footer">Baloch Builders & Developers</p>
        </section>
      </div>
    </main>
  );
}

export function AuthPage({ mode, onSuccess, authenticate }: AuthPageProps) {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const setup = mode === "setup";
  const [totp, setTotp] = useState("");
  const [needsTotp, setNeedsTotp] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    if (setup && password !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }
    setPending(true);
    try {
      if (authenticate) await authenticate(username, password, totp || undefined);
      else await invoke(setup ? "create_account" : "login", { username, password });
      setPassword("");
      setConfirmPassword("");
      onSuccess();
    } catch (cause) {
      if (authenticate && /two-factor/i.test(String(cause))) setNeedsTotp(true);
      setError(String(cause).replace(/^Error: /, ""));
    } finally {
      setPending(false);
    }
  }

  return (
    <AuthShell>
      <div className="auth-panel">
        <div className="auth-form-icon">
          <LockKeyhole aria-hidden="true" />
        </div>
        <span className="auth-form-eyebrow">YOUR PRIVATE WORKSPACE</span>
        <h1>{setup ? "Set up your account" : "Welcome back"}</h1>
        <p className="auth-form-intro">
          {setup
            ? "Create your login to start managing your building work."
            : "Sign in to continue managing your building work."}
        </p>

        <form onSubmit={submit}>
          <div className="auth-field">
            <Label htmlFor="auth-username">Username</Label>
            <Input
              id="auth-username"
              placeholder="Enter your username"
              autoComplete="username"
              autoFocus
              required
              minLength={3}
              maxLength={64}
              value={username}
              onChange={(event) => setUsername(event.target.value)}
            />
          </div>
          <div className="auth-field">
            <Label htmlFor="auth-password">Password</Label>
            <div className="auth-password-wrap">
              <Input
                id="auth-password"
                type={showPassword ? "text" : "password"}
                placeholder="Enter your password"
                autoComplete={setup ? "new-password" : "current-password"}
                required
                minLength={setup ? 12 : undefined}
                value={password}
                onChange={(event) => setPassword(event.target.value)}
              />
              <button
                type="button"
                aria-label={showPassword ? "Hide password" : "Show password"}
                onClick={() => setShowPassword((value) => !value)}
              >
                {showPassword ? <EyeOff aria-hidden="true" /> : <Eye aria-hidden="true" />}
              </button>
            </div>
            {setup && <p className="auth-field-hint">Use at least 12 characters.</p>}
          </div>
          {setup && (
            <div className="auth-field">
              <Label htmlFor="auth-confirm">Confirm password</Label>
              <Input
                id="auth-confirm"
                type="password"
                placeholder="Enter your password again"
                autoComplete="new-password"
                required
                value={confirmPassword}
                onChange={(event) => setConfirmPassword(event.target.value)}
              />
            </div>
          )}
          {needsTotp && (
            <div className="auth-field">
              <Label htmlFor="auth-totp">Two-factor code</Label>
              <Input
                id="auth-totp"
                inputMode="numeric"
                autoComplete="one-time-code"
                pattern="[0-9]{6}"
                placeholder="6-digit code from your phone"
                required
                value={totp}
                onChange={(event) => setTotp(event.target.value)}
              />
            </div>
          )}
          {error && (
            <p role="alert" className="auth-error">
              {error}
            </p>
          )}
          <Button type="submit" className="auth-submit" disabled={pending}>
            {pending ? "Please wait…" : setup ? "Create account" : "Sign in"}
            {!pending && <ArrowRight aria-hidden="true" />}
          </Button>
        </form>
        <div className="auth-form-footer">
          <ShieldCheck aria-hidden="true" />
          <span>Your records stay on this device.</span>
        </div>
      </div>
    </AuthShell>
  );
}
