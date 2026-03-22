/**
 * Seed script — populates the database with AV CCA dummy data.
 * Run with:  npm run seed
 *
 * Creates:
 *   - 2 user placeholder rows (update emails to match real accounts)
 *   - 6 laptops (referred to by name), 10 video SD cards, 15 photo SD cards
 *   - 8 checkout records (mix of active and returned)
 */

import Database from "better-sqlite3";
import path from "path";
import fs from "fs";

const dbDir = path.join(__dirname, "..", "data");
if (!fs.existsSync(dbDir)) fs.mkdirSync(dbDir, { recursive: true });

const db = new Database(path.join(dbDir, "inventory.db"));
db.pragma("journal_mode = WAL");
db.pragma("foreign_keys = ON");

// ── Schema ────────────────────────────────────────────────────────────────────
db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    name       TEXT NOT NULL,
    email      TEXT NOT NULL UNIQUE,
    google_id  TEXT,
    image      TEXT,
    role       TEXT NOT NULL DEFAULT 'viewer' CHECK(role IN ('admin','viewer')),
    provider   TEXT,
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

// Safe migration for existing DBs
try { db.exec("ALTER TABLE users ADD COLUMN provider TEXT"); } catch { /* already exists */ }
try { db.exec("ALTER TABLE equipment RENAME COLUMN category TO tag"); } catch { /* already renamed */ }

// ── Clear existing seed data ──────────────────────────────────────────────────
db.exec("DELETE FROM checkouts; DELETE FROM equipment_tags; DELETE FROM equipment; DELETE FROM tags; DELETE FROM users;");

// ── Tags ─────────────────────────────────────────────────────────────────
const insertTag = db.prepare("INSERT INTO tags (name) VALUES (?)");
for (const t of ["Laptop", "SD Card (Video)", "SD Card (Photo)"]) {
  insertTag.run(t);
}

// ── Users ─────────────────────────────────────────────────────────────────────
// Replace emails with real Google/Microsoft account emails.
const insertUser = db.prepare(
  "INSERT INTO users (name, email, role) VALUES (?, ?, ?)"
);
const adminId  = insertUser.run("AV Admin",  "admin@example.com",  "admin").lastInsertRowid;
const viewerId = insertUser.run("AV Member", "member@example.com", "viewer").lastInsertRowid;

// ── Equipment ─────────────────────────────────────────────────────────────────
const insertEquipment = db.prepare(`
  INSERT INTO equipment
    (name, description, serial_number, purchase_date, condition, quantity, location, status)
  VALUES
    (@name, @description, @serial_number, @purchase_date, @condition, @quantity, @location, @status)
`);
const insertEqTag = db.prepare(
  "INSERT OR IGNORE INTO equipment_tags (equipment_id, tag_id) SELECT ?, id FROM tags WHERE name = ?"
);

// Laptops — each has a unique name used by the CCA
const laptops = [
  {
    name: "Kamera",
    description: "Primary filming laptop used for on-site recording and live preview",
    serial_number: "LP-KAM-001",
    purchase_date: "2022-08-10",
    condition: "Good",
    quantity: 1,
    location: "AV Storage Room",
    status: "Available",
  },
  {
    name: "DJ",
    description: "Used for DJ sets, music playback and live sound mixing",
    serial_number: "LP-DJ-001",
    purchase_date: "2021-11-05",
    condition: "Good",
    quantity: 1,
    location: "AV Storage Room",
    status: "Checked Out",
  },
  {
    name: "Clapper",
    description: "Used for production management, scripts and clapperboard software",
    serial_number: "LP-CLA-001",
    purchase_date: "2023-01-20",
    condition: "Good",
    quantity: 1,
    location: "AV Storage Room",
    status: "Available",
  },
  {
    name: "Bulbasaur",
    description: "General-purpose laptop for presentations and event support",
    serial_number: "LP-BUL-001",
    purchase_date: "2020-06-15",
    condition: "Fair",
    quantity: 1,
    location: "AV Storage Room",
    status: "Checked Out",
  },
  {
    name: "Middle Earth",
    description: "High-performance editing laptop for post-production video work",
    serial_number: "LP-MID-001",
    purchase_date: "2023-09-01",
    condition: "New",
    quantity: 1,
    location: "AV Storage Room",
    status: "Available",
  },
  {
    name: "Strawberry",
    description: "Backup laptop; used when primary units are unavailable",
    serial_number: "LP-STR-001",
    purchase_date: "2019-03-22",
    condition: "Fair",
    quantity: 1,
    location: "AV Storage Room",
    status: "Under Maintenance",
  },
];

// Video SD cards — SD-V-1 to SD-V-10
const videoSdCards = Array.from({ length: 10 }, (_, i) => ({
  name: `SD-V-${i + 1}`,
  description: "128 GB UHS-I U3 V30 card rated for 4K video recording",
  serial_number: `SD-V-${String(i + 1).padStart(2, "0")}`,
  purchase_date: "2023-05-01",
  condition: i < 7 ? "Good" : "Fair",
  quantity: 1,
  location: "AV Storage Room – SD Card Wallet",
  status: i === 2 || i === 5 ? "Checked Out" : "Available",
}));

