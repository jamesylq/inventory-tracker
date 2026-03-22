"use client";

import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

const CheckoutSchema = z.object({
  checked_out_by_name: z.string().min(1, "Name is required"),
  expected_return_at: z.string().optional(),
  notes: z.string().optional(),
});

type CheckoutFormValues = z.infer<typeof CheckoutSchema>;

interface CheckoutFormProps {
  equipmentId: number;
  defaultName?: string;
  onSuccess: () => void;
}

export function CheckoutForm({ equipmentId, defaultName, onSuccess }: CheckoutFormProps) {
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
    reset,
  } = useForm<CheckoutFormValues>({
    resolver: zodResolver(CheckoutSchema),
    defaultValues: { checked_out_by_name: defaultName ?? "" },
  });

  async function onSubmit(data: CheckoutFormValues) {
    const res = await fetch(`/api/equipment/${equipmentId}/checkout`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(data),
    });
    if (res.ok) {
      reset();
      onSuccess();
    } else {
      const json = await res.json();
      alert(json.error ?? "Checkout failed");
    }
  }

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="space-y-4 pt-2">
      <div className="space-y-1">
        <Label htmlFor="checked_out_by_name">Checked out by *</Label>
        <Input
          id="checked_out_by_name"
          placeholder="Full name"
          {...register("checked_out_by_name")}
        />
        {errors.checked_out_by_name && (
          <p className="text-xs text-destructive">{errors.checked_out_by_name.message}</p>
        )}
      </div>

      <div className="space-y-1">
        <Label htmlFor="expected_return_at">Expected return date</Label>
        <Input id="expected_return_at" type="date" {...register("expected_return_at")} />
      </div>

      <div className="space-y-1">
        <Label htmlFor="notes">Notes</Label>
        <Input id="notes" placeholder="Optional notes" {...register("notes")} />
      </div>

      <Button type="submit" disabled={isSubmitting} className="w-full">
        {isSubmitting ? "Checking out…" : "Check Out"}
      </Button>
    </form>
  );
}
