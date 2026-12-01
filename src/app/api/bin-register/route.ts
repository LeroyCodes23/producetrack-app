import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@/auth';
import { executeQuery } from '@/lib/mssql';
import { producerBinFilter, resolveProducerScope } from '@/lib/producer-scope';

interface BinRegisterRow {
  Orchard: string;
  PACKHOUSE: string;
  Cultivar: string;
  Variety: string;
  Bins: number;
  BinsKG: number;
  RunDate: string | null;
  RunPackhouse: number | null;
}

interface SeasonRow {
  SEASON: string | null;
}

export async function GET(request: NextRequest) {
  try {
    const session = await auth();
    if (!session) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const scope = resolveProducerScope(session.user, request.nextUrl.searchParams.get('producer'));
    if (scope.error) return NextResponse.json({ error: scope.error }, { status: scope.status });

    let season = request.nextUrl.searchParams.get('season');
    if (!season) {
      const seasonRows = await executeQuery<SeasonRow>(`
        SELECT MAX(SEASON) AS SEASON
        FROM dbo.vBinRegister
      `);
      season = seasonRows[0]?.SEASON ?? null;
    }

    if (!season) {
      return NextResponse.json({ data: [] });
    }

    let rows: BinRegisterRow[];

    if (!scope.clientNumber) {
      rows = await executeQuery<BinRegisterRow>(`
        SELECT Orchard, PACKHOUSE, Cultivar, Variety, Bins, BinsKG, RunDate, RunPackhouse
        FROM dbo.vBinRegister
        WHERE SEASON = @season
        ORDER BY RunDate DESC, Orchard, PACKHOUSE
      `, { season });
    } else {
      rows = await executeQuery<BinRegisterRow>(
        `
        SELECT Orchard, PACKHOUSE, Cultivar, Variety, Bins, BinsKG, RunDate, RunPackhouse
        FROM dbo.vBinRegister AS bins
        WHERE ${producerBinFilter}
          AND SEASON = @season
        ORDER BY RunDate DESC, Orchard, PACKHOUSE
      `,
        { clientNumber: scope.clientNumber, season }
      );
    }

    return NextResponse.json({ data: rows });
  } catch (error) {
    console.error('bin-register API error:', error);
    return NextResponse.json({ error: 'Database error' }, { status: 500 });
  }
}
