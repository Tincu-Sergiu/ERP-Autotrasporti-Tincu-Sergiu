import { Hono, type Context as HonoContext, type MiddlewareHandler } from "hono";
import { getContext, type Config } from "@netlify/server";
import { getStore } from "@netlify/blobs";
import Anthropic from "@anthropic-ai/sdk";
import { and, asc, desc, eq, gte, lt, sql } from "drizzle-orm";
import { db, deadlines, documents, drivers, monthlyTasks, teamMembers, vehicles } from "../../db/index.ts";

// ---------------------------------------------------------------------------
// Access control
// ---------------------------------------------------------------------------

type Role = "owner" | "admin" | "operator";
type Member = { email: string; name: string; role: Role };
type Env = { Variables: { member: Member } };

const normEmail = (e: unknown) => String(e ?? "").trim().toLowerCase();
const ownerEmail = () => normEmail(process.env.OWNER_EMAIL);

/**
 * Identity tokens are validated against the site's own Identity endpoint, always
 * resolved from the configured site URL (never from the request Host header).
 */
function identityUrl(): string {
  let base = process.env.URL;
  if (!base) {
    try {
      base = getContext().site.url;
    } catch {
      /* outside request */
    }
  }
  return new URL("/.netlify/identity", base ?? "http://localhost:8889").href;
}

const tokenCache = new Map<string, { email: string; name: string; exp: number }>();

async function verifyToken(token: string): Promise<{ email: string; name: string } | null> {
  const hit = tokenCache.get(token);
  if (hit && hit.exp > Date.now()) return hit;
  const res = await fetch(`${identityUrl()}/user`, { headers: { Authorization: `Bearer ${token}` } });
  if (!res.ok) return null;
  const u = (await res.json()) as { email?: string; user_metadata?: { full_name?: string } };
  if (!u.email) return null;
  const entry = { email: normEmail(u.email), name: u.user_metadata?.full_name ?? "", exp: Date.now() + 60_000 };
  if (tokenCache.size > 500) tokenCache.clear();
  tokenCache.set(token, entry);
  return entry;
}

const requireMember: MiddlewareHandler<Env> = async (c, next) => {
  const header = c.req.header("authorization") ?? "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : "";
  if (!token) return c.json({ error: "unauthenticated" }, 401);
  const user = await verifyToken(token);
  if (!user) return c.json({ error: "unauthenticated" }, 401);

  if (ownerEmail() && user.email === ownerEmail()) {
    c.set("member", { email: user.email, name: user.name, role: "owner" });
    return next();
  }
  const [row] = await db.select().from(teamMembers).where(eq(teamMembers.email, user.email)).limit(1);
  if (!row) return c.json({ error: "forbidden", email: user.email }, 403);
  c.set("member", { email: user.email, name: row.name || user.name, role: row.role === "admin" ? "admin" : "operator" });
  return next();
};

const requireManager: MiddlewareHandler<Env> = async (c, next) => {
  const role = c.get("member").role;
  if (role !== "owner" && role !== "admin") return c.json({ error: "Doar administratorii pot face această acțiune." }, 403);
  return next();
};

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function todayRome(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Rome" }).format(new Date());
}
function addDays(iso: string, days: number): string {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}
const str = (v: unknown, max = 500) => String(v ?? "").trim().slice(0, max);
const intOrNull = (v: unknown) => {
  const n = Number(v);
  return v === null || v === undefined || v === "" || !Number.isFinite(n) ? null : Math.trunc(n);
};
const isDate = (v: string) => /^\d{4}-\d{2}-\d{2}$/.test(v);
const idParam = (c: HonoContext) => {
  const n = Number(c.req.param("id"));
  return Number.isInteger(n) && n > 0 ? n : null;
};

const DEFAULT_TASKS = [
  "Emissione fatture elettroniche SDI",
  "Scarico dati tachigrafi (.DDD) veicoli e carte conducente",
  "Verifica F24 e cedolini stipendi",
  "Registrazione fatture gasolio e pedaggi",
  "Controllo scadenze del mese successivo",
];

