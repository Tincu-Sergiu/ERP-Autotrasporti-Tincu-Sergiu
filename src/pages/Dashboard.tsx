import { useEffect, useState, type FormEvent } from "react";
import { api, type Deadline, type Me, type Task } from "../lib/api";
import { fmtDate, monthLabel, relLabel, shiftMonth, statusOf, todayISO } from "../lib/format";
import { DeleteButton, Icon, Plate, SkeletonRows, StatusPill, useToast } from "../components/ui";

type DashData = {
  today: string;
  counts: { expired: number; warning: number; ok: number };
  upcoming: Deadline[];
  totals: { vehicles: number; drivers: number; documents: number };
};

function greeting() {
  const h = Number(new Intl.DateTimeFormat("en-GB", { hour: "numeric", timeZone: "Europe/Rome" }).format(new Date()));
  return h < 12 ? "Bună dimineața" : h < 18 ? "Bună ziua" : "Bună seara";
}

export function Dashboard({ me }: { me: Me }) {
  const [data, setData] = useState<DashData | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    api.get<DashData>("/dashboard").then(setData).catch((e) => setError(e.message));
  }, []);
  const first = (me.name || me.email).split(/[\s@]/)[0];
  const today = data?.today ?? todayISO();
  const dateLong = new Intl.DateTimeFormat("ro-RO", { weekday: "long", day: "numeric", month: "long", timeZone: "Europe/Rome" }).format(new Date());

  return (
    <>
      <div className="page-head">
        <div>
          <p className="eyebrow">{dateLong}</p>
          <h1>{greeting()}, {first}.</h1>
        </div>
        <a className="btn btn--primary" href="#/scadente"><Icon name="plus" /> Scadență nouă</a>
      </div>

      {error && <div className="banner banner--err">{error}</div>}

      <section className="kpis">
        <a href="#/scadente" className="kpi kpi--expired" style={{ animationDelay: "0ms" }}>
          <span className="kpi__label">Expirate</span>
          <span className="kpi__value">{data ? data.counts.expired : "–"}</span>
          <span className="kpi__hint">necesită acțiune imediată</span>
        </a>
        <a href="#/scadente" className="kpi kpi--warning" style={{ animationDelay: "70ms" }}>
          <span className="kpi__label">În 30 de zile</span>
          <span className="kpi__value">{data ? data.counts.warning : "–"}</span>
          <span className="kpi__hint">de programat acum</span>
        </a>
        <a href="#/scadente" className="kpi kpi--ok" style={{ animationDelay: "140ms" }}>
          <span className="kpi__label">În regulă</span>
          <span className="kpi__value">{data ? data.counts.ok : "–"}</span>
          <span className="kpi__hint">fără griji luna asta</span>
        </a>
        <div className="kpi kpi--fleet" style={{ animationDelay: "210ms" }}>
          <span className="kpi__label">Flotă</span>
          <div className="kpi__split">
            <a href="#/flota"><b>{data?.totals.vehicles ?? "–"}</b> vehicule</a>
            <a href="#/flota"><b>{data?.totals.drivers ?? "–"}</b> șoferi</a>
            <a href="#/arhiva"><b>{data?.totals.documents ?? "–"}</b> acte</a>
          </div>
        </div>
      </section>

      <div className="grid-2">
        <section className="card">
          <div className="card__head">
            <h2>Următoarele scadențe</h2>
            <a className="link" href="#/scadente">Vezi toate →</a>
          </div>
          {!data ? (
            <SkeletonRows rows={5} />
          ) : data.upcoming.length === 0 ? (
            <div className="empty empty--inline">
              <p>Nicio scadență în următoarele 60 de zile. Adaugă revisione, RCA, CQC… ca să primești alerte aici.</p>
              <a className="btn btn--ghost" href="#/scadente"><Icon name="plus" /> Adaugă prima scadență</a>
            </div>
          ) : (
            <ol className="timeline">
              {data.upcoming.map((d) => (
                <li key={d.id} className={`timeline__item is-${statusOf(d.dueDate, today)}`}>
                  <div className="timeline__date">
                    <span>{fmtDate(d.dueDate).slice(0, 5)}</span>
                    <small>{relLabel(d.dueDate, today)}</small>
                  </div>
                  <div className="timeline__body">
                    <strong>{d.docType}</strong>
                    <span className="timeline__who">
                      {d.vehiclePlate ? <Plate value={d.vehiclePlate} small /> : d.driverName ? <><Icon name="user" size={14} /> {d.driverName}</> : "Firmă"}
                    </span>
                  </div>
                  <StatusPill dueDate={d.dueDate} today={today} />
                </li>
              ))}
            </ol>
          )}
        </section>

        <MonthlyChecklist />
      </div>
    </>
  );
}

