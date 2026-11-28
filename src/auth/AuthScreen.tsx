import { useEffect, useState, type FormEvent } from "react";
import {
  AuthError,
  MissingIdentityError,
  acceptInvite,
  getSettings,
  login,
  oauthLogin,
  requestPasswordRecovery,
  signup,
  updateUser,
} from "@netlify/identity";
import { Icon } from "../components/ui";

type Mode = "login" | "signup" | "forgot" | "reset" | "invite";

function explain(err: unknown, mode: Mode): string {
  if (err instanceof MissingIdentityError) return "Autentificarea nu este încă activă pe acest site.";
  if (err instanceof AuthError) {
    if (err.status === 401 && mode === "login") return "Email sau parolă greșită.";
    if (err.status === 401 || err.status === 403)
      return "Această adresă nu are acces. Cere CEO-ului să te adauge în echipă.";
    if (err.status === 422) return "Date invalide. Parola trebuie să aibă cel puțin 8 caractere.";
    if (err.status === 429) return "Prea multe încercări. Verifică emailul sau încearcă peste câteva minute.";
    if (/confirm/i.test(err.message)) return "Confirmă mai întâi adresa de email (verifică inboxul).";
    return err.message;
  }
  return "Ceva n-a mers. Încearcă din nou.";
}

export function AuthScreen({
  initialMode = "login",
  inviteToken,
  onDone,
  notice,
}: {
  initialMode?: Mode;
  inviteToken?: string;
  onDone: () => void;
  notice?: string;
}) {
  const [mode, setMode] = useState<Mode>(initialMode);
  const [email, setEmail] = useState(() => localStorage.getItem("tl:lastEmail") ?? "");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [info, setInfo] = useState(notice ?? "");
  const [google, setGoogle] = useState(false);

  useEffect(() => {
    getSettings()
      .then((s) => setGoogle(Boolean(s.providers?.google)))
      .catch(() => {});
  }, []);

  const go = (m: Mode) => {
    setMode(m);
    setError("");
    setInfo("");
  };

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    setInfo("");
    try {
      if (mode === "login") {
        await login(email.trim(), password);
        localStorage.setItem("tl:lastEmail", email.trim());
        onDone();
      } else if (mode === "signup") {
        const user = await signup(email.trim(), password, { full_name: name.trim() });
        localStorage.setItem("tl:lastEmail", email.trim());
        if (user.confirmedAt) onDone();
        else {
          setInfo("Ți-am trimis un email de confirmare. Deschide linkul din email și vei intra direct în aplicație.");
          setMode("login");
        }
      } else if (mode === "forgot") {
        await requestPasswordRecovery(email.trim());
        setInfo("Dacă adresa există, ai primit un email cu linkul de resetare.");
      } else if (mode === "reset") {
        await updateUser({ password });
        onDone();
      } else if (mode === "invite" && inviteToken) {
        await acceptInvite(inviteToken, password);
        onDone();
      }
    } catch (err) {
      setError(explain(err, mode));
    } finally {
      setBusy(false);
    }
  }

  const titles: Record<Mode, [string, string]> = {
    login: ["Bine ai revenit", "Intră în panoul de comandă al flotei."],
    signup: ["Activează contul", "Doar adresele autorizate de CEO pot crea un cont."],
    forgot: ["Resetare parolă", "Îți trimitem un link pe email."],
    reset: ["Parolă nouă", "Alege o parolă nouă pentru contul tău."],
    invite: ["Acceptă invitația", "Setează parola și intră în aplicație."],
  };
  const needsPassword = mode !== "forgot";
  const needsEmail = mode === "login" || mode === "signup" || mode === "forgot";

  return (
    <div className="auth">
      <aside className="auth__brand">
        <div className="auth__road" aria-hidden="true" />
        <div className="brand-mark">
          <img src="/icon.svg" alt="" width={44} height={44} />
          <div>
            <strong>TransLogix</strong>
            <span>Autotrasporti Tincu Sergiu</span>
          </div>
        </div>
        <div className="auth__claim">
          <h1>
            Flota, actele și
            <br />
            scadențele — <em>sub control.</em>
          </h1>
          <ul>
            <li><Icon name="calendar" size={16} /> Alerte pentru revisione, RCA, CQC, tahograf</li>
            <li><Icon name="folder" size={16} /> Arhivă CMR, facturi și contracte</li>
            <li><Icon name="spark" size={16} /> Asistent AI: contabil, avocat, secretară</li>
          </ul>
        </div>
        <p className="auth__secure"><Icon name="shield" size={14} /> Acces doar pentru persoanele autorizate</p>
      </aside>

      <main className="auth__panel">
        <form className="auth__form" onSubmit={submit}>
          <h2>{titles[mode][0]}</h2>
          <p className="muted">{titles[mode][1]}</p>

          {info && <div className="banner banner--info">{info}</div>}
          {error && <div className="banner banner--err" role="alert">{error}</div>}

          {mode === "signup" && (
            <label className="field">
              <span className="field__label">Nume complet</span>
              <input value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" required />
            </label>
          )}
          {needsEmail && (
            <label className="field">
              <span className="field__label">Email</span>
              <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="username" required autoFocus={!email} />
            </label>
          )}
          {needsPassword && (
            <label className="field">
              <span className="field__label">Parolă</span>
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete={mode === "login" ? "current-password" : "new-password"}
                minLength={mode === "login" ? undefined : 8}
                required
                autoFocus={Boolean(email) || !needsEmail}
              />
            </label>
          )}

          <button className="btn btn--primary btn--block" disabled={busy}>
            {busy ? "Se verifică…" : mode === "login" ? "Intră" : mode === "signup" ? "Creează contul" : mode === "forgot" ? "Trimite linkul" : "Salvează și intră"}
          </button>

          {google && (mode === "login" || mode === "signup") && (
            <>
              <div className="divider"><span>sau</span></div>
              <button type="button" className="btn btn--ghost btn--block" onClick={() => oauthLogin("google")}>
                <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true"><path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3A12 12 0 1 1 24 12c3 0 5.8 1.1 7.9 3l5.7-5.7A20 20 0 1 0 44 24c0-1.2-.1-2.4-.4-3.5z"/><path fill="#FF3D00" d="m6.3 14.7 6.6 4.8A12 12 0 0 1 24 12c3 0 5.8 1.1 7.9 3l5.7-5.7A20 20 0 0 0 6.3 14.7z"/><path fill="#4CAF50" d="M24 44a20 20 0 0 0 13.4-5.2l-6.2-5.2A12 12 0 0 1 12.7 28l-6.5 5A20 20 0 0 0 24 44z"/><path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3a12 12 0 0 1-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.2-.1-2.4-.4-3.5z"/></svg>
                Continuă cu Google
              </button>
            </>
          )}

          <div className="auth__links">
            {mode === "login" && (
              <>
                <button type="button" className="link" onClick={() => go("forgot")}>Ai uitat parola?</button>
                <button type="button" className="link" onClick={() => go("signup")}>Prima dată aici? Activează contul</button>
              </>
            )}
            {(mode === "signup" || mode === "forgot") && (
              <button type="button" className="link" onClick={() => go("login")}>← Înapoi la autentificare</button>
            )}
          </div>
        </form>
      </main>
    </div>
  );
}