const deadlineSelect = {
  id: deadlines.id,
  vehicleId: deadlines.vehicleId,
  driverId: deadlines.driverId,
  docType: deadlines.docType,
  dueDate: deadlines.dueDate,
  notes: deadlines.notes,
  vehiclePlate: vehicles.plate,
  driverName: drivers.fullName,
};
const deadlinesQuery = () =>
  db
    .select(deadlineSelect)
    .from(deadlines)
    .leftJoin(vehicles, eq(deadlines.vehicleId, vehicles.id))
    .leftJoin(drivers, eq(deadlines.driverId, drivers.id));

const docsStore = () => getStore("documents");
const MAX_UPLOAD = 15 * 1024 * 1024;

// ---------------------------------------------------------------------------
// Routes
// ---------------------------------------------------------------------------

const app = new Hono<Env>().basePath("/api");

app.use("*", async (c, next) => {
  await next();
  c.header("Cache-Control", "no-store");
});
app.use("*", requireMember);

app.get("/me", (c) => c.json(c.get("member")));

// Dashboard -----------------------------------------------------------------
app.get("/dashboard", async (c) => {
  const today = todayRome();
  const soon = addDays(today, 30);
  const [counts] = await db
    .select({
      expired: sql<number>`count(*) filter (where ${deadlines.dueDate} < ${today})`.mapWith(Number),
      warning: sql<number>`count(*) filter (where ${deadlines.dueDate} >= ${today} and ${deadlines.dueDate} <= ${soon})`.mapWith(Number),
      ok: sql<number>`count(*) filter (where ${deadlines.dueDate} > ${soon})`.mapWith(Number),
    })
    .from(deadlines);
  const upcoming = await deadlinesQuery()
    .where(lt(deadlines.dueDate, addDays(today, 61)))
    .orderBy(asc(deadlines.dueDate))
    .limit(12);
  const [v] = await db.select({ n: sql<number>`count(*)`.mapWith(Number) }).from(vehicles);
  const [d] = await db.select({ n: sql<number>`count(*)`.mapWith(Number) }).from(drivers);
  const [docs] = await db.select({ n: sql<number>`count(*)`.mapWith(Number) }).from(documents);
  return c.json({ today, counts, upcoming, totals: { vehicles: v.n, drivers: d.n, documents: docs.n } });
});

// Vehicles ------------------------------------------------------------------
const vehicleInput = (b: Record<string, unknown>) => ({
  plate: str(b.plate, 20).toUpperCase(),
  kind: str(b.kind, 40) || "trattore",
  model: str(b.model, 120),
  year: intOrNull(b.year),
  notes: str(b.notes, 2000),
});
app.get("/vehicles", async (c) => c.json(await db.select().from(vehicles).orderBy(asc(vehicles.plate))));
app.post("/vehicles", async (c) => {
  const data = vehicleInput(await c.req.json());
  if (!data.plate) return c.json({ error: "Numărul de înmatriculare este obligatoriu." }, 400);
  const [row] = await db.insert(vehicles).values(data).returning();
  return c.json(row, 201);
});
app.put("/vehicles/:id", async (c) => {
  const id = idParam(c);
  if (!id) return c.json({ error: "ID invalid" }, 400);
  const data = vehicleInput(await c.req.json());
  if (!data.plate) return c.json({ error: "Numărul de înmatriculare este obligatoriu." }, 400);
  const [row] = await db.update(vehicles).set(data).where(eq(vehicles.id, id)).returning();
  return row ? c.json(row) : c.json({ error: "Nu există" }, 404);
});
app.delete("/vehicles/:id", requireManager, async (c) => {
  const id = idParam(c);
  if (!id) return c.json({ error: "ID invalid" }, 400);
  await db.delete(vehicles).where(eq(vehicles.id, id));
  return c.body(null, 204);
});

