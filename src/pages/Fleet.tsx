import { useEffect, useState, type FormEvent } from "react";
import { api, type Deadline, type Driver, type Me, type Vehicle } from "../lib/api";
import { VEHICLE_KINDS, fmtDate, relLabel, statusOf, todayISO } from "../lib/format";
import { DeleteButton, Empty, Field, Icon, Modal, Plate, SkeletonRows, useToast } from "../components/ui";
import { DeadlineForm } from "./Deadlines";

type Tab = "vehicles" | "drivers";

export function Fleet({ me }: { me: Me }) {
  const [tab, setTab] = useState<Tab>("vehicles");
  const [vehicles, setVehicles] = useState<Vehicle[] | null>(null);
  const [drivers, setDrivers] = useState<Driver[] | null>(null);
  const [deadlines, setDeadlines] = useState<Deadline[]>([]);
  const [editV, setEditV] = useState<Vehicle | "new" | null>(null);
  const [editD, setEditD] = useState<Driver | "new" | null>(null);
  const [addDeadline, setAddDeadline] = useState<{ vehicleId?: number; driverId?: number } | null>(null);
  const toast = useToast();
  const canDelete = me.role !== "operator";
  const today = todayISO();

  const load = () =>
    Promise.all([api.get<Vehicle[]>("/vehicles"), api.get<Driver[]>("/drivers"), api.get<Deadline[]>("/deadlines")])
      .then(([v, d, dl]) => {
        setVehicles(v);
        setDrivers(d);
        setDeadlines(dl);
      })
      .catch((e) => toast(e.message, "err"));
  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const forVehicle = (id: number) => deadlines.filter((d) => d.vehicleId === id);
  const forDriver = (id: number) => deadlines.filter((d) => d.driverId === id);

  async function removeVehicle(v: Vehicle) {
    try {
      await api.del(`/vehicles/${v.id}`);
      toast(`${v.plate} a fost șters`);
      load();
    } catch (e) {
      toast((e as Error).message, "err");
    }
  }
  async function removeDriver(d: Driver) {
    try {
      await api.del(`/drivers/${d.id}`);
      toast(`${d.fullName} a fost șters`);
      load();
    } catch (e) {
      toast((e as Error).message, "err");
    }
  }

  return (
    <>
      <div className="page-head">
        <div>
          <p className="eyebrow">Gestionare flotă</p>
          <h1>Vehicule și șoferi.</h1>
        </div>
        <button className="btn btn--primary" onClick={() => (tab === "vehicles" ? setEditV("new") : setEditD("new"))}>
          <Icon name="plus" /> {tab === "vehicles" ? "Vehicul nou" : "Șofer nou"}
        </button>
      </div>

      <div className="segmented segmented--lg">
        <button className={tab === "vehicles" ? "is-active" : ""} onClick={() => setTab("vehicles")}>
          <Icon name="truck" size={16} /> Vehicule <span>{vehicles?.length ?? ""}</span>
        </button>
        <button className={tab === "drivers" ? "is-active" : ""} onClick={() => setTab("drivers")}>
          <Icon name="user" size={16} /> Șoferi <span>{drivers?.length ?? ""}</span>
        </button>
      </div>

      {tab === "vehicles" &&
        (!vehicles ? (
          <SkeletonRows rows={3} />
        ) : vehicles.length === 0 ? (
          <section className="card"><Empty icon="truck" title="Niciun vehicul" text="Adaugă trattori, semirimorchi și furgoni ca să urmărești revisione, RCA și tahografe." action={<button className="btn btn--primary" onClick={() => setEditV("new")}><Icon name="plus" /> Adaugă vehicul</button>} /></section>
        ) : (
          <div className="asset-grid">
            {vehicles.map((v, i) => (
              <article key={v.id} className="asset" style={{ animationDelay: `${i * 50}ms` }}>
                <header>
                  <Plate value={v.plate} />
                  <div className="asset__actions">
                    <button className="icon-btn" onClick={() => setEditV(v)} aria-label="Editează"><Icon name="edit" size={16} /></button>
                    {canDelete && <DeleteButton onConfirm={() => removeVehicle(v)} />}
                  </div>
                </header>
                <p className="asset__meta">{VEHICLE_KINDS[v.kind] ?? v.kind}{v.model && ` · ${v.model}`}{v.year ? ` · ${v.year}` : ""}</p>
                <DeadlineMini items={forVehicle(v.id)} today={today} />
                <button className="link small" onClick={() => setAddDeadline({ vehicleId: v.id })}>+ Adaugă scadență</button>
              </article>
            ))}
          </div>
        ))}

      {tab === "drivers" &&
        (!drivers ? (
          <SkeletonRows rows={3} />
        ) : drivers.length === 0 ? (
          <section className="card"><Empty icon="user" title="Niciun șofer" text="Adaugă șoferii ca să urmărești patente, CQC și carta tahografică." action={<button className="btn btn--primary" onClick={() => setEditD("new")}><Icon name="plus" /> Adaugă șofer</button>} /></section>
        ) : (
          <div className="asset-grid">
            {drivers.map((d, i) => (
              <article key={d.id} className="asset" style={{ animationDelay: `${i * 50}ms` }}>
                <header>
                  <div className="driver-head">
                    <div className="avatar avatar--lg">{d.fullName.slice(0, 1).toUpperCase()}</div>
                    <strong>{d.fullName}</strong>
                  </div>
                  <div className="asset__actions">
                    <button className="icon-btn" onClick={() => setEditD(d)} aria-label="Editează"><Icon name="edit" size={16} /></button>
                    {canDelete && <DeleteButton onConfirm={() => removeDriver(d)} />}
                  </div>
                </header>
                <p className="asset__meta">
                  {d.phone ? <a href={`tel:${d.phone}`}>{d.phone}</a> : "fără telefon"}
                  {d.email && <> · <a href={`mailto:${d.email}`}>{d.email}</a></>}
                </p>
                <DeadlineMini items={forDriver(d.id)} today={today} />
                <button className="link small" onClick={() => setAddDeadline({ driverId: d.id })}>+ Adaugă scadență</button>
              </article>
            ))}
          </div>
        ))}

      {editV && <VehicleForm initial={editV === "new" ? null : editV} onClose={() => setEditV(null)} onSaved={() => { setEditV(null); load(); }} />}
      {editD && <DriverForm initial={editD === "new" ? null : editD} onClose={() => setEditD(null)} onSaved={() => { setEditD(null); load(); }} />}
      {addDeadline && (
        <DeadlineForm
          initial={null}
          preset={addDeadline}
          vehicles={vehicles ?? []}
          drivers={drivers ?? []}
          onClose={() => setAddDeadline(null)}
          onSaved={() => { setAddDeadline(null); load(); }}
        />
      )}
    </>
  );
}