function MonthlyChecklist() {
  const [month, setMonth] = useState(() => todayISO().slice(0, 7));
  const [tasks, setTasks] = useState<Task[] | null>(null);
  const [title, setTitle] = useState("");
  const toast = useToast();

  useEffect(() => {
    setTasks(null);
    api.get<{ tasks: Task[] }>(`/tasks?month=${month}`).then((r) => setTasks(r.tasks)).catch((e) => toast(e.message, "err"));
  }, [month, toast]);

  async function toggle(t: Task) {
    setTasks((list) => list?.map((x) => (x.id === t.id ? { ...x, done: !t.done } : x)) ?? null);
    try {
      await api.patch(`/tasks/${t.id}`, { done: !t.done });
    } catch (e) {
      setTasks((list) => list?.map((x) => (x.id === t.id ? t : x)) ?? null);
      toast((e as Error).message, "err");
    }
  }
  async function add(e: FormEvent) {
    e.preventDefault();
    if (!title.trim()) return;
    try {
      const row = await api.post<Task | null>("/tasks", { month, title });
      if (row) setTasks((l) => [...(l ?? []), row]);
      setTitle("");
    } catch (err) {
      toast((err as Error).message, "err");
    }
  }
  async function remove(t: Task) {
    await api.del(`/tasks/${t.id}`);
    setTasks((l) => l?.filter((x) => x.id !== t.id) ?? null);
  }

  const done = tasks?.filter((t) => t.done).length ?? 0;
  const total = tasks?.length ?? 0;

  return (
    <section className="card">
      <div className="card__head">
        <h2>Checklist lunar</h2>
        <div className="month-switch">
          <button className="icon-btn" onClick={() => setMonth(shiftMonth(month, -1))} aria-label="Luna anterioară"><Icon name="chevL" size={16} /></button>
          <span>{monthLabel(month)}</span>
          <button className="icon-btn" onClick={() => setMonth(shiftMonth(month, 1))} aria-label="Luna următoare"><Icon name="chevR" size={16} /></button>
        </div>
      </div>
      <div className="progress" aria-label={`${done} din ${total} finalizate`}>
        <div className="progress__bar" style={{ transform: `scaleX(${total ? done / total : 0})` }} />
      </div>
      <p className="muted small">{done} din {total} finalizate</p>
      {!tasks ? (
        <SkeletonRows rows={4} />
      ) : (
        <ul className="checklist">
          {tasks.map((t) => (
            <li key={t.id} className={t.done ? "is-done" : ""}>
              <label>
                <input type="checkbox" checked={t.done} onChange={() => toggle(t)} />
                <span className="checkbox" aria-hidden="true"><Icon name="check" size={14} /></span>
                <span className="checklist__title">{t.title}</span>
              </label>
              <DeleteButton onConfirm={() => remove(t)} label="Elimină sarcina" />
            </li>
          ))}
        </ul>
      )}
      <form className="inline-add" onSubmit={add}>
        <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Adaugă o sarcină pentru luna aceasta…" />
        <button className="btn btn--ghost" aria-label="Adaugă"><Icon name="plus" /></button>
      </form>
    </section>
  );
}
