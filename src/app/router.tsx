import { useAreaStore } from "@/stores/areaStore";
import { FirstRunSetup } from "@/features/auth/FirstRunSetup";
import { AddEntry } from "@/features/money/AddEntry";
import { BankAccounts } from "@/features/money/BankAccounts";
import { Personal } from "@/features/money/Personal";
import { Parties } from "@/features/money/Parties";
import { Reports } from "@/features/money/Reports";
import { Lands } from "@/features/money/Lands";
import { Settings } from "@/features/settings/Settings";
import { PartnersSection } from "@/features/money/PartnersSection";
import { GlobalLedger } from "@/features/projects/LedgerGrid";
import { ChartAccounts } from "@/features/projects/ChartAccounts";
import { PartnersMaster } from "@/features/projects/PartnersMaster";
import { ProjectDetail } from "@/features/projects/ProjectDetail";
import { ProjectsPage } from "@/features/projects/ProjectsPage";
import { useEffect, useState, useRef } from "react";
import { HashRouter, Routes, Route, Navigate } from "react-router-dom";
import { can } from "@baloch/shared";
import { api, SESSION_EXPIRED_EVENT, SESSION_EXPIRED_MESSAGE } from "@/data/api";
import { useSessionLock, waitForSessionLogout } from "@/features/auth/useSessionLock";
import type { SessionUser } from "@/data/session";
import { AuthPage } from "@/features/auth/AuthPage";
import { Dashboard } from "@/features/dashboard/Dashboard";
import { AppShell } from "./layout/AppShell";
import { AlertTriangle, Building2, LockKeyhole } from "lucide-react";
function ServerRouter() {
  const [user, setUser] = useState<SessionUser | null>(null);
  const [setup, setSetup] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [sessionError, setSessionError] = useState("");
  const authenticated = useRef(false);
  useSessionLock(Boolean(user), () => {
    authenticated.current = false;
    setUser(null);
    setSessionError("Your workspace was locked. Please sign in again.");
  });
  const userId = user?.id;
  useEffect(() => {
    if (userId) void useAreaStore.getState().load();
  }, [userId]);
  useEffect(() => {
    let active = true;
    const expire = () => {
      if (authenticated.current) setSessionError(SESSION_EXPIRED_MESSAGE);
      authenticated.current = false;
      setUser(null);
      setLoading(false);
      setError("");
    };
    window.addEventListener(SESSION_EXPIRED_EVENT, expire);
    (localStorage.getItem("baloch:locked") ? Promise.reject() : api<SessionUser>("me"))
      .then((u) => {
        if (active) {
          authenticated.current = true;
          setUser(u);
        }
      })
      .catch(async () => {
        try {
          const status = await api<{ needed: boolean }>("setup-status");
          if (active) setSetup(status.needed === true);
        } catch {
          /* offline login still explains connection failures */
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
      window.removeEventListener(SESSION_EXPIRED_EVENT, expire);
    };
  }, []);
  if (loading)
    return (
      <div className="app-splash" role="status">
        <span className="app-splash-logo" aria-hidden>
          <Building2 size={30} />
        </span>
        <strong>Baloch Builder</strong>
        <span className="app-splash-bar" aria-hidden>
          <i />
        </span>
        <small>Opening Baloch Builder…</small>
      </div>
    );
  if (setup && !user)
    return (
      <FirstRunSetup
        onDone={async (username, password) => {
          const u = await api<SessionUser>("login", "POST", { username, password });
          setSetup(false);
          authenticated.current = true;
          setUser(u);
        }}
      />
    );
  if (!user)
    return (
      <>
        {sessionError && (
          <p role="alert" className="app-notice is-session">
            <LockKeyhole size={16} aria-hidden />
            <span>{sessionError}</span>
          </p>
        )}
        <AuthPage
          mode="login"
          onSuccess={() => {}}
          authenticate={async (username, password, totp) => {
            await waitForSessionLogout();
            const u = await api<SessionUser>("login", "POST", {
              username,
              password,
              ...(totp ? { totp } : {}),
            });
            localStorage.removeItem("baloch:locked");
            authenticated.current = true;
            setSessionError("");
            window.location.hash = "#/";
            setUser(u);
          }}
        />
      </>
    );
  return (
    <HashRouter>
      {error && (
        <p role="alert" className="app-notice is-error">
          <AlertTriangle size={16} aria-hidden />
          <span>{error}</span>
        </p>
      )}
      <Routes>
        <Route
          element={
            <AppShell
              role={user.role}
              onLogout={() => {
                void api("logout", "POST")
                  .then(() => {
                    authenticated.current = false;
                    setSessionError("");
                    setUser(null);
                    window.location.hash = "#/";
                  })
                  .catch((e) => setError(String(e)));
              }}
            />
          }
        >
          <Route path="/" element={<Dashboard role={user.role} />} />
          {can(user.role, "projects") && (
            <>
              <Route path="/projects" element={<ProjectsPage role={user.role} />} />
              <Route path="/projects/:id/:tab?" element={<ProjectDetail role={user.role} />} />
            </>
          )}
          {can(user.role, "ledger") && (
            <>
              <Route
                path="/partners"
                element={<PartnersSection role={user.role} tab="partner-list" />}
              />
              <Route path="/partners/partner-list" element={<Navigate to="/partners" replace />} />
              {(["investments", "profit-share", "statement"] as const).map((tab) => (
                <Route
                  key={tab}
                  path={"/partners/" + tab}
                  element={<PartnersSection role={user.role} tab={tab} />}
                />
              ))}
              <Route path="/partners/:partnerId" element={<PartnersMaster role={user.role} />} />
            </>
          )}
          {can(user.role, "accounts") && <Route path="/accounts" element={<ChartAccounts />} />}
          {can(user.role, "ledger") && <Route path="/ledger/*" element={<GlobalLedger />} />}
          {can(user.role, "projects") && (
            <>
              <Route path="/land" element={<Lands role={user.role} tab="land-list" />} />
              <Route path="/land/land-list" element={<Navigate to="/land" replace />} />
              {(["purchases-payments", "documents"] as const).map((tab) => (
                <Route
                  key={tab}
                  path={"/land/" + tab}
                  element={<Lands role={user.role} tab={tab} />}
                />
              ))}
            </>
          )}
          {can(user.role, "ledger") && (
            <>
              <Route path="/add-entry" element={<AddEntry role={user.role} />} />
              <Route path="/bank" element={<BankAccounts role={user.role} tab="builder" />} />
              <Route path="/bank/builder" element={<Navigate to="/bank" replace />} />
              {(["personal", "transfers"] as const).map((tab) => (
                <Route
                  key={tab}
                  path={"/bank/" + tab}
                  element={<BankAccounts role={user.role} tab={tab} />}
                />
              ))}
              <Route path="/parties" element={<Parties role={user.role} tab="clients" />} />
              <Route path="/parties/clients" element={<Navigate to="/parties" replace />} />
              {(["suppliers", "contractors"] as const).map((tab) => (
                <Route
                  key={tab}
                  path={"/parties/" + tab}
                  element={<Parties role={user.role} tab={tab} />}
                />
              ))}
              <Route path="/reports" element={<Reports tab="trial-balance" />} />
              <Route path="/reports/trial-balance" element={<Navigate to="/reports" replace />} />
              {(["profit-loss", "balance-sheet", "by-project"] as const).map((tab) => (
                <Route key={tab} path={"/reports/" + tab} element={<Reports tab={tab} />} />
              ))}
            </>
          )}
          {can(user.role, "personal") && (
            <>
              <Route path="/personal" element={<Personal role={user.role} tab="expenses" />} />
              <Route path="/personal/expenses" element={<Navigate to="/personal" replace />} />
              {(["deposits", "udhaar", "summary"] as const).map((tab) => (
                <Route
                  key={tab}
                  path={"/personal/" + tab}
                  element={<Personal role={user.role} tab={tab} />}
                />
              ))}
            </>
          )}
          <Route path="/settings" element={<Settings role={user.role} tab="profile" />} />
          <Route path="/settings/profile" element={<Navigate to="/settings" replace />} />
          {(["password", "users", "closing", "backup", "preferences"] as const).map((tab) => (
            <Route
              key={tab}
              path={"/settings/" + tab}
              element={<Settings role={user.role} tab={tab} />}
            />
          ))}
          <Route path="/personal-expense" element={<Navigate to="/personal" replace />} />
          <Route path="/personal-deposit" element={<Navigate to="/personal/deposits" replace />} />
          <Route path="/credit-udhaar" element={<Navigate to="/personal/udhaar" replace />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
      </Routes>
    </HashRouter>
  );
}
export function AppRouter() {
  return <ServerRouter />;
}
