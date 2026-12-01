import type { OrchardSeasonalSummary } from "@/lib/types/farm-economics";

export async function fetchSeasonalSummary(season: string, producer: string, signal: AbortSignal): Promise<OrchardSeasonalSummary[]> {
  const params = new URLSearchParams({ season });
  if (producer) params.set("producer", producer);
  const response = await fetch(`/api/farm-economics/seasonal-summary?${params}`, { signal });
  if (response.redirected) throw new Error("Please sign in again to view seasonal indicators.");
  if (!response.headers.get("content-type")?.includes("application/json")) {
    throw new Error("The server returned an unexpected response.");
  }
  const body: unknown = await response.json();
  if (!response.ok) {
    throw new Error(typeof body === "object" && body !== null && "error" in body && typeof body.error === "string" ? body.error : `Request failed (${response.status}).`);
  }
  if (!Array.isArray(body)) throw new Error("The server returned an invalid seasonal summary.");
  return body as OrchardSeasonalSummary[];
}