// Drivers -------------------------------------------------------------------
const driverInput = (b: Record<string, unknown>) => ({
  fullName: str(b.fullName, 120),
  phone: str(b.phone, 40),
  email: str(b.email, 120),
  notes: str(b.notes, 2000),
});
app.get("/drivers", async (c) => c.json(await db.select().from(drivers).orderBy(asc(drivers.fullName))));
app.post("/drivers", async (c) => {
  const data = driverInput(await c.req.json());
  if (!data.fullName) return c.json({ error: "Numele este obligatoriu." }, 400);
  const [row] = await db.insert(drivers).values(data).returning();
  return c.json(row, 201);
});
app.put("/drivers/:id", async (c) => {
  const id = idParam(c);
  if (!id) return c.json({ error: "ID invalid" }, 400);
  const data = driverInput(await c.req.json());
  if (!data.fullName) return c.json({ error: "Numele este obligatoriu." }, 400);
  const [row] = await db.update(drivers).set(data).where(eq(drivers.id, id)).returning();
  return row ? c.json(row) : c.json({ error: "Nu există" }, 404);
});
app.delete("/drivers/:id", requireManager, async (c) => {
  const id = idParam(c);
  if (!id) return c.json({ error: "ID invalid" }, 400);
  await db.delete(drivers).where(eq(drivers.id, id));
  return c.body(null, 204);
});

// Deadlines -----------------------------------------------------------------
const deadlineInput = (b: Record<string, unknown>) => ({
  vehicleId: intOrNull(b.vehicleId),
  driverId: intOrNull(b.driverId),
  docType: str(b.docType, 80),
  dueDate: str(b.dueDate, 10),
  notes: str(b.notes, 2000),
});
const deadlineError = (d: ReturnType<typeof deadlineInput>) =>
  !d.docType ? "Tipul documentului este obligatoriu." : !isDate(d.dueDate) ? "Data scadenței nu este validă." : null;

app.get("/deadlines", async (c) => c.json(await deadlinesQuery().orderBy(asc(deadlines.dueDate))));
app.post("/deadlines", async (c) => {
  const data = deadlineInput(await c.req.json());
  const err = deadlineError(data);
  if (err) return c.json({ error: err }, 400);
  const [row] = await db.insert(deadlines).values(data).returning();
  return c.json(row, 201);
});
app.put("/deadlines/:id", async (c) => {
  const id = idParam(c);
  if (!id) return c.json({ error: "ID invalid" }, 400);
  const data = deadlineInput(await c.req.json());
  const err = deadlineError(data);
  if (err) return c.json({ error: err }, 400);
  const [row] = await db.update(deadlines).set(data).where(eq(deadlines.id, id)).returning();
  return row ? c.json(row) : c.json({ error: "Nu există" }, 404);
});
app.delete("/deadlines/:id", async (c) => {
  const id = idParam(c);
  if (!id) return c.json({ error: "ID invalid" }, 400);
  await db.delete(deadlines).where(eq(deadlines.id, id));
  return c.body(null, 204);
});

// Monthly tasks -------------------------------------------------------------
app.get("/tasks", async (c) => {
  const month = /^\d{4}-\d{2}$/.test(c.req.query("month") ?? "") ? c.req.query("month")! : todayRome().slice(0, 7);
  let rows = await db.select().from(monthlyTasks).where(eq(monthlyTasks.month, month)).orderBy(asc(monthlyTasks.position), asc(monthlyTasks.id));
  if (rows.length === 0) {
    await db
      .insert(monthlyTasks)
      .values(DEFAULT_TASKS.map((title, position) => ({ month, title, position })))
      .onConflictDoNothing();
    rows = await db.select().from(monthlyTasks).where(eq(monthlyTasks.month, month)).orderBy(asc(monthlyTasks.position), asc(monthlyTasks.id));
  }
  return c.json({ month, tasks: rows });
});
app.post("/tasks", async (c) => {
  const b = await c.req.json();
  const month = str(b.month, 7);
  const title = str(b.title, 200);
  if (!/^\d{4}-\d{2}$/.test(month) || !title) return c.json({ error: "Date invalide" }, 400);
  const [row] = await db.insert(monthlyTasks).values({ month, title, position: 100 }).onConflictDoNothing().returning();
  return c.json(row ?? null, 201);
});
app.patch("/tasks/:id", async (c) => {
  const id = idParam(c);
  if (!id) return c.json({ error: "ID invalid" }, 400);
  const done = Boolean((await c.req.json()).done);
  const [row] = await db
    .update(monthlyTasks)
    .set({ done, doneBy: done ? c.get("member").email : "" })
    .where(eq(monthlyTasks.id, id))
    .returning();
  return row ? c.json(row) : c.json({ error: "Nu există" }, 404);
});
app.delete("/tasks/:id", async (c) => {
  const id = idParam(c);
  if (!id) return c.json({ error: "ID invalid" }, 400);
  await db.delete(monthlyTasks).where(eq(monthlyTasks.id, id));
  return c.body(null, 204);
});

