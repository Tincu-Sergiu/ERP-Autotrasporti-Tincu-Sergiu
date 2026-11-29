import { useEffect, useRef, useState, type DragEvent, type FormEvent } from "react";
import { apiFetch, api, type DocRow, type Driver, type Me, type Vehicle } from "../lib/api";
import { DOC_CATEGORIES, fmtDate, fmtSize } from "../lib/format";
import { DeleteButton, Empty, Field, Icon, Modal, Plate, SkeletonRows, useToast } from "../components/ui";

export function Documents({ me }: { me: Me }) {
  const [docs, setDocs] = useState<DocRow[] | null>(null);
  const [vehicles, setVehicles] = useState<Vehicle[]>([]);
  const [drivers, setDrivers] = useState<Driver[]>([]);
  const [cat, setCat] = useState("Toate");
  const [q, setQ] = useState("");
  const [upload, setUpload] = useState<File | null | "pick">(null);
  const [dragging, setDragging] = useState(false);
  const toast = useToast();
  const canDelete = me.role !== "operator";

  const load = () =>
    Promise.all([api.get<DocRow[]>("/documents"), api.get<Vehicle[]>("/vehicles"), api.get<Driver[]>("/drivers")])
      .then(([d, v, dr]) => {
        setDocs(d);
        setVehicles(v);
        setDrivers(dr);
      })
      .catch((e) => toast(e.message, "err"));
  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const cats = ["Toate", ...Array.from(new Set((docs ?? []).map((d) => d.category)))];
  const visible = (docs ?? []).filter(
    (d) => (cat === "Toate" || d.category === cat) && `${d.title} ${d.fileName} ${d.vehiclePlate ?? ""} ${d.driverName ?? ""}`.toLowerCase().includes(q.toLowerCase()),
  );

  async function download(d: DocRow) {
    try {
      const res = await apiFetch(`/documents/${d.id}/file`);
      const url = URL.createObjectURL(await res.blob());
      const a = document.createElement("a");
      a.href = url;
      a.download = d.fileName;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 5000);
    } catch (e) {
      toast((e as Error).message, "err");
    }
  }
  async function remove(d: DocRow) {
    try {
      await api.del(`/documents/${d.id}`);
      setDocs((l) => l?.filter((x) => x.id !== d.id) ?? null);
      toast("Document șters");
    } catch (e) {
      toast((e as Error).message, "err");
    }
  }
  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    setDragging(false);
    const f = e.dataTransfer.files?.[0];
    if (f) setUpload(f);
  };

  return (
    <div onDragOver={(e) => { e.preventDefault(); setDragging(true); }} onDragLeave={() => setDragging(false)} onDrop={onDrop}>
      <div className="page-head">
        <div>
          <p className="eyebrow">Arhivă & acte</p>
          <h1>Toate documentele, într-un loc.</h1>
        </div>
        <button className="btn btn--primary" onClick={() => setUpload("pick")}><Icon name="plus" /> Încarcă document</button>
      </div>

      <div className={`dropzone${dragging ? " is-over" : ""}`} onClick={() => setUpload("pick")}>
        <Icon name="download" size={20} />
        <span>Trage aici un CMR, o factură sau un contract — sau <u>alege fișierul</u>. Max 15 MB.</span>
      </div>

      <div className="toolbar">
        <div className="chips">
          {cats.map((c) => (
            <button key={c} className={`chip${cat === c ? " is-active" : ""}`} onClick={() => setCat(c)}>{c}</button>
          ))}
        </div>
        <div className="search">
          <Icon name="search" size={16} />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Caută document…" />
        </div>
      </div>

      <section className="card card--flush">
        {!docs ? (
          <SkeletonRows rows={5} />
        ) : visible.length === 0 ? (
          <Empty icon="folder" title={docs.length ? "Niciun rezultat" : "Arhiva e goală"} text={docs.length ? "Schimbă filtrul sau căutarea." : "Încarcă primul document: CMR, facturi motorină, contracte, libretti."} />
        ) : (
          <ul className="doc-list">
            {visible.map((d) => (
              <li key={d.id}>
                <div className="doc-list__icon"><Icon name="file" size={20} /><span>{d.fileName.split(".").pop()?.slice(0, 4).toUpperCase()}</span></div>
                <div className="doc-list__body">
                  <strong>{d.title}</strong>
                  <span className="muted small">
                    <span className="tag">{d.category}</span> {fmtDate(d.createdAt)} · {fmtSize(d.size)} · {d.uploadedBy.split("@")[0]}
                  </span>
                </div>
                <div className="doc-list__link">
                  {d.vehiclePlate && <Plate value={d.vehiclePlate} small />}
                  {d.driverName && <span className="who small"><Icon name="user" size={13} /> {d.driverName}</span>}
                </div>
                <div className="actions">
                  <button className="icon-btn" onClick={() => download(d)} aria-label="Descarcă" title="Descarcă"><Icon name="download" size={16} /></button>
                  {canDelete && <DeleteButton onConfirm={() => remove(d)} />}
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      {upload && (
        <UploadForm
          file={upload === "pick" ? null : upload}
          vehicles={vehicles}
          drivers={drivers}
          onClose={() => setUpload(null)}
          onSaved={() => {
            setUpload(null);
            load();
          }}
        />
      )}
    </div>
  );
}

function UploadForm({ file: initialFile, vehicles, drivers, onClose, onSaved }: { file: File | null; vehicles: Vehicle[]; drivers: Driver[]; onClose: () => void; onSaved: () => void }) {
  const toast = useToast();
  const inputRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(initialFile);
  const [title, setTitle] = useState(initialFile ? initialFile.name.replace(/\.[^.]+$/, "") : "");
  const [category, setCategory] = useState("CMR");
  const [vehicleId, setVehicleId] = useState("");
  const [driverId, setDriverId] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!initialFile) inputRef.current?.click();
  }, [initialFile]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!file) return toast("Alege un fișier", "err");
    if (file.size > 15 * 1024 * 1024) return toast("Fișierul depășește 15 MB", "err");
    setBusy(true);
    const fd = new FormData();
    fd.append("file", file);
    fd.append("title", title);
    fd.append("category", category);
    if (vehicleId) fd.append("vehicleId", vehicleId);
    if (driverId) fd.append("driverId", driverId);
    try {
      await apiFetch("/documents", { method: "POST", body: fd });
      toast("Document încărcat în arhivă");
      onSaved();
    } catch (err) {
      toast((err as Error).message, "err");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal title="Încarcă document" onClose={onClose}>
      <form className="form" onSubmit={submit}>
        <label className={`file-pick${file ? " has-file" : ""}`}>
          <input
            ref={inputRef}
            type="file"
            onChange={(e) => {
              const f = e.target.files?.[0] ?? null;
              setFile(f);
              if (f && !title) setTitle(f.name.replace(/\.[^.]+$/, ""));
            }}
          />
          <Icon name="file" size={20} />
          <span>{file ? `${file.name} · ${fmtSize(file.size)}` : "Alege fișierul (PDF, imagine, .DDD…)"}</span>
        </label>
        <Field label="Denumire"><input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="ex. CMR Martie – Milano" required /></Field>
        <Field label="Categorie">
          <select value={category} onChange={(e) => setCategory(e.target.value)}>
            {DOC_CATEGORIES.map((c) => <option key={c}>{c}</option>)}
          </select>
        </Field>
        <div className="form__row">
          <Field label="Vehicul (opțional)">
            <select value={vehicleId} onChange={(e) => setVehicleId(e.target.value)}>
              <option value="">—</option>
              {vehicles.map((v) => <option key={v.id} value={v.id}>{v.plate}</option>)}
            </select>
          </Field>
          <Field label="Șofer (opțional)">
            <select value={driverId} onChange={(e) => setDriverId(e.target.value)}>
              <option value="">—</option>
              {drivers.map((d) => <option key={d.id} value={d.id}>{d.fullName}</option>)}
            </select>
          </Field>
        </div>
        <div className="form__actions">
          <button type="button" className="btn btn--ghost" onClick={onClose}>Anulează</button>
          <button className="btn btn--primary" disabled={busy || !file}>{busy ? "Se încarcă…" : "Încarcă în sistem"}</button>
        </div>
      </form>
    </Modal>
  );
}