// Photo SD cards — SD-P-1 to SD-P-15
const photoSdCards = Array.from({ length: 15 }, (_, i) => ({
  name: `SD-P-${i + 1}`,
  description: "64 GB UHS-I U3 card for photography use",
  serial_number: `SD-P-${String(i + 1).padStart(2, "0")}`,
  purchase_date: "2022-11-15",
  condition: i < 10 ? "Good" : "Fair",
  quantity: 1,
  location: "AV Storage Room – SD Card Wallet",
  status: i === 0 || i === 3 || i === 7 ? "Checked Out" : "Available",
}));

const allEquipment = [...laptops, ...videoSdCards, ...photoSdCards];
const equipmentIds = allEquipment.map(
  (item) => insertEquipment.run(item).lastInsertRowid as bigint
);

// ── Associate equipment with tags ──────────────────────────────────────
const laptopOffset = 0;
const videoOffset  = laptops.length;
const photoOffset  = laptops.length + videoSdCards.length;

for (let i = 0; i < laptops.length; i++)
  insertEqTag.run(Number(equipmentIds[laptopOffset + i]), "Laptop");
for (let i = 0; i < videoSdCards.length; i++)
  insertEqTag.run(Number(equipmentIds[videoOffset + i]), "SD Card (Video)");
for (let i = 0; i < photoSdCards.length; i++)
  insertEqTag.run(Number(equipmentIds[photoOffset + i]), "SD Card (Photo)");

// Helper: equipment id by name
const idOf = (name: string) => {
  const idx = allEquipment.findIndex((e) => e.name === name);
  return Number(equipmentIds[idx]);
};

// ── Checkouts ─────────────────────────────────────────────────────────────────
const insertCheckout = db.prepare(`
  INSERT INTO checkouts
    (equipment_id, checked_out_by, checked_out_by_name, checked_out_at, expected_return_at, returned_at, notes)
  VALUES
    (@equipment_id, @checked_out_by, @checked_out_by_name, @checked_out_at, @expected_return_at, @returned_at, @notes)
`);

const checkouts = [
  // Active checkouts
  {
    equipment_id: idOf("DJ"),
    checked_out_by: Number(viewerId),
    checked_out_by_name: "AV Member",
    checked_out_at: "2026-03-17 14:00:00",
    expected_return_at: "2026-03-19 18:00:00",
    returned_at: null,
    notes: "Borrowed for school concert on 19 Mar",
  },
  {
    equipment_id: idOf("Bulbasaur"),
    checked_out_by: Number(viewerId),
    checked_out_by_name: "AV Member",
    checked_out_at: "2026-03-18 09:00:00",
    expected_return_at: "2026-03-18 22:00:00",
    returned_at: null,
    notes: "Needed for CCA open house live stream",
  },
  {
    equipment_id: idOf("SD-V-3"),
    checked_out_by: Number(viewerId),
    checked_out_by_name: "AV Member",
    checked_out_at: "2026-03-18 08:30:00",
    expected_return_at: "2026-03-18 18:00:00",
    returned_at: null,
    notes: "Filming school open house",
  },
  {
    equipment_id: idOf("SD-V-6"),
    checked_out_by: Number(adminId),
    checked_out_by_name: "AV Admin",
    checked_out_at: "2026-03-17 10:00:00",
    expected_return_at: "2026-03-20 10:00:00",
    returned_at: null,
    notes: "Documentary project footage",
  },
  {
    equipment_id: idOf("SD-P-1"),
    checked_out_by: Number(viewerId),
    checked_out_by_name: "AV Member",
    checked_out_at: "2026-03-18 07:45:00",
    expected_return_at: "2026-03-18 20:00:00",
    returned_at: null,
    notes: "Open house photography",
  },
  {
    equipment_id: idOf("SD-P-4"),
    checked_out_by: Number(viewerId),
    checked_out_by_name: "AV Member",
    checked_out_at: "2026-03-18 07:45:00",
    expected_return_at: "2026-03-18 20:00:00",
    returned_at: null,
    notes: "Open house photography (backup card)",
  },
  {
    equipment_id: idOf("SD-P-8"),
    checked_out_by: Number(adminId),
    checked_out_by_name: "AV Admin",
    checked_out_at: "2026-03-15 13:00:00",
    expected_return_at: "2026-03-16 18:00:00",
    returned_at: null,
    notes: "Sports day coverage",
  },
  // Returned checkout
  {
    equipment_id: idOf("Kamera"),
    checked_out_by: Number(viewerId),
    checked_out_by_name: "AV Member",
    checked_out_at: "2026-03-10 09:00:00",
    expected_return_at: "2026-03-10 18:00:00",
    returned_at: "2026-03-10 17:30:00",
    notes: "Used for Drama Night preview filming",
  },
];

for (const c of checkouts) insertCheckout.run(c);

console.log(`✓ Seeded ${laptops.length} laptops, ${videoSdCards.length} video SD cards, ${photoSdCards.length} photo SD cards, ${checkouts.length} checkouts, 3 tags.`);
db.close();