// Documents -----------------------------------------------------------------
app.get("/documents", async (c) =>
  c.json(
    await db
      .select({
        id: documents.id,
        title: documents.title,
        category: documents.category,
        fileName: documents.fileName,
        contentType: documents.contentType,
        size: documents.size,
        vehicleId: documents.vehicleId,
        driverId: documents.driverId,
        uploadedBy: documents.uploadedBy,
        createdAt: documents.createdAt,
        vehiclePlate: vehicles.plate,
        driverName: drivers.fullName,
      })
      .from(documents)
      .leftJoin(vehicles, eq(documents.vehicleId, vehicles.id))
      .leftJoin(drivers, eq(documents.driverId, drivers.id))
      .orderBy(desc(documents.createdAt)),
  ),
);
app.post("/documents", async (c) => {
  const form = await c.req.formData();
  const file = form.get("file");
  if (!(file instanceof File) || file.size === 0) return c.json({ error: "Alege un fișier." }, 400);
  if (file.size > MAX_UPLOAD) return c.json({ error: "Fișierul depășește 15 MB." }, 400);
  const fileName = str(file.name, 200) || "document";
  const key = `${new Date().toISOString().slice(0, 7)}/${crypto.randomUUID()}`;
  await docsStore().set(key, await file.arrayBuffer());
  const [row] = await db
    .insert(documents)
    .values({
      title: str(form.get("title"), 200) || fileName,
      category: str(form.get("category"), 60) || "Altro",
      blobKey: key,
      fileName,
      contentType: str(file.type, 120) || "application/octet-stream",
      size: file.size,
      vehicleId: intOrNull(form.get("vehicleId")),
      driverId: intOrNull(form.get("driverId")),
      uploadedBy: c.get("member").email,
    })
    .returning();
  return c.json(row, 201);
});
app.get("/documents/:id/file", async (c) => {
  const id = idParam(c);
  if (!id) return c.json({ error: "ID invalid" }, 400);
  const [doc] = await db.select().from(documents).where(eq(documents.id, id)).limit(1);
  if (!doc) return c.json({ error: "Nu există" }, 404);
  const data = await docsStore().get(doc.blobKey, { type: "arrayBuffer" });
  if (!data) return c.json({ error: "Fișierul lipsește" }, 404);
  return new Response(data, {
    headers: {
      "Content-Type": doc.contentType,
      "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(doc.fileName)}`,
      "Cache-Control": "no-store",
    },
  });
});
app.delete("/documents/:id", requireManager, async (c) => {
  const id = idParam(c);
  if (!id) return c.json({ error: "ID invalid" }, 400);
  const [doc] = await db.delete(documents).where(eq(documents.id, id)).returning();
  if (doc) await docsStore().delete(doc.blobKey);
  return c.body(null, 204);
});

