import { GlobalActions } from "./GlobalActions";
import { navigation } from "../navigation";
import type { Role } from "@baloch/shared";
import { Outlet, useLocation, Link } from "react-router-dom";
import { useRef, useState } from "react";
import { ChevronRight, CalendarDays, Sun, Moon, Menu } from "lucide-react";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Sidebar } from "./Sidebar";
import { useThemeStore } from "@/stores/themeStore";
import { pageToneStyle } from "@/lib/tone";

interface AppShellProps {
  onLogout: () => void;
  role?: Role;
}

export function AppShell({ onLogout, role }: AppShellProps) {
  const [navigationOpen, setNavigationOpen] = useState(false);
  const menuButton = useRef<HTMLButtonElement>(null);
  const { pathname } = useLocation();
  const detailPath = pathname.match(/^\/projects\/[^/]+/)?.[0];
  const [projectTitle, setProjectTitle] = useState<string>();

  const { theme, setTheme } = useThemeStore();
  const current = navigation
    .flatMap((group) => [...group.items])
    .find(
      (item) => pathname === item.to || (item.to !== "/" && pathname.startsWith(item.to + "/")),
    );
  const section = current?.label ?? "Workspace";
  return (
    <div className="app-shell">
      <a
        href="#workspace-content"
        className="skip-link"
        onClick={(event) => {
          event.preventDefault();
          document.getElementById("workspace-content")?.focus();
        }}
      >
        Skip to content
      </a>
      <Sidebar onLogout={onLogout} role={role} />
      <Dialog open={navigationOpen} onOpenChange={setNavigationOpen}>
        <DialogContent
          className="mobile-navigation"
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            menuButton.current?.focus();
          }}
        >
          <DialogTitle className="sr-only">Workspace navigation</DialogTitle>
          <DialogDescription className="sr-only">
            Choose a page in your workspace.
          </DialogDescription>
          <Sidebar
            role={role}
            onNavigate={() => setNavigationOpen(false)}
            onLogout={() => {
              setNavigationOpen(false);
              onLogout();
            }}
          />
        </DialogContent>
      </Dialog>
      <div className="app-workspace">
        <header className="app-topbar">
          <div className="topbar-location">
            <button
              type="button"
              ref={menuButton}
              className="mobile-menu-toggle"
              aria-label="Open navigation"
              aria-haspopup="dialog"
              aria-expanded={navigationOpen}
              onClick={() => setNavigationOpen(true)}
            >
              <Menu size={20} />
            </button>
            <div className="workspace-breadcrumb">
              <Link to="/">Workspace</Link>
              <ChevronRight size={14} />
              {pathname.startsWith("/projects/") && (
                <>
                  <Link to="/projects">Projects</Link>
                  <ChevronRight size={14} />
                </>
              )}
              <strong>{detailPath ? (projectTitle ?? "Project details") : section}</strong>
            </div>
          </div>
          <div className="topbar-tools">
            <GlobalActions role={role ?? "admin"} />
            <span className="workspace-date">
              <CalendarDays size={15} />
              {new Date().toLocaleDateString("en-GB", {
                day: "numeric",
                month: "short",
                year: "numeric",
              })}
            </span>
            <button
              type="button"
              className="theme-toggle"
              aria-label={theme === "dark" ? "Use light theme" : "Use dark theme"}
              onClick={() => setTheme(theme === "dark" ? "light" : "dark")}
            >
              {theme === "dark" ? <Sun size={18} /> : <Moon size={18} />}
            </button>
            <span className="workspace-avatar" aria-label="Baloch Builders">
              BB
            </span>
          </div>
        </header>
        <main
          key={detailPath ?? pathname}
          id="workspace-content"
          tabIndex={-1}
          className="app-main"
          style={pageToneStyle(current?.tone ?? "indigo")}
        >
          <Outlet context={setProjectTitle} />
        </main>
      </div>
    </div>
  );
}
