import { useEffect, useMemo, useState, type FormEvent } from "react";
import { api, type Deadline, type Driver, type Me, type Vehicle } from "../lib/api";
import { COMPANY_DOCS, DRIVER_DOCS, VEHICLE_DOCS, fmtDate, relLabel, statusOf, todayISO, type Status } from "../lib/format";
import { DeleteButton, Empty, Field, Icon, Modal, Plate, SkeletonRows, StatusPill, useToast } from "../components/ui";

type Filter = "all" | Status;
type Subject = "vehicle" | "driver" | "company";

export function Deadlines({ me: _me }: { me: Me }) {
  const [rows, setRows] = useState<Deadline[] | null>(null);
  const [vehicles, setVehicles] = useState<Vehicle[]>([]);
  const [drivers, setDrivers] = useState<Driver[]>([]);
  const [filter, setFilter] = useState<Filter>("all");
  const [q, setQ] = useState("");
  const [editing, setEditing] = useState<Deadline | "new" | null>(null);
  const toast = useToast();
  const today = todayISO();

  const load = () =>
    Promise.all([api.get<Deadline[]>("/deadlines"), api.get<Vehicle[]>("/vehicles"), api.get<Driver[]>("/drivers")])
      .then(([d, v, dr]) => {
        setRows(d);
        setVehicles(v);
        setDrivers(dr);
      })
      .catch((e) => toast(e.message, "err"));
  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const counts = useMemo(() => {
    const c = { all: 0, expired: 0, warning: 0, ok: 0 };
    rows?.forEach((r) => {
      c.all++;
      c[statusOf(r.dueDate, today)]++;
    });
    return c;
  }, [rows, today]);

  const visible = (rows ?? []).filter((r) => {
    if (filter !== "all" && statusOf(r.dueDate, today) !== filter) return false;
    if (!q) return true;
    const hay = `${r.docType} ${r.vehiclePlate ?? ""} ${r.driverName ?? ""} ${r.notes}`.toLowerCase();
    return hay.includes(q.toLowerCase());
  });

  async function remove(d: Deadline) {
    try {
      await api.del(`/deadlines/${d.id}`);
      setRows((r) => r?.filter((x) => x.id !== d.id) ?? null);
      toast("Scadență ștearsă");
    } catch (e) {
      toast((e as Error).message, "err");
    }
  }

  return (
    <>
      <div className="page-head">
        <div>
          <p className="eyebrow">Scadențe</p>
          <h1>Ce expiră și când.</h1>
        </div>
        <button className="btn btn--primary" onClick={() => setEditing("new")}><Icon name="plus" /> Scadență nouă</button>
      </div>

      <div className="toolbar">
        <div className="chips" role="tablist">
          {([
            ["all", "Toate"],
            ["expired", "Expirate"],
            ["warning", "În 30 zile"],
            ["ok", "În regulă"],
          ] as [Filter, string][]).map(([k, label]) => (
            <button key={k} className={`chip chip--${k}${filter === k ? " is-active" : ""}`} onClick={() => setFilter(k)}>
              {label} <span>{counts[k]}</span>
            </button>
          ))}
        </div>
        <div className="search">
          <Icon name="search" size={16} />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Caută după act, targă, șofer…" />
        </div>
      </div>

      <section className="card card--flush">
        {!rows ? (
          <SkeletonRows rows={6} />
        ) : visible.length === 0 ? (
          <Empty
            icon="calendar"
            title={rows.length ? "Nimic aici" : "Nicio scadență încă"}
            text={rows.length ? "Niciun rezultat pentru filtrul ales." : "Adaugă revisione, asigurări, CQC, patente — te anunțăm din timp."}
            action={!rows.length && <button className="btn btn--primary" onClick={() => setEditing("new")}><Icon name="plus" /> Adaugă scadență</button>}
          />
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Pentru</th>
                  <th>Document</th>
                  <th>Scadență</th>
                  <th>Status</th>
                  <th aria-label="Acțiuni" />
                </tr>
              </thead>
              <tbody>
                {visible.map((d) => (
                  <tr key={d.id} className={`row-${statusOf(d.dueDate, today)}`}>
                    <td data-label="Pentru">
                      {d.vehiclePlate ? <Plate value={d.vehiclePlate} small /> : d.driverName ? <span className="who"><Icon name="user" size={14} /> {d.driverName}</span> : <span className="who muted">Firmă</span>}
                    </td>
                    <td data-label="Document">
                      <strong>{d.docType}</strong>
                      {d.notes && <div className="muted small">{d.notes}</div>}
                    </td>
                    <td data-label="Scadență" className="mono">
                      {fmtDate(d.dueDate)}
                      <div className="muted small">{relLabel(d.dueDate, today)}</div>
                    </td>
                    <td data-label="Status"><StatusPill dueDate={d.dueDate} today={today} /></td>
                    <td className="actions">
                      <button className="icon-btn" onClick={() => setEditing(d)} aria-label="Editează / reînnoiește" title="Editează / reînnoiește"><Icon name="edit" size={16} /></button>
                      <DeleteButton onConfirm={() => remove(d)} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {editing && (
        <DeadlineForm
          initial={editing === "new" ? null : editing}
          vehicles={vehicles}
          drivers={drivers}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            load();
          }}
        />
      )}
    </>
  );
}

export function DeadlineForm({
  initial,
  vehicles,
  drivers,
  preset,
  onClose,
  onSaved,
}: {
  initial: Deadline | null;
  vehicles: Vehicle[];
  drivers: Driver[];
  preset?: { vehicleId?: number; driverId?: number };
  onClose: () => void;
  onSaved: () => void;
}) {
  const toast = useToast();
  const startSubject: Subject = initial?.vehicleId || preset?.vehicleId ? "vehicle" : initial?.driverId || preset?.driverId ? "driver" : vehicles.length ? "vehicle" : drivers.length ? "driver" : "company";
  const [subject, setSubject] = useState<Subject>(startSubject);
  const [vehicleId, setVehicleId] = useState<string>(String(initial?.vehicleId ?? preset?.vehicleId ?? vehicles[0]?.id ?? ""));
  const [driverId, setDriverId] = useState<string>(String(initial?.driverId ?? preset?.driverId ?? drivers[0]?.id ?? ""));
  const [docType, setDocType] = useState(initial?.docType ?? "");
  const [dueDate, setDueDate] = useState(initial?.dueDate ?? "");
  const [notes, setNotes] = useState(initial?.notes ?? "");
  const [busy, setBusy] = useState(false);
  const suggestions = subject === "vehicle" ? VEHICLE_DOCS : subject === "driver" ? DRIVER_DOCS : COMPANY_DOCS;

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    const body = {
      vehicleId: subject === "vehicle" ? Number(vehicleId) || null : null,
      driverId: subject === "driver" ? Number(driverId) || null : null,
      docType,
      dueDate,
      notes,
    };
    try {
      if (initial) await api.put(`/deadlines/${initial.id}`, body);
      else await api.post("/deadlines", body);
      toast(initial ? "Scadență actualizată" : "Scadență adăugată");
      onSaved();
    } catch (err) {
      toast((err as Error).message, "err");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal title={initial ? "Editează scadența" : "Scadență nouă"} onClose={onClose}>
      <form className="form" onSubmit={submit}>
        <div className="segmented">
          {([
            ["vehicle", "Vehicul"],
            ["driver", "Șofer"],
            ["company", "Firmă"],
          ] as [Subject, string][]).map(([k, label]) => (
            <button type="button" key={k} className={subject === k ? "is-active" : ""} onClick={() => setSubject(k)}>{label}</button>
          ))}
        </div>
        {subject === "vehicle" && (
          <Field label="Vehicul" hint={vehicles.length ? undefined : "Adaugă întâi un vehicul în secțiunea Flotă."}>
            <select value={vehicleId} onChange={(e) => setVehicleId(e.target.value)} required>
              {vehicles.map((v) => <option key={v.id} value={v.id}>{v.plate} {v.model && `· ${v.model}`}</option>)}
            </select>
          </Field>
        )}
        {subject === "driver" && (
          <Field label="Șofer" hint={drivers.length ? undefined : "Adaugă întâi un șofer în secțiunea Flotă."}>
            <select value={driverId} onChange={(e) => setDriverId(e.target.value)} required>
              {drivers.map((d) => <option key={d.id} value={d.id}>{d.fullName}</option>)}
            </select>
          </Field>
        )}
        <Field label="Tip document">
          <input list="doc-suggestions" value={docType} onChange={(e) => setDocType(e.target.value)} placeholder="ex. Revisione" required />
          <datalist id="doc-suggestions">{suggestions.map((s) => <option key={s} value={s} />)}</datalist>
        </Field>
        <div className="quick-picks">
          {suggestions.slice(0, 5).map((s) => (
            <button type="button" key={s} className={`chip${docType === s ? " is-active" : ""}`} onClick={() => setDocType(s)}>{s}</button>
          ))}
        </div>
        <Field label="Data scadenței">
          <input type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} required />
        </Field>
        <Field label="Note (opțional)">
          <textarea rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="ex. programat la officina Rossi" />
        </Field>
        <div className="form__actions">
          <button type="button" className="btn btn--ghost" onClick={onClose}>Anulează</button>
          <button className="btn btn--primary" disabled={busy || (subject === "vehicle" && !vehicles.length) || (subject === "driver" && !drivers.length)}>
            {busy ? "Se salvează…" : "Salvează"}
          </button>
        </div>
      </form>
    </Modal>
  );
}
