"use client";

import { useCallback, useEffect, useState } from "react";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { EquipmentCard } from "@/components/EquipmentCard";
import { EquipmentModal } from "@/components/EquipmentModal";
import type { Equipment, Role } from "@/lib/types";

interface EquipmentGridProps {
  initialData: Equipment[];
  role: Role;
  onAddNew?: () => void;
}

const ALL = "all";

export function EquipmentGrid({ initialData, role, onAddNew }: EquipmentGridProps) {
  const [items, setItems] = useState<Equipment[]>(initialData);
  const [search, setSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState(ALL);
  const [statusFilter, setStatusFilter] = useState(ALL);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [modalOpen, setModalOpen] = useState(false);

  const refresh = useCallback(async () => {
    const res = await fetch("/api/equipment");
    const data: Equipment[] = await res.json();
    setItems(data);
  }, []);

  // Derive filter options
  const categories = Array.from(new Set(items.map((i) => i.category)));
  const statuses = ["Available", "Checked Out", "Under Maintenance", "Retired"];

  const filtered = items.filter((item) => {
    const matchSearch =
      item.name.toLowerCase().includes(search.toLowerCase()) ||
      item.location.toLowerCase().includes(search.toLowerCase());
    const matchCategory = categoryFilter === ALL || item.category === categoryFilter;
    const matchStatus = statusFilter === ALL || item.status === statusFilter;
    return matchSearch && matchCategory && matchStatus;
  });

  function openModal(id: number) {
    setSelectedId(id);
    setModalOpen(true);
  }

  return (
    <div>
      {/* Filter bar */}
      <div className="flex flex-wrap gap-3 mb-6 items-center">
        <Input
          placeholder="Search by name or location…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="max-w-xs"
        />
        <Select value={categoryFilter} onValueChange={(v) => setCategoryFilter(v ?? ALL)}>
          <SelectTrigger className="w-44">
            <SelectValue placeholder="Category" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL}>All Categories</SelectItem>
            {categories.map((c) => (
              <SelectItem key={c} value={c}>
                {c}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select value={statusFilter} onValueChange={(v) => setStatusFilter(v ?? ALL)}>
          <SelectTrigger className="w-44">
            <SelectValue placeholder="Status" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL}>All Statuses</SelectItem>
            {statuses.map((s) => (
              <SelectItem key={s} value={s}>
                {s}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {role === "admin" && onAddNew && (
          <Button onClick={onAddNew} className="ml-auto">
            + Add Equipment
          </Button>
        )}
      </div>

      {/* Grid */}
      {filtered.length === 0 ? (
        <p className="text-muted-foreground text-sm">No equipment found.</p>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
          {filtered.map((item) => (
            <EquipmentCard
              key={item.id}
              equipment={item}
              onClick={() => openModal(item.id)}
            />
          ))}
        </div>
      )}

      <EquipmentModal
        equipmentId={selectedId}
        open={modalOpen}
        role={role}
        onClose={() => setModalOpen(false)}
        onUpdated={refresh}
      />
    </div>
  );
}
