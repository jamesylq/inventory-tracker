/**
 * Seed script — populates the database with dummy data.
 * Run with:  npx ts-node --skip-project scripts/seed.ts
 *
 * Creates:
 *   - 2 user placeholder rows (roles assigned so they apply on first Google sign-in)
 *   - 10 equipment items across 4 categories
 *   - 5 checkout records (mix of active and returned)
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

// ── Clear existing seed data ──────────────────────────────────────────────────
db.exec("DELETE FROM checkouts; DELETE FROM equipment; DELETE FROM users;");

// ── Users ─────────────────────────────────────────────────────────────────────
// Replace the email values below with actual Google account emails.
// The role will be pre-assigned so it takes effect on first sign-in.
const insertUser = db.prepare(
  "INSERT INTO users (name, email, role) VALUES (?, ?, ?)"
);

const adminId = (insertUser.run("Admin User", "admin@example.com", "admin")).lastInsertRowid;
const viewerId = (insertUser.run("Viewer User", "viewer@example.com", "viewer")).lastInsertRowid;

// ── Equipment ─────────────────────────────────────────────────────────────────
const insertEquipment = db.prepare(`
  INSERT INTO equipment
    (name, category, description, serial_number, purchase_date, condition, quantity, location, status)
  VALUES
    (@name, @category, @description, @serial_number, @purchase_date, @condition, @quantity, @location, @status)
`);

const equipmentItems = [
  {
    name: "Sony 4K Projector",
    category: "A/V",
    description: "4K UHD laser projector, 5000 lumens",
    serial_number: "SN-AV-001",
    purchase_date: "2023-03-15",
    condition: "Good",
    quantity: 2,
    location: "Room 101 – A/V Closet",
    status: "Available",
  },
  {
    name: "Bose Portable Speaker",
    category: "A/V",
    description: "Bluetooth portable speaker with 12-hour battery",
    serial_number: "SN-AV-002",
    purchase_date: "2022-06-10",
    condition: "Good",
    quantity: 4,
    location: "Room 101 – A/V Closet",
    status: "Checked Out",
  },
  {
    name: "MacBook Pro 14\" (M3)",
    category: "IT",
    description: "Apple MacBook Pro with M3 chip, 16 GB RAM",
    serial_number: "SN-IT-001",
    purchase_date: "2024-01-20",
    condition: "New",
    quantity: 3,
    location: "IT Storage – Cabinet A",
    status: "Available",
  },
  {
    name: "Dell UltraSharp 27\" Monitor",
    category: "IT",
    description: "27\" 4K IPS display with USB-C hub",
    serial_number: "SN-IT-002",
    purchase_date: "2023-09-05",
    condition: "Good",
    quantity: 6,
    location: "IT Storage – Cabinet A",
    status: "Checked Out",
  },
  {
    name: "Logitech Conference Camera",
    category: "IT",
    description: "4K PTZ conference camera for hybrid meetings",
    serial_number: "SN-IT-003",
    purchase_date: "2023-11-12",
    condition: "Good",
    quantity: 2,
    location: "Conference Room B",
    status: "Available",
  },
  {
    name: "Digital Oscilloscope",
    category: "Lab",
    description: "200 MHz 4-channel oscilloscope",
    serial_number: "SN-LAB-001",
    purchase_date: "2021-04-28",
    condition: "Fair",
    quantity: 1,
    location: "Lab 3 – Bench 2",
    status: "Under Maintenance",
  },
  {
    name: "Precision Soldering Station",
    category: "Lab",
    description: "Temperature-controlled station with fine tips",
    serial_number: "SN-LAB-002",
    purchase_date: "2022-08-15",
    condition: "Good",
    quantity: 2,
    location: "Lab 3 – Tool Cabinet",
    status: "Available",
  },
  {
    name: "3D Printer – Bambu Lab X1C",
    category: "Lab",
    description: "Multi-material FDM printer with AMS",
    serial_number: "SN-LAB-003",
    purchase_date: "2024-02-01",
    condition: "New",
    quantity: 1,
    location: "Fabrication Room",
    status: "Checked Out",
  },
  {
    name: "Industrial Hand Truck",
    category: "Facilities",
    description: "800 lb capacity aluminium hand truck",
    serial_number: "SN-FAC-001",
    purchase_date: "2020-07-30",
    condition: "Fair",
    quantity: 3,
    location: "Warehouse – Bay 1",
    status: "Available",
  },
  {
    name: "Fluke Thermal Camera",
    category: "Facilities",
    description: "Infrared thermal imaging camera for HVAC inspection",
    serial_number: "SN-FAC-002",
    purchase_date: "2022-12-14",
    condition: "Good",
    quantity: 1,
    location: "Facilities Office",
    status: "Retired",
  },
];

const equipmentIds: bigint[] = equipmentItems.map(
  (item) => insertEquipment.run(item).lastInsertRowid as bigint
);

// ── Checkouts ─────────────────────────────────────────────────────────────────
const insertCheckout = db.prepare(`
  INSERT INTO checkouts
    (equipment_id, checked_out_by, checked_out_by_name, checked_out_at, expected_return_at, returned_at, notes)
  VALUES
    (@equipment_id, @checked_out_by, @checked_out_by_name, @checked_out_at, @expected_return_at, @returned_at, @notes)
`);

// 1. Active checkout — Bose Speaker  (index 1)
insertCheckout.run({
  equipment_id: equipmentIds[1],
  checked_out_by: viewerId,
  checked_out_by_name: "Alice Johnson",
  checked_out_at: "2026-03-10 09:00:00",
  expected_return_at: "2026-03-21",
  returned_at: null,
  notes: "For quarterly all-hands event",
});

// 2. Active checkout — Dell Monitor (index 3)
insertCheckout.run({
  equipment_id: equipmentIds[3],
  checked_out_by: viewerId,
  checked_out_by_name: "Bob Smith",
  checked_out_at: "2026-03-12 14:30:00",
  expected_return_at: "2026-03-26",
  returned_at: null,
  notes: "Home office setup for sprint sprint",
});

// 3. Active checkout — 3D Printer (index 7)
insertCheckout.run({
  equipment_id: equipmentIds[7],
  checked_out_by: adminId,
  checked_out_by_name: "Carol Wong",
  checked_out_at: "2026-03-15 10:00:00",
  expected_return_at: "2026-03-22",
  returned_at: null,
  notes: "Prototype batch for product demo",
});

// 4. Returned checkout — MacBook Pro (index 2)
insertCheckout.run({
  equipment_id: equipmentIds[2],
  checked_out_by: viewerId,
  checked_out_by_name: "David Lee",
  checked_out_at: "2026-02-01 08:00:00",
  expected_return_at: "2026-02-15",
  returned_at: "2026-02-14 17:00:00",
  notes: "Conference loaner",
});

// 5. Returned checkout — Projector (index 0)
insertCheckout.run({
  equipment_id: equipmentIds[0],
  checked_out_by: viewerId,
  checked_out_by_name: "Eva Martinez",
  checked_out_at: "2026-01-20 13:00:00",
  expected_return_at: "2026-01-21",
  returned_at: "2026-01-21 12:00:00",
  notes: "Board presentation",
});

console.log("✅ Seed complete.");
console.log(`   Users:     2 (admin@example.com [admin], viewer@example.com [viewer])`);
console.log(`   Equipment: ${equipmentItems.length} items`);
console.log(`   Checkouts: 5 (3 active, 2 returned)`);
console.log(
  "\n   ⚠  Update the email values in scripts/seed.ts to match your actual Google account emails."
);
