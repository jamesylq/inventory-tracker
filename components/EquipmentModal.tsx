"use client";

import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { CheckoutForm } from "@/components/CheckoutForm";
import type { EquipmentDetail, Role, Checkout } from "@/lib/types";

interface EquipmentModalProps {
  equipmentId: number | null;
  open: boolean;
  role: Role;
  onClose: () => void;
  onUpdated: () => void;
}

const EditSchema = z.object({
  name: z.string().min(1),
  category: z.string().min(1),
  description: z.string().optional(),
  serial_number: z.string().optional(),
  purchase_date: z.string().optional(),
  condition: z.enum(["New", "Good", "Fair", "Poor"]),
  quantity: z.coerce.number().int().positive(),
  location: z.string().min(1),
  status: z.enum(["Available", "Checked Out", "Under Maintenance", "Retired"]),
});

type EditFormValues = z.infer<typeof EditSchema>;

export function EquipmentModal({
  equipmentId,
  open,
  role,
  onClose,
  onUpdated,
}: EquipmentModalProps) {
  const [equipment, setEquipment] = useState<EquipmentDetail | null>(null);
  const [loading, setLoading] = useState(false);

  const isAdmin = role === "admin";

  const {
    register,
    handleSubmit,
    reset,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm<EditFormValues, unknown, EditFormValues>({
    resolver: zodResolver(EditSchema) as import("react-hook-form").Resolver<EditFormValues>,
  });

  useEffect(() => {
    if (!open || !equipmentId) return;
    setLoading(true);
    fetch(`/api/equipment/${equipmentId}`)
      .then((r) => r.json())
      .then((data: EquipmentDetail) => {
        setEquipment(data);
        reset({
          name: data.name,
          category: data.category,
          description: data.description ?? "",
          serial_number: data.serial_number ?? "",
          purchase_date: data.purchase_date ?? "",
          condition: data.condition,
          quantity: data.quantity,
          location: data.location,
          status: data.status,
        });
      })
      .finally(() => setLoading(false));
  }, [open, equipmentId, reset]);

  async function onSave(data: EditFormValues) {
    await fetch(`/api/equipment/${equipmentId}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(data),
    });
    onUpdated();
    onClose();
  }

  async function handleReturn() {
    await fetch(`/api/equipment/${equipmentId}/return`, { method: "POST" });
    onUpdated();
    onClose();
  }

  async function handleDelete() {
    if (!confirm("Delete this equipment item?")) return;
    const res = await fetch(`/api/equipment/${equipmentId}`, { method: "DELETE" });
    if (!res.ok) {
      const json = await res.json();
      alert(json.error ?? "Delete failed");
      return;
    }
    onUpdated();
    onClose();
  }

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{equipment?.name ?? "Equipment"}</DialogTitle>
        </DialogHeader>

        {loading && <p className="text-sm text-muted-foreground py-4">Loading…</p>}

        {!loading && equipment && (
          <Tabs defaultValue="details">
            <TabsList className="mb-4">
              <TabsTrigger value="details">Details</TabsTrigger>
              <TabsTrigger value="history">Checkout History</TabsTrigger>
            </TabsList>

            {/* ── Details tab ── */}
            <TabsContent value="details">
              <form onSubmit={handleSubmit(onSave)} className="space-y-4">
                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-1">
                    <Label htmlFor="name">Name *</Label>
                    <Input id="name" {...register("name")} readOnly={!isAdmin} />
                    {errors.name && (
                      <p className="text-xs text-destructive">{errors.name.message}</p>
                    )}
                  </div>

                  <div className="space-y-1">
                    <Label htmlFor="category">Category *</Label>
                    <Input id="category" {...register("category")} readOnly={!isAdmin} />
                    {errors.category && (
                      <p className="text-xs text-destructive">{errors.category.message}</p>
                    )}
                  </div>

                  <div className="space-y-1 col-span-2">
                    <Label htmlFor="description">Description</Label>
                    <Input id="description" {...register("description")} readOnly={!isAdmin} />
                  </div>

                  <div className="space-y-1">
                    <Label htmlFor="serial_number">Serial Number</Label>
                    <Input id="serial_number" {...register("serial_number")} readOnly={!isAdmin} />
                  </div>

                  <div className="space-y-1">
                    <Label htmlFor="purchase_date">Purchase Date</Label>
                    <Input
                      id="purchase_date"
                      type="date"
                      {...register("purchase_date")}
                      readOnly={!isAdmin}
                    />
                  </div>

                  <div className="space-y-1">
                    <Label>Condition *</Label>
                    {isAdmin ? (
                      <Select
                        onValueChange={(v) =>
                          setValue("condition", v as EditFormValues["condition"])
                        }
                        defaultValue={equipment.condition}
                      >
                        <SelectTrigger>
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {["New", "Good", "Fair", "Poor"].map((c) => (
                            <SelectItem key={c} value={c}>
                              {c}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    ) : (
                      <Input value={equipment.condition} readOnly />
                    )}
                  </div>

                  <div className="space-y-1">
                    <Label htmlFor="quantity">Quantity *</Label>
                    <Input
                      id="quantity"
                      type="number"
                      min={1}
                      {...register("quantity")}
                      readOnly={!isAdmin}
                    />
                    {errors.quantity && (
                      <p className="text-xs text-destructive">{errors.quantity.message}</p>
                    )}
                  </div>

                  <div className="space-y-1">
                    <Label htmlFor="location">Location *</Label>
                    <Input id="location" {...register("location")} readOnly={!isAdmin} />
                    {errors.location && (
                      <p className="text-xs text-destructive">{errors.location.message}</p>
                    )}
                  </div>

                  <div className="space-y-1">
                    <Label>Status *</Label>
                    {isAdmin ? (
                      <Select
                        onValueChange={(v) =>
                          setValue("status", v as EditFormValues["status"])
                        }
                        defaultValue={equipment.status}
                      >
                        <SelectTrigger>
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {[
                            "Available",
                            "Checked Out",
                            "Under Maintenance",
                            "Retired",
                          ].map((s) => (
                            <SelectItem key={s} value={s}>
                              {s}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    ) : (
                      <Input value={equipment.status} readOnly />
                    )}
                  </div>
                </div>

                {isAdmin && (
                  <div className="flex gap-2 pt-2">
                    <Button type="submit" disabled={isSubmitting} data-testid="save-button">
                      {isSubmitting ? "Saving…" : "Save Changes"}
                    </Button>
                    <Button
                      type="button"
                      variant="destructive"
                      onClick={handleDelete}
                    >
                      Delete
                    </Button>
                  </div>
                )}
              </form>
            </TabsContent>

            {/* ── Checkout History tab ── */}
            <TabsContent value="history">
              {equipment.status === "Available" ? (
                <div>
                  <h3 className="font-semibold mb-3">Check Out This Item</h3>
                  <CheckoutForm
                    equipmentId={equipment.id}
                    onSuccess={() => {
                      onUpdated();
                      onClose();
                    }}
                  />
                </div>
              ) : equipment.active_checkout ? (
                <div className="mb-6 p-4 rounded-lg border bg-yellow-50">
                  <p className="font-semibold text-sm mb-1">Currently checked out to:</p>
                  <p className="text-sm">{equipment.active_checkout.checked_out_by_name}</p>
                  {equipment.active_checkout.expected_return_at && (
                    <p className="text-xs text-muted-foreground mt-1">
                      Expected return: {equipment.active_checkout.expected_return_at}
                    </p>
                  )}
                  <Button
                    size="sm"
                    className="mt-3"
                    onClick={handleReturn}
                  >
                    Mark as Returned
                  </Button>
                </div>
              ) : null}

              <h3 className="font-semibold mb-3 mt-4">History</h3>
              {equipment.checkouts.length === 0 ? (
                <p className="text-sm text-muted-foreground">No checkout history.</p>
              ) : (
                <div className="space-y-2">
                  {equipment.checkouts.map((ch: Checkout) => (
                    <div
                      key={ch.id}
                      className="text-sm border rounded-md p-3 flex items-start justify-between gap-2"
                    >
                      <div>
                        <p className="font-medium">{ch.checked_out_by_name}</p>
                        <p className="text-xs text-muted-foreground">
                          Out: {new Date(ch.checked_out_at).toLocaleDateString()}
                          {ch.returned_at &&
                            ` · Returned: ${new Date(ch.returned_at).toLocaleDateString()}`}
                        </p>
                        {ch.notes && (
                          <p className="text-xs mt-1 text-muted-foreground">{ch.notes}</p>
                        )}
                      </div>
                      <Badge variant={ch.returned_at ? "secondary" : "default"}>
                        {ch.returned_at ? "Returned" : "Active"}
                      </Badge>
                    </div>
                  ))}
                </div>
              )}
            </TabsContent>
          </Tabs>
        )}
      </DialogContent>
    </Dialog>
  );
}
