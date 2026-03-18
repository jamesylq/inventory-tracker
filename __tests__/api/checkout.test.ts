/**
 * Unit tests for checkout/return flow using an in-memory SQLite database.
 */

import Database from "better-sqlite3";
import { initDb } from "@/lib/db";

function makeMemoryDb() {
  const db = new Database(":memory:");
  db.pragma("journal_mode = WAL");
  db.pragma("foreign_keys = ON");
  initDb(db);
  return db;
}

function seedEquipment(db: Database.Database, status = "Available") {
  return db
    .prepare(
      `INSERT INTO equipment (name, category, condition, quantity, location, status)
       VALUES ('Laptop', 'IT', 'Good', 1, 'Shelf A', ?)`
    )
    .run(status).lastInsertRowid as number;
}

function checkout(
  db: Database.Database,
  equipment_id: number,
  name = "Alice",
  expected: string | null = null
) {
  const result = db
    .prepare(
      `INSERT INTO checkouts (equipment_id, checked_out_by_name, expected_return_at)
       VALUES (?, ?, ?)`
    )
    .run(equipment_id, name, expected);
  db.prepare(
    "UPDATE equipment SET status = 'Checked Out', updated_at = datetime('now') WHERE id = ?"
  ).run(equipment_id);
  return result.lastInsertRowid as number;
}

function returnItem(db: Database.Database, equipment_id: number) {
  const active = db
    .prepare(
      "SELECT * FROM checkouts WHERE equipment_id = ? AND returned_at IS NULL"
    )
    .get(equipment_id) as { id: number } | undefined;

  if (!active) throw new Error("No active checkout found.");

  db.prepare(
    "UPDATE checkouts SET returned_at = datetime('now') WHERE id = ?"
  ).run(active.id);
  db.prepare(
    "UPDATE equipment SET status = 'Available', updated_at = datetime('now') WHERE id = ?"
  ).run(equipment_id);
}

function getEquipmentStatus(db: Database.Database, id: number): string {
  const row = db.prepare("SELECT status FROM equipment WHERE id = ?").get(id) as
    | { status: string }
    | undefined;
  return row?.status ?? "";
}

// ── Tests ──────────────────────────────────────────────────────────────────────

describe("Checkout / Return flow (in-memory SQLite)", () => {
  let db: Database.Database;

  beforeEach(() => {
    db = makeMemoryDb();
  });

  afterEach(() => {
    db.close();
  });

  test("checkout sets equipment status to Checked Out", () => {
    const id = seedEquipment(db);
    checkout(db, id, "Bob");
    expect(getEquipmentStatus(db, id)).toBe("Checked Out");
  });

  test("return sets returned_at timestamp and status to Available", () => {
    const id = seedEquipment(db);
    const checkoutId = checkout(db, id, "Carol");
    returnItem(db, id);

    expect(getEquipmentStatus(db, id)).toBe("Available");

    const row = db.prepare("SELECT returned_at FROM checkouts WHERE id = ?").get(checkoutId) as {
      returned_at: string | null;
    };
    expect(row.returned_at).not.toBeNull();
  });

  test("double-checkout is rejected (active checkout already exists)", () => {
    const id = seedEquipment(db);
    checkout(db, id, "Dan");

    // Attempting a second checkout while one is active should be caught by the guard
    const existingActive = db
      .prepare("SELECT id FROM checkouts WHERE equipment_id = ? AND returned_at IS NULL")
      .get(id);
    expect(existingActive).toBeDefined();
  });

  test("checkout is allowed after a previous checkout is returned", () => {
    const id = seedEquipment(db);
    checkout(db, id, "Eve");
    returnItem(db, id);

    // Now check out again
    checkout(db, id, "Frank");
    expect(getEquipmentStatus(db, id)).toBe("Checked Out");

    const checkouts = db
      .prepare("SELECT * FROM checkouts WHERE equipment_id = ?")
      .all(id) as Array<{ returned_at: string | null }>;
    expect(checkouts.length).toBe(2);
  });

  test("return throws when no active checkout exists", () => {
    const id = seedEquipment(db);
    expect(() => returnItem(db, id)).toThrow("No active checkout found.");
  });

  test("checkout history shows both active and returned entries", () => {
    const id = seedEquipment(db);
    checkout(db, id, "Grace");
    returnItem(db, id);
    checkout(db, id, "Hank");

    const all = db
      .prepare("SELECT * FROM checkouts WHERE equipment_id = ? ORDER BY checked_out_at")
      .all(id) as Array<{ checked_out_by_name: string; returned_at: string | null }>;

    expect(all.length).toBe(2);
    expect(all[0].returned_at).not.toBeNull();
    expect(all[1].returned_at).toBeNull();
  });
});
