import { pgTable, serial, text, timestamp, integer, boolean, date, uniqueIndex, index } from "drizzle-orm/pg-core";

/** People allowed into the app besides the owner (CEO, set via OWNER_EMAIL). */
export const teamMembers = pgTable("team_members", {
  id: serial().primaryKey(),
  email: text().notNull().unique(),
  name: text().notNull().default(""),
  role: text().notNull().default("operator"), // "admin" | "operator"
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const vehicles = pgTable("vehicles", {
  id: serial().primaryKey(),
  plate: text().notNull(),
  kind: text().notNull().default("trattore"),
  model: text().notNull().default(""),
  year: integer(),
  notes: text().notNull().default(""),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const drivers = pgTable("drivers", {
  id: serial().primaryKey(),
  fullName: text("full_name").notNull(),
  phone: text().notNull().default(""),
  email: text().notNull().default(""),
  notes: text().notNull().default(""),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

/** Expiring documents (revisione, assicurazione, CQC, patente...) for a vehicle, a driver or the company. */
export const deadlines = pgTable(
  "deadlines",
  {
    id: serial().primaryKey(),
    vehicleId: integer("vehicle_id").references(() => vehicles.id, { onDelete: "cascade" }),
    driverId: integer("driver_id").references(() => drivers.id, { onDelete: "cascade" }),
    docType: text("doc_type").notNull(),
    dueDate: date("due_date", { mode: "string" }).notNull(),
    notes: text().notNull().default(""),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (t) => [index("deadlines_due_date_idx").on(t.dueDate)],
);

export const documents = pgTable("documents", {
  id: serial().primaryKey(),
  title: text().notNull(),
  category: text().notNull().default("Altro"),
  blobKey: text("blob_key").notNull().unique(),
  fileName: text("file_name").notNull(),
  contentType: text("content_type").notNull().default("application/octet-stream"),
  size: integer().notNull().default(0),
  vehicleId: integer("vehicle_id").references(() => vehicles.id, { onDelete: "set null" }),
  driverId: integer("driver_id").references(() => drivers.id, { onDelete: "set null" }),
  uploadedBy: text("uploaded_by").notNull().default(""),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

/** Monthly recurring checklist (fatture SDI, scarico tachigrafi, F24...). */
export const monthlyTasks = pgTable(
  "monthly_tasks",
  {
    id: serial().primaryKey(),
    month: text().notNull(), // YYYY-MM
    title: text().notNull(),
    done: boolean().notNull().default(false),
    position: integer().notNull().default(0),
    doneBy: text("done_by").notNull().default(""),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (t) => [uniqueIndex("monthly_tasks_month_title_idx").on(t.month, t.title)],
);
