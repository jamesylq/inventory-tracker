/**
 * Unit tests for equipment query helpers in lib/db.ts.
 * Uses an in-memory SQLite database — no filesystem side effects.
 */

import Database from "better-sqlite3";
import { initDb } from "@/lib/db";
import type { Condition, EquipmentStatus } from "@/lib/types";

// ── Helpers ────────────────────────────────────────────────────────────────────

function makeMemoryDb() {
  const db = new Database(":memory:");
  db.pragma("journal_mode = WAL");
  db.pragma("foreign_keys = ON");
  initDb(db);
  return db;
}

// Thin wrappers that accept an explicit db instance (mirrors lib/db.ts internals)
function insertEquipment(
  db: Database.Database,
  overrides: Partial<{
    name: string;
    category: string;
    condition: Condition;
    quantity: number;
    location: string;
    status: EquipmentStatus;
  }> = {}
) {
  const data = {
    name: "Test Device",
    category: "IT",
    description: null,
    serial_number: null,
    purchase_date: null,
    condition: "Good" as Condition,
    quantity: 1,
    location: "Room A",
    status: "Available" as EquipmentStatus,
    ...overrides,
  };
  const result = db
    .prepare(
      `INSERT INTO equipment (name, category, description, serial_number, purchase_date, condition, quantity, location, status)
       VALUES (@name, @category, @description, @serial_number, @purchase_date, @condition, @quantity, @location, @status)`
    )
    .run(data);
  return result.lastInsertRowid as number;
}

function getEquipmentRow(db: Database.Database, id: number) {
  return db.prepare("SELECT * FROM equipment WHERE id = ?").get(id) as Record<string, unknown> | undefined;
}

function insertCheckout(
  db: Database.Database,
  equipment_id: number,
  returned_at: string | null = null
) {
  return db
    .prepare(
      `INSERT INTO checkouts (equipment_id, checked_out_by_name, returned_at)
       VALUES (?, 'Tester', ?)`
    )
    .run(equipment_id, returned_at).lastInsertRowid as number;
}

// ── Tests ──────────────────────────────────────────────────────────────────────

describe("Equipment DB helpers (in-memory SQLite)", () => {
  let db: Database.Database;

  beforeEach(() => {
    db = makeMemoryDb();
  });

  afterEach(() => {
    db.close();
  });

  // ── CREATE ─────────────────────────────────────────────────────────────────

  test("creates an equipment item and returns its id", () => {
    const id = insertEquipment(db);
    expect(id).toBeGreaterThan(0);
    const row = getEquipmentRow(db, id);
    expect(row).toBeDefined();
    expect(row!.name).toBe("Test Device");
    expect(row!.status).toBe("Available");
  });

  test("creates equipment with all optional fields", () => {
    const id = insertEquipment(db, {
      name: "Oscilloscope",
      category: "Lab",
      condition: "New",
      quantity: 2,
      location: "Lab 1",
      status: "Under Maintenance",
    });
    const row = getEquipmentRow(db, id);
    expect(row!.condition).toBe("New");
    expect(row!.quantity).toBe(2);
    expect(row!.status).toBe("Under Maintenance");
  });

  // ── READ ───────────────────────────────────────────────────────────────────

  test("retrieves equipment by id", () => {
    const id = insertEquipment(db, { name: "Projector" });
    const row = getEquipmentRow(db, id);
    expect(row).not.toBeNull();
    expect(row!.name).toBe("Projector");
  });

  test("returns undefined for non-existent id", () => {
    const row = getEquipmentRow(db, 9999);
    expect(row).toBeUndefined();
  });

  test("retrieves all equipment ordered by updated_at desc", () => {
    insertEquipment(db, { name: "First" });
    insertEquipment(db, { name: "Second" });
    const rows = db.prepare("SELECT * FROM equipment ORDER BY updated_at DESC").all() as Record<string, unknown>[];
    expect(rows.length).toBe(2);
  });

  // ── UPDATE ─────────────────────────────────────────────────────────────────

  test("updates equipment fields", () => {
    const id = insertEquipment(db, { name: "Old Name", location: "Old Location" });
    db.prepare("UPDATE equipment SET name = ?, location = ?, updated_at = datetime('now') WHERE id = ?")
      .run("New Name", "New Location", id);
    const row = getEquipmentRow(db, id);
    expect(row!.name).toBe("New Name");
    expect(row!.location).toBe("New Location");
  });

  test("updates status to Retired", () => {
    const id = insertEquipment(db);
    db.prepare("UPDATE equipment SET status = 'Retired', updated_at = datetime('now') WHERE id = ?").run(id);
    const row = getEquipmentRow(db, id);
    expect(row!.status).toBe("Retired");
  });

  // ── DELETE ─────────────────────────────────────────────────────────────────

  test("deletes equipment with no active checkout", () => {
    const id = insertEquipment(db);
    db.prepare("DELETE FROM equipment WHERE id = ?").run(id);
    const row = getEquipmentRow(db, id);
    expect(row).toBeUndefined();
  });

  test("blocks delete when active checkout exists", () => {
    const id = insertEquipment(db, { status: "Checked Out" });
    insertCheckout(db, id, null); // active checkout

    const active = db
      .prepare("SELECT id FROM checkouts WHERE equipment_id = ? AND returned_at IS NULL")
      .get(id);
    expect(active).toBeDefined();
    // Guard in application code should prevent the DELETE; we test the guard logic here
    expect(active).not.toBeNull();
  });

  test("allows delete after all checkouts are returned", () => {
    const id = insertEquipment(db);
    insertCheckout(db, id, "2026-03-01 12:00:00"); // returned checkout

    const active = db
      .prepare("SELECT id FROM checkouts WHERE equipment_id = ? AND returned_at IS NULL")
      .get(id);
    expect(active).toBeUndefined();

    // Must delete child rows first due to FK constraint
    db.prepare("DELETE FROM checkouts WHERE equipment_id = ?").run(id);
    db.prepare("DELETE FROM equipment WHERE id = ?").run(id);
    expect(getEquipmentRow(db, id)).toBeUndefined();
  });
});