function DeadlineMini({ items, today }: { items: Deadline[]; today: string }) {
  if (!items.length) return <p className="muted small asset__none">Nicio scadență înregistrată</p>;
  return (
    <ul className="mini-deadlines">
      {items.slice(0, 4).map((d) => (
        <li key={d.id} className={`is-${statusOf(d.dueDate, today)}`}>
          <span className="pill__dot" />
          <span className="mini-deadlines__type">{d.docType}</span>
          <span className="mono" title={relLabel(d.dueDate, today)}>{fmtDate(d.dueDate)}</span>
        </li>
      ))}
      {items.length > 4 && <li className="muted small">+{items.length - 4} altele</li>}
    </ul>
  );
}

function VehicleForm({ initial, onClose, onSaved }: { initial: Vehicle | null; onClose: () => void; onSaved: () => void }) {
  const toast = useToast();
  const [f, setF] = useState({ plate: initial?.plate ?? "", kind: initial?.kind ?? "trattore", model: initial?.model ?? "", year: initial?.year ? String(initial.year) : "", notes: initial?.notes ?? "" });
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      if (initial) await api.put(`/vehicles/${initial.id}`, f);
      else await api.post("/vehicles", f);
      toast("Vehicul salvat");
      onSaved();
    } catch (err) {
      toast((err as Error).message, "err");
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal title={initial ? "Editează vehiculul" : "Vehicul nou"} onClose={onClose}>
      <form className="form" onSubmit={submit}>
        <div className="form__row">
          <Field label="Targă"><input className="mono upper" value={f.plate} onChange={set("plate")} placeholder="AB 123 CD" required autoFocus /></Field>
          <Field label="Tip">
            <select value={f.kind} onChange={set("kind")}>
              {Object.entries(VEHICLE_KINDS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </Field>
        </div>
        <div className="form__row">
          <Field label="Marcă / model"><input value={f.model} onChange={set("model")} placeholder="ex. Scania R450" /></Field>
          <Field label="An"><input type="number" min={1980} max={2100} value={f.year} onChange={set("year")} /></Field>
        </div>
        <Field label="Note"><textarea rows={2} value={f.notes} onChange={set("notes")} /></Field>
        <div className="form__actions">
          <button type="button" className="btn btn--ghost" onClick={onClose}>Anulează</button>
          <button className="btn btn--primary" disabled={busy}>{busy ? "Se salvează…" : "Salvează"}</button>
        </div>
      </form>
    </Modal>
  );
}

function DriverForm({ initial, onClose, onSaved }: { initial: Driver | null; onClose: () => void; onSaved: () => void }) {
  const toast = useToast();
  const [f, setF] = useState({ fullName: initial?.fullName ?? "", phone: initial?.phone ?? "", email: initial?.email ?? "", notes: initial?.notes ?? "" });
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      if (initial) await api.put(`/drivers/${initial.id}`, f);
      else await api.post("/drivers", f);
      toast("Șofer salvat");
      onSaved();
    } catch (err) {
      toast((err as Error).message, "err");
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal title={initial ? "Editează șoferul" : "Șofer nou"} onClose={onClose}>
      <form className="form" onSubmit={submit}>
        <Field label="Nume complet"><input value={f.fullName} onChange={set("fullName")} required autoFocus /></Field>
        <div className="form__row">
          <Field label="Telefon"><input type="tel" value={f.phone} onChange={set("phone")} placeholder="+39 …" /></Field>
          <Field label="Email"><input type="email" value={f.email} onChange={set("email")} /></Field>
        </div>
        <Field label="Note"><textarea rows={2} value={f.notes} onChange={set("notes")} /></Field>
        <div className="form__actions">
          <button type="button" className="btn btn--ghost" onClick={onClose}>Anulează</button>
          <button className="btn btn--primary" disabled={busy}>{busy ? "Se salvează…" : "Salvează"}</button>
        </div>
      </form>
    </Modal>
  );
}
