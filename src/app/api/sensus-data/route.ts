
import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@/auth';
import { executeQuery } from '@/lib/mssql';
import { resolveProducerScope } from '@/lib/producer-scope';

interface SensusRow {
  Season: string;
  FatherCard: string;
  CardCode: string;
  CardName: string;
  FarmName: string;
  Orchard: string;
  Commodity: string;
  Cultivar: string;
  Variety: string;
  PUC: string;
  BigStatus: string;
  YearPlnt: number;
  OnderStam: string;
  Age: number;
  TreeWidth: number;
  RowWidth: number;
  TreeCount: number;
  Ha: number;
  HaBearing: number;
  Released: number;
  FruitGrp: string | null;
}

export async function GET(request: NextRequest) {
  try {
    const session = await auth();
    if (!session) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const requestedSeason = request.nextUrl.searchParams.get('season');
    const scope = resolveProducerScope(session.user, request.nextUrl.searchParams.get('producer'));
    if (scope.error) return NextResponse.json({ error: scope.error }, { status: scope.status });

    // Call the TVF with parameterized inputs
    const rows = await executeQuery<SensusRow>(
      `
      SELECT *
      FROM dbo.fnSensusData(@season, @clientNumber)
      `,
      {
        season: requestedSeason || null,
        clientNumber: scope.clientNumber,
      }
    );

    return NextResponse.json({ data: rows });
  } catch (error) {
    console.error('sensus-data API error:', error);
    return NextResponse.json({ error: 'Database error' }, { status: 500 });
  }
}
