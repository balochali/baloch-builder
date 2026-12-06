import { useState, type FormEvent } from "react";
import { CheckCircle2, Circle, Eye, EyeOff, KeyRound, Lock, LockKeyhole } from "lucide-react";
import { api, SESSION_EXPIRED_EVENT } from "@/data/api";

/** A tick list that shows which password rules are met while typing. */
export function PasswordChecks({ password, confirm }: { password: string; confirm: string }) {
  const rules = [
    { ok: password.length >= 12, text: "At least 12 characters" },
    { ok: password.length > 0 && password === confirm, text: "Both new passwords match" },
  ];
  return (
    <ul className="st-checks" aria-label="Password rules">
      {rules.map((r) => (
        <li key={r.text} className={r.ok ? "is-ok" : ""}>
          {r.ok ? <CheckCircle2 size={15} aria-hidden /> : <Circle size={15} aria-hidden />}
          {r.text}
        </li>
      ))}
    </ul>
  );
}

export function ChangePassword() {
  const [currentPassword, setCurrent] = useState("");
  const [newPassword, setNew] = useState("");
  const [confirm, setConfirm] = useState("");
  const [show, setShow] = useState(false);
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setError("");
    if (newPassword !== confirm) {
      setError("Passwords do not match.");
      return;
    }
    setPending(true);
    try {
      await api("change-password", "POST", { currentPassword, newPassword });
      localStorage.setItem("baloch:locked", "1");
      window.dispatchEvent(new Event(SESSION_EXPIRED_EVENT));
    } catch (e) {
      setError(String(e).replace(/^Error: /, ""));
    } finally {
      setPending(false);
    }
  }

  const type = show ? "text" : "password";
  return (
    <form onSubmit={submit} className="st-form st-password">
      <h4 className="st-group">
        <b>1</b> Your current password
      </h4>
      <div className="st-fields">
        <label className="st-field">
          <span className="st-label">Current password</span>
          <span className="st-input">
            <LockKeyhole size={16} />
            <input
              type={type}
              autoComplete="current-password"
              placeholder="The password you use now"
              required
              value={currentPassword}
              onChange={(e) => setCurrent(e.target.value)}
            />
          </span>
        </label>
      </div>
      <h4 className="st-group">
        <b>2</b> Your new password
      </h4>
      <div className="st-fields">
        <label className="st-field">
          <span className="st-label">New password</span>
          <span className="st-input">
            <KeyRound size={16} />
            <input
              type={type}
              autoComplete="new-password"
              placeholder="At least 12 characters"
              minLength={12}
              maxLength={256}
              required
              value={newPassword}
              onChange={(e) => setNew(e.target.value)}
            />
          </span>
        </label>
        <label className="st-field">
          <span className="st-label">Confirm new password</span>
          <span className="st-input">
            <Lock size={16} />
            <input
              type={type}
              autoComplete="new-password"
              placeholder="Type it again"
              required
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
            />
          </span>
        </label>
      </div>
      <div className="st-password-row">
        <PasswordChecks password={newPassword} confirm={confirm} />
        <button type="button" className="st-show" onClick={() => setShow((v) => !v)}>
          {show ? <EyeOff size={15} /> : <Eye size={15} />}{" "}
          {show ? "Hide passwords" : "Show passwords"}
        </button>
      </div>
      <p className="st-muted">
        Use at least 12 characters. Changing your password signs out all sessions.
      </p>
      {error && (
        <p role="alert" className="st-notice is-bad">
          {error}
        </p>
      )}
      <div className="st-savebar">
        <button className="projects-primary" disabled={pending}>
          {pending ? "Saving…" : "Change password"}
        </button>
      </div>
    </form>
  );
}
