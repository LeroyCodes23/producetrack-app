"use client";

import type { OrchardStatus } from "@/lib/farm-economics/types";
import { normalizeOrchardStatus } from "@/lib/farm-economics/status";

const statusStyles: Record<OrchardStatus, string> = {
  Critical: "bg-red-100 text-red-700",
  "Young Orchard": "bg-blue-100 text-blue-700",
  Stable: "bg-blue-100 text-blue-700",
  Optimal: "bg-green-100 text-green-700",
  "Under Production": "bg-purple-100 text-purple-700",
  "No Delivery": "bg-amber-100 text-amber-700",
  "No Target": "bg-orange-100 text-orange-800 ring-1 ring-inset ring-orange-300",
};

export default function StatusPill({ status }: { status: string | null }) {
  const normalized = normalizeOrchardStatus(status);
  const label = normalized ?? (status?.trim() || "Unknown");
  const style = normalized ? statusStyles[normalized] : "bg-gray-100 text-gray-700";
  return (
    <span className={`inline-flex whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-medium ${style}`}>
      {label}
    </span>
  );
}
