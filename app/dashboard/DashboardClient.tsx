"use client";

import { useState } from "react";
import dynamic from "next/dynamic";
import { signOut } from "next-auth/react";
import { useTheme } from "next-themes";
import { Moon, Sun } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { AddEquipmentModal } from "@/components/AddEquipmentModal";

import type { Equipment, Role } from "@/lib/types";

const EquipmentGrid = dynamic(
  () => import("@/components/EquipmentGrid").then((m) => m.EquipmentGrid),
  { ssr: false }
);

interface DashboardClientProps {
  initialData: Equipment[];
  role: Role;
  userName: string;
}

export function DashboardClient({ initialData, role, userName }: DashboardClientProps) {
  const [addOpen, setAddOpen] = useState(false);
  const [items, setItems] = useState<Equipment[]>(initialData);
  const { resolvedTheme, setTheme } = useTheme();

  async function refresh() {
    const res = await fetch("/api/equipment");
    const data: Equipment[] = await res.json();
    setItems(data);
  }

  return (
    <div className="min-h-screen bg-muted/30">
      {/* Nav */}
      <header className="border-b bg-background px-6 py-3 flex items-center justify-between gap-4">
        <h1 className="text-xl font-bold tracking-tight">Inventory Tracker</h1>
        <div className="flex items-center gap-3">
          <span className="text-sm text-muted-foreground hidden sm:block">{userName}</span>
          <Badge variant={role === "admin" ? "default" : "secondary"}>
            {role}
          </Badge>
          <Button
            variant="ghost"
            size="icon"
            aria-label="Toggle dark mode"
            onClick={() => setTheme(resolvedTheme === "dark" ? "light" : "dark")}
          >
            {resolvedTheme === "dark" ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </Button>
          <Button variant="outline" size="sm" onClick={() => signOut({ callbackUrl: "/login" })}>
            Sign Out
          </Button>
        </div>
      </header>

      {/* Main */}
      <main className="px-6 py-8 max-w-screen-xl mx-auto">
        <div className="flex items-center justify-between mb-6">
          <div>
            <h2 className="text-2xl font-bold">Equipment</h2>
            <p className="text-muted-foreground text-sm">{items.length} items total</p>
          </div>
        </div>

        <EquipmentGrid
          initialData={items}
          role={role}
          onAddNew={role === "admin" ? () => setAddOpen(true) : undefined}
        />
      </main>

      {role === "admin" && (
        <AddEquipmentModal
          open={addOpen}
          onClose={() => setAddOpen(false)}
          onCreated={refresh}
        />
      )}
    </div>
  );
}
