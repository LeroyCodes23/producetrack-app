import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { executeQuery } from "@/lib/mssql";
import { resolveProducerScope } from "@/lib/producer-scope";
import type { PalletJourney } from "@/lib/types";

export async function GET(request: NextRequest) {
  try {
    const session = await auth();
    if (!session?.user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const scope = resolveProducerScope(session.user, request.nextUrl.searchParams.get("producer"));
    if (scope.error) return NextResponse.json({ error: scope.error }, { status: scope.status });
    const season = request.nextUrl.searchParams.get("season");
    if (!scope.clientNumber || !season || !/^\d{4}$/.test(season)) {
      return NextResponse.json({ error: "A producer and four-digit season are required." }, { status: 400 });
    }

    // TODO: Replace payment-pallet records when the authoritative QX Pallets journey source is available.
    const matchingOrchard = `
      o.Season = p.Season
      AND o.Producer COLLATE Latin1_General_CI_AS = p.Producer COLLATE Latin1_General_CI_AS
      AND o.PUC COLLATE Latin1_General_CI_AS = p.PUC COLLATE Latin1_General_CI_AS
      AND o.Orchard COLLATE Latin1_General_CI_AS = p.Orchard COLLATE Latin1_General_CI_AS
    `;
    const rows = await executeQuery<PalletJourney>(`
      SELECT DISTINCT TOP (10) p.PalletId AS Pallet_ID, p.PUC, p.Grade,
             p.TgtMkt AS TargetMarket, p.RunNr AS [Run No]
      FROM GHS_FwApps.dbo.FPS_Pallets AS p
      WHERE p.Season = @season
        AND EXISTS (
          SELECT 1
          FROM GHS_FwApps.dbo.BI_Producer_Orchard AS o
          INNER JOIN GHSSAPSTAGING.dbo.SAPCLIENTACCOUNTS AS a
            ON a.ACCOUNTNUMBER COLLATE Latin1_General_CI_AS = o.Farm COLLATE Latin1_General_CI_AS
          WHERE ${matchingOrchard}
            AND CAST(a.CLIENTNUMBER AS varchar(50)) = @clientNumber
        )
        AND NOT EXISTS (
          SELECT 1
          FROM GHS_FwApps.dbo.BI_Producer_Orchard AS o
          LEFT JOIN GHSSAPSTAGING.dbo.SAPCLIENTACCOUNTS AS a
            ON a.ACCOUNTNUMBER COLLATE Latin1_General_CI_AS = o.Farm COLLATE Latin1_General_CI_AS
          WHERE ${matchingOrchard}
            AND (a.CLIENTNUMBER IS NULL OR CAST(a.CLIENTNUMBER AS varchar(50)) <> @clientNumber)
        )
      ORDER BY p.PalletId DESC
    `, { season: Number(season), clientNumber: scope.clientNumber });

    return NextResponse.json({ data: rows }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    console.error("pallet-journey API error:", error);
    return NextResponse.json({ error: "Unable to load pallet data." }, { status: 500 });
  }
}