// Team ----------------------------------------------------------------------
app.get("/team", requireManager, async (c) =>
  c.json({ owner: ownerEmail(), members: await db.select().from(teamMembers).orderBy(asc(teamMembers.email)) }),
);
app.post("/team", requireManager, async (c) => {
  const b = await c.req.json();
  const email = normEmail(b.email);
  const role = b.role === "admin" ? "admin" : "operator";
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return c.json({ error: "Adresă de email invalidă." }, 400);
  if (email === ownerEmail()) return c.json({ error: "Acesta este deja contul proprietarului." }, 400);
  if (role === "admin" && c.get("member").role !== "owner")
    return c.json({ error: "Doar proprietarul poate adăuga administratori." }, 403);
  const [row] = await db
    .insert(teamMembers)
    .values({ email, name: str(b.name, 120), role })
    .onConflictDoUpdate({ target: teamMembers.email, set: { name: str(b.name, 120), role } })
    .returning();
  return c.json(row, 201);
});
app.delete("/team/:id", requireManager, async (c) => {
  const id = idParam(c);
  if (!id) return c.json({ error: "ID invalid" }, 400);
  const [row] = await db.select().from(teamMembers).where(eq(teamMembers.id, id)).limit(1);
  if (row?.role === "admin" && c.get("member").role !== "owner")
    return c.json({ error: "Doar proprietarul poate elimina administratori." }, 403);
  await db.delete(teamMembers).where(eq(teamMembers.id, id));
  return c.body(null, 204);
});

// AI assistant --------------------------------------------------------------
const anthropic = new Anthropic();

app.post("/ai", async (c) => {
  const body = await c.req.json();
  const history = (Array.isArray(body.messages) ? body.messages : [])
    .filter((m: { role?: string; content?: unknown }) => (m.role === "user" || m.role === "assistant") && typeof m.content === "string")
    .slice(-16)
    .map((m: { role: "user" | "assistant"; content: string }) => ({ role: m.role, content: m.content.slice(0, 8000) }));
  if (history.length === 0 || history[history.length - 1].role !== "user") return c.json({ error: "Mesaj gol" }, 400);

  const today = todayRome();
  const upcoming = await deadlinesQuery()
    .where(and(gte(deadlines.dueDate, addDays(today, -365)), lt(deadlines.dueDate, addDays(today, 90))))
    .orderBy(asc(deadlines.dueDate))
    .limit(40);
  const context = upcoming
    .map((d) => `- ${d.dueDate}: ${d.docType} — ${d.vehiclePlate ?? d.driverName ?? "azienda"}${d.dueDate < today ? " (SCADUTO)" : ""}`)
    .join("\n");

  const system = `Ești asistentul executiv al companiei de transport rutier „Tincu Sergiu” (autotrasporti conto terzi, Italia).
Joci trei roluri: secretară (organizare, emailuri, scadențe), contabil (fiscalitate italiană: IVA, F24, fatturazione elettronica SDI, rimborso accise gasolio, deduceri) și consilier juridic (Codice della Strada, contratti di trasporto, CMR, normativa UE pe timpi de conducere și tahografe, Albo Autotrasportatori).
Răspunde în limba română, clar și practic, cu pași concreți. Folosește termenii italieni oficiali între paranteze când ajută. Pentru decizii fiscale sau juridice importante, recomandă confirmarea cu commercialista/avvocato.
Data de azi: ${today}. Utilizator: ${c.get("member").name || c.get("member").email}.
Scadențe din sistem (următoarele 90 de zile și restanțe):
${context || "(nicio scadență înregistrată)"}`;

  const stream = anthropic.messages.stream({
    model: "claude-sonnet-5-5",
    max_tokens: 2000,
    system,
    messages: history,
  });

  const encoder = new TextEncoder();
  const readable = new ReadableStream({
    async start(controller) {
      try {
        for await (const event of stream) {
          if (event.type === "content_block_delta" && event.delta.type === "text_delta") {
            controller.enqueue(encoder.encode(event.delta.text));
          }
        }
      } catch (err) {
        console.error("AI error", err);
        controller.enqueue(encoder.encode("\n\n[Eroare: asistentul nu a putut răspunde. Încearcă din nou.]"));
      } finally {
        controller.close();
      }
    },
    cancel() {
      stream.abort();
    },
  });
  return new Response(readable, { headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" } });
});

app.onError((err, c) => {
  console.error(err);
  return c.json({ error: "Eroare de server. Încearcă din nou." }, 500);
});
app.notFound((c) => c.json({ error: "Not found" }, 404));

export const config: Config = { path: "/api/*" };
export default app;
