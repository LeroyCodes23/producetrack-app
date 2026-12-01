import { NextRequest, NextResponse } from "next/server";
import { unstable_cache } from "next/cache";
import { z } from "zod";
import { auth } from "@/auth";
import sql, { getPool } from "@/lib/db";

const seasonalRow = z.object({
  Season: z.number().finite(),
  Pad_Producer: z.string().trim().min(1),
  ProducerName: z.string().nullable(),
  PUC: z.string().nullable(),
  Orchard: z.string().nullable(),
  FruitCode: z.string().nullable(),
  FruitGroup: z.string().nullable(),
  Cultivar: z.string().nullable(),
  Age: z.number().finite().nullable(),
  TreeCount: z.number().finite().nullable(),
  U_Hectars: z.number().finite().nullable(),
  Bins_Delivered: z.number().finite().nullable(),
  Kg_Delivered: z.number().finite().nullable(),
  Actual_Ton: z.number().finite().nullable(),
  "Actual ton/Ha": z.number().finite().nullable(),
  "Actual kg/Tree": z.number().finite().nullable(),
  "Target ton/Ha": z.number().finite().nullable(),
  "Target Ton": z.number().finite().nullable(),
  "Target kg/Tree": z.number().finite().nullable(),
  "Difference Ton": z.number().finite().nullable(),
  "Difference ton/Ha": z.number().finite().nullable(),
  "Difference kg/Tree": z.number().finite().nullable(),
  "% of Target": z.number().finite().nullable(),
  Status: z.string().nullable(),
  Tree_Stages: z.string().nullable(),
});

class SeasonalProcedureError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

// Cache only validated procedure data; both season and the authorized producer are cache key arguments.
const getSeasonalSummary = unstable_cache(
  async (season: number, producer: string) => {
    const pool = await getPool(undefined, 120000);
    const result = await pool.request()
      .input("Season", sql.Int, season)
      .input("ProducerFilter", sql.VarChar(50), producer || null)
      .execute("dbo.stpBI_Orchard_Seasonal_Summary");

    if (!result.recordset.columns?.Pad_Producer) {
      throw new SeasonalProcedureError("The seasonal procedure is missing its producer identifier.", 503);
    }
    const parsed = z.array(seasonalRow).safeParse(result.recordset);
    if (!parsed.success) {
      console.error("seasonal-summary API: invalid procedure result", parsed.error.issues.map((issue) => issue.path.join(".")));
      throw new SeasonalProcedureError("The seasonal procedure returned incomplete or invalid data.", 500);
    }
    if (parsed.data.some((row) => row.Season !== season || (producer && row.Pad_Producer !== producer))) {
      console.error("seasonal-summary API: procedure returned data outside the requested scope");
      throw new SeasonalProcedureError("The seasonal procedure returned data outside the requested scope.", 500);
    }
    return parsed.data;
  },
  ["farm-economics-seasonal-summary-v2"],
  { revalidate: 3600 }
);

export async function GET(request: NextRequest) {
  try {
    const session = await auth();
    if (!session?.user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    const user = session.user as typeof session.user & { userType?: unknown; clientNumber?: unknown };
    const role = user.userType;
    if (role !== "Admin" && role !== "Employee" && role !== "Producer") {
      return NextResponse.json({ error: "No role assigned" }, { status: 403 });
    }

    const params = request.nextUrl.searchParams;
    const season = params.get("season") ?? "";
    if (!/^\d{4}$/.test(season)) {
      return NextResponse.json({ error: "A four-digit season is required" }, { status: 400 });
    }
    const requestedProducer = params.get("producer")?.trim() ?? "";
    if (requestedProducer.length > 50) {
      return NextResponse.json({ error: "Producer ID is too long" }, { status: 400 });
    }
    const clientNumber = typeof user.clientNumber === "string" ? user.clientNumber.trim() : "";
    if (role === "Producer" && (!clientNumber || clientNumber.length > 50)) {
      return NextResponse.json({ error: "A valid client number is required" }, { status: 403 });
    }
    if (role === "Producer" && requestedProducer && requestedProducer !== clientNumber) {
      return NextResponse.json({ error: "Cannot access another producer" }, { status: 403 });
    }
    const producer = role === "Producer" ? clientNumber : requestedProducer;
    const data = await getSeasonalSummary(Number(season), producer);
    return NextResponse.json(data, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    if (error instanceof SeasonalProcedureError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    console.error("seasonal-summary API error:", error);
    return NextResponse.json({ error: "Unable to load seasonal data. The database procedure failed." }, { status: 500 });
  }
}
