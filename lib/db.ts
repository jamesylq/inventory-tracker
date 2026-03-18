import Database from "better-sqlite3";
import path from "path";
import fs from "fs";
import type {
  Equipment,
  EquipmentDetail,
  Checkout,
  User,
  Role,
  EquipmentStatus,
  Condition,
} from "./types";

// ---------------------------------------------------------------------------
// Singleton connection
// ---------------------------------------------------------------------------

let _db: Database.Database | null = null;

function getDb(): Database.Database {
  if (_db) return _db;

  const dbDir = path.join(process.cwd(), "data");
  if (!fs.existsSync(dbDir)) fs.mkdirSync(dbDir, { recursive: true });

  const dbPath = path.join(dbDir, "inventory.db");
  _db = new Database(dbPath);
  _db.pragma("journal_mode = WAL");
  _db.pragma("foreign_keys = ON");
  initDb(_db);
  return _db;
}

// ---------------------------------------------------------------------------
// Schema initialisation
// ---------------------------------------------------------------------------

function initDb(db: Database.Database): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id         INTEGER PRIMARY KEY AUTOINCREMENT,
      name       TEXT NOT NULL,
      email      TEXT NOT NULL UNIQUE,
      google_id  TEXT,
      image      TEXT,
      role       TEXT NOT NULL DEFAULT 'viewer' CHECK(role IN ('admin','viewer')),
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS equipment (
      id            INTEGER PRIMARY KEY AUTOINCREMENT,
      name          TEXT    NOT NULL,
      category      TEXT    NOT NULL,
      description   TEXT,
      serial_number TEXT,
      purchase_date TEXT,
      condition     TEXT    NOT NULL DEFAULT 'Good' CHECK(condition IN ('New','Good','Fair','Poor')),
      quantity      INTEGER NOT NULL DEFAULT 1,
      location      TEXT    NOT NULL,
      status        TEXT    NOT NULL DEFAULT 'Available'
                    CHECK(status IN ('Available','Checked Out','Under Maintenance','Retired')),
      created_at    TEXT    NOT NULL DEFAULT (datetime('now')),
      updated_at    TEXT    NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS checkouts (
      id                  INTEGER PRIMARY KEY AUTOINCREMENT,
      equipment_id        INTEGER NOT NULL REFERENCES equipment(id),
      checked_out_by      INTEGER REFERENCES users(id),
      checked_out_by_name TEXT    NOT NULL,
      checked_out_at      TEXT    NOT NULL DEFAULT (datetime('now')),
      expected_return_at  TEXT,
      returned_at         TEXT,
      notes               TEXT
    );
  `);
}

// ---------------------------------------------------------------------------
// User helpers
// ---------------------------------------------------------------------------

export function getUserByEmail(email: string): User | undefined {
  return getDb()
    .prepare("SELECT * FROM users WHERE email = ?")
    .get(email) as User | undefined;
}

export function getUserById(id: number): User | undefined {
  return getDb()
    .prepare("SELECT * FROM users WHERE id = ?")
    .get(id) as User | undefined;
}

export function getAllUsers(): User[] {
  return getDb()
    .prepare("SELECT id, name, email, google_id, image, role, created_at FROM users ORDER BY created_at")
    .all() as User[];
}

export function countUsers(): number {
  const row = getDb().prepare("SELECT COUNT(*) as c FROM users").get() as { c: number };
  return row.c;
}

function getAdminEmails(): Set<string> {
  const raw = process.env.ADMIN_EMAILS ?? "";
  return new Set(
    raw.split(",").map((e) => e.trim().toLowerCase()).filter(Boolean)
  );
}

export function upsertUser(params: {
  name: string;
  email: string;
  google_id: string;
  image: string | null;
}): User {
  const db = getDb();
  const existing = getUserByEmail(params.email);
  const adminEmails = getAdminEmails();
  const isAdminEmail = adminEmails.has(params.email.toLowerCase());

  if (existing) {
    // Promote to admin if the email is in ADMIN_EMAILS and they're currently a viewer
    if (isAdminEmail && existing.role === "viewer") {
      db.prepare("UPDATE users SET role = 'admin' WHERE email = ?")
        .run(params.email);
    }
    db.prepare(
      "UPDATE users SET name = ?, google_id = ?, image = ? WHERE email = ?"
    ).run(params.name, params.google_id, params.image, params.email);
    return getUserByEmail(params.email)!;
  }

  // New user: admin if in ADMIN_EMAILS, or if they're the very first user ever
  const role: Role = isAdminEmail || countUsers() === 0 ? "admin" : "viewer";
  db.prepare(
    "INSERT INTO users (name, email, google_id, image, role) VALUES (?, ?, ?, ?, ?)"
  ).run(params.name, params.email, params.google_id, params.image, role);
  return getUserByEmail(params.email)!;
}

export function updateUserRole(id: number, role: Role): void {
  getDb()
    .prepare("UPDATE users SET role = ? WHERE id = ?")
    .run(role, id);
}

// ---------------------------------------------------------------------------
// Equipment helpers
// ---------------------------------------------------------------------------

export function getAllEquipment(): Equipment[] {
  return getDb()
    .prepare(`
      SELECT
        e.*,
        c.id    AS active_checkout_id,
        c.checked_out_by_name,
        c.checked_out_at,
        c.expected_return_at
      FROM equipment e
      LEFT JOIN checkouts c
        ON c.equipment_id = e.id AND c.returned_at IS NULL
      ORDER BY e.updated_at DESC
    `)
    .all() as Equipment[];
}

export function getEquipmentById(id: number): EquipmentDetail | undefined {
  const db = getDb();
  const equipment = db
    .prepare(`
      SELECT
        e.*,
        c.id    AS active_checkout_id,
        c.checked_out_by_name,
        c.checked_out_at,
        c.expected_return_at
      FROM equipment e
      LEFT JOIN checkouts c
        ON c.equipment_id = e.id AND c.returned_at IS NULL
      WHERE e.id = ?
    `)
    .get(id) as Equipment | undefined;

  if (!equipment) return undefined;

  const checkouts = db
    .prepare("SELECT * FROM checkouts WHERE equipment_id = ? ORDER BY checked_out_at DESC")
    .all(id) as Checkout[];

  const active_checkout = checkouts.find((ch) => ch.returned_at === null) ?? null;

  const { active_checkout_id, checked_out_by_name, checked_out_at, expected_return_at, ...rest } =
    equipment;

  return { ...rest, checkouts, active_checkout };
}

export function createEquipment(params: {
  name: string;
  category: string;
  description?: string;
  serial_number?: string;
  purchase_date?: string;
  condition: Condition;
  quantity: number;
  location: string;
  status: EquipmentStatus;
}): Equipment {
  const db = getDb();
  const result = db
    .prepare(`
      INSERT INTO equipment (name, category, description, serial_number, purchase_date, condition, quantity, location, status)
      VALUES (@name, @category, @description, @serial_number, @purchase_date, @condition, @quantity, @location, @status)
    `)
    .run(params);

  return getEquipmentById(result.lastInsertRowid as number) as unknown as Equipment;
}

export function updateEquipment(
  id: number,
  params: Partial<{
    name: string;
    category: string;
    description: string;
    serial_number: string;
    purchase_date: string;
    condition: Condition;
    quantity: number;
    location: string;
    status: EquipmentStatus;
  }>
): EquipmentDetail | undefined {
  const db = getDb();
  const fields = Object.keys(params)
    .map((k) => `${k} = @${k}`)
    .join(", ");
  if (!fields) return getEquipmentById(id);

  db.prepare(
    `UPDATE equipment SET ${fields}, updated_at = datetime('now') WHERE id = @id`
  ).run({ ...params, id });

  return getEquipmentById(id);
}

export function deleteEquipment(id: number): { success: boolean; error?: string } {
  const db = getDb();
  const active = db
    .prepare("SELECT id FROM checkouts WHERE equipment_id = ? AND returned_at IS NULL")
    .get(id);

  if (active) {
    return { success: false, error: "Cannot delete equipment with an active checkout." };
  }

  db.prepare("DELETE FROM equipment WHERE id = ?").run(id);
  return { success: true };
}

// ---------------------------------------------------------------------------
// Checkout helpers
// ---------------------------------------------------------------------------

export function createCheckout(params: {
  equipment_id: number;
  checked_out_by: number | null;
  checked_out_by_name: string;
  expected_return_at?: string;
  notes?: string;
}): Checkout {
  const db = getDb();

  // Guard: reject if already checked out
  const existing = db
    .prepare("SELECT id FROM checkouts WHERE equipment_id = ? AND returned_at IS NULL")
    .get(params.equipment_id);
  if (existing) throw new Error("Equipment is already checked out.");

  const result = db
    .prepare(`
      INSERT INTO checkouts (equipment_id, checked_out_by, checked_out_by_name, expected_return_at, notes)
      VALUES (@equipment_id, @checked_out_by, @checked_out_by_name, @expected_return_at, @notes)
    `)
    .run({
      equipment_id: params.equipment_id,
      checked_out_by: params.checked_out_by ?? null,
      checked_out_by_name: params.checked_out_by_name,
      expected_return_at: params.expected_return_at ?? null,
      notes: params.notes ?? null,
    });

  db.prepare("UPDATE equipment SET status = 'Checked Out', updated_at = datetime('now') WHERE id = ?").run(
    params.equipment_id
  );

  return db
    .prepare("SELECT * FROM checkouts WHERE id = ?")
    .get(result.lastInsertRowid) as Checkout;
}

export function returnCheckout(equipment_id: number): Checkout {
  const db = getDb();
  const active = db
    .prepare("SELECT * FROM checkouts WHERE equipment_id = ? AND returned_at IS NULL")
    .get(equipment_id) as Checkout | undefined;

  if (!active) throw new Error("No active checkout found for this equipment.");

  db.prepare(
    "UPDATE checkouts SET returned_at = datetime('now') WHERE id = ?"
  ).run(active.id);

  db.prepare(
    "UPDATE equipment SET status = 'Available', updated_at = datetime('now') WHERE id = ?"
  ).run(equipment_id);

  return db
    .prepare("SELECT * FROM checkouts WHERE id = ?")
    .get(active.id) as Checkout;
}

// Export getDb for test setup
export { getDb, initDb };
