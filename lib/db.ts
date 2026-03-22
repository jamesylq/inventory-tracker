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
  Tag,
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

export function initDb(db: Database.Database): void {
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

    CREATE TABLE IF NOT EXISTS tags (
      id   INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL UNIQUE
    );

    CREATE TABLE IF NOT EXISTS equipment (
      id            INTEGER PRIMARY KEY AUTOINCREMENT,
      name          TEXT    NOT NULL,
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

    CREATE TABLE IF NOT EXISTS equipment_tags (
      equipment_id INTEGER NOT NULL REFERENCES equipment(id) ON DELETE CASCADE,
      tag_id       INTEGER NOT NULL REFERENCES tags(id) ON DELETE CASCADE,
      PRIMARY KEY (equipment_id, tag_id)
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

  // Migrations — safe to run on every startup
  try { db.exec("ALTER TABLE users ADD COLUMN provider TEXT"); } catch { /* exists */ }
  try { db.exec("ALTER TABLE equipment RENAME COLUMN category TO tag"); } catch { /* already renamed */ }
  try { db.exec("INSERT OR IGNORE INTO tags (name) SELECT DISTINCT tag FROM equipment WHERE tag IS NOT NULL"); } catch { /* ignore */ }
  // Populate junction table from legacy single-tag column
  try {
    db.exec(`
      INSERT OR IGNORE INTO equipment_tags (equipment_id, tag_id)
      SELECT e.id, t.id
      FROM equipment e
      JOIN tags t ON t.name = e.tag
      WHERE e.tag IS NOT NULL
    `);
  } catch { /* tag column may not exist on fresh DBs */ }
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
  provider: string;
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
      "UPDATE users SET name = ?, google_id = ?, image = ?, provider = ? WHERE email = ?"
    ).run(params.name, params.google_id, params.image, params.provider, params.email);
    return getUserByEmail(params.email)!;
  }

  // New user: admin if in ADMIN_EMAILS, or if they're the very first user ever
  const role: Role = isAdminEmail || countUsers() === 0 ? "admin" : "viewer";
  db.prepare(
    "INSERT INTO users (name, email, google_id, image, role, provider) VALUES (?, ?, ?, ?, ?, ?)"
  ).run(params.name, params.email, params.google_id, params.image, role, params.provider);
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

type EquipmentRow = Omit<Equipment, "tags"> & { tags_concat: string | null };

function parseTagsRow<T extends EquipmentRow>(row: T): Equipment & Omit<T, keyof EquipmentRow> {
  const { tags_concat, ...rest } = row as EquipmentRow & Record<string, unknown>;
  return {
    ...(rest as Omit<Equipment, "tags">),
    tags: tags_concat ? (tags_concat as string).split("|||").filter(Boolean) : [],
  } as Equipment & Omit<T, keyof EquipmentRow>;
}

const EQUIPMENT_TAG_SELECT = `
  e.id, e.name, e.description, e.serial_number, e.purchase_date,
  e.condition, e.quantity, e.location, e.status, e.created_at, e.updated_at,
  GROUP_CONCAT(t.name, '|||') AS tags_concat
`;

export function getAllEquipment(): Equipment[] {
  const rows = getDb()
    .prepare(`
      SELECT
        ${EQUIPMENT_TAG_SELECT},
        c.id    AS active_checkout_id,
        c.checked_out_by_name,
        c.checked_out_at,
        c.expected_return_at
      FROM equipment e
      LEFT JOIN equipment_tags et ON et.equipment_id = e.id
      LEFT JOIN tags t ON t.id = et.tag_id
      LEFT JOIN checkouts c ON c.equipment_id = e.id AND c.returned_at IS NULL
      GROUP BY e.id
      ORDER BY e.updated_at DESC
    `)
    .all() as EquipmentRow[];
  return rows.map(parseTagsRow);
}

export function getEquipmentById(id: number): EquipmentDetail | undefined {
  const db = getDb();
  const row = db
    .prepare(`
      SELECT ${EQUIPMENT_TAG_SELECT}
      FROM equipment e
      LEFT JOIN equipment_tags et ON et.equipment_id = e.id
      LEFT JOIN tags t ON t.id = et.tag_id
      WHERE e.id = ?
      GROUP BY e.id
    `)
    .get(id) as EquipmentRow | undefined;

  if (!row) return undefined;

  const checkouts = db
    .prepare("SELECT * FROM checkouts WHERE equipment_id = ? ORDER BY checked_out_at DESC")
    .all(id) as Checkout[];

  const active_checkout = checkouts.find((ch) => ch.returned_at === null) ?? null;
  const { tags_concat, ...rest } = row;

  return {
    ...(rest as Omit<Equipment, "tags">),
    tags: tags_concat ? tags_concat.split("|||").filter(Boolean) : [],
    checkouts,
    active_checkout,
  };
}

export function createEquipment(params: {
  name: string;
  tags: string[];
  description?: string;
  serial_number?: string;
  purchase_date?: string;
  condition: Condition;
  quantity: number;
  location: string;
  status: EquipmentStatus;
}): Equipment {
  const db = getDb();
  const { tags, ...rest } = params;
  const result = db
    .prepare(`
      INSERT INTO equipment (name, description, serial_number, purchase_date, condition, quantity, location, status)
      VALUES (@name, @description, @serial_number, @purchase_date, @condition, @quantity, @location, @status)
    `)
    .run({
      name: rest.name,
      description: rest.description ?? null,
      serial_number: rest.serial_number ?? null,
      purchase_date: rest.purchase_date ?? null,
      condition: rest.condition,
      quantity: rest.quantity,
      location: rest.location,
      status: rest.status,
    });

  const id = result.lastInsertRowid as number;
  const insertEqTag = db.prepare(
    "INSERT OR IGNORE INTO equipment_tags (equipment_id, tag_id) SELECT ?, id FROM tags WHERE name = ?"
  );
  for (const tagName of tags) insertEqTag.run(id, tagName);

  return getEquipmentById(id) as unknown as Equipment;
}

export function updateEquipment(
  id: number,
  params: Partial<{
    name: string;
    tags: string[];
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
  const { tags, ...scalarParams } = params;

  const entries = Object.entries(scalarParams).filter(([, v]) => v !== undefined);
  if (entries.length > 0) {
    const fields = entries.map(([k]) => `${k} = @${k}`).join(", ");
    db.prepare(
      `UPDATE equipment SET ${fields}, updated_at = datetime('now') WHERE id = @id`
    ).run({ ...Object.fromEntries(entries), id });
  } else if (tags !== undefined) {
    db.prepare("UPDATE equipment SET updated_at = datetime('now') WHERE id = ?").run(id);
  }

  if (tags !== undefined) {
    db.prepare("DELETE FROM equipment_tags WHERE equipment_id = ?").run(id);
    const insertEqTag = db.prepare(
      "INSERT OR IGNORE INTO equipment_tags (equipment_id, tag_id) SELECT ?, id FROM tags WHERE name = ?"
    );
    for (const tagName of tags) insertEqTag.run(id, tagName);
  }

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

export function getEquipmentByTagId(tagId: number): Equipment[] {
  const rows = getDb()
    .prepare(`
      SELECT
        ${EQUIPMENT_TAG_SELECT},
        c.id    AS active_checkout_id,
        c.checked_out_by_name,
        c.checked_out_at,
        c.expected_return_at
      FROM equipment e
      INNER JOIN equipment_tags ef ON ef.equipment_id = e.id AND ef.tag_id = ?
      LEFT JOIN equipment_tags et ON et.equipment_id = e.id
      LEFT JOIN tags t ON t.id = et.tag_id
      LEFT JOIN checkouts c ON c.equipment_id = e.id AND c.returned_at IS NULL
      GROUP BY e.id
      ORDER BY e.name
    `)
    .all(tagId) as EquipmentRow[];
  return rows.map(parseTagsRow);
}

export function addTagToEquipment(
  equipmentId: number,
  tagId: number
): { success: boolean; error?: string } {
  const db = getDb();
  if (!db.prepare("SELECT id FROM equipment WHERE id = ?").get(equipmentId))
    return { success: false, error: "Equipment not found." };
  if (!db.prepare("SELECT id FROM tags WHERE id = ?").get(tagId))
    return { success: false, error: "Tag not found." };
  db.prepare("INSERT OR IGNORE INTO equipment_tags (equipment_id, tag_id) VALUES (?, ?)").run(equipmentId, tagId);
  db.prepare("UPDATE equipment SET updated_at = datetime('now') WHERE id = ?").run(equipmentId);
  return { success: true };
}

export function removeTagFromEquipment(
  equipmentId: number,
  tagId: number
): { success: boolean; error?: string } {
  const db = getDb();
  db.prepare("DELETE FROM equipment_tags WHERE equipment_id = ? AND tag_id = ?").run(equipmentId, tagId);
  db.prepare("UPDATE equipment SET updated_at = datetime('now') WHERE id = ?").run(equipmentId);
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
export { getDb };

// ---------------------------------------------------------------------------
// Tag helpers
// ---------------------------------------------------------------------------

export function getAllTags(): Tag[] {
  return getDb()
    .prepare("SELECT * FROM tags ORDER BY name")
    .all() as Tag[];
}

export function createTag(name: string): Tag {
  const db = getDb();
  const result = db.prepare("INSERT INTO tags (name) VALUES (?)").run(name);
  return db.prepare("SELECT * FROM tags WHERE id = ?").get(result.lastInsertRowid) as Tag;
}

export function deleteTag(id: number): { success: boolean; error?: string } {
  const db = getDb();
  const tag = db.prepare("SELECT id, name FROM tags WHERE id = ?").get(id) as { id: number; name: string } | undefined;
  if (!tag) return { success: false, error: "Tag not found." };
  const inUse = db.prepare("SELECT equipment_id FROM equipment_tags WHERE tag_id = ? LIMIT 1").get(id);
  if (inUse) return { success: false, error: "Cannot delete a tag that is in use by equipment." };
  db.prepare("DELETE FROM tags WHERE id = ?").run(id);
  return { success: true };
}
