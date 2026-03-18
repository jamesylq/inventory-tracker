"use client";

import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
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

const AddSchema = z.object({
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

type AddFormValues = z.infer<typeof AddSchema>;

interface AddEquipmentModalProps {
  open: boolean;
  onClose: () => void;
  onCreated: () => void;
}

export function AddEquipmentModal({ open, onClose, onCreated }: AddEquipmentModalProps) {
  const {
    register,
    handleSubmit,
    reset,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm<AddFormValues, unknown, AddFormValues>({
    resolver: zodResolver(AddSchema) as import("react-hook-form").Resolver<AddFormValues>,
    defaultValues: { condition: "Good", quantity: 1, status: "Available" },
  });

  async function onSubmit(data: AddFormValues) {
    const res = await fetch("/api/equipment", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(data),
    });
    if (res.ok) {
      reset();
      onCreated();
      onClose();
    } else {
      const json = await res.json();
      alert(json.error ?? "Failed to create equipment");
    }
  }

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Add New Equipment</DialogTitle>
        </DialogHeader>
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-1">
              <Label htmlFor="new-name">Name *</Label>
              <Input id="new-name" {...register("name")} />
              {errors.name && <p className="text-xs text-destructive">{errors.name.message}</p>}
            </div>
            <div className="space-y-1">
              <Label htmlFor="new-category">Category *</Label>
              <Input id="new-category" {...register("category")} />
              {errors.category && <p className="text-xs text-destructive">{errors.category.message}</p>}
            </div>
            <div className="space-y-1 col-span-2">
              <Label htmlFor="new-description">Description</Label>
              <Input id="new-description" {...register("description")} />
            </div>
            <div className="space-y-1">
              <Label htmlFor="new-serial">Serial Number</Label>
              <Input id="new-serial" {...register("serial_number")} />
            </div>
            <div className="space-y-1">
              <Label htmlFor="new-date">Purchase Date</Label>
              <Input id="new-date" type="date" {...register("purchase_date")} />
            </div>
            <div className="space-y-1">
              <Label>Condition *</Label>
              <Select defaultValue="Good" onValueChange={(v) => setValue("condition", v as AddFormValues["condition"])}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {["New","Good","Fair","Poor"].map(c => <SelectItem key={c} value={c}>{c}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label htmlFor="new-qty">Quantity *</Label>
              <Input id="new-qty" type="number" min={1} {...register("quantity")} />
              {errors.quantity && <p className="text-xs text-destructive">{errors.quantity.message}</p>}
            </div>
            <div className="space-y-1">
              <Label htmlFor="new-location">Location *</Label>
              <Input id="new-location" {...register("location")} />
              {errors.location && <p className="text-xs text-destructive">{errors.location.message}</p>}
            </div>
            <div className="space-y-1">
              <Label>Status *</Label>
              <Select defaultValue="Available" onValueChange={(v) => setValue("status", v as AddFormValues["status"])}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {["Available","Checked Out","Under Maintenance","Retired"].map(s => <SelectItem key={s} value={s}>{s}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
          </div>
          <Button type="submit" disabled={isSubmitting} className="w-full">
            {isSubmitting ? "Creating…" : "Create Equipment"}
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}
