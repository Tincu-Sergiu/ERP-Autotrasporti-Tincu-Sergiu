import { useCallback, useEffect, useState } from "react";
import { AUTH_EVENTS, getUser, handleAuthCallback, logout, onAuthChange } from "@netlify/identity";
import { AuthScreen } from "./auth/AuthScreen";
import { ApiError, api, type Me } from "./lib/api";
import { Icon } from "./components/ui";
import { Dashboard } from "./pages/Dashboard";
import { Fleet } from "./pages/Fleet";
import { Deadlines } from "./pages/Deadlines";
import { Documents } from "./pages/Documents";
import { Assistant } from "./pages/Assistant";
import { Team } from "./pages/Team";

const AUTH_HASH = /^#(confirmation_token|recovery_token|invite_token|email_change_token|access_token)=/;

type Phase =
  | { kind: "boot" }
  | { kind: "anon"; mode?: "login" | "reset" | "invite"; inviteToken?: string; notice?: string }
  | { kind: "denied"; email: string }
  | { kind: "error"; message: string }
  | { kind: "in"; me: Me };

export const ROUTES = [
  { id: "panou", label: "Panou", icon: "gauge" },
  { id: "scadente", label: "Scadențe", icon: "calendar" },
  { id: "flota", label: "Flotă", icon: "truck" },
  { id: "arhiva", label: "Arhivă", icon: "folder" },
  { id: "asistent", label: "Asistent AI", icon: "spark" },
  { id: "echipa", label: "Echipă", icon: "users", managers: true },
] as const;
export type RouteId = (typeof ROUTES)[number]["id"];

function readRoute(): RouteId {
  const h = window.location.hash.replace(/^#\/?/, "");
  return (ROUTES.find((r) => r.id === h)?.id ?? "panou") as RouteId;
}

export default function App() {
  const [phase, setPhase] = useState<Phase>({ kind: "boot" });

  const loadMe = useCallback(async () => {
    const user = await getUser();
    if (!user) return setPhase((p) => (p.kind === "anon" ? p : { kind: "anon" }));
    try {
      const me = await api.get<Me>("/me");
      setPhase({ kind: "in", me });
    } catch (err) {
      if (err instanceof ApiError && err.status === 403) setPhase({ kind: "denied", email: user.email ?? "" });
      else if (err instanceof ApiError && err.status === 401) setPhase({ kind: "anon" });
      else setPhase({ kind: "error", message: err instanceof Error ? err.message : "Eroare" });
    }
  }, []);

  useEffect(() => {
    (async () => {
      if (AUTH_HASH.test(window.location.hash)) {
        try {
          const result = await handleAuthCallback();
          history.replaceState(null, "", window.location.pathname);
          if (result?.type === "invite") return setPhase({ kind: "anon", mode: "invite", inviteToken: result.token });
          if (result?.type === "recovery") return setPhase({ kind: "anon", mode: "reset" });
        } catch (err) {
          history.replaceState(null, "", window.location.pathname);
          return setPhase({ kind: "anon", notice: err instanceof Error ? err.message : "Linkul nu mai este valid." });
        }
      }
      await loadMe();
    })();
    return onAuthChange((event) => {
      if (event === AUTH_EVENTS.LOGOUT) setPhase({ kind: "anon" });
    });
  }, [loadMe]);

  if (phase.kind === "boot")
    return (
      <div className="boot">
        <img src="/icon.svg" alt="" width={56} height={56} />
        <div className="boot__bar" />
      </div>
    );
  if (phase.kind === "anon")
    return <AuthScreen key={phase.mode ?? "login"} initialMode={phase.mode} inviteToken={phase.inviteToken} notice={phase.notice} onDone={loadMe} />;
  if (phase.kind === "denied" || phase.kind === "error")
    return (
      <div className="center-card">
        <div className="card card--pad">
          <Icon name="shield" size={32} />
          <h2>{phase.kind === "denied" ? "Acces neautorizat" : "Nu s-a putut încărca aplicația"}</h2>
          <p className="muted">
            {phase.kind === "denied"
              ? `Contul ${phase.email} nu face parte din echipă. Cere CEO-ului să te adauge din secțiunea „Echipă”.`
              : phase.message}
          </p>
          <div className="row-gap">
            {phase.kind === "error" && <button className="btn btn--primary" onClick={loadMe}>Reîncearcă</button>}
            <button className="btn btn--ghost" onClick={() => logout().finally(() => setPhase({ kind: "anon" }))}>Ieși din cont</button>
          </div>
        </div>
      </div>
    );

  return <Shell me={phase.me} onLogout={() => logout().finally(() => setPhase({ kind: "anon" }))} />;
}

const ROLE_LABEL = { owner: "CEO · Proprietar", admin: "Administrator", operator: "Operator" };

function Shell({ me, onLogout }: { me: Me; onLogout: () => void }) {
  const [route, setRoute] = useState<RouteId>(readRoute);
  const isManager = me.role === "owner" || me.role === "admin";
  useEffect(() => {
    const on = () => setRoute(readRoute());
    window.addEventListener("hashchange", on);
    return () => window.removeEventListener("hashchange", on);
  }, []);
  const nav = ROUTES.filter((r) => !("managers" in r) || isManager);
  const current = route === "echipa" && !isManager ? "panou" : route;
  const first = (me.name || me.email).split(/[\s@]/)[0];

  return (
    <div className="shell">
      <aside className="sidebar">
        <a className="brand-mark" href="#/panou">
          <img src="/icon.svg" alt="" width={36} height={36} />
          <div>
            <strong>TransLogix</strong>
            <span>Tincu Sergiu</span>
          </div>
        </a>
        <nav className="nav">
          {nav.map((r) => (
            <a key={r.id} href={`#/${r.id}`} className={`nav__item${current === r.id ? " is-active" : ""}`}>
              <Icon name={r.icon} />
              <span>{r.label}</span>
            </a>
          ))}
        </nav>
        <div className="sidebar__user">
          <div className="avatar">{first.slice(0, 1).toUpperCase()}</div>
          <div className="sidebar__who">
            <strong title={me.email}>{me.name || me.email}</strong>
            <span>{ROLE_LABEL[me.role]}</span>
          </div>
          <button className="icon-btn" onClick={onLogout} title="Ieși din cont" aria-label="Ieși din cont">
            <Icon name="logout" />
          </button>
        </div>
      </aside>

      <main className="main">
        <header className="topbar">
          <img src="/icon.svg" alt="" width={30} height={30} />
          <strong>TransLogix</strong>
          <button className="icon-btn" onClick={onLogout} aria-label="Ieși din cont"><Icon name="logout" /></button>
        </header>
        <div className="page" key={current}>
          {current === "panou" && <Dashboard me={me} />}
          {current === "scadente" && <Deadlines me={me} />}
          {current === "flota" && <Fleet me={me} />}
          {current === "arhiva" && <Documents me={me} />}
          {current === "asistent" && <Assistant me={me} />}
          {current === "echipa" && <Team me={me} />}
        </div>
      </main>

      <nav className="bottom-nav">
        {nav.map((r) => (
          <a key={r.id} href={`#/${r.id}`} className={current === r.id ? "is-active" : ""}>
            <Icon name={r.icon} size={20} />
            <span>{r.label.replace(" AI", "")}</span>
          </a>
        ))}
      </nav>
    </div>
  );
}
