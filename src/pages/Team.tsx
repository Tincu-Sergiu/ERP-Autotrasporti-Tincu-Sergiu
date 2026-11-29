import { useEffect, useState, type FormEvent } from "react";
import { api, type Me, type TeamMember } from "../lib/api";
import { DeleteButton, Field, Icon, SkeletonRows, useToast } from "../components/ui";

export function Team({ me }: { me: Me }) {
  const [data, setData] = useState<{ owner: string; members: TeamMember[] } | null>(null);
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [role, setRole] = useState<"operator" | "admin">("operator");
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  const isOwner = me.role === "owner";

  const load = () => api.get<{ owner: string; members: TeamMember[] }>("/team").then(setData).catch((e) => toast(e.message, "err"));
  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function add(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      await api.post("/team", { email, name, role });
      toast(`${email} poate acum să-și activeze contul`);
      setEmail("");
      setName("");
      setRole("operator");
      load();
    } catch (err) {
      toast((err as Error).message, "err");
    } finally {
      setBusy(false);
    }
  }
  async function remove(m: TeamMember) {
    try {
      await api.del(`/team/${m.id}`);
      toast(`Accesul pentru ${m.email} a fost revocat`);
      load();
    } catch (err) {
      toast((err as Error).message, "err");
    }
  }

  return (
    <>
      <div className="page-head">
        <div>
          <p className="eyebrow">Echipă & acces</p>
          <h1>Cine poate intra în aplicație.</h1>
        </div>
      </div>

      <div className="grid-2 grid-2--team">
        <section className="card">
          <div className="card__head"><h2>Adaugă o persoană</h2></div>
          <p className="muted small">
            Persoana adăugată deschide aplicația, apasă „Activează contul” și își creează parola cu acest email. Oricine nu e pe listă este blocat automat.
          </p>
          <form className="form" onSubmit={add}>
            <Field label="Email"><input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required /></Field>
            <Field label="Nume"><input value={name} onChange={(e) => setName(e.target.value)} placeholder="ex. Maria – contabilitate" /></Field>
            <Field label="Rol">
              <div className="segmented">
                <button type="button" className={role === "operator" ? "is-active" : ""} onClick={() => setRole("operator")}>Operator</button>
                <button type="button" className={role === "admin" ? "is-active" : ""} onClick={() => setRole("admin")} disabled={!isOwner} title={isOwner ? undefined : "Doar CEO-ul poate numi administratori"}>Administrator</button>
              </div>
            </Field>
            <ul className="role-help muted small">
              <li><b>Operator</b> – adaugă și editează flotă, scadențe și documente, folosește asistentul AI. Nu poate șterge.</li>
              <li><b>Administrator</b> – tot ce face operatorul, plus ștergere și gestionarea operatorilor.</li>
            </ul>
            <div className="form__actions">
              <button className="btn btn--primary" disabled={busy}><Icon name="plus" /> {busy ? "Se adaugă…" : "Acordă acces"}</button>
            </div>
          </form>
        </section>

        <section className="card">
          <div className="card__head"><h2>Persoane cu acces</h2></div>
          {!data ? (
            <SkeletonRows rows={3} />
          ) : (
            <ul className="team-list">
              <li className="team-list__owner">
                <div className="avatar">{(data.owner || "?").slice(0, 1).toUpperCase()}</div>
                <div>
                  <strong>{data.owner || "—"}</strong>
                  <span className="muted small">CEO · Proprietar — acces complet, permanent</span>
                </div>
                <Icon name="shield" />
              </li>
              {data.members.map((m) => (
                <li key={m.id}>
                  <div className="avatar avatar--muted">{(m.name || m.email).slice(0, 1).toUpperCase()}</div>
                  <div>
                    <strong>{m.name || m.email}</strong>
                    <span className="muted small">{m.name ? `${m.email} · ` : ""}{m.role === "admin" ? "Administrator" : "Operator"}</span>
                  </div>
                  {(isOwner || m.role !== "admin") && <DeleteButton onConfirm={() => remove(m)} label="Revocă accesul" />}
                </li>
              ))}
              {data.members.length === 0 && <li className="muted small team-list__empty">Deocamdată doar tu ai acces.</li>}
            </ul>
          )}
        </section>
      </div>
    </>
  );
}
