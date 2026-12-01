# Farm Economics schema report

Inspected: 2026-11-30. SQL metadata was read-only from the configured SQL Server database `ProduceTrack`; procedure result metadata was obtained by executing both procedures for season 2025. Schema values below are actual database metadata, not inferred schema.

## Scope and versions

- The API calls the database object `dbo.stpBI_Orchard_Projection_vs_Delivery`; it does not read or execute a SQL file.
- Its checked-in script is [`docs/sql/farm-economics-procedure-review.sql`](../sql/farm-economics-procedure-review.sql), explicitly marked a review draft. The live definition retrieved from `ProduceTrack` differs. Both are identified below; only the live DB object is executed by the API.
- The seasonal API calls `dbo.stpBI_Orchard_Seasonal_Summary`; its checked-in counterpart is [`docs/sql/farm-economics-seasonal-summary-review.sql`](../sql/farm-economics-seasonal-summary-review.sql).
- The workbook used for this reconciliation is `E:\ProduceTrack\Downloads\Farm Economics - Produce Track - Shared.xlsx`. It is outside this repository and was read for evidence only; it is not a version-controlled source or a code dependency. The requested `docs/reference/Farm Economics - Produce Track.xlsx` path is absent. No SQL migration, Prisma schema, or repository `INFORMATION_SCHEMA.COLUMNS` definition was found.
- `docs/sql/views.sql` defines unrelated ProduceTrack views; none are referenced by the deployed projection procedure.

## Part 1 - SQL schema

### 1. Deployed procedure definition

Object: `ProduceTrack.dbo.stpBI_Orchard_Projection_vs_Delivery`. The stored definition starts with `CREATE PROC` and ends at `END`; SQL Server does not persist the client-side `GO` batch delimiter. `GO` below is shown only as a pasteable batch separator.

Procedure parameters (from `sys.parameters`): `@SeasonFrom int`, `@OnlyUnmatched bit`.

The complete deployed definition follows.

```sql

CREATE   PROC [dbo].[stpBI_Orchard_Projection_vs_Delivery]
    @SeasonFrom int = 2023,
    @OnlyUnmatched bit = 0
AS
BEGIN
    SET NOCOUNT ON;

    -- Data quality check (Added PaltrackRF for live 2026 data)
    IF EXISTS (
        SELECT 1 FROM PaltrackRF2023.dbo.pp_bin_register
        WHERE in_type = 'D' AND (TRY_CONVERT(int, SEASON) >= @SeasonFrom OR TRY_CONVERT(int, SEASON) IS NULL)
          AND (TRY_CONVERT(int, SEASON) IS NULL OR IN_NUMBER IS NULL OR RUN_NUMBER IS NULL
               OR NULLIF(LTRIM(RTRIM(BINNUMBER)), '') IS NULL OR IN_DATE_TIME IS NULL OR IN_WEIGHT IS NULL)
    ) OR EXISTS (
        SELECT 1 FROM PaltrackRF2024.dbo.pp_bin_register
        WHERE in_type = 'D' AND (TRY_CONVERT(int, SEASON) >= @SeasonFrom OR TRY_CONVERT(int, SEASON) IS NULL)
          AND (TRY_CONVERT(int, SEASON) IS NULL OR IN_NUMBER IS NULL OR RUN_NUMBER IS NULL
               OR NULLIF(LTRIM(RTRIM(BINNUMBER)), '') IS NULL OR IN_DATE_TIME IS NULL OR IN_WEIGHT IS NULL)
    ) OR EXISTS (
        SELECT 1 FROM PaltrackRF2025.dbo.pp_bin_register
        WHERE in_type = 'D' AND (TRY_CONVERT(int, SEASON) >= @SeasonFrom OR TRY_CONVERT(int, SEASON) IS NULL)
          AND (TRY_CONVERT(int, SEASON) IS NULL OR IN_NUMBER IS NULL OR RUN_NUMBER IS NULL
               OR NULLIF(LTRIM(RTRIM(BINNUMBER)), '') IS NULL OR IN_DATE_TIME IS NULL OR IN_WEIGHT IS NULL)
    ) OR EXISTS (
        SELECT 1 FROM PaltrackRF.dbo.pp_bin_register
        WHERE in_type = 'D' AND (TRY_CONVERT(int, SEASON) >= @SeasonFrom OR TRY_CONVERT(int, SEASON) IS NULL)
          AND (TRY_CONVERT(int, SEASON) IS NULL OR IN_NUMBER IS NULL OR RUN_NUMBER IS NULL
               OR NULLIF(LTRIM(RTRIM(BINNUMBER)), '') IS NULL OR IN_DATE_TIME IS NULL OR IN_WEIGHT IS NULL)
    )
        THROW 51000, 'Delivery records have incomplete bin identifiers or weights.', 1;

    ------------------------------------------------------------------
    -- 1) PROJECTION SIDE (Base Data)
    ------------------------------------------------------------------
    ;WITH Projection AS (
        SELECT
            FH.U_Season                                   AS Season,
            O.DocEntry                                    AS ProjectionDocEntry,
            FL.U_CardCode COLLATE Latin1_General_CI_AS    AS CardCode,
            ISNULL(OCRD.FatherCard COLLATE Latin1_General_CI_AS, FL.U_CardCode COLLATE Latin1_General_CI_AS) AS FatherCardCode,
            OCRD.CardName COLLATE Latin1_General_CI_AS    AS ProducerName,
            CONVERT(varchar(50), O.U_PUCNo) COLLATE Latin1_General_CI_AS AS PUC,
            CONVERT(varchar(50), O.u_orchard) COLLATE Latin1_General_CI_AS AS Orchard,
            CG.Description COLLATE Latin1_General_CI_AS   AS FruitGroup,
            O.U_ItemCode COLLATE Latin1_General_CI_AS     AS FruitCode,
            O.U_YearPlnt                                  AS PlantYear,
            (o.U_Season - O.U_YearPlnt)                   AS Age,
            o.U_TrWidth                                   AS TreeWidth,
            o.U_RowWidth                                  AS RowWidth,
            o.U_TreeCnt                                   AS TreeCount,
            o.U_BigStatus                                 AS BIGStatus,
            CASE WHEN ISNULL(o.U_Hectars,0) = 0
                 THEN ((o.U_TrWidth * o.U_RowWidth * o.U_TreeCnt) / 10000)
                 WHEN ISNULL(o.U_Hectars,0) > 0
                 THEN ISNULL(o.U_Hectars,0)
                 ELSE 0 END                               AS U_Hectars,
            CASE
                WHEN ISNULL(o.U_Hectars,0) = 0 AND (o.U_Season - O.U_YearPlnt) > 10 THEN ((o.U_TrWidth * o.U_RowWidth * o.U_TreeCnt) / 10000) * (V.U_Great10/100)
                WHEN ISNULL(o.U_Hectars,0) = 0 AND (o.U_Season - O.U_YearPlnt) = 10 THEN ((o.U_TrWidth * o.U_RowWidth * o.U_TreeCnt) / 10000) * (V.U_10Years/100)
                WHEN ISNULL(o.U_Hectars,0) = 0 AND (o.U_Season - O.U_YearPlnt) = 9  THEN ((o.U_TrWidth * o.U_RowWidth * o.U_TreeCnt) / 10000) * (V.U_9Years/100)
                WHEN ISNULL(o.U_Hectars,0) = 0 AND (o.U_Season - O.U_YearPlnt) = 8  THEN ((o.U_TrWidth * o.U_RowWidth * o.U_TreeCnt) / 10000) * (V.U_8Years/100)
                WHEN ISNULL(o.U_Hectars,0) = 0 AND (o.U_Season - O.U_YearPlnt) = 7  THEN ((o.U_TrWidth * o.U_RowWidth * o.U_TreeCnt) / 10000) * (V.U_7Years/100)
                WHEN ISNULL(o.U_Hectars,0) = 0 AND (o.U_Season - O.U_YearPlnt) = 6  THEN ((o.U_TrWidth * o.U_RowWidth * o.U_TreeCnt) / 10000) * (V.U_6Years/100)
                WHEN ISNULL(o.U_Hectars,0) = 0 AND (o.U_Season - O.U_YearPlnt) = 5  THEN ((o.U_TrWidth * o.U_RowWidth * o.U_TreeCnt) / 10000) * (V.U_5Years/100)
                WHEN ISNULL(o.U_Hectars,0) = 0 AND (o.U_Season - O.U_YearPlnt) = 4  THEN ((o.U_TrWidth * o.U_RowWidth * o.U_TreeCnt) / 10000) * (V.U_4Years/100)
                WHEN ISNULL(o.U_Hectars,0) = 0 AND (o.U_Season - O.U_YearPlnt) = 3  THEN ((o.U_TrWidth * o.U_RowWidth * o.U_TreeCnt) / 10000) * (V.U_3Years/100)
                WHEN ISNULL(o.U_Hectars,0) = 0 AND (o.U_Season - O.U_YearPlnt) = 2  THEN ((o.U_TrWidth * o.U_RowWidth * o.U_TreeCnt) / 10000) * (V.U_2Years/100)
                WHEN ISNULL(o.U_Hectars,0) = 0 AND (o.U_Season - O.U_YearPlnt) = 1  THEN ((o.U_TrWidth * o.U_RowWidth * o.U_TreeCnt) / 10000) * (V.U_1Years/100)
                WHEN ISNULL(o.U_Hectars,0) > 0 AND (o.U_Season - O.U_YearPlnt) > 10 THEN ISNULL(o.U_Hectars,0) * (V.U_Great10/100)
                WHEN ISNULL(o.U_Hectars,0) > 0 AND (o.U_Season - O.U_YearPlnt) = 10 THEN ISNULL(o.U_Hectars,0) * (V.U_10Years/100)
                WHEN ISNULL(o.U_Hectars,0) > 0 AND (o.U_Season - O.U_YearPlnt) = 9  THEN ISNULL(o.U_Hectars,0) * (V.U_9Years/100)
                WHEN ISNULL(o.U_Hectars,0) > 0 AND (o.U_Season - O.U_YearPlnt) = 8  THEN ISNULL(o.U_Hectars,0) * (V.U_8Years/100)
                WHEN ISNULL(o.U_Hectars,0) > 0 AND (o.U_Season - O.U_YearPlnt) = 7  THEN ISNULL(o.U_Hectars,0) * (V.U_7Years/100)
                WHEN ISNULL(o.U_Hectars,0) > 0 AND (o.U_Season - O.U_YearPlnt) = 6  THEN ISNULL(o.U_Hectars,0) * (V.U_6Years/100)
                WHEN ISNULL(o.U_Hectars,0) > 0 AND (o.U_Season - O.U_YearPlnt) = 5  THEN ISNULL(o.U_Hectars,0) * (V.U_5Years/100)
                WHEN ISNULL(o.U_Hectars,0) > 0 AND (o.U_Season - O.U_YearPlnt) = 4  THEN ISNULL(o.U_Hectars,0) * (V.U_4Years/100)
                WHEN ISNULL(o.U_Hectars,0) > 0 AND (o.U_Season - O.U_YearPlnt) = 3  THEN ISNULL(o.U_Hectars,0) * (V.U_3Years/100)
                WHEN ISNULL(o.U_Hectars,0) > 0 AND (o.U_Season - O.U_YearPlnt) = 2  THEN ISNULL(o.U_Hectars,0) * (V.U_2Years/100)
                WHEN ISNULL(o.U_Hectars,0) > 0 AND (o.U_Season - O.U_YearPlnt) = 1  THEN ISNULL(o.U_Hectars,0) * (V.U_1Years/100)
                ELSE 0
            END                                           AS Bearing_Ha,
            CASE
                WHEN (o.U_Season - O.U_YearPlnt) > 10 THEN V.U_Great10
                WHEN (o.U_Season - O.U_YearPlnt) = 10 THEN V.U_10Years
                WHEN (o.U_Season - O.U_YearPlnt) = 9  THEN V.U_9Years
                WHEN (o.U_Season - O.U_YearPlnt) = 8  THEN V.U_8Years
                WHEN (o.U_Season - O.U_YearPlnt) = 7  THEN V.U_7Years
                WHEN (o.U_Season - O.U_YearPlnt) = 6  THEN V.U_6Years
                WHEN (o.U_Season - O.U_YearPlnt) = 5  THEN V.U_5Years
                WHEN (o.U_Season - O.U_YearPlnt) = 4  THEN V.U_4Years
                WHEN (o.U_Season - O.U_YearPlnt) = 3  THEN V.U_3Years
                WHEN (o.U_Season - O.U_YearPlnt) = 2  THEN V.U_2Years
                WHEN (o.U_Season - O.U_YearPlnt) = 1  THEN V.U_1Years
                ELSE NULL
            END                                           AS AgeFactorPct
        FROM GHC_SBO.dbo.[@BK_FARMS]        FH
        LEFT JOIN GHC_SBO.dbo.[@BK_FARMSLINES] FL
               ON FH.DocEntry = FL.DocEntry
        LEFT JOIN GHC_SBO.dbo.[@BK_ORCHARDS]   O
               ON FL.U_FarmCode COLLATE Latin1_General_CI_AS = O.U_Farm COLLATE Latin1_General_CI_AS
              AND CASE WHEN ISNUMERIC(O.U_Season) = 1 THEN CAST(O.U_Season AS int) ELSE NULL END
                = CASE WHEN ISNUMERIC(FH.U_Season) = 1 THEN CAST(FH.U_Season AS int) ELSE NULL END
        LEFT JOIN GHC_SBO.dbo.[@VARIETY]       V
               ON RIGHT(O.U_ItemCode,3) COLLATE Latin1_General_CI_AS = V.Code COLLATE Latin1_General_CI_AS
        LEFT JOIN GHC_SBO.dbo.OCRD
               ON OCRD.CardCode COLLATE Latin1_General_CI_AS = FL.U_CardCode COLLATE Latin1_General_CI_AS
        LEFT JOIN GHS_FwApps.dbo.FPS_CultivarGrp_FruitCode CFC
               ON O.U_ItemCode COLLATE Latin1_General_CI_AS = CFC.FruitCode COLLATE Latin1_General_CI_AS
              AND CFC.Season = CASE WHEN ISNUMERIC(FH.U_Season) = 1 THEN CAST(FH.U_Season AS int) ELSE NULL END
        LEFT JOIN GHS_FwApps.dbo.FPS_CultivarGrp CG ON CFC.CultivarGrp_Id = CG.ID
        WHERE O.U_PUCNo IS NOT NULL
          AND CASE WHEN ISNUMERIC(FH.U_Season) = 1 THEN CAST(FH.U_Season AS int) ELSE NULL END >= @SeasonFrom
    ),

    ProjectionKeyed AS (
        SELECT
            p.*,
            CAST(
                CONCAT(
                    CAST(p.Season AS varchar(4)), '-',
                    CASE
                        WHEN CAST(p.FatherCardCode AS varchar(50)) LIKE '%[A-Za-z]%' 
                            THEN CAST(p.FatherCardCode AS varchar(50)) COLLATE Latin1_General_CI_AS
                        WHEN LEN(LTRIM(RTRIM(CAST(p.FatherCardCode AS varchar(50))))) < 5 
                            THEN LEFT(LTRIM(RTRIM(CAST(p.FatherCardCode AS varchar(50)))) + '00000', 5) COLLATE Latin1_General_CI_AS
                        ELSE CAST(p.FatherCardCode AS varchar(50)) COLLATE Latin1_General_CI_AS
                    END,
                    '-',
                    CAST(p.PUC     AS varchar(50)) COLLATE Latin1_General_CI_AS, '-',
                    CAST(p.Orchard AS varchar(50)) COLLATE Latin1_General_CI_AS
                )
                AS varchar(200)
            ) COLLATE Latin1_General_CI_AS AS Match_Key
        FROM Projection p
    ),

    ProjectionRanked AS (
        SELECT p.*,
               ROW_NUMBER() OVER (
                   PARTITION BY p.Match_Key
                   ORDER BY p.ProjectionDocEntry, p.FruitCode, p.CardCode, p.FruitGroup,
                            p.ProducerName, p.PlantYear, p.Age, p.TreeWidth, p.RowWidth,
                            p.TreeCount, p.BIGStatus, p.U_Hectars, p.Bearing_Ha, p.AgeFactorPct
               ) AS ProjectionRow,
               COUNT(*) OVER (PARTITION BY p.Match_Key) AS ProjectionCandidates,
               CASE WHEN MIN(COALESCE(LTRIM(RTRIM(p.FatherCardCode)), '')) OVER (PARTITION BY p.Match_Key)
                       <> MAX(COALESCE(LTRIM(RTRIM(p.FatherCardCode)), '')) OVER (PARTITION BY p.Match_Key)
                    THEN 1 ELSE 0 END AS ProjectionOwnerConflict
        FROM ProjectionKeyed p
    ),

    ------------------------------------------------------------------
    -- 2) DELIVERY SIDE
    ------------------------------------------------------------------
    PO AS (
        SELECT CASE WHEN ISNUMERIC(FA.U_Season) = 1 THEN CAST(FA.U_Season AS int) ELSE NULL END AS Season,
               OC.FatherCard,
               OC.CardCode,
               FL.U_FarmCode AS Farm,
               CONVERT(varchar(50), O.U_PUCNo) COLLATE Latin1_General_CI_AS     AS PUC,
               CONVERT(varchar(50), O.U_Orchard) COLLATE Latin1_General_CI_AS AS Orchard,
               O.DocEntry    AS Orchard_DocEntry
        FROM (
            SELECT CS.U_Seasn AS Season,
                   OCRD.FatherCard COLLATE Latin1_General_CI_AS AS FatherCard,
                   OCRD.CardCode COLLATE Latin1_General_CI_AS AS CardCode
            FROM GHC_SBO.dbo.OCRD
            JOIN GHC_SBO.dbo.[@SD_CONTRACTS] CS
                 ON OCRD.FatherCard COLLATE Latin1_General_CI_AS = CS.U_CardCode COLLATE Latin1_General_CI_AS
                AND CS.U_Seasn >= @SeasonFrom
            WHERE GroupCode = 102 AND FatherCard IS NOT NULL
            GROUP BY CS.U_Seasn, OCRD.FatherCard, OCRD.CardCode

            UNION ALL

            SELECT CS.U_Seasn,
                   C.CardCode COLLATE Latin1_General_CI_AS,
                   C.CardCode COLLATE Latin1_General_CI_AS
            FROM GHC_SBO.dbo.OCRD C
            LEFT JOIN GHC_SBO.dbo.OCRD F
                   ON C.CardCode COLLATE Latin1_General_CI_AS = F.FatherCard COLLATE Latin1_General_CI_AS
                  AND F.GroupCode = '102' AND F.FatherCard IS NOT NULL
            JOIN GHC_SBO.dbo.[@SD_CONTRACTS] CS
                 ON C.CardCode COLLATE Latin1_General_CI_AS = CS.U_CardCode COLLATE Latin1_General_CI_AS
                AND CS.U_Seasn >= @SeasonFrom
            WHERE C.GroupCode = 102 AND C.FatherCard IS NULL AND F.CardCode IS NULL
            GROUP BY CS.U_Seasn, C.CardCode, C.CardCode
        ) OC
        JOIN GHC_SBO.dbo.[@BK_FARMSLINES] FL
               ON OC.CardCode COLLATE Latin1_General_CI_AS = FL.U_CardCode COLLATE Latin1_General_CI_AS
        JOIN GHC_SBO.dbo.[@BK_FARMS]       FA
               ON FL.DocEntry = FA.DocEntry
              AND CASE WHEN ISNUMERIC(FA.U_Season) = 1 THEN CAST(FA.U_Season AS int) ELSE NULL END
                = CASE WHEN ISNUMERIC(OC.Season) = 1 THEN CAST(OC.Season AS int) ELSE NULL END
        JOIN GHC_SBO.dbo.[@BK_ORCHARDS]    O
               ON FL.U_FarmCode COLLATE Latin1_General_CI_AS = O.U_Farm COLLATE Latin1_General_CI_AS
              AND CASE WHEN ISNUMERIC(O.U_Season) = 1 THEN CAST(O.U_Season AS int) ELSE NULL END
                = CASE WHEN ISNUMERIC(FA.U_Season) = 1 THEN CAST(FA.U_Season AS int) ELSE NULL END
    ),

    Delivery AS (
        -- 2023
        SELECT br.SEASON AS Season,
               CONVERT(date, IN_DATE_TIME) AS Delivery_Date,
               CONVERT(varchar(100), br.IN_NUMBER) COLLATE Latin1_General_CI_AS AS Del_Number,
               CONVERT(varchar(100), br.Run_number) COLLATE Latin1_General_CI_AS AS Run_Number,
               ISNULL(O.FatherCard COLLATE Latin1_General_CI_AS, O.CardCode COLLATE Latin1_General_CI_AS) AS Producer,
               CASE WHEN rh.complex_code COLLATE Latin1_General_CI_AS = 'PS2'
                     AND rh.client COLLATE Latin1_General_CI_AS IN ('4060','1842','4010','3950') THEN 'Organies'
                    WHEN rh.complex_code COLLATE Latin1_General_CI_AS = 'PS2'
                     AND rh.client COLLATE Latin1_General_CI_AS IN ('4444','3705')                 THEN 'ChemFree'
                    ELSE 'Gewoon' END COLLATE Latin1_General_CI_AS AS Tipe,
               RTRIM(br.farm) COLLATE Latin1_General_CI_AS AS PUC,
               RTRIM(br.orchard) COLLATE Latin1_General_CI_AS AS Orchard,
               br.PACKHOUSE COLLATE Latin1_General_CI_AS AS Delivered_Packhouse,
               br.VAR_GRP COLLATE Latin1_General_CI_AS AS Cultivar,
               br.VARIETY COLLATE Latin1_General_CI_AS AS Variety,
               SUM(1) AS OGBins,
               SUM(IN_WEIGHT) AS OGBins_KG,
               O.Orchard_DocEntry
        FROM PaltrackRF2023.dbo.pp_bin_register br
        LEFT JOIN PaltrackRF2023.dbo.pp_run_header rh
               ON CONVERT(varchar(100), br.RUN_NUMBER) COLLATE Latin1_General_CI_AS
                 = CONVERT(varchar(100), rh.RUN_NUMBER) COLLATE Latin1_General_CI_AS
        JOIN PO O
          ON  CASE WHEN ISNUMERIC(br.SEASON) = 1 THEN CAST(br.SEASON AS int) ELSE NULL END = O.Season
          AND RTRIM(br.ORCHARD) COLLATE Latin1_General_CI_AS = CAST(O.Orchard AS varchar(50)) COLLATE Latin1_General_CI_AS
          AND RTRIM(br.FARM)    COLLATE Latin1_General_CI_AS = CAST(O.PUC     AS varchar(50)) COLLATE Latin1_General_CI_AS
        JOIN GHS_FwApps.dbo.Site S
          ON br.PACKHOUSE COLLATE Latin1_General_CI_AS = S.complex_code COLLATE Latin1_General_CI_AS
        WHERE br.in_type COLLATE Latin1_General_CI_AS = 'D'
        GROUP BY br.SEASON, CONVERT(date, IN_DATE_TIME), br.Run_number, br.IN_NUMBER,
                 ISNULL(O.FatherCard COLLATE Latin1_General_CI_AS, O.CardCode COLLATE Latin1_General_CI_AS),
                 CASE WHEN rh.complex_code COLLATE Latin1_General_CI_AS = 'PS2'
                       AND rh.client COLLATE Latin1_General_CI_AS IN ('4060','1842','4010','3950') THEN 'Organies'
                      WHEN rh.complex_code COLLATE Latin1_General_CI_AS = 'PS2'
                       AND rh.client COLLATE Latin1_General_CI_AS IN ('4444','3705')                 THEN 'ChemFree'
                      ELSE 'Gewoon' END COLLATE Latin1_General_CI_AS,
                 RTRIM(br.farm) COLLATE Latin1_General_CI_AS, RTRIM(br.orchard) COLLATE Latin1_General_CI_AS, br.PACKHOUSE COLLATE Latin1_General_CI_AS,
                 br.var_grp COLLATE Latin1_General_CI_AS, br.variety COLLATE Latin1_General_CI_AS, O.Orchard_DocEntry

        UNION ALL

        -- 2024
        SELECT br.SEASON, CONVERT(date, IN_DATE_TIME),
               CONVERT(varchar(100), br.IN_NUMBER) COLLATE Latin1_General_CI_AS, CONVERT(varchar(100), br.Run_number) COLLATE Latin1_General_CI_AS,
               ISNULL(O.FatherCard COLLATE Latin1_General_CI_AS, O.CardCode COLLATE Latin1_General_CI_AS),
               CASE WHEN rh.complex_code COLLATE Latin1_General_CI_AS = 'PS2'
                     AND rh.client COLLATE Latin1_General_CI_AS IN ('4060','1842','4010','3950') THEN 'Organies'
                    WHEN rh.complex_code COLLATE Latin1_General_CI_AS = 'PS2'
                     AND rh.client COLLATE Latin1_General_CI_AS IN ('4444','3705')                 THEN 'ChemFree'
                    ELSE 'Gewoon' END COLLATE Latin1_General_CI_AS,
               RTRIM(br.farm) COLLATE Latin1_General_CI_AS, RTRIM(br.orchard) COLLATE Latin1_General_CI_AS,
               br.PACKHOUSE COLLATE Latin1_General_CI_AS, br.VAR_GRP COLLATE Latin1_General_CI_AS, br.VARIETY COLLATE Latin1_General_CI_AS,
               SUM(1), SUM(IN_WEIGHT), O.Orchard_DocEntry
        FROM PaltrackRF2024.dbo.pp_bin_register br
        LEFT JOIN PaltrackRF2024.dbo.pp_run_header rh
               ON CONVERT(varchar(100), br.RUN_NUMBER) COLLATE Latin1_General_CI_AS
                 = CONVERT(varchar(100), rh.RUN_NUMBER) COLLATE Latin1_General_CI_AS
        JOIN PO O
          ON  CASE WHEN ISNUMERIC(br.SEASON) = 1 THEN CAST(br.SEASON AS int) ELSE NULL END = O.Season
          AND RTRIM(br.ORCHARD) COLLATE Latin1_General_CI_AS = CAST(O.Orchard AS varchar(50)) COLLATE Latin1_General_CI_AS
          AND RTRIM(br.FARM)    COLLATE Latin1_General_CI_AS = CAST(O.PUC     AS varchar(50)) COLLATE Latin1_General_CI_AS
        JOIN GHS_FwApps.dbo.Site S
          ON br.PACKHOUSE COLLATE Latin1_General_CI_AS = S.complex_code COLLATE Latin1_General_CI_AS
        WHERE br.in_type COLLATE Latin1_General_CI_AS = 'D'
        GROUP BY br.SEASON, CONVERT(date, IN_DATE_TIME), br.Run_number, br.IN_NUMBER,
                 ISNULL(O.FatherCard COLLATE Latin1_General_CI_AS, O.CardCode COLLATE Latin1_General_CI_AS),
                 CASE WHEN rh.complex_code COLLATE Latin1_General_CI_AS = 'PS2'
                       AND rh.client COLLATE Latin1_General_CI_AS IN ('4060','1842','4010','3950') THEN 'Organies'
                      WHEN rh.complex_code COLLATE Latin1_General_CI_AS = 'PS2'
                       AND rh.client COLLATE Latin1_General_CI_AS IN ('4444','3705')                 THEN 'ChemFree'
                      ELSE 'Gewoon' END COLLATE Latin1_General_CI_AS,
                 RTRIM(br.farm) COLLATE Latin1_General_CI_AS, RTRIM(br.orchard) COLLATE Latin1_General_CI_AS, br.PACKHOUSE COLLATE Latin1_General_CI_AS,
                 br.var_grp COLLATE Latin1_General_CI_AS, br.variety COLLATE Latin1_General_CI_AS, O.Orchard_DocEntry

        UNION ALL

        -- 2025
        SELECT br.SEASON, CONVERT(date, IN_DATE_TIME),
               CONVERT(varchar(100), br.IN_NUMBER) COLLATE Latin1_General_CI_AS, CONVERT(varchar(100), br.Run_number) COLLATE Latin1_General_CI_AS,
               ISNULL(O.FatherCard COLLATE Latin1_General_CI_AS, O.CardCode COLLATE Latin1_General_CI_AS),
               CASE WHEN rh.complex_code COLLATE Latin1_General_CI_AS = 'PS2'
                     AND rh.client COLLATE Latin1_General_CI_AS IN ('4060','1842','4010','3950') THEN 'Organies'
                    WHEN rh.complex_code COLLATE Latin1_General_CI_AS = 'PS2'
                     AND rh.client COLLATE Latin1_General_CI_AS IN ('4444','3705')                 THEN 'ChemFree'
                    ELSE 'Gewoon' END COLLATE Latin1_General_CI_AS,
               RTRIM(br.farm) COLLATE Latin1_General_CI_AS, RTRIM(br.orchard) COLLATE Latin1_General_CI_AS,
               br.PACKHOUSE COLLATE Latin1_General_CI_AS, br.VAR_GRP COLLATE Latin1_General_CI_AS, br.VARIETY COLLATE Latin1_General_CI_AS,
               SUM(1), SUM(IN_WEIGHT), O.Orchard_DocEntry
        FROM PaltrackRF2025.dbo.pp_bin_register br
        LEFT JOIN PaltrackRF2025.dbo.pp_run_header rh
               ON CONVERT(varchar(100), br.RUN_NUMBER) COLLATE Latin1_General_CI_AS
                 = CONVERT(varchar(100), rh.RUN_NUMBER) COLLATE Latin1_General_CI_AS
        JOIN PO O
          ON  CASE WHEN ISNUMERIC(br.SEASON) = 1 THEN CAST(br.SEASON AS int) ELSE NULL END = O.Season
          AND RTRIM(br.ORCHARD) COLLATE Latin1_General_CI_AS = CAST(O.Orchard AS varchar(50)) COLLATE Latin1_General_CI_AS
          AND RTRIM(br.FARM)    COLLATE Latin1_General_CI_AS = CAST(O.PUC     AS varchar(50)) COLLATE Latin1_General_CI_AS
        JOIN GHS_FwApps.dbo.Site S
          ON br.PACKHOUSE COLLATE Latin1_General_CI_AS = S.complex_code COLLATE Latin1_General_CI_AS
        WHERE br.in_type COLLATE Latin1_General_CI_AS = 'D'
        GROUP BY br.SEASON, CONVERT(date, IN_DATE_TIME), br.Run_number, br.IN_NUMBER,
                 ISNULL(O.FatherCard COLLATE Latin1_General_CI_AS, O.CardCode COLLATE Latin1_General_CI_AS),
                 CASE WHEN rh.complex_code COLLATE Latin1_General_CI_AS = 'PS2'
                       AND rh.client COLLATE Latin1_General_CI_AS IN ('4060','1842','4010','3950') THEN 'Organies'
                      WHEN rh.complex_code COLLATE Latin1_General_CI_AS = 'PS2'
                       AND rh.client COLLATE Latin1_General_CI_AS IN ('4444','3705')                 THEN 'ChemFree'
                      ELSE 'Gewoon' END COLLATE Latin1_General_CI_AS,
                 RTRIM(br.farm) COLLATE Latin1_General_CI_AS, RTRIM(br.orchard) COLLATE Latin1_General_CI_AS, br.PACKHOUSE COLLATE Latin1_General_CI_AS,
                 br.var_grp COLLATE Latin1_General_CI_AS, br.variety COLLATE Latin1_General_CI_AS, O.Orchard_DocEntry

        UNION ALL

        -- 2026 LIVE DB (PaltrackRF)
        SELECT br.SEASON, CONVERT(date, IN_DATE_TIME),
               CONVERT(varchar(100), br.IN_NUMBER) COLLATE Latin1_General_CI_AS, CONVERT(varchar(100), br.Run_number) COLLATE Latin1_General_CI_AS,
               ISNULL(O.FatherCard COLLATE Latin1_General_CI_AS, O.CardCode COLLATE Latin1_General_CI_AS),
               CASE WHEN rh.complex_code COLLATE Latin1_General_CI_AS = 'PS2'
                     AND rh.client COLLATE Latin1_General_CI_AS IN ('4060','1842','4010','3950') THEN 'Organies'
                    WHEN rh.complex_code COLLATE Latin1_General_CI_AS = 'PS2'
                     AND rh.client COLLATE Latin1_General_CI_AS IN ('4444','3705')                 THEN 'ChemFree'
                    ELSE 'Gewoon' END COLLATE Latin1_General_CI_AS,
               RTRIM(br.farm) COLLATE Latin1_General_CI_AS, RTRIM(br.orchard) COLLATE Latin1_General_CI_AS,
               br.PACKHOUSE COLLATE Latin1_General_CI_AS, br.VAR_GRP COLLATE Latin1_General_CI_AS, br.VARIETY COLLATE Latin1_General_CI_AS,
               SUM(1), SUM(IN_WEIGHT), O.Orchard_DocEntry
        FROM PaltrackRF.dbo.pp_bin_register br
        LEFT JOIN PaltrackRF.dbo.pp_run_header rh
               ON CONVERT(varchar(100), br.RUN_NUMBER) COLLATE Latin1_General_CI_AS
                 = CONVERT(varchar(100), rh.RUN_NUMBER) COLLATE Latin1_General_CI_AS
        JOIN PO O
          ON  CASE WHEN ISNUMERIC(br.SEASON) = 1 THEN CAST(br.SEASON AS int) ELSE NULL END = O.Season
          AND RTRIM(br.ORCHARD) COLLATE Latin1_General_CI_AS = CAST(O.Orchard AS varchar(50)) COLLATE Latin1_General_CI_AS
          AND RTRIM(br.FARM)    COLLATE Latin1_General_CI_AS = CAST(O.PUC     AS varchar(50)) COLLATE Latin1_General_CI_AS
        JOIN GHS_FwApps.dbo.Site S
          ON br.PACKHOUSE COLLATE Latin1_General_CI_AS = S.complex_code COLLATE Latin1_General_CI_AS
        WHERE br.in_type COLLATE Latin1_General_CI_AS = 'D'
        GROUP BY br.SEASON, CONVERT(date, IN_DATE_TIME), br.Run_number, br.IN_NUMBER,
                 ISNULL(O.FatherCard COLLATE Latin1_General_CI_AS, O.CardCode COLLATE Latin1_General_CI_AS),
                 CASE WHEN rh.complex_code COLLATE Latin1_General_CI_AS = 'PS2'
                       AND rh.client COLLATE Latin1_General_CI_AS IN ('4060','1842','4010','3950') THEN 'Organies'
                      WHEN rh.complex_code COLLATE Latin1_General_CI_AS = 'PS2'
                       AND rh.client COLLATE Latin1_General_CI_AS IN ('4444','3705')                 THEN 'ChemFree'
                      ELSE 'Gewoon' END COLLATE Latin1_General_CI_AS,
                 RTRIM(br.farm) COLLATE Latin1_General_CI_AS, RTRIM(br.orchard) COLLATE Latin1_General_CI_AS, br.PACKHOUSE COLLATE Latin1_General_CI_AS,
                 br.var_grp COLLATE Latin1_General_CI_AS, br.variety COLLATE Latin1_General_CI_AS, O.Orchard_DocEntry
    ),

    DeliveryKeyed AS (
        SELECT
            d.*,
            CAST(
                CONCAT(
                    CAST(d.Season AS varchar(4)), '-',
                    CASE
                        WHEN CAST(d.Producer AS varchar(50)) LIKE '%[A-Za-z]%' THEN CAST(d.Producer AS varchar(50)) COLLATE Latin1_General_CI_AS
                        WHEN LEN(LTRIM(RTRIM(CAST(d.Producer AS varchar(50))))) < 5 THEN LEFT(LTRIM(RTRIM(CAST(d.Producer AS varchar(50)))) + '00000', 5) COLLATE Latin1_General_CI_AS
                        ELSE CAST(d.Producer AS varchar(50)) COLLATE Latin1_General_CI_AS
                    END,
                    '-',
                    CAST(d.PUC     AS varchar(50)) COLLATE Latin1_General_CI_AS, '-',
                    CAST(d.Orchard AS varchar(50)) COLLATE Latin1_General_CI_AS
                )
                AS varchar(200)
            ) COLLATE Latin1_General_CI_AS AS Match_Key
        FROM Delivery d
    ),

    CandidateBins AS (
        SELECT SEASON, CLIENT, FARM, ORCHARD, PACKHOUSE FROM PaltrackRF2023.dbo.pp_bin_register WHERE in_type = 'D'
        UNION ALL
        SELECT SEASON, CLIENT, FARM, ORCHARD, PACKHOUSE FROM PaltrackRF2024.dbo.pp_bin_register WHERE in_type = 'D'
        UNION ALL
        SELECT SEASON, CLIENT, FARM, ORCHARD, PACKHOUSE FROM PaltrackRF2025.dbo.pp_bin_register WHERE in_type = 'D'
        UNION ALL
        SELECT SEASON, CLIENT, FARM, ORCHARD, PACKHOUSE FROM PaltrackRF.dbo.pp_bin_register WHERE in_type = 'D'
    )

    ------------------------------------------------------------------
    -- 3) FINAL OUTPUT
    ------------------------------------------------------------------
    SELECT
        COALESCE(p.Match_Key, d.Match_Key) COLLATE Latin1_General_CI_AS AS Match_Key,
        CASE
            WHEN p.Match_Key IS NOT NULL AND d.Match_Key IS NOT NULL THEN 'MATCHED'
            WHEN p.Match_Key IS NOT NULL AND d.Match_Key IS NULL     THEN 'PROJECTED_ONLY'
            WHEN p.Match_Key IS NULL     AND d.Match_Key IS NOT NULL THEN 'DELIVERED_ONLY'
        END AS Match_Status,

        p.Season              AS [Season],
        p.FatherCardCode      AS [Pad_Producer], 
        p.ProducerName        AS [ProducerName],
        p.PUC                 AS [PUC],
        p.Orchard             AS [Orchard],
        p.FruitGroup          AS [FruitGroup],
        d.Variety             AS [Cultivar],      

        p.FruitCode           AS [FruitCode],
        p.PlantYear           AS [PlantYear],
        p.TreeCount           AS [TreeCount],
        p.BIGStatus           AS [BIGStatus],
        p.Age                 AS [Age],
        p.U_Hectars           AS [U_Hectars],
        p.Bearing_Ha          AS [Bearing_Ha],
        p.ProjectionCandidates AS [ProjectionCandidates],
        CASE WHEN p.ProjectionOwnerConflict = 1
                  OR (p.FatherCardCode IS NOT NULL AND d.Producer IS NOT NULL
                      AND LTRIM(RTRIM(p.FatherCardCode)) <> LTRIM(RTRIM(d.Producer)))
             THEN 1 ELSE 0 END AS [HasProducerConflict],
        CASE WHEN EXISTS (
            SELECT 1
            FROM CandidateBins b
            WHERE CASE WHEN ISNUMERIC(b.SEASON) = 1 THEN CAST(b.SEASON AS int) ELSE NULL END
                = CASE WHEN p.Season IS NOT NULL THEN p.Season
                       WHEN d.Season IS NOT NULL THEN d.Season
                       ELSE NULL END
              AND EXISTS (
                  SELECT 1 FROM PO candidate
                  WHERE candidate.Season = CASE WHEN ISNUMERIC(b.SEASON) = 1 THEN CAST(b.SEASON AS int) ELSE NULL END
                    AND RTRIM(b.ORCHARD) COLLATE Latin1_General_CI_AS = candidate.Orchard COLLATE Latin1_General_CI_AS
                    AND RTRIM(b.FARM) COLLATE Latin1_General_CI_AS = candidate.PUC COLLATE Latin1_General_CI_AS
              )
              AND NOT EXISTS (
                  SELECT 1 FROM PO candidate
                  WHERE candidate.Season = CASE WHEN ISNUMERIC(b.SEASON) = 1 THEN CAST(b.SEASON AS int) ELSE NULL END
                    AND RTRIM(b.ORCHARD) COLLATE Latin1_General_CI_AS = candidate.Orchard COLLATE Latin1_General_CI_AS
                    AND RTRIM(b.FARM) COLLATE Latin1_General_CI_AS = candidate.PUC COLLATE Latin1_General_CI_AS
                    AND RTRIM(LTRIM(b.CLIENT)) COLLATE Latin1_General_CI_AS = RTRIM(LTRIM(candidate.CardCode)) COLLATE Latin1_General_CI_AS
              )
              AND EXISTS (
                  SELECT 1 FROM GHS_FwApps.dbo.Site S
                  WHERE b.PACKHOUSE COLLATE Latin1_General_CI_AS = S.complex_code COLLATE Latin1_General_CI_AS
              )
        ) THEN 1 ELSE 0 END AS [HasUnmatchedDelivery],

        d.OGBins              AS [Deliveries.SumBinsDelivered],
        d.OGBins_KG           AS [Deliveries.SumKgDelivered],

        (COALESCE(d.OGBins_KG, 0) / 1000.0) AS [Actual_Ton_Delivered],
        CASE WHEN p.U_Hectars > 0 THEN (COALESCE(d.OGBins_KG, 0) / 1000.0) / p.U_Hectars ELSE 0 END AS [Actual ton/Ha],
        CASE WHEN p.TreeCount > 0 THEN COALESCE(d.OGBins_KG, 0) / p.TreeCount ELSE 0 END AS [Actual kg/Tree],

        TargetData.TargetTonHa        AS [Target ton/Ha],
        (COALESCE(TargetData.TargetTonHa, 0) * COALESCE(p.U_Hectars, 0)) AS [Target Ton],
        CASE WHEN p.TreeCount > 0 THEN (COALESCE(TargetData.TargetTonHa, 0) * 1000.0 * p.U_Hectars) / p.TreeCount ELSE 0 END AS [Target kg/Tree],

        CASE WHEN p.U_Hectars > 0 THEN (COALESCE(d.OGBins_KG, 0) / 1000.0) - (COALESCE(TargetData.TargetTonHa, 0) * p.U_Hectars) ELSE 0 END AS [Difference Ton],
        CASE WHEN p.U_Hectars > 0 THEN (COALESCE(d.OGBins_KG, 0) / 1000.0) / p.U_Hectars - COALESCE(TargetData.TargetTonHa, 0) ELSE 0 END AS [Difference ton/Ha],
        CASE WHEN p.TreeCount > 0 THEN (COALESCE(d.OGBins_KG, 0) / p.TreeCount) - (COALESCE(TargetData.TargetTonHa, 0) * 1000.0 * p.U_Hectars) / p.TreeCount ELSE 0 END AS [Difference kg/Tree],

        CASE 
            WHEN p.TreeCount > 0 AND (COALESCE(TargetData.TargetTonHa, 0) * 1000.0 * p.U_Hectars) > 0 
                THEN (COALESCE(d.OGBins_KG, 0) / p.TreeCount) / ((COALESCE(TargetData.TargetTonHa, 0) * 1000.0 * p.U_Hectars) / p.TreeCount)
            ELSE 0 
        END AS [% of Target],

        CASE
            WHEN p.Match_Key IS NOT NULL AND d.Match_Key IS NULL THEN N'Geen Lewering'
            WHEN COALESCE(p.Age, 0) <= 3 THEN N'Jong Blok'
            WHEN COALESCE(TargetData.TargetTonHa, 0) = 0 THEN N'No Target'
            WHEN (CASE 
                    WHEN p.TreeCount > 0 AND (COALESCE(TargetData.TargetTonHa, 0) * 1000.0 * p.U_Hectars) > 0 
                        THEN (COALESCE(d.OGBins_KG, 0) / p.TreeCount) / ((COALESCE(TargetData.TargetTonHa, 0) * 1000.0 * p.U_Hectars) / p.TreeCount)
                    ELSE 0 
                  END) < 0.75 THEN N'Krities'
            WHEN (CASE 
                    WHEN p.TreeCount > 0 AND (COALESCE(TargetData.TargetTonHa, 0) * 1000.0 * p.U_Hectars) > 0 
                        THEN (COALESCE(d.OGBins_KG, 0) / p.TreeCount) / ((COALESCE(TargetData.TargetTonHa, 0) * 1000.0 * p.U_Hectars) / p.TreeCount)
                    ELSE 0 
                  END) < 0.85 THEN N'Onder Produksie'
            WHEN (CASE 
                    WHEN p.TreeCount > 0 AND (COALESCE(TargetData.TargetTonHa, 0) * 1000.0 * p.U_Hectars) > 0 
                        THEN (COALESCE(d.OGBins_KG, 0) / p.TreeCount) / ((COALESCE(TargetData.TargetTonHa, 0) * 1000.0 * p.U_Hectars) / p.TreeCount)
                    ELSE 0 
                  END) < 1.00 THEN N'Stabiel'
            ELSE N'Optimaal'
        END AS [Status],

        CASE
            WHEN COALESCE(p.Age, 0) <= 3 THEN N'Jong Blok'
            WHEN COALESCE(p.Age, 0) <= 6 THEN N'Opkomend'
            WHEN COALESCE(p.Age, 0) <= 10 THEN N'Volwasse'
            ELSE N'Ouer'
        END AS [Tree_Stages],

        d.Season              AS Del_Season,
        d.Delivery_Date,
        d.Del_Number,
        d.Run_Number,
        d.Producer            AS Del_Producer,
        d.Tipe,
        d.PUC                 AS Del_PUC,
        d.Orchard             AS Del_Orchard,
        d.Delivered_Packhouse,
        d.Variety             AS Del_Variety,
        d.OGBins              AS Del_OGBins,
        d.OGBins_KG           AS Del_OGBins_KG,
        d.Orchard_DocEntry

    FROM (SELECT * FROM ProjectionRanked WHERE ProjectionRow = 1) p
    FULL OUTER JOIN DeliveryKeyed d
      ON p.Match_Key COLLATE Latin1_General_CI_AS = d.Match_Key COLLATE Latin1_General_CI_AS
      
    OUTER APPLY (
        SELECT TOP 1 
            COALESCE(
                CASE
                    WHEN FB.FruitCode IS NOT NULL AND p.Age > 40 THEN
                        (COALESCE(
                            CASE WHEN p.Age > 10 THEN V.U_Great10 WHEN p.Age = 10 THEN V.U_10Years WHEN p.Age = 9 THEN V.U_9Years WHEN p.Age = 8 THEN V.U_8Years WHEN p.Age = 7 THEN V.U_7Years WHEN p.Age = 6 THEN V.U_6Years WHEN p.Age = 5 THEN V.U_5Years WHEN p.Age = 4 THEN V.U_4Years WHEN p.Age = 3 THEN V.U_3Years WHEN p.Age = 2 THEN V.U_2Years WHEN p.Age = 1 THEN V.U_1Years ELSE 100.0 END
                        , 100.0) / 100.0) * 0.8 * COALESCE(FB.BenchmarkTonHa, 0)
                    WHEN FB.FruitCode IS NOT NULL THEN
                        (COALESCE(
                            CASE WHEN p.Age > 10 THEN V.U_Great10 WHEN p.Age = 10 THEN V.U_10Years WHEN p.Age = 9 THEN V.U_9Years WHEN p.Age = 8 THEN V.U_8Years WHEN p.Age = 7 THEN V.U_7Years WHEN p.Age = 6 THEN V.U_6Years WHEN p.Age = 5 THEN V.U_5Years WHEN p.Age = 4 THEN V.U_4Years WHEN p.Age = 3 THEN V.U_3Years WHEN p.Age = 2 THEN V.U_2Years WHEN p.Age = 1 THEN V.U_1Years ELSE 100.0 END
                        , 100.0) / 100.0) * COALESCE(FB.BenchmarkTonHa, 0)
                    ELSE 0.0
                END, 0
            ) AS TargetTonHa
        FROM GHS_FxApps.dbo.FruitBenchmarks FB
        LEFT JOIN GHC_SBO.dbo.[@VARIETY] V ON V.Code COLLATE database_default = RIGHT(FB.FruitCode, 3)
        WHERE p.FruitCode IS NOT NULL 
          AND TRIM(FB.FruitCode) COLLATE Latin1_General_CI_AS = TRIM(p.FruitCode) COLLATE Latin1_General_CI_AS
        ORDER BY FB.Season DESC
    ) AS TargetData

    WHERE (@OnlyUnmatched = 0
           OR p.Match_Key IS NULL
           OR d.Match_Key IS NULL)
    ORDER BY COALESCE(p.Match_Key, d.Match_Key) COLLATE Latin1_General_CI_AS,
             d.Delivery_Date;

END

GO
```

### Live procedure result columns (46)

Types, nullability, and column order are from the actual result metadata for season 2025. Comments identify source expressions/aliases visible in the deployed SELECT.

| Column | SQL result type | Nullable | Comment from definition |
|---|---|---:|---|
| `Match_Key` | `varchar(200)` | YES | Calculated orchard identity join key; construction shown in Part 3. |
| `Match_Status` | `varchar(14)` | YES | MATCHED, PROJECTED_ONLY, or DELIVERED_ONLY according to projection/delivery join presence. |
| `Season` | `nvarchar(4)` | YES | Season from the projection row. |
| `Pad_Producer` | `nvarchar(15)` | YES | Projection FatherCardCode producer identifier. |
| `ProducerName` | `nvarchar(200)` | YES | Producer card name from OCRD. |
| `PUC` | `varchar(50)` | YES | Projection PUC. |
| `Orchard` | `varchar(50)` | YES | Projection orchard identifier. |
| `FruitGroup` | `varchar(50)` | YES | Fruit group description. |
| `Cultivar` | `char(3)` | YES | Delivery VARIETY column in the deployed SELECT. |
| `FruitCode` | `nvarchar(20)` | YES | Projection item code. |
| `PlantYear` | `smallint` | YES | Projection planting year. |
| `TreeCount` | `smallint` | YES | Projection tree count. |
| `BIGStatus` | `nvarchar(20)` | YES | Projection BIG-status field. |
| `Age` | `smallint` | YES | Season minus planting year. |
| `U_Hectars` | `numeric(38,6)` | YES | Stored hectares or area calculated from tree and row widths. |
| `Bearing_Ha` | `numeric(38,6)` | YES | Hectares multiplied by the variety age bearing factor. |
| `ProjectionCandidates` | `int` | YES | Number of projection candidates for Match_Key. |
| `HasProducerConflict` | `int` | NO | 1 when projection owners conflict or projection/delivery owner differs; otherwise 0. |
| `HasUnmatchedDelivery` | `int` | NO | 1 when candidate bins meet filters but no matching producer projection exists; otherwise 0. |
| `Deliveries.SumBinsDelivered` | `int` | YES | OGBins from the delivery aggregation. |
| `Deliveries.SumKgDelivered` | `decimal(38,2)` | YES | OGBins_KG from the delivery aggregation. |
| `Actual_Ton_Delivered` | `numeric(38,6)` | YES | COALESCE(d.OGBins_KG, 0) / 1000.0. |
| `Actual ton/Ha` | `numeric(38,6)` | YES | Delivered tonnes divided by projection hectares when hectares are positive. |
| `Actual kg/Tree` | `decimal(38,6)` | YES | Delivery kilograms divided by tree count when tree count is positive. |
| `Target ton/Ha` | `numeric(38,14)` | YES | TargetData.TargetTonHa from the latest matching FruitBenchmarks lookup. |
| `Target Ton` | `numeric(38,6)` | YES | Target ton/ha multiplied by hectares. |
| `Target kg/Tree` | `numeric(38,6)` | YES | Target ton/ha times 1000 and hectares, divided by tree count. |
| `Difference Ton` | `numeric(38,6)` | YES | Actual tonnes minus target tonnes when hectares are positive. |
| `Difference ton/Ha` | `numeric(38,6)` | YES | Actual ton/ha minus target ton/ha when hectares are positive. |
| `Difference kg/Tree` | `numeric(38,6)` | YES | Actual kg/tree minus target kg/tree when tree count is positive. |
| `% of Target` | `numeric(38,6)` | YES | Actual kg/tree divided by target kg/tree; exact expression in Part 3. |
| `Status` | `nvarchar(15)` | NO | SQL CASE result: Geen Lewering, Jong Blok, No Target, Krities, Onder Produksie, Stabiel, or Optimaal. |
| `Tree_Stages` | `nvarchar(9)` | NO | Age-band label from SQL CASE. |
| `Del_Season` | `char(4)` | YES | Season from the delivery row. |
| `Delivery_Date` | `date` | YES | Delivery date converted from IN_DATE_TIME. |
| `Del_Number` | `varchar(100)` | YES | Delivery IN_NUMBER converted to varchar(100). |
| `Run_Number` | `varchar(100)` | YES | Delivery RUN_NUMBER converted to varchar(100). |
| `Del_Producer` | `nvarchar(15)` | YES | Producer resolved from the PO CTE. |
| `Tipe` | `varchar(8)` | YES | Delivery category derived from run-header complex code and client. |
| `Del_PUC` | `varchar(7)` | YES | Delivery farm/PUC. |
| `Del_Orchard` | `varchar(15)` | YES | Delivery orchard. |
| `Delivered_Packhouse` | `varchar(5)` | YES | Delivery PACKHOUSE. |
| `Del_Variety` | `char(3)` | YES | Delivery VARIETY. |
| `Del_OGBins` | `int` | YES | OGBins from delivery aggregation. |
| `Del_OGBins_KG` | `decimal(38,2)` | YES | OGBins_KG from delivery aggregation. |
| `Orchard_DocEntry` | `int` | YES | Orchard DocEntry from PO. |

### Checked-in procedure version

[`docs/sql/farm-economics-procedure-review.sql`](../sql/farm-economics-procedure-review.sql) is a 568-line `CREATE OR ALTER PROC` review draft and ends at `END` without `GO`. It is not the definition the route executes. Differences visible between it and the live body include the draft's bin-scan CTEs versus the live definition's delivery aggregation, and the respective target lookup/source predicates. Consult the linked file for its complete exact body; no attempt was made to stitch or silently replace it with the live object.

### 2. Every physical table referenced by the deployed procedure or checked-in projection draft

The following schemas were read from SQL Server system catalogs. Every physical column is listed. No source column had an `MS_Description` extended property in the inspected databases, and no outgoing FK constraints were declared on these referenced tables. PK columns are marked in each table. This is database metadata, not schema embedded in this repository.
#### `GHC_SBO.dbo.@BK_FARMS`

| Column | SQL type | Nullable | Primary key | Foreign key | Documented comment |
|---|---|---:|---|---|---|
| `DocEntry` | `int` | NO | KBK_FARMS_PR (1) | - |  |
| `DocNum` | `int` | YES | - | - |  |
| `Period` | `int` | YES | - | - |  |
| `Instance` | `smallint` | YES | - | - |  |
| `Series` | `int` | YES | - | - |  |
| `Handwrtten` | `char(1)` | YES | - | - |  |
| `Canceled` | `char(1)` | YES | - | - |  |
| `Object` | `nvarchar(20)` | YES | - | - |  |
| `LogInst` | `int` | YES | - | - |  |
| `UserSign` | `int` | YES | - | - |  |
| `Transfered` | `char(1)` | YES | - | - |  |
| `Status` | `char(1)` | YES | - | - |  |
| `CreateDate` | `datetime` | YES | - | - |  |
| `CreateTime` | `smallint` | YES | - | - |  |
| `UpdateDate` | `datetime` | YES | - | - |  |
| `UpdateTime` | `smallint` | YES | - | - |  |
| `DataSource` | `char(1)` | YES | - | - |  |
| `RequestStatus` | `char(1)` | YES | - | - |  |
| `Creator` | `nvarchar(25)` | YES | - | - |  |
| `Remark` | `ntext` | YES | - | - |  |
| `NaturalPer` | `char(1)` | YES | - | - |  |
| `DPPStatus` | `char(1)` | YES | - | - |  |
| `EncryptIV` | `nvarchar(100)` | YES | - | - |  |
| `U_Season` | `nvarchar(4)` | YES | - | - |  |

Primary key: `DocEntry`. Foreign keys declared on this table: none in inspected database metadata. Extended-property column comments: none found.
#### `GHC_SBO.dbo.@BK_FARMSLINES`

| Column | SQL type | Nullable | Primary key | Foreign key | Documented comment |
|---|---|---:|---|---|---|
| `DocEntry` | `int` | NO | KBK_FARMSLINES_PR (1) | - |  |
| `LineId` | `int` | NO | KBK_FARMSLINES_PR (2) | - |  |
| `VisOrder` | `int` | YES | - | - |  |
| `Object` | `nvarchar(20)` | YES | - | - |  |
| `LogInst` | `int` | YES | - | - |  |
| `EncryptIV` | `nvarchar(100)` | YES | - | - |  |
| `U_CardCode` | `nvarchar(15)` | YES | - | - |  |
| `U_CardName` | `nvarchar(50)` | YES | - | - |  |
| `U_FarmCode` | `nvarchar(15)` | YES | - | - |  |
| `U_FarmName` | `nvarchar(50)` | YES | - | - |  |
| `U_Descrip` | `nvarchar(50)` | YES | - | - |  |
| `U_EuroGAP` | `nvarchar(3)` | YES | - | - |  |
| `U_EuroGPNo` | `nvarchar(30)` | YES | - | - |  |
| `U_EuroGPEx` | `datetime` | YES | - | - |  |

Primary key: `DocEntry`, `LineId`. Foreign keys declared on this table: none in inspected database metadata. Extended-property column comments: none found.
#### `GHC_SBO.dbo.@BK_ORCHARDS`

| Column | SQL type | Nullable | Primary key | Foreign key | Documented comment |
|---|---|---:|---|---|---|
| `DocEntry` | `int` | NO | KBK_ORCHARDS_PR (1) | - |  |
| `DocNum` | `int` | YES | - | - |  |
| `Period` | `int` | YES | - | - |  |
| `Instance` | `smallint` | YES | - | - |  |
| `Series` | `int` | YES | - | - |  |
| `Handwrtten` | `char(1)` | YES | - | - |  |
| `Canceled` | `char(1)` | YES | - | - |  |
| `Object` | `nvarchar(20)` | YES | - | - |  |
| `LogInst` | `int` | YES | - | - |  |
| `UserSign` | `int` | YES | - | - |  |
| `Transfered` | `char(1)` | YES | - | - |  |
| `Status` | `char(1)` | YES | - | - |  |
| `CreateDate` | `datetime` | YES | - | - |  |
| `CreateTime` | `smallint` | YES | - | - |  |
| `UpdateDate` | `datetime` | YES | - | - |  |
| `UpdateTime` | `smallint` | YES | - | - |  |
| `DataSource` | `char(1)` | YES | - | - |  |
| `RequestStatus` | `char(1)` | YES | - | - |  |
| `Creator` | `nvarchar(25)` | YES | - | - |  |
| `Remark` | `ntext` | YES | - | - |  |
| `NaturalPer` | `char(1)` | YES | - | - |  |
| `DPPStatus` | `char(1)` | YES | - | - |  |
| `EncryptIV` | `nvarchar(100)` | YES | - | - |  |
| `U_OrchardCode` | `nvarchar(8)` | YES | - | - |  |
| `U_Orchard` | `nvarchar(100)` | YES | - | - |  |
| `U_Farm` | `nvarchar(8)` | YES | - | - |  |
| `U_ItemCode` | `nvarchar(20)` | YES | - | - |  |
| `U_YearPlnt` | `smallint` | YES | - | - |  |
| `U_OndrStam` | `nvarchar(30)` | YES | - | - |  |
| `U_Directn` | `nvarchar(2)` | YES | - | - |  |
| `U_TrWidth` | `numeric(19,6)` | YES | - | - |  |
| `U_RowWidth` | `numeric(19,6)` | YES | - | - |  |
| `U_TreeCnt` | `smallint` | YES | - | - |  |
| `U_PUCNo` | `nvarchar(7)` | YES | - | - |  |
| `U_Season` | `nvarchar(4)` | YES | - | - |  |
| `U_Description` | `nvarchar(254)` | YES | - | - |  |
| `U_BigStatus` | `nvarchar(20)` | NO | - | - |  |
| `U_HvstDate` | `datetime` | YES | - | - |  |
| `U_MntrDate` | `datetime` | YES | - | - |  |
| `U_Remarks` | `ntext` | YES | - | - |  |
| `U_Hectars` | `numeric(19,6)` | YES | - | - |  |
| `U_SM` | `char(1)` | YES | - | - |  |

Primary key: `DocEntry`. Foreign keys declared on this table: none in inspected database metadata. Extended-property column comments: none found.
#### `GHC_SBO.dbo.@VARIETY`

| Column | SQL type | Nullable | Primary key | Foreign key | Documented comment |
|---|---|---:|---|---|---|
| `Code` | `nvarchar(50)` | NO | KVARIETY_PR (1) | - |  |
| `Name` | `nvarchar(100)` | YES | - | - |  |
| `DocEntry` | `int` | NO | - | - |  |
| `Canceled` | `char(1)` | YES | - | - |  |
| `Object` | `nvarchar(20)` | YES | - | - |  |
| `LogInst` | `int` | YES | - | - |  |
| `UserSign` | `int` | YES | - | - |  |
| `Transfered` | `char(1)` | YES | - | - |  |
| `CreateDate` | `datetime` | YES | - | - |  |
| `CreateTime` | `smallint` | YES | - | - |  |
| `UpdateDate` | `datetime` | YES | - | - |  |
| `UpdateTime` | `smallint` | YES | - | - |  |
| `DataSource` | `char(1)` | YES | - | - |  |
| `NaturalPer` | `char(1)` | YES | - | - |  |
| `DPPStatus` | `char(1)` | YES | - | - |  |
| `EncryptIV` | `nvarchar(100)` | YES | - | - |  |
| `U_VarGroup` | `nvarchar(8)` | YES | - | - |  |
| `U_Great10` | `numeric(19,6)` | YES | - | - |  |
| `U_10Years` | `numeric(19,6)` | YES | - | - |  |
| `U_9Years` | `numeric(19,6)` | YES | - | - |  |
| `U_8Years` | `numeric(19,6)` | YES | - | - |  |
| `U_7Years` | `numeric(19,6)` | YES | - | - |  |
| `U_6Years` | `numeric(19,6)` | YES | - | - |  |
| `U_5Years` | `numeric(19,6)` | YES | - | - |  |
| `U_4Years` | `numeric(19,6)` | YES | - | - |  |
| `U_3Years` | `numeric(19,6)` | YES | - | - |  |
| `U_2Years` | `numeric(19,6)` | YES | - | - |  |
| `U_1Years` | `numeric(19,6)` | YES | - | - |  |

Primary key: `Code`. Foreign keys declared on this table: none in inspected database metadata. Extended-property column comments: none found.
#### `GHC_SBO.dbo.OCRD`

| Column | SQL type | Nullable | Primary key | Foreign key | Documented comment |
|---|---|---:|---|---|---|
| `CardCode` | `nvarchar(15)` | NO | OCRD_PRIMARY (1) | - |  |
| `CardName` | `nvarchar(200)` | YES | - | - |  |
| `CardType` | `char(1)` | YES | - | - |  |
| `GroupCode` | `smallint` | YES | - | - |  |
| `CmpPrivate` | `char(1)` | YES | - | - |  |
| `Address` | `nvarchar(100)` | YES | - | - |  |
| `ZipCode` | `nvarchar(20)` | YES | - | - |  |
| `MailAddres` | `nvarchar(100)` | YES | - | - |  |
| `MailZipCod` | `nvarchar(20)` | YES | - | - |  |
| `Phone1` | `nvarchar(50)` | YES | - | - |  |
| `Phone2` | `nvarchar(50)` | YES | - | - |  |
| `Fax` | `nvarchar(50)` | YES | - | - |  |
| `CntctPrsn` | `nvarchar(90)` | YES | - | - |  |
| `Notes` | `nvarchar(100)` | YES | - | - |  |
| `Balance` | `numeric(19,6)` | YES | - | - |  |
| `ChecksBal` | `numeric(19,6)` | YES | - | - |  |
| `DNotesBal` | `numeric(19,6)` | YES | - | - |  |
| `OrdersBal` | `numeric(19,6)` | YES | - | - |  |
| `GroupNum` | `smallint` | YES | - | - |  |
| `CreditLine` | `numeric(19,6)` | YES | - | - |  |
| `DebtLine` | `numeric(19,6)` | YES | - | - |  |
| `Discount` | `numeric(19,6)` | YES | - | - |  |
| `VatStatus` | `char(1)` | YES | - | - |  |
| `LicTradNum` | `nvarchar(32)` | YES | - | - |  |
| `DdctStatus` | `char(1)` | YES | - | - |  |
| `DdctPrcnt` | `numeric(19,6)` | YES | - | - |  |
| `ValidUntil` | `datetime` | YES | - | - |  |
| `Chrctrstcs` | `int` | YES | - | - |  |
| `ExMatchNum` | `int` | YES | - | - |  |
| `InMatchNum` | `int` | YES | - | - |  |
| `ListNum` | `smallint` | YES | - | - |  |
| `DNoteBalFC` | `numeric(19,6)` | YES | - | - |  |
| `OrderBalFC` | `numeric(19,6)` | YES | - | - |  |
| `DNoteBalSy` | `numeric(19,6)` | YES | - | - |  |
| `OrderBalSy` | `numeric(19,6)` | YES | - | - |  |
| `Transfered` | `char(1)` | YES | - | - |  |
| `BalTrnsfrd` | `char(1)` | YES | - | - |  |
| `IntrstRate` | `numeric(19,6)` | YES | - | - |  |
| `Commission` | `numeric(19,6)` | YES | - | - |  |
| `CommGrCode` | `smallint` | YES | - | - |  |
| `Free_Text` | `ntext` | YES | - | - |  |
| `SlpCode` | `int` | YES | - | - |  |
| `PrevYearAc` | `char(1)` | YES | - | - |  |
| `Currency` | `nvarchar(3)` | YES | - | - |  |
| `RateDifAct` | `nvarchar(15)` | YES | - | - |  |
| `BalanceSys` | `numeric(19,6)` | YES | - | - |  |
| `BalanceFC` | `numeric(19,6)` | YES | - | - |  |
| `Protected` | `char(1)` | YES | - | - |  |
| `Cellular` | `nvarchar(50)` | YES | - | - |  |
| `AvrageLate` | `smallint` | YES | - | - |  |
| `City` | `nvarchar(100)` | YES | - | - |  |
| `County` | `nvarchar(100)` | YES | - | - |  |
| `Country` | `nvarchar(3)` | YES | - | - |  |
| `MailCity` | `nvarchar(100)` | YES | - | - |  |
| `MailCounty` | `nvarchar(100)` | YES | - | - |  |
| `MailCountr` | `nvarchar(3)` | YES | - | - |  |
| `E_Mail` | `nvarchar(100)` | YES | - | - |  |
| `Picture` | `nvarchar(200)` | YES | - | - |  |
| `DflAccount` | `nvarchar(50)` | YES | - | - |  |
| `DflBranch` | `nvarchar(50)` | YES | - | - |  |
| `BankCode` | `nvarchar(30)` | YES | - | - |  |
| `AddID` | `nvarchar(64)` | YES | - | - |  |
| `Pager` | `nvarchar(30)` | YES | - | - |  |
| `FatherCard` | `nvarchar(15)` | YES | - | - |  |
| `CardFName` | `nvarchar(200)` | YES | - | - |  |
| `FatherType` | `char(1)` | YES | - | - |  |
| `QryGroup1` | `char(1)` | YES | - | - |  |
| `QryGroup2` | `char(1)` | YES | - | - |  |
| `QryGroup3` | `char(1)` | YES | - | - |  |
| `QryGroup4` | `char(1)` | YES | - | - |  |
| `QryGroup5` | `char(1)` | YES | - | - |  |
| `QryGroup6` | `char(1)` | YES | - | - |  |
| `QryGroup7` | `char(1)` | YES | - | - |  |
| `QryGroup8` | `char(1)` | YES | - | - |  |
| `QryGroup9` | `char(1)` | YES | - | - |  |
| `QryGroup10` | `char(1)` | YES | - | - |  |
| `QryGroup11` | `char(1)` | YES | - | - |  |
| `QryGroup12` | `char(1)` | YES | - | - |  |
| `QryGroup13` | `char(1)` | YES | - | - |  |
| `QryGroup14` | `char(1)` | YES | - | - |  |
| `QryGroup15` | `char(1)` | YES | - | - |  |
| `QryGroup16` | `char(1)` | YES | - | - |  |
| `QryGroup17` | `char(1)` | YES | - | - |  |
| `QryGroup18` | `char(1)` | YES | - | - |  |
| `QryGroup19` | `char(1)` | YES | - | - |  |
| `QryGroup20` | `char(1)` | YES | - | - |  |
| `QryGroup21` | `char(1)` | YES | - | - |  |
| `QryGroup22` | `char(1)` | YES | - | - |  |
| `QryGroup23` | `char(1)` | YES | - | - |  |
| `QryGroup24` | `char(1)` | YES | - | - |  |
| `QryGroup25` | `char(1)` | YES | - | - |  |
| `QryGroup26` | `char(1)` | YES | - | - |  |
| `QryGroup27` | `char(1)` | YES | - | - |  |
| `QryGroup28` | `char(1)` | YES | - | - |  |
| `QryGroup29` | `char(1)` | YES | - | - |  |
| `QryGroup30` | `char(1)` | YES | - | - |  |
| `QryGroup31` | `char(1)` | YES | - | - |  |
| `QryGroup32` | `char(1)` | YES | - | - |  |
| `QryGroup33` | `char(1)` | YES | - | - |  |
| `QryGroup34` | `char(1)` | YES | - | - |  |
| `QryGroup35` | `char(1)` | YES | - | - |  |
| `QryGroup36` | `char(1)` | YES | - | - |  |
| `QryGroup37` | `char(1)` | YES | - | - |  |
| `QryGroup38` | `char(1)` | YES | - | - |  |
| `QryGroup39` | `char(1)` | YES | - | - |  |
| `QryGroup40` | `char(1)` | YES | - | - |  |
| `QryGroup41` | `char(1)` | YES | - | - |  |
| `QryGroup42` | `char(1)` | YES | - | - |  |
| `QryGroup43` | `char(1)` | YES | - | - |  |
| `QryGroup44` | `char(1)` | YES | - | - |  |
| `QryGroup45` | `char(1)` | YES | - | - |  |
| `QryGroup46` | `char(1)` | YES | - | - |  |
| `QryGroup47` | `char(1)` | YES | - | - |  |
| `QryGroup48` | `char(1)` | YES | - | - |  |
| `QryGroup49` | `char(1)` | YES | - | - |  |
| `QryGroup50` | `char(1)` | YES | - | - |  |
| `QryGroup51` | `char(1)` | YES | - | - |  |
| `QryGroup52` | `char(1)` | YES | - | - |  |
| `QryGroup53` | `char(1)` | YES | - | - |  |
| `QryGroup54` | `char(1)` | YES | - | - |  |
| `QryGroup55` | `char(1)` | YES | - | - |  |
| `QryGroup56` | `char(1)` | YES | - | - |  |
| `QryGroup57` | `char(1)` | YES | - | - |  |
| `QryGroup58` | `char(1)` | YES | - | - |  |
| `QryGroup59` | `char(1)` | YES | - | - |  |
| `QryGroup60` | `char(1)` | YES | - | - |  |
| `QryGroup61` | `char(1)` | YES | - | - |  |
| `QryGroup62` | `char(1)` | YES | - | - |  |
| `QryGroup63` | `char(1)` | YES | - | - |  |
| `QryGroup64` | `char(1)` | YES | - | - |  |
| `DdctOffice` | `nvarchar(10)` | YES | - | - |  |
| `CreateDate` | `datetime` | YES | - | - |  |
| `UpdateDate` | `datetime` | YES | - | - |  |
| `ExportCode` | `nvarchar(8)` | YES | - | - |  |
| `DscntObjct` | `smallint` | YES | - | - |  |
| `DscntRel` | `char(1)` | YES | - | - |  |
| `SPGCounter` | `smallint` | YES | - | - |  |
| `SPPCounter` | `int` | YES | - | - |  |
| `DdctFileNo` | `nvarchar(9)` | YES | - | - |  |
| `SCNCounter` | `smallint` | YES | - | - |  |
| `MinIntrst` | `numeric(19,6)` | YES | - | - |  |
| `DataSource` | `char(1)` | YES | - | - |  |
| `OprCount` | `int` | YES | - | - |  |
| `ExemptNo` | `nvarchar(50)` | YES | - | - |  |
| `Priority` | `int` | YES | - | - |  |
| `CreditCard` | `smallint` | YES | - | - |  |
| `CrCardNum` | `nvarchar(254)` | YES | - | - |  |
| `CardValid` | `datetime` | YES | - | - |  |
| `UserSign` | `smallint` | YES | - | - |  |
| `LocMth` | `char(1)` | YES | - | - |  |
| `validFor` | `char(1)` | YES | - | - |  |
| `validFrom` | `datetime` | YES | - | - |  |
| `validTo` | `datetime` | YES | - | - |  |
| `frozenFor` | `char(1)` | YES | - | - |  |
| `frozenFrom` | `datetime` | YES | - | - |  |
| `frozenTo` | `datetime` | YES | - | - |  |
| `sEmployed` | `char(1)` | YES | - | - |  |
| `MTHCounter` | `int` | YES | - | - |  |
| `BNKCounter` | `int` | YES | - | - |  |
| `DdgKey` | `int` | YES | - | - |  |
| `DdtKey` | `int` | YES | - | - |  |
| `ValidComm` | `nvarchar(30)` | YES | - | - |  |
| `FrozenComm` | `nvarchar(30)` | YES | - | - |  |
| `chainStore` | `char(1)` | YES | - | - |  |
| `DiscInRet` | `char(1)` | YES | - | - |  |
| `State1` | `nvarchar(3)` | YES | - | - |  |
| `State2` | `nvarchar(3)` | YES | - | - |  |
| `VatGroup` | `nvarchar(8)` | YES | - | - |  |
| `LogInstanc` | `int` | YES | - | - |  |
| `ObjType` | `nvarchar(20)` | YES | - | - |  |
| `Indicator` | `nvarchar(2)` | YES | - | - |  |
| `ShipType` | `smallint` | YES | - | - |  |
| `DebPayAcct` | `nvarchar(15)` | YES | - | - |  |
| `ShipToDef` | `nvarchar(50)` | YES | - | - |  |
| `Block` | `nvarchar(100)` | YES | - | - |  |
| `MailBlock` | `nvarchar(100)` | YES | - | - |  |
| `Password` | `nvarchar(32)` | YES | - | - |  |
| `ECVatGroup` | `nvarchar(8)` | YES | - | - |  |
| `Deleted` | `char(1)` | YES | - | - |  |
| `IBAN` | `nvarchar(50)` | YES | - | - |  |
| `DocEntry` | `int` | NO | - | - |  |
| `FormCode` | `int` | YES | - | - |  |
| `Box1099` | `nvarchar(20)` | YES | - | - |  |
| `PymCode` | `nvarchar(15)` | YES | - | - |  |
| `BackOrder` | `char(1)` | YES | - | - |  |
| `PartDelivr` | `char(1)` | YES | - | - |  |
| `DunnLevel` | `int` | YES | - | - |  |
| `DunnDate` | `datetime` | YES | - | - |  |
| `BlockDunn` | `char(1)` | YES | - | - |  |
| `BankCountr` | `nvarchar(3)` | YES | - | - |  |
| `CollecAuth` | `char(1)` | YES | - | - |  |
| `DME` | `nvarchar(5)` | YES | - | - |  |
| `InstrucKey` | `nvarchar(30)` | YES | - | - |  |
| `SinglePaym` | `char(1)` | YES | - | - |  |
| `ISRBillId` | `nvarchar(9)` | YES | - | - |  |
| `PaymBlock` | `char(1)` | YES | - | - |  |
| `RefDetails` | `nvarchar(20)` | YES | - | - |  |
| `HouseBank` | `nvarchar(30)` | YES | - | - |  |
| `OwnerIdNum` | `nvarchar(15)` | YES | - | - |  |
| `PyBlckDesc` | `int` | YES | - | - |  |
| `HousBnkCry` | `nvarchar(3)` | YES | - | - |  |
| `HousBnkAct` | `nvarchar(50)` | YES | - | - |  |
| `HousBnkBrn` | `nvarchar(50)` | YES | - | - |  |
| `ProjectCod` | `nvarchar(20)` | YES | - | - |  |
| `SysMatchNo` | `int` | YES | - | - |  |
| `VatIdUnCmp` | `nvarchar(32)` | YES | - | - |  |
| `AgentCode` | `nvarchar(32)` | YES | - | - |  |
| `TolrncDays` | `smallint` | YES | - | - |  |
| `SelfInvoic` | `char(1)` | YES | - | - |  |
| `DeferrTax` | `char(1)` | YES | - | - |  |
| `LetterNum` | `nvarchar(50)` | YES | - | - |  |
| `MaxAmount` | `numeric(19,6)` | YES | - | - |  |
| `FromDate` | `datetime` | YES | - | - |  |
| `ToDate` | `datetime` | YES | - | - |  |
| `WTLiable` | `char(1)` | YES | - | - |  |
| `CrtfcateNO` | `nvarchar(20)` | YES | - | - |  |
| `ExpireDate` | `datetime` | YES | - | - |  |
| `NINum` | `nvarchar(20)` | YES | - | - |  |
| `AccCritria` | `char(1)` | YES | - | - |  |
| `WTCode` | `nvarchar(4)` | YES | - | - |  |
| `Equ` | `char(1)` | YES | - | - |  |
| `HldCode` | `nvarchar(20)` | YES | - | - |  |
| `ConnBP` | `nvarchar(15)` | YES | - | - |  |
| `MltMthNum` | `int` | YES | - | - |  |
| `TypWTReprt` | `char(1)` | YES | - | - |  |
| `VATRegNum` | `nvarchar(32)` | YES | - | - |  |
| `RepName` | `nvarchar(15)` | YES | - | - |  |
| `Industry` | `ntext` | YES | - | - |  |
| `Business` | `ntext` | YES | - | - |  |
| `WTTaxCat` | `ntext` | YES | - | - |  |
| `IsDomestic` | `char(1)` | YES | - | - |  |
| `IsResident` | `char(1)` | YES | - | - |  |
| `AutoCalBCG` | `char(1)` | YES | - | - |  |
| `OtrCtlAcct` | `nvarchar(15)` | YES | - | - |  |
| `AliasName` | `ntext` | YES | - | - |  |
| `Building` | `ntext` | YES | - | - |  |
| `MailBuildi` | `ntext` | YES | - | - |  |
| `BoEPrsnt` | `nvarchar(15)` | YES | - | - |  |
| `BoEDiscnt` | `nvarchar(15)` | YES | - | - |  |
| `BoEOnClct` | `nvarchar(15)` | YES | - | - |  |
| `UnpaidBoE` | `nvarchar(15)` | YES | - | - |  |
| `ITWTCode` | `nvarchar(4)` | YES | - | - |  |
| `DunTerm` | `nvarchar(25)` | YES | - | - |  |
| `ChannlBP` | `nvarchar(15)` | YES | - | - |  |
| `DfTcnician` | `int` | YES | - | - |  |
| `Territory` | `int` | YES | - | - |  |
| `BillToDef` | `nvarchar(50)` | YES | - | - |  |
| `DpmClear` | `nvarchar(15)` | YES | - | - |  |
| `IntrntSite` | `nvarchar(100)` | YES | - | - |  |
| `LangCode` | `int` | YES | - | - |  |
| `HousActKey` | `int` | YES | - | - |  |
| `Profession` | `nvarchar(50)` | YES | - | - |  |
| `CDPNum` | `smallint` | YES | - | - |  |
| `DflBankKey` | `int` | YES | - | - |  |
| `BCACode` | `nvarchar(3)` | YES | - | - |  |
| `UseShpdGd` | `char(1)` | YES | - | - |  |
| `RegNum` | `nvarchar(32)` | YES | - | - |  |
| `VerifNum` | `nvarchar(32)` | YES | - | - |  |
| `BankCtlKey` | `nvarchar(2)` | YES | - | - |  |
| `HousCtlKey` | `nvarchar(2)` | YES | - | - |  |
| `AddrType` | `nvarchar(100)` | YES | - | - |  |
| `InsurOp347` | `char(1)` | YES | - | - |  |
| `MailAddrTy` | `nvarchar(100)` | YES | - | - |  |
| `StreetNo` | `nvarchar(100)` | YES | - | - |  |
| `MailStrNo` | `nvarchar(100)` | YES | - | - |  |
| `TaxRndRule` | `char(1)` | YES | - | - |  |
| `VendTID` | `int` | YES | - | - |  |
| `ThreshOver` | `char(1)` | YES | - | - |  |
| `SurOver` | `char(1)` | YES | - | - |  |
| `VendorOcup` | `nvarchar(15)` | YES | - | - |  |
| `OpCode347` | `char(1)` | YES | - | - |  |
| `DpmIntAct` | `nvarchar(15)` | YES | - | - |  |
| `ResidenNum` | `char(1)` | YES | - | - |  |
| `UserSign2` | `smallint` | YES | - | - |  |
| `PlngGroup` | `nvarchar(10)` | YES | - | - |  |
| `VatIDNum` | `nvarchar(32)` | YES | - | - |  |
| `Affiliate` | `char(1)` | YES | - | - |  |
| `MivzExpSts` | `char(1)` | YES | - | - |  |
| `HierchDdct` | `char(1)` | YES | - | - |  |
| `CertWHT` | `char(1)` | YES | - | - |  |
| `CertBKeep` | `char(1)` | YES | - | - |  |
| `WHShaamGrp` | `char(1)` | YES | - | - |  |
| `IndustryC` | `int` | YES | - | - |  |
| `DatevAcct` | `nvarchar(9)` | YES | - | - |  |
| `DatevFirst` | `char(1)` | YES | - | - |  |
| `GTSRegNum` | `nvarchar(20)` | YES | - | - |  |
| `GTSBankAct` | `nvarchar(80)` | YES | - | - |  |
| `GTSBilAddr` | `nvarchar(80)` | YES | - | - |  |
| `HsBnkSwift` | `nvarchar(50)` | YES | - | - |  |
| `HsBnkIBAN` | `nvarchar(50)` | YES | - | - |  |
| `DflSwift` | `nvarchar(50)` | YES | - | - |  |
| `AutoPost` | `char(1)` | YES | - | - |  |
| `IntrAcc` | `nvarchar(15)` | YES | - | - |  |
| `FeeAcc` | `nvarchar(15)` | YES | - | - |  |
| `CpnNo` | `int` | YES | - | - |  |
| `NTSWebSite` | `smallint` | YES | - | - |  |
| `DflIBAN` | `nvarchar(50)` | YES | - | - |  |
| `Series` | `int` | YES | - | - |  |
| `Number` | `int` | YES | - | - |  |
| `EDocExpFrm` | `int` | YES | - | - |  |
| `TaxIdIdent` | `char(1)` | YES | - | - |  |
| `Attachment` | `ntext` | YES | - | - |  |
| `AtcEntry` | `int` | YES | - | - |  |
| `DiscRel` | `char(1)` | YES | - | - |  |
| `NoDiscount` | `char(1)` | YES | - | - |  |
| `SCAdjust` | `char(1)` | YES | - | - |  |
| `DflAgrmnt` | `int` | YES | - | - |  |
| `GlblLocNum` | `nvarchar(50)` | YES | - | - |  |
| `SenderID` | `nvarchar(50)` | YES | - | - |  |
| `RcpntID` | `nvarchar(50)` | YES | - | - |  |
| `MainUsage` | `int` | YES | - | - |  |
| `SefazCheck` | `char(1)` | YES | - | - |  |
| `ChecksBalL` | `numeric(19,6)` | YES | - | - |  |
| `ChecksBalS` | `numeric(19,6)` | YES | - | - |  |
| `DateFrom` | `datetime` | YES | - | - |  |
| `DateTill` | `datetime` | YES | - | - |  |
| `RelCode` | `nvarchar(2)` | YES | - | - |  |
| `OKATO` | `nvarchar(11)` | YES | - | - |  |
| `OKTMO` | `nvarchar(12)` | YES | - | - |  |
| `KBKCode` | `nvarchar(20)` | YES | - | - |  |
| `TypeOfOp` | `char(1)` | YES | - | - |  |
| `OwnerCode` | `int` | YES | - | - |  |
| `MandateID` | `nvarchar(35)` | YES | - | - |  |
| `SignDate` | `datetime` | YES | - | - |  |
| `Remark1` | `int` | YES | - | - |  |
| `ConCerti` | `nvarchar(20)` | YES | - | - |  |
| `TpCusPres` | `int` | YES | - | - |  |
| `RoleTypCod` | `nvarchar(2)` | YES | - | - |  |
| `BlockComm` | `char(1)` | YES | - | - |  |
| `EmplymntCt` | `nvarchar(3)` | YES | - | - |  |
| `ExcptnlEvt` | `nvarchar(2)` | YES | - | - |  |
| `ExpnPrfFnd` | `numeric(19,6)` | YES | - | - |  |
| `EdrsFromBP` | `char(1)` | YES | - | - |  |
| `EdrsToBP` | `char(1)` | YES | - | - |  |
| `CreateTS` | `int` | YES | - | - |  |
| `UpdateTS` | `int` | YES | - | - |  |
| `EDocGenTyp` | `char(1)` | YES | - | - |  |
| `eStreet` | `nvarchar(38)` | YES | - | - |  |
| `eStreetNum` | `nvarchar(4)` | YES | - | - |  |
| `eBuildnNum` | `int` | YES | - | - |  |
| `eZipCode` | `nvarchar(10)` | YES | - | - |  |
| `eCityTown` | `nvarchar(48)` | YES | - | - |  |
| `eCountry` | `nvarchar(3)` | YES | - | - |  |
| `eDistrict` | `nvarchar(3)` | YES | - | - |  |
| `RepFName` | `nvarchar(20)` | YES | - | - |  |
| `RepSName` | `nvarchar(36)` | YES | - | - |  |
| `RepCmpName` | `nvarchar(36)` | YES | - | - |  |
| `RepFisCode` | `nvarchar(16)` | YES | - | - |  |
| `RepAddID` | `nvarchar(28)` | YES | - | - |  |
| `PECAddr` | `nvarchar(254)` | YES | - | - |  |
| `IPACodePA` | `nvarchar(32)` | YES | - | - |  |
| `PriceMode` | `char(1)` | YES | - | - |  |
| `EffecPrice` | `char(1)` | YES | - | - |  |
| `TxExMxVdTp` | `char(1)` | YES | - | - |  |
| `MerchantID` | `nvarchar(15)` | YES | - | - |  |
| `UseBilAddr` | `char(1)` | YES | - | - |  |
| `NaturalPer` | `char(1)` | YES | - | - |  |
| `DPPStatus` | `char(1)` | YES | - | - |  |
| `EnAddID` | `ntext` | YES | - | - |  |
| `EncryptIV` | `nvarchar(100)` | YES | - | - |  |
| `EnDflAccnt` | `ntext` | YES | - | - |  |
| `EnDflIBAN` | `ntext` | YES | - | - |  |
| `EnERD4In` | `char(1)` | YES | - | - |  |
| `EnERD4Out` | `char(1)` | YES | - | - |  |
| `DflCustomr` | `char(1)` | YES | - | - |  |
| `TspEntry` | `int` | YES | - | - |  |
| `TspLine` | `int` | YES | - | - |  |
| `FCERelevnt` | `char(1)` | YES | - | - |  |
| `FCEVldte` | `char(1)` | YES | - | - |  |
| `AggregDoc` | `char(1)` | YES | - | - |  |
| `EffcAllSrc` | `char(1)` | YES | - | - |  |
| `EBVatExCau` | `int` | YES | - | - |  |
| `DataVers` | `int` | YES | - | - |  |
| `LegalText` | `nvarchar(254)` | YES | - | - |  |
| `VatResDate` | `datetime` | YES | - | - |  |
| `VatResCode` | `int` | YES | - | - |  |
| `EnIBAN` | `ntext` | YES | - | - |  |
| `DefaultCur` | `nvarchar(3)` | YES | - | - |  |
| `VatResName` | `nvarchar(254)` | YES | - | - |  |
| `VatResAddr` | `nvarchar(254)` | YES | - | - |  |
| `CertDetail` | `nvarchar(100)` | YES | - | - |  |
| `EORINumber` | `nvarchar(17)` | YES | - | - |  |
| `FCEPmnMean` | `char(1)` | YES | - | - |  |
| `DefCommDDt` | `char(1)` | YES | - | - |  |
| `DefCommMon` | `smallint` | YES | - | - |  |
| `DefCommDay` | `smallint` | YES | - | - |  |
| `ExLettDate` | `datetime` | YES | - | - |  |
| `NotRel4MI` | `char(1)` | YES | - | - |  |
| `EnHBnkAcct` | `ntext` | YES | - | - |  |
| `EnVatIDNum` | `ntext` | YES | - | - |  |
| `EnLicTradN` | `ntext` | YES | - | - |  |
| `SirenNo` | `nvarchar(9)` | YES | - | - |  |
| `SiretNo` | `nvarchar(32)` | YES | - | - |  |
| `VATEX` | `nvarchar(32)` | YES | - | - |  |
| `RoutingCod` | `nvarchar(100)` | YES | - | - |  |
| `U_OldCardCode` | `nvarchar(15)` | YES | - | - |  |
| `U_ProdCardCode` | `nvarchar(10)` | YES | - | - |  |
| `U_ContractCode` | `nvarchar(10)` | YES | - | - |  |
| `U_PmtMeans` | `nvarchar(10)` | YES | - | - |  |
| `U_Organisation` | `nvarchar(30)` | YES | - | - |  |
| `U_FC_PMT_TERMS` | `int` | YES | - | - |  |
| `U_Trading_Term` | `nvarchar(10)` | YES | - | - |  |
| `U_BD_Erst` | `char(1)` | YES | - | - |  |
| `U_BD_Datev` | `nvarchar(10)` | YES | - | - |  |
| `U_BIG_BP` | `nvarchar(25)` | YES | - | - |  |
| `U_RF_Acc` | `nvarchar(6)` | YES | - | - |  |

Primary key: `CardCode`. Foreign keys declared on this table: none in inspected database metadata. Extended-property column comments: none found.
#### `GHC_SBO.dbo.@SD_CONTRACTS`

| Column | SQL type | Nullable | Primary key | Foreign key | Documented comment |
|---|---|---:|---|---|---|
| `DocEntry` | `int` | NO | KSD_CONTRACTS_PR (1) | - |  |
| `DocNum` | `int` | YES | - | - |  |
| `Period` | `int` | YES | - | - |  |
| `Instance` | `smallint` | YES | - | - |  |
| `Series` | `int` | YES | - | - |  |
| `Handwrtten` | `char(1)` | YES | - | - |  |
| `Canceled` | `char(1)` | YES | - | - |  |
| `Object` | `nvarchar(20)` | YES | - | - |  |
| `LogInst` | `int` | YES | - | - |  |
| `UserSign` | `int` | YES | - | - |  |
| `Transfered` | `char(1)` | YES | - | - |  |
| `Status` | `char(1)` | YES | - | - |  |
| `CreateDate` | `datetime` | YES | - | - |  |
| `CreateTime` | `smallint` | YES | - | - |  |
| `UpdateDate` | `datetime` | YES | - | - |  |
| `UpdateTime` | `smallint` | YES | - | - |  |
| `DataSource` | `char(1)` | YES | - | - |  |
| `RequestStatus` | `char(1)` | YES | - | - |  |
| `Creator` | `nvarchar(25)` | YES | - | - |  |
| `Remark` | `ntext` | YES | - | - |  |
| `NaturalPer` | `char(1)` | YES | - | - |  |
| `DPPStatus` | `char(1)` | YES | - | - |  |
| `EncryptIV` | `nvarchar(100)` | YES | - | - |  |
| `U_ExtRef` | `nvarchar(30)` | YES | - | - |  |
| `U_CardCode` | `nvarchar(15)` | YES | - | - |  |
| `U_LTerm` | `nvarchar(3)` | YES | - | - |  |
| `U_Type` | `nvarchar(100)` | YES | - | - |  |
| `U_Seasn` | `smallint` | YES | - | - |  |
| `U_QltyIdx` | `numeric(19,6)` | YES | - | - |  |
| `U_CnsltMT` | `numeric(19,6)` | YES | - | - |  |
| `U_Signed` | `char(1)` | YES | - | - |  |
| `U_SignDt` | `datetime` | YES | - | - |  |
| `U_InitPmnt` | `char(1)` | YES | - | - |  |
| `U_USA` | `char(1)` | YES | - | - |  |
| `U_PriceList` | `int` | YES | - | - |  |
| `U_PT_CreditChk` | `char(1)` | YES | - | - |  |
| `U_PT_HndTrf` | `numeric(19,6)` | YES | - | - |  |
| `U_PT_CSTrf` | `numeric(19,6)` | YES | - | - |  |
| `U_PT_BagQta` | `int` | YES | - | - |  |

Primary key: `DocEntry`. Foreign keys declared on this table: none in inspected database metadata. Extended-property column comments: none found.
#### `GHS_FwApps.dbo.FPS_CultivarGrp_FruitCode`

| Column | SQL type | Nullable | Primary key | Foreign key | Documented comment |
|---|---|---:|---|---|---|
| `CultivarGrp_Id` | `int` | YES | - | - |  |
| `FruitCode` | `varchar(6)` | NO | PK_FPS_VarGrp (1) | - |  |
| `Season` | `int` | NO | PK_FPS_VarGrp (2) | - |  |

Primary key: `FruitCode`, `Season`. Foreign keys declared on this table: none in inspected database metadata. Extended-property column comments: none found.
#### `GHS_FwApps.dbo.FPS_CultivarGrp`

| Column | SQL type | Nullable | Primary key | Foreign key | Documented comment |
|---|---|---:|---|---|---|
| `Id` | `int` | NO | PK_FPS_CultivarGrp (1) | - |  |
| `CultivarGrp` | `varchar(5)` | YES | - | - |  |
| `Description` | `varchar(50)` | YES | - | - |  |
| `Variety` | `varchar(3)` | YES | - | - |  |

Primary key: `Id`. Foreign keys declared on this table: none in inspected database metadata. Extended-property column comments: none found.
#### `GHS_FwApps.dbo.Site`

| Column | SQL type | Nullable | Primary key | Foreign key | Documented comment |
|---|---|---:|---|---|---|
| `Id` | `int` | NO | PK_Site (1) | - |  |
| `Description` | `varchar(50)` | NO | - | - |  |
| `handle_point` | `varchar(3)` | NO | - | - |  |
| `handle_point_dp` | `varchar(3)` | YES | - | - |  |
| `complex_code` | `varchar(10)` | YES | - | - |  |
| `SBO` | `varchar(5)` | YES | - | - |  |
| `Wage_PH_Email` | `varchar(255)` | YES | - | - |  |
| `Wage_OPS_Email` | `varchar(255)` | YES | - | - |  |
| `Wage_HR_Email` | `varchar(255)` | YES | - | - |  |
| `Virtual` | `bit` | YES | - | - |  |
| `virtual_complex` | `varchar(10)` | YES | - | - |  |

Primary key: `Id`. Foreign keys declared on this table: none in inspected database metadata. Extended-property column comments: none found.
#### `GHS_FxApps.dbo.FruitBenchmarks`

| Column | SQL type | Nullable | Primary key | Foreign key | Documented comment |
|---|---|---:|---|---|---|
| `Season` | `int` | NO | PK_FruitBenchmarks (1) | - |  |
| `FruitCode` | `varchar(20)` | NO | PK_FruitBenchmarks (2) | - |  |
| `BenchmarkTonHa` | `decimal(10,2)` | NO | - | - |  |
| `LastModifiedBy` | `varchar(100)` | YES | - | - |  |
| `LastModifiedOn` | `datetime` | YES | - | - |  |

Primary key: `Season`, `FruitCode`. Foreign keys declared on this table: none in inspected database metadata. Extended-property column comments: none found.
#### `PaltrackRF2023.dbo.pp_bin_register`

| Column | SQL type | Nullable | Primary key | Foreign key | Documented comment |
|---|---|---:|---|---|---|
| `BINNUMBER` | `char(18)` | NO | PT_PP_BINRG_bin_number (1) | - |  |
| `SEASON` | `char(4)` | YES | - | - |  |
| `IN_TYPE` | `char(1)` | YES | - | - |  |
| `IN_NUMBER` | `int` | YES | - | - |  |
| `COMMODITY` | `char(2)` | YES | - | - |  |
| `VAR_GRP` | `char(2)` | YES | - | - |  |
| `VARIETY` | `char(3)` | YES | - | - |  |
| `POOL` | `varchar(5)` | YES | - | - |  |
| `CLIENT` | `char(7)` | YES | - | - |  |
| `FARM` | `varchar(7)` | YES | - | - |  |
| `ORCHARD` | `char(15)` | YES | - | - |  |
| `IN_DATE_TIME` | `datetime` | YES | - | - |  |
| `SALE_NUMBER` | `int` | YES | - | - |  |
| `RUN_NUMBER` | `int` | YES | - | - |  |
| `COLLECT_NUMBER` | `int` | YES | - | - |  |
| `OUT_DATE_TIME` | `datetime` | YES | - | - |  |
| `BIN_TYPE` | `varchar(5)` | YES | - | - |  |
| `BIN_BRAND` | `varchar(5)` | YES | - | - |  |
| `IN_WEIGHT` | `decimal(11,2)` | YES | - | - |  |
| `OUT_WEIGHT` | `decimal(11,2)` | YES | - | - |  |
| `PACKHOUSE` | `varchar(5)` | YES | - | - |  |
| `STOCK_POOL` | `char(1)` | YES | - | - |  |
| `DEGREENING_ROOM` | `varchar(5)` | YES | - | - |  |
| `IN_WEEK` | `smallint` | YES | - | - |  |
| `OUT_WEEK` | `smallint` | YES | - | - |  |
| `COMPLEX_TYPE` | `char(1)` | YES | - | - |  |
| `COMPLEX_CODE` | `varchar(5)` | YES | - | - |  |
| `TRANS_DATE_TIME` | `datetime` | YES | - | - |  |
| `TRANS_USER` | `char(7)` | YES | - | - |  |
| `GRADE` | `char(5)` | YES | - | - |  |
| `SIZE_COUNT` | `char(5)` | YES | - | - |  |
| `TRANSFER_NO` | `int` | YES | - | - |  |
| `PAYMENT_NUMBER` | `int` | YES | - | - |  |
| `LOAD_ID` | `int` | YES | - | - |  |
| `ORGZN` | `char(2)` | YES | - | - |  |
| `STORE` | `char(5)` | YES | - | - |  |
| `BAY` | `char(2)` | YES | - | - |  |
| `DEST_LOCN` | `char(7)` | YES | - | - |  |
| `PROCESSED` | `char(7)` | YES | - | - |  |
| `ACCOUNT` | `char(5)` | YES | - | - |  |
| `FOR_ACCOUNT` | `char(5)` | YES | - | - |  |
| `SUB_POOL` | `char(10)` | YES | - | - |  |
| `QUALITY_ID` | `char(10)` | YES | - | - |  |
| `ROW` | `char(5)` | YES | - | - |  |
| `BROKER_COLLECTION_NUMBER` | `int` | YES | - | - |  |
| `OWNERSHIP_CHANGE_NUMBER` | `int` | YES | - | - |  |
| `DEFERRED_REBIN` | `char(1)` | YES | - | - |  |
| `DEFERRED_PACKING` | `char(1)` | YES | - | - |  |
| `PARENT_RUN_NO` | `int` | YES | - | - |  |
| `ATMOSPHERE` | `char(5)` | YES | - | - |  |
| `FRUIT_CONDITION` | `char(5)` | YES | - | - |  |
| `DELIVERY_RIGHTS` | `int` | YES | - | - |  |
| `ORIG_OUT_TYPE` | `char(1)` | YES | - | - |  |
| `ORIG_OUT_NUMBER` | `int` | YES | - | - |  |
| `SCAN_USER` | `char(7)` | YES | - | - |  |
| `SCAN_DATE` | `datetime` | YES | - | - |  |
| `SCAN_TYPE` | `char(20)` | YES | - | - |  |
| `PREGRADE_NUMBER` | `int` | YES | - | - |  |
| `PRESORT_RUN_NO` | `int` | YES | - | - |  |
| `BROKERQUOTANUMBER` | `int` | YES | - | - |  |
| `PICK_DATE` | `datetime` | YES | - | - |  |
| `DEGREEN_HOURS` | `char(20)` | YES | - | - |  |
| `PRESORTER_EXIT` | `char(20)` | YES | - | - |  |
| `PRESORT_LOT_NO` | `char(30)` | YES | - | - |  |
| `DEGREEN_START` | `datetime` | YES | - | - |  |
| `DEGREEN_DURATION` | `int` | YES | - | - |  |
| `EXPECTED_GAS_OFF` | `datetime` | YES | - | - |  |
| `PRE_CS_SP` | `char(1)` | YES | - | - |  |
| `EXPERIMENTAL_BIN` | `char(1)` | YES | - | - |  |
| `SAMPLE_BIN` | `char(1)` | YES | - | - |  |
| `POOL_VARIETY` | `char(3)` | YES | - | - |  |
| `BIN_TICKET_PRINT_STATUS` | `char(1)` | YES | - | - |  |
| `GPS_LAT` | `decimal(11,7)` | YES | - | - |  |
| `GPS_LONG` | `decimal(11,7)` | YES | - | - |  |
| `PP_BIN_REGISTER_ID` | `int` | NO | - | - |  |
| `SYNC_STATUS` | `tinyint` | YES | - | - |  |
| `SYNC_DATE` | `datetime` | YES | - | - |  |
| `PICK_TEAM` | `char(10)` | YES | - | - |  |
| `TERM_CODE` | `char(4)` | YES | - | - |  |
| `PICK_CODE` | `char(2)` | YES | - | - |  |
| `TRAY_CONFIG` | `char(20)` | YES | - | - |  |
| `WRITEOFF_NUMBER` | `int` | YES | - | - |  |
| `BATCH_NO` | `char(20)` | YES | - | - |  |
| `ORIGINAL_FARM` | `char(7)` | YES | - | - |  |
| `ORIGINAL_GROWER` | `char(5)` | YES | - | - |  |
| `ASSET_ID` | `char(24)` | YES | - | - |  |
| `SEQ_NO` | `int` | NO | PT_PP_BINRG_bin_number (2) | - |  |
| `IS_FULL` | `char(1)` | YES | - | - |  |
| `DEL_VAR` | `char(20)` | YES | - | - |  |
| `MATURITY` | `char(5)` | YES | - | - |  |
| `GROWER_ID` | `int` | YES | - | - |  |
| `DRENCH` | `char(1)` | YES | - | - |  |
| `BUILD_UP` | `char(1)` | YES | - | - |  |
| `ORIGINAL_BIN` | `char(18)` | YES | - | - |  |
| `FIRST_TIME_ORCHARD_DELIVERED` | `tinyint` | YES | - | - |  |
| `FMS_ORCHARD_STATUS` | `char(8)` | YES | - | - |  |

Primary key: `BINNUMBER`, `SEQ_NO`. Foreign keys declared on this table: none in inspected database metadata. Extended-property column comments: none found.
#### `PaltrackRF2023.dbo.pp_run_header`

| Column | SQL type | Nullable | Primary key | Foreign key | Documented comment |
|---|---|---:|---|---|---|
| `RUN_NUMBER` | `int` | YES | - | - |  |
| `START_DATE_TIME` | `datetime` | YES | - | - |  |
| `END_DATE_TIME` | `datetime` | YES | - | - |  |
| `COMMODITY` | `char(2)` | YES | - | - |  |
| `TIPPED_VARIETY` | `char(3)` | YES | - | - |  |
| `PACKED_VARIETY` | `char(3)` | YES | - | - |  |
| `TIPPED_GRADE` | `varchar(5)` | YES | - | - |  |
| `POOL` | `varchar(5)` | YES | - | - |  |
| `FARM` | `varchar(7)` | YES | - | - |  |
| `SEASON` | `char(4)` | YES | - | - |  |
| `RUN_TYPE` | `char(1)` | YES | - | - |  |
| `RUN_STATUS` | `char(1)` | YES | - | - |  |
| `COMPLEX_CODE` | `varchar(5)` | YES | - | - |  |
| `TRANS_DATE_TIME` | `datetime` | YES | - | - |  |
| `TRANS_USER` | `char(7)` | YES | - | - |  |
| `PACK_LINE` | `varchar(10)` | YES | - | - |  |
| `AGENT` | `char(2)` | YES | - | - |  |
| `BINS_TIPPED` | `int` | YES | - | - |  |
| `BINS_REBINNED` | `int` | YES | - | - |  |
| `CARTONS_TIPPED` | `int` | YES | - | - |  |
| `MEOTRIN` | `char(1)` | YES | - | - |  |
| `ACAROL` | `char(1)` | YES | - | - |  |
| `CYPERMETHRIN` | `char(1)` | YES | - | - |  |
| `TIP_MULTI_PUC` | `char(1)` | YES | - | - |  |
| `RUN_HEADER_ID` | `int` | NO | PT_PP_RH_key_run_id (1) | - |  |
| `CLIENT` | `char(7)` | YES | - | - |  |
| `KGS_REBINNED` | `decimal(11,2)` | YES | - | - |  |
| `ORCHARD` | `char(15)` | YES | - | - |  |
| `SCALEUSED` | `char(1)` | YES | - | - |  |
| `BATCH_NO` | `char(20)` | YES | - | - |  |
| `LINE_NO` | `char(7)` | YES | - | - |  |
| `VAR_GRP` | `char(2)` | YES | - | - |  |
| `REBINS_TIPPED` | `int` | YES | - | - |  |
| `CONTACTCODE` | `char(10)` | YES | - | - |  |
| `DIFFICULTPACKING` | `char(1)` | YES | - | - |  |
| `SIMPACKING` | `char(1)` | YES | - | - |  |
| `PACKOUTFAXED` | `char(1)` | YES | - | - |  |
| `PROVISIONALFAXED` | `char(20)` | YES | - | - |  |
| `SERVICECODE` | `char(5)` | YES | - | - |  |
| `DEST_LOCN` | `char(7)` | YES | - | - |  |
| `ACCOUNT_NO` | `char(5)` | YES | - | - |  |
| `FOR_ACCOUNT_NO` | `char(5)` | YES | - | - |  |
| `SHIFTCODE` | `char(5)` | YES | - | - |  |
| `SHIFTSTARTDATETIME` | `datetime` | YES | - | - |  |
| `REPACK_LOCN` | `char(10)` | YES | - | - |  |
| `GRADE1PACKOUT` | `decimal(5,2)` | YES | - | - |  |
| `GRADE2PACKOUT` | `decimal(5,2)` | YES | - | - |  |
| `GRADE3PACKOUT` | `decimal(5,2)` | YES | - | - |  |
| `GRADEUGPACKOUT` | `decimal(5,2)` | YES | - | - |  |
| `OFSPERC` | `decimal(5,2)` | YES | - | - |  |
| `REJPERC` | `decimal(5,2)` | YES | - | - |  |
| `KGOFS` | `decimal(9,2)` | YES | - | - |  |
| `KGREJ` | `decimal(9,2)` | YES | - | - |  |
| `KGTIPPED` | `decimal(11,2)` | YES | - | - |  |
| `REBIN_GRADE` | `char(5)` | YES | - | - |  |
| `ALLOWACTIVEWITHBINSTIPPED` | `char(1)` | YES | - | - |  |
| `COLDWARM` | `char(1)` | YES | - | - |  |
| `SCALE_LINK` | `int` | YES | - | - |  |
| `DEFERRED_REBINS` | `char(1)` | YES | - | - |  |
| `DEFERRED_PACKING` | `char(1)` | YES | - | - |  |
| `CREATE_DATE_TIME` | `datetime` | YES | - | - |  |
| `RUN_ACTIVATED` | `char(1)` | YES | - | - |  |
| `PRESORTER_LOT_NO` | `char(255)` | YES | - | - |  |
| `PRESORTER_EXPORTED` | `char(1)` | YES | - | - |  |
| `PRESORTER_ORDER_NO` | `char(255)` | YES | - | - |  |
| `BIN_QTY_TO_TIP` | `int` | YES | - | - |  |
| `ORIGINAL_RUN_NUMBER` | `int` | YES | - | - |  |
| `PICK_DATE` | `datetime` | YES | - | - |  |
| `TCDOCUMENTEXPORTEDTOAX` | `tinyint` | YES | - | - |  |
| `RFDOCUMENTEXPORTEDTOAX` | `tinyint` | YES | - | - |  |
| `PHC` | `char(7)` | YES | - | - |  |
| `LINKED_FLAG` | `char(1)` | YES | - | - |  |
| `LINKED_RUN` | `int` | YES | - | - |  |
| `FMS_ORCHARD_STATUS` | `char(6)` | YES | - | - |  |
| `ACTIVE_FOR_TIPPING` | `char(1)` | YES | - | - |  |
| `TERM_CODE` | `char(4)` | YES | - | - |  |
| `PICK_CODE` | `char(2)` | YES | - | - |  |
| `SYNC_STATUS` | `tinyint` | YES | - | - |  |
| `SYNC_DATE` | `datetime` | YES | - | - |  |
| `DEL_VAR` | `char(20)` | YES | - | - |  |
| `BIN_TYPE` | `char(5)` | YES | - | - |  |
| `KGS_PACKED` | `decimal(11,2)` | YES | - | - |  |
| `PACKOUT_VARIANCE` | `decimal(7,2)` | YES | - | - |  |
| `REFERENCE_NUMBER` | `char(20)` | YES | - | - |  |
| `ALL_DISPATCHED` | `tinyint` | YES | - | - |  |
| `TARG_MKT` | `char(2)` | YES | - | - |  |
| `PRE_TREATMENT` | `char(20)` | YES | - | - |  |
| `SPECIAL_MARKET` | `char(1)` | YES | - | - |  |
| `BTM` | `char(1)` | YES | - | - |  |
| `VERSION` | `int` | YES | - | - |  |

Primary key: `RUN_HEADER_ID`. Foreign keys declared on this table: none in inspected database metadata. Extended-property column comments: none found.
#### `PaltrackRF2024.dbo.pp_bin_register`

| Column | SQL type | Nullable | Primary key | Foreign key | Documented comment |
|---|---|---:|---|---|---|
| `BINNUMBER` | `char(18)` | NO | PT_PP_BINRG_bin_number (1) | - |  |
| `SEASON` | `char(4)` | YES | - | - |  |
| `IN_TYPE` | `char(1)` | YES | - | - |  |
| `IN_NUMBER` | `int` | YES | - | - |  |
| `COMMODITY` | `char(2)` | YES | - | - |  |
| `VAR_GRP` | `char(2)` | YES | - | - |  |
| `VARIETY` | `char(3)` | YES | - | - |  |
| `POOL` | `varchar(5)` | YES | - | - |  |
| `CLIENT` | `char(7)` | YES | - | - |  |
| `FARM` | `varchar(7)` | YES | - | - |  |
| `ORCHARD` | `char(15)` | YES | - | - |  |
| `IN_DATE_TIME` | `datetime` | YES | - | - |  |
| `SALE_NUMBER` | `int` | YES | - | - |  |
| `RUN_NUMBER` | `int` | YES | - | - |  |
| `COLLECT_NUMBER` | `int` | YES | - | - |  |
| `OUT_DATE_TIME` | `datetime` | YES | - | - |  |
| `BIN_TYPE` | `varchar(5)` | YES | - | - |  |
| `BIN_BRAND` | `varchar(5)` | YES | - | - |  |
| `IN_WEIGHT` | `decimal(11,2)` | YES | - | - |  |
| `OUT_WEIGHT` | `decimal(11,2)` | YES | - | - |  |
| `PACKHOUSE` | `varchar(5)` | YES | - | - |  |
| `STOCK_POOL` | `char(1)` | YES | - | - |  |
| `DEGREENING_ROOM` | `varchar(5)` | YES | - | - |  |
| `IN_WEEK` | `smallint` | YES | - | - |  |
| `OUT_WEEK` | `smallint` | YES | - | - |  |
| `COMPLEX_TYPE` | `char(1)` | YES | - | - |  |
| `COMPLEX_CODE` | `varchar(5)` | YES | - | - |  |
| `TRANS_DATE_TIME` | `datetime` | YES | - | - |  |
| `TRANS_USER` | `char(7)` | YES | - | - |  |
| `GRADE` | `char(5)` | YES | - | - |  |
| `SIZE_COUNT` | `char(5)` | YES | - | - |  |
| `TRANSFER_NO` | `int` | YES | - | - |  |
| `PAYMENT_NUMBER` | `int` | YES | - | - |  |
| `LOAD_ID` | `int` | YES | - | - |  |
| `ORGZN` | `char(2)` | YES | - | - |  |
| `STORE` | `char(5)` | YES | - | - |  |
| `BAY` | `char(2)` | YES | - | - |  |
| `DEST_LOCN` | `char(7)` | YES | - | - |  |
| `PROCESSED` | `char(7)` | YES | - | - |  |
| `ACCOUNT` | `char(5)` | YES | - | - |  |
| `FOR_ACCOUNT` | `char(5)` | YES | - | - |  |
| `SUB_POOL` | `char(10)` | YES | - | - |  |
| `QUALITY_ID` | `char(10)` | YES | - | - |  |
| `ROW` | `char(5)` | YES | - | - |  |
| `BROKER_COLLECTION_NUMBER` | `int` | YES | - | - |  |
| `OWNERSHIP_CHANGE_NUMBER` | `int` | YES | - | - |  |
| `DEFERRED_REBIN` | `char(1)` | YES | - | - |  |
| `DEFERRED_PACKING` | `char(1)` | YES | - | - |  |
| `PARENT_RUN_NO` | `int` | YES | - | - |  |
| `ATMOSPHERE` | `char(5)` | YES | - | - |  |
| `FRUIT_CONDITION` | `char(5)` | YES | - | - |  |
| `DELIVERY_RIGHTS` | `int` | YES | - | - |  |
| `ORIG_OUT_TYPE` | `char(1)` | YES | - | - |  |
| `ORIG_OUT_NUMBER` | `int` | YES | - | - |  |
| `SCAN_USER` | `char(7)` | YES | - | - |  |
| `SCAN_DATE` | `datetime` | YES | - | - |  |
| `SCAN_TYPE` | `char(20)` | YES | - | - |  |
| `PREGRADE_NUMBER` | `int` | YES | - | - |  |
| `PRESORT_RUN_NO` | `int` | YES | - | - |  |
| `BROKERQUOTANUMBER` | `int` | YES | - | - |  |
| `PICK_DATE` | `datetime` | YES | - | - |  |
| `DEGREEN_HOURS` | `char(20)` | YES | - | - |  |
| `PRESORTER_EXIT` | `char(20)` | YES | - | - |  |
| `PRESORT_LOT_NO` | `char(30)` | YES | - | - |  |
| `DEGREEN_START` | `datetime` | YES | - | - |  |
| `DEGREEN_DURATION` | `int` | YES | - | - |  |
| `EXPECTED_GAS_OFF` | `datetime` | YES | - | - |  |
| `PRE_CS_SP` | `char(1)` | YES | - | - |  |
| `EXPERIMENTAL_BIN` | `char(1)` | YES | - | - |  |
| `SAMPLE_BIN` | `char(1)` | YES | - | - |  |
| `POOL_VARIETY` | `char(3)` | YES | - | - |  |
| `BIN_TICKET_PRINT_STATUS` | `char(1)` | YES | - | - |  |
| `GPS_LAT` | `decimal(11,7)` | YES | - | - |  |
| `GPS_LONG` | `decimal(11,7)` | YES | - | - |  |
| `PP_BIN_REGISTER_ID` | `int` | NO | - | - |  |
| `SYNC_STATUS` | `tinyint` | YES | - | - |  |
| `SYNC_DATE` | `datetime` | YES | - | - |  |
| `PICK_TEAM` | `char(10)` | YES | - | - |  |
| `TERM_CODE` | `char(4)` | YES | - | - |  |
| `PICK_CODE` | `char(2)` | YES | - | - |  |
| `TRAY_CONFIG` | `char(20)` | YES | - | - |  |
| `WRITEOFF_NUMBER` | `int` | YES | - | - |  |
| `BATCH_NO` | `char(20)` | YES | - | - |  |
| `ORIGINAL_FARM` | `char(7)` | YES | - | - |  |
| `ORIGINAL_GROWER` | `char(5)` | YES | - | - |  |
| `ASSET_ID` | `char(24)` | YES | - | - |  |
| `SEQ_NO` | `int` | NO | PT_PP_BINRG_bin_number (2) | - |  |
| `IS_FULL` | `char(1)` | YES | - | - |  |
| `DEL_VAR` | `char(20)` | YES | - | - |  |
| `MATURITY` | `char(5)` | YES | - | - |  |
| `GROWER_ID` | `int` | YES | - | - |  |
| `DRENCH` | `char(1)` | YES | - | - |  |
| `BUILD_UP` | `char(1)` | YES | - | - |  |
| `ORIGINAL_BIN` | `char(18)` | YES | - | - |  |
| `FIRST_TIME_ORCHARD_DELIVERED` | `tinyint` | YES | - | - |  |
| `FMS_ORCHARD_STATUS` | `char(8)` | YES | - | - |  |
| `PRINCIPAL_PRODUCER` | `char(7)` | YES | - | - |  |
| `DEFAULT_BIN_GRADE` | `char(5)` | YES | - | - |  |

Primary key: `BINNUMBER`, `SEQ_NO`. Foreign keys declared on this table: none in inspected database metadata. Extended-property column comments: none found.
#### `PaltrackRF2024.dbo.pp_run_header`

| Column | SQL type | Nullable | Primary key | Foreign key | Documented comment |
|---|---|---:|---|---|---|
| `RUN_NUMBER` | `int` | YES | - | - |  |
| `START_DATE_TIME` | `datetime` | YES | - | - |  |
| `END_DATE_TIME` | `datetime` | YES | - | - |  |
| `COMMODITY` | `char(2)` | YES | - | - |  |
| `TIPPED_VARIETY` | `char(3)` | YES | - | - |  |
| `PACKED_VARIETY` | `char(3)` | YES | - | - |  |
| `TIPPED_GRADE` | `varchar(5)` | YES | - | - |  |
| `POOL` | `varchar(5)` | YES | - | - |  |
| `FARM` | `varchar(7)` | YES | - | - |  |
| `SEASON` | `char(4)` | YES | - | - |  |
| `RUN_TYPE` | `char(1)` | YES | - | - |  |
| `RUN_STATUS` | `char(1)` | YES | - | - |  |
| `COMPLEX_CODE` | `varchar(5)` | YES | - | - |  |
| `TRANS_DATE_TIME` | `datetime` | YES | - | - |  |
| `TRANS_USER` | `char(7)` | YES | - | - |  |
| `PACK_LINE` | `varchar(10)` | YES | - | - |  |
| `AGENT` | `char(2)` | YES | - | - |  |
| `BINS_TIPPED` | `int` | YES | - | - |  |
| `BINS_REBINNED` | `int` | YES | - | - |  |
| `CARTONS_TIPPED` | `int` | YES | - | - |  |
| `MEOTRIN` | `char(1)` | YES | - | - |  |
| `ACAROL` | `char(1)` | YES | - | - |  |
| `CYPERMETHRIN` | `char(1)` | YES | - | - |  |
| `TIP_MULTI_PUC` | `char(1)` | YES | - | - |  |
| `RUN_HEADER_ID` | `int` | NO | PT_PP_RH_key_run_id (1) | - |  |
| `CLIENT` | `char(7)` | YES | - | - |  |
| `KGS_REBINNED` | `decimal(11,2)` | YES | - | - |  |
| `ORCHARD` | `char(15)` | YES | - | - |  |
| `SCALEUSED` | `char(1)` | YES | - | - |  |
| `BATCH_NO` | `char(20)` | YES | - | - |  |
| `LINE_NO` | `char(7)` | YES | - | - |  |
| `VAR_GRP` | `char(2)` | YES | - | - |  |
| `REBINS_TIPPED` | `int` | YES | - | - |  |
| `CONTACTCODE` | `char(10)` | YES | - | - |  |
| `DIFFICULTPACKING` | `char(1)` | YES | - | - |  |
| `SIMPACKING` | `char(1)` | YES | - | - |  |
| `PACKOUTFAXED` | `char(1)` | YES | - | - |  |
| `PROVISIONALFAXED` | `char(20)` | YES | - | - |  |
| `SERVICECODE` | `char(5)` | YES | - | - |  |
| `DEST_LOCN` | `char(7)` | YES | - | - |  |
| `ACCOUNT_NO` | `char(5)` | YES | - | - |  |
| `FOR_ACCOUNT_NO` | `char(5)` | YES | - | - |  |
| `SHIFTCODE` | `char(5)` | YES | - | - |  |
| `SHIFTSTARTDATETIME` | `datetime` | YES | - | - |  |
| `REPACK_LOCN` | `char(10)` | YES | - | - |  |
| `GRADE1PACKOUT` | `decimal(5,2)` | YES | - | - |  |
| `GRADE2PACKOUT` | `decimal(5,2)` | YES | - | - |  |
| `GRADE3PACKOUT` | `decimal(5,2)` | YES | - | - |  |
| `GRADEUGPACKOUT` | `decimal(5,2)` | YES | - | - |  |
| `OFSPERC` | `decimal(5,2)` | YES | - | - |  |
| `REJPERC` | `decimal(5,2)` | YES | - | - |  |
| `KGOFS` | `decimal(9,2)` | YES | - | - |  |
| `KGREJ` | `decimal(9,2)` | YES | - | - |  |
| `KGTIPPED` | `decimal(11,2)` | YES | - | - |  |
| `REBIN_GRADE` | `char(5)` | YES | - | - |  |
| `ALLOWACTIVEWITHBINSTIPPED` | `char(1)` | YES | - | - |  |
| `COLDWARM` | `char(1)` | YES | - | - |  |
| `SCALE_LINK` | `int` | YES | - | - |  |
| `DEFERRED_REBINS` | `char(1)` | YES | - | - |  |
| `DEFERRED_PACKING` | `char(1)` | YES | - | - |  |
| `CREATE_DATE_TIME` | `datetime` | YES | - | - |  |
| `RUN_ACTIVATED` | `char(1)` | YES | - | - |  |
| `PRESORTER_LOT_NO` | `char(255)` | YES | - | - |  |
| `PRESORTER_EXPORTED` | `char(1)` | YES | - | - |  |
| `PRESORTER_ORDER_NO` | `char(255)` | YES | - | - |  |
| `BIN_QTY_TO_TIP` | `int` | YES | - | - |  |
| `ORIGINAL_RUN_NUMBER` | `int` | YES | - | - |  |
| `PICK_DATE` | `datetime` | YES | - | - |  |
| `TCDOCUMENTEXPORTEDTOAX` | `tinyint` | YES | - | - |  |
| `RFDOCUMENTEXPORTEDTOAX` | `tinyint` | YES | - | - |  |
| `PHC` | `char(7)` | YES | - | - |  |
| `LINKED_FLAG` | `char(1)` | YES | - | - |  |
| `LINKED_RUN` | `int` | YES | - | - |  |
| `FMS_ORCHARD_STATUS` | `char(6)` | YES | - | - |  |
| `ACTIVE_FOR_TIPPING` | `char(1)` | YES | - | - |  |
| `TERM_CODE` | `char(4)` | YES | - | - |  |
| `PICK_CODE` | `char(2)` | YES | - | - |  |
| `SYNC_STATUS` | `tinyint` | YES | - | - |  |
| `SYNC_DATE` | `datetime` | YES | - | - |  |
| `DEL_VAR` | `char(20)` | YES | - | - |  |
| `BIN_TYPE` | `char(5)` | YES | - | - |  |
| `KGS_PACKED` | `decimal(11,2)` | YES | - | - |  |
| `PACKOUT_VARIANCE` | `decimal(7,2)` | YES | - | - |  |
| `REFERENCE_NUMBER` | `char(20)` | YES | - | - |  |
| `ALL_DISPATCHED` | `tinyint` | YES | - | - |  |
| `TARG_MKT` | `char(2)` | YES | - | - |  |
| `PRE_TREATMENT` | `char(20)` | YES | - | - |  |
| `SPECIAL_MARKET` | `char(1)` | YES | - | - |  |
| `BTM` | `char(1)` | YES | - | - |  |
| `VERSION` | `int` | YES | - | - |  |
| `LOCAL_MARKET_PUC` | `char(7)` | YES | - | - |  |

Primary key: `RUN_HEADER_ID`. Foreign keys declared on this table: none in inspected database metadata. Extended-property column comments: none found.
#### `PaltrackRF2025.dbo.pp_bin_register`

| Column | SQL type | Nullable | Primary key | Foreign key | Documented comment |
|---|---|---:|---|---|---|
| `BINNUMBER` | `char(18)` | NO | PT_PP_BINRG_bin_number (1) | - |  |
| `SEASON` | `char(4)` | YES | - | - |  |
| `IN_TYPE` | `char(1)` | YES | - | - |  |
| `IN_NUMBER` | `int` | YES | - | - |  |
| `COMMODITY` | `char(2)` | YES | - | - |  |
| `VAR_GRP` | `char(2)` | YES | - | - |  |
| `VARIETY` | `char(3)` | YES | - | - |  |
| `POOL` | `varchar(5)` | YES | - | - |  |
| `CLIENT` | `char(7)` | YES | - | - |  |
| `FARM` | `varchar(7)` | YES | - | - |  |
| `ORCHARD` | `char(15)` | YES | - | - |  |
| `IN_DATE_TIME` | `datetime` | YES | - | - |  |
| `SALE_NUMBER` | `int` | YES | - | - |  |
| `RUN_NUMBER` | `int` | YES | - | - |  |
| `COLLECT_NUMBER` | `int` | YES | - | - |  |
| `OUT_DATE_TIME` | `datetime` | YES | - | - |  |
| `BIN_TYPE` | `varchar(5)` | YES | - | - |  |
| `BIN_BRAND` | `varchar(5)` | YES | - | - |  |
| `IN_WEIGHT` | `decimal(11,2)` | YES | - | - |  |
| `OUT_WEIGHT` | `decimal(11,2)` | YES | - | - |  |
| `PACKHOUSE` | `varchar(5)` | YES | - | - |  |
| `STOCK_POOL` | `char(1)` | YES | - | - |  |
| `DEGREENING_ROOM` | `varchar(5)` | YES | - | - |  |
| `IN_WEEK` | `smallint` | YES | - | - |  |
| `OUT_WEEK` | `smallint` | YES | - | - |  |
| `COMPLEX_TYPE` | `char(1)` | YES | - | - |  |
| `COMPLEX_CODE` | `varchar(5)` | YES | - | - |  |
| `TRANS_DATE_TIME` | `datetime` | YES | - | - |  |
| `TRANS_USER` | `char(7)` | YES | - | - |  |
| `GRADE` | `char(5)` | YES | - | - |  |
| `SIZE_COUNT` | `char(5)` | YES | - | - |  |
| `TRANSFER_NO` | `int` | YES | - | - |  |
| `PAYMENT_NUMBER` | `int` | YES | - | - |  |
| `LOAD_ID` | `int` | YES | - | - |  |
| `ORGZN` | `char(2)` | YES | - | - |  |
| `STORE` | `char(5)` | YES | - | - |  |
| `BAY` | `char(2)` | YES | - | - |  |
| `DEST_LOCN` | `char(7)` | YES | - | - |  |
| `PROCESSED` | `char(7)` | YES | - | - |  |
| `ACCOUNT` | `char(5)` | YES | - | - |  |
| `FOR_ACCOUNT` | `char(5)` | YES | - | - |  |
| `SUB_POOL` | `char(10)` | YES | - | - |  |
| `QUALITY_ID` | `char(10)` | YES | - | - |  |
| `ROW` | `char(5)` | YES | - | - |  |
| `BROKER_COLLECTION_NUMBER` | `int` | YES | - | - |  |
| `OWNERSHIP_CHANGE_NUMBER` | `int` | YES | - | - |  |
| `DEFERRED_REBIN` | `char(1)` | YES | - | - |  |
| `DEFERRED_PACKING` | `char(1)` | YES | - | - |  |
| `PARENT_RUN_NO` | `int` | YES | - | - |  |
| `ATMOSPHERE` | `char(5)` | YES | - | - |  |
| `FRUIT_CONDITION` | `char(5)` | YES | - | - |  |
| `DELIVERY_RIGHTS` | `int` | YES | - | - |  |
| `ORIG_OUT_TYPE` | `char(1)` | YES | - | - |  |
| `ORIG_OUT_NUMBER` | `int` | YES | - | - |  |
| `SCAN_USER` | `char(7)` | YES | - | - |  |
| `SCAN_DATE` | `datetime` | YES | - | - |  |
| `SCAN_TYPE` | `char(20)` | YES | - | - |  |
| `PREGRADE_NUMBER` | `int` | YES | - | - |  |
| `PRESORT_RUN_NO` | `int` | YES | - | - |  |
| `BROKERQUOTANUMBER` | `int` | YES | - | - |  |
| `PICK_DATE` | `datetime` | YES | - | - |  |
| `DEGREEN_HOURS` | `char(20)` | YES | - | - |  |
| `PRESORTER_EXIT` | `char(20)` | YES | - | - |  |
| `PRESORT_LOT_NO` | `char(30)` | YES | - | - |  |
| `DEGREEN_START` | `datetime` | YES | - | - |  |
| `DEGREEN_DURATION` | `int` | YES | - | - |  |
| `EXPECTED_GAS_OFF` | `datetime` | YES | - | - |  |
| `PRE_CS_SP` | `char(1)` | YES | - | - |  |
| `EXPERIMENTAL_BIN` | `char(1)` | YES | - | - |  |
| `SAMPLE_BIN` | `char(1)` | YES | - | - |  |
| `POOL_VARIETY` | `char(3)` | YES | - | - |  |
| `BIN_TICKET_PRINT_STATUS` | `char(1)` | YES | - | - |  |
| `GPS_LAT` | `decimal(11,7)` | YES | - | - |  |
| `GPS_LONG` | `decimal(11,7)` | YES | - | - |  |
| `PP_BIN_REGISTER_ID` | `int` | NO | - | - |  |
| `SYNC_STATUS` | `tinyint` | YES | - | - |  |
| `SYNC_DATE` | `datetime` | YES | - | - |  |
| `PICK_TEAM` | `char(10)` | YES | - | - |  |
| `TERM_CODE` | `char(4)` | YES | - | - |  |
| `PICK_CODE` | `char(2)` | YES | - | - |  |
| `TRAY_CONFIG` | `char(20)` | YES | - | - |  |
| `WRITEOFF_NUMBER` | `int` | YES | - | - |  |
| `BATCH_NO` | `char(20)` | YES | - | - |  |
| `ORIGINAL_FARM` | `char(7)` | YES | - | - |  |
| `ORIGINAL_GROWER` | `char(5)` | YES | - | - |  |
| `ASSET_ID` | `char(24)` | YES | - | - |  |
| `SEQ_NO` | `int` | NO | PT_PP_BINRG_bin_number (2) | - |  |
| `IS_FULL` | `char(1)` | YES | - | - |  |
| `DEL_VAR` | `char(20)` | YES | - | - |  |
| `MATURITY` | `char(5)` | YES | - | - |  |
| `GROWER_ID` | `int` | YES | - | - |  |
| `DRENCH` | `char(1)` | YES | - | - |  |
| `BUILD_UP` | `char(1)` | YES | - | - |  |
| `ORIGINAL_BIN` | `char(18)` | YES | - | - |  |
| `FIRST_TIME_ORCHARD_DELIVERED` | `tinyint` | YES | - | - |  |
| `FMS_ORCHARD_STATUS` | `char(8)` | YES | - | - |  |
| `PRINCIPAL_PRODUCER` | `char(7)` | YES | - | - |  |
| `DEFAULT_BIN_GRADE` | `char(5)` | YES | - | - |  |
| `ACTUAL_GAS_OFF_DATE` | `datetime` | YES | - | - |  |

Primary key: `BINNUMBER`, `SEQ_NO`. Foreign keys declared on this table: none in inspected database metadata. Extended-property column comments: none found.
#### `PaltrackRF2025.dbo.pp_run_header`

| Column | SQL type | Nullable | Primary key | Foreign key | Documented comment |
|---|---|---:|---|---|---|
| `RUN_NUMBER` | `int` | YES | - | - |  |
| `START_DATE_TIME` | `datetime` | YES | - | - |  |
| `END_DATE_TIME` | `datetime` | YES | - | - |  |
| `COMMODITY` | `char(2)` | YES | - | - |  |
| `TIPPED_VARIETY` | `char(3)` | YES | - | - |  |
| `PACKED_VARIETY` | `char(3)` | YES | - | - |  |
| `TIPPED_GRADE` | `varchar(5)` | YES | - | - |  |
| `POOL` | `varchar(5)` | YES | - | - |  |
| `FARM` | `varchar(7)` | YES | - | - |  |
| `SEASON` | `char(4)` | YES | - | - |  |
| `RUN_TYPE` | `char(1)` | YES | - | - |  |
| `RUN_STATUS` | `char(1)` | YES | - | - |  |
| `COMPLEX_CODE` | `varchar(5)` | YES | - | - |  |
| `TRANS_DATE_TIME` | `datetime` | YES | - | - |  |
| `TRANS_USER` | `char(7)` | YES | - | - |  |
| `PACK_LINE` | `varchar(10)` | YES | - | - |  |
| `AGENT` | `char(2)` | YES | - | - |  |
| `BINS_TIPPED` | `int` | YES | - | - |  |
| `BINS_REBINNED` | `int` | YES | - | - |  |
| `CARTONS_TIPPED` | `int` | YES | - | - |  |
| `MEOTRIN` | `char(1)` | YES | - | - |  |
| `ACAROL` | `char(1)` | YES | - | - |  |
| `CYPERMETHRIN` | `char(1)` | YES | - | - |  |
| `TIP_MULTI_PUC` | `char(1)` | YES | - | - |  |
| `RUN_HEADER_ID` | `int` | NO | PT_PP_RH_key_run_id (1) | - |  |
| `CLIENT` | `char(7)` | YES | - | - |  |
| `KGS_REBINNED` | `decimal(11,2)` | YES | - | - |  |
| `ORCHARD` | `char(15)` | YES | - | - |  |
| `SCALEUSED` | `char(1)` | YES | - | - |  |
| `BATCH_NO` | `char(20)` | YES | - | - |  |
| `LINE_NO` | `char(7)` | YES | - | - |  |
| `VAR_GRP` | `char(2)` | YES | - | - |  |
| `REBINS_TIPPED` | `int` | YES | - | - |  |
| `CONTACTCODE` | `char(10)` | YES | - | - |  |
| `DIFFICULTPACKING` | `char(1)` | YES | - | - |  |
| `SIMPACKING` | `char(1)` | YES | - | - |  |
| `PACKOUTFAXED` | `char(1)` | YES | - | - |  |
| `PROVISIONALFAXED` | `char(20)` | YES | - | - |  |
| `SERVICECODE` | `char(5)` | YES | - | - |  |
| `DEST_LOCN` | `char(7)` | YES | - | - |  |
| `ACCOUNT_NO` | `char(5)` | YES | - | - |  |
| `FOR_ACCOUNT_NO` | `char(5)` | YES | - | - |  |
| `SHIFTCODE` | `char(5)` | YES | - | - |  |
| `SHIFTSTARTDATETIME` | `datetime` | YES | - | - |  |
| `REPACK_LOCN` | `char(10)` | YES | - | - |  |
| `GRADE1PACKOUT` | `decimal(5,2)` | YES | - | - |  |
| `GRADE2PACKOUT` | `decimal(5,2)` | YES | - | - |  |
| `GRADE3PACKOUT` | `decimal(5,2)` | YES | - | - |  |
| `GRADEUGPACKOUT` | `decimal(5,2)` | YES | - | - |  |
| `OFSPERC` | `decimal(5,2)` | YES | - | - |  |
| `REJPERC` | `decimal(5,2)` | YES | - | - |  |
| `KGOFS` | `decimal(9,2)` | YES | - | - |  |
| `KGREJ` | `decimal(9,2)` | YES | - | - |  |
| `KGTIPPED` | `decimal(11,2)` | YES | - | - |  |
| `REBIN_GRADE` | `char(5)` | YES | - | - |  |
| `ALLOWACTIVEWITHBINSTIPPED` | `char(1)` | YES | - | - |  |
| `COLDWARM` | `char(1)` | YES | - | - |  |
| `SCALE_LINK` | `int` | YES | - | - |  |
| `DEFERRED_REBINS` | `char(1)` | YES | - | - |  |
| `DEFERRED_PACKING` | `char(1)` | YES | - | - |  |
| `CREATE_DATE_TIME` | `datetime` | YES | - | - |  |
| `RUN_ACTIVATED` | `char(1)` | YES | - | - |  |
| `PRESORTER_LOT_NO` | `char(255)` | YES | - | - |  |
| `PRESORTER_EXPORTED` | `char(1)` | YES | - | - |  |
| `PRESORTER_ORDER_NO` | `char(255)` | YES | - | - |  |
| `BIN_QTY_TO_TIP` | `int` | YES | - | - |  |
| `ORIGINAL_RUN_NUMBER` | `int` | YES | - | - |  |
| `PICK_DATE` | `datetime` | YES | - | - |  |
| `TCDOCUMENTEXPORTEDTOAX` | `tinyint` | YES | - | - |  |
| `RFDOCUMENTEXPORTEDTOAX` | `tinyint` | YES | - | - |  |
| `PHC` | `char(7)` | YES | - | - |  |
| `LINKED_FLAG` | `char(1)` | YES | - | - |  |
| `LINKED_RUN` | `int` | YES | - | - |  |
| `FMS_ORCHARD_STATUS` | `char(6)` | YES | - | - |  |
| `ACTIVE_FOR_TIPPING` | `char(1)` | YES | - | - |  |
| `TERM_CODE` | `char(4)` | YES | - | - |  |
| `PICK_CODE` | `char(2)` | YES | - | - |  |
| `SYNC_STATUS` | `tinyint` | YES | - | - |  |
| `SYNC_DATE` | `datetime` | YES | - | - |  |
| `DEL_VAR` | `char(20)` | YES | - | - |  |
| `BIN_TYPE` | `char(5)` | YES | - | - |  |
| `KGS_PACKED` | `decimal(11,2)` | YES | - | - |  |
| `PACKOUT_VARIANCE` | `decimal(7,2)` | YES | - | - |  |
| `REFERENCE_NUMBER` | `char(20)` | YES | - | - |  |
| `ALL_DISPATCHED` | `tinyint` | YES | - | - |  |
| `TARG_MKT` | `char(2)` | YES | - | - |  |
| `PRE_TREATMENT` | `char(20)` | YES | - | - |  |
| `SPECIAL_MARKET` | `char(1)` | YES | - | - |  |
| `BTM` | `char(1)` | YES | - | - |  |
| `VERSION` | `int` | YES | - | - |  |
| `LOCAL_MARKET_PUC` | `char(7)` | YES | - | - |  |

Primary key: `RUN_HEADER_ID`. Foreign keys declared on this table: none in inspected database metadata. Extended-property column comments: none found.
#### `PaltrackRF.dbo.pp_bin_register`

| Column | SQL type | Nullable | Primary key | Foreign key | Documented comment |
|---|---|---:|---|---|---|
| `BINNUMBER` | `char(18)` | NO | PT_PP_BINRG_bin_number (1) | - |  |
| `SEASON` | `char(4)` | YES | - | - |  |
| `IN_TYPE` | `char(1)` | YES | - | - |  |
| `IN_NUMBER` | `int` | YES | - | - |  |
| `COMMODITY` | `char(2)` | YES | - | - |  |
| `VAR_GRP` | `char(2)` | YES | - | - |  |
| `VARIETY` | `char(3)` | YES | - | - |  |
| `POOL` | `varchar(5)` | YES | - | - |  |
| `CLIENT` | `char(7)` | YES | - | - |  |
| `FARM` | `varchar(7)` | YES | - | - |  |
| `ORCHARD` | `char(15)` | YES | - | - |  |
| `IN_DATE_TIME` | `datetime` | YES | - | - |  |
| `SALE_NUMBER` | `int` | YES | - | - |  |
| `RUN_NUMBER` | `int` | YES | - | - |  |
| `COLLECT_NUMBER` | `int` | YES | - | - |  |
| `OUT_DATE_TIME` | `datetime` | YES | - | - |  |
| `BIN_TYPE` | `varchar(5)` | YES | - | - |  |
| `BIN_BRAND` | `varchar(5)` | YES | - | - |  |
| `IN_WEIGHT` | `decimal(11,2)` | YES | - | - |  |
| `OUT_WEIGHT` | `decimal(11,2)` | YES | - | - |  |
| `PACKHOUSE` | `varchar(5)` | YES | - | - |  |
| `STOCK_POOL` | `char(1)` | YES | - | - |  |
| `DEGREENING_ROOM` | `varchar(5)` | YES | - | - |  |
| `IN_WEEK` | `smallint` | YES | - | - |  |
| `OUT_WEEK` | `smallint` | YES | - | - |  |
| `COMPLEX_TYPE` | `char(1)` | YES | - | - |  |
| `COMPLEX_CODE` | `varchar(5)` | YES | - | - |  |
| `TRANS_DATE_TIME` | `datetime` | YES | - | - |  |
| `TRANS_USER` | `char(7)` | YES | - | - |  |
| `GRADE` | `char(5)` | YES | - | - |  |
| `SIZE_COUNT` | `char(5)` | YES | - | - |  |
| `TRANSFER_NO` | `int` | YES | - | - |  |
| `PAYMENT_NUMBER` | `int` | YES | - | - |  |
| `LOAD_ID` | `int` | YES | - | - |  |
| `ORGZN` | `char(2)` | YES | - | - |  |
| `STORE` | `char(5)` | YES | - | - |  |
| `BAY` | `char(2)` | YES | - | - |  |
| `DEST_LOCN` | `char(7)` | YES | - | - |  |
| `PROCESSED` | `char(7)` | YES | - | - |  |
| `ACCOUNT` | `char(5)` | YES | - | - |  |
| `FOR_ACCOUNT` | `char(5)` | YES | - | - |  |
| `SUB_POOL` | `char(10)` | YES | - | - |  |
| `QUALITY_ID` | `char(10)` | YES | - | - |  |
| `ROW` | `char(5)` | YES | - | - |  |
| `BROKER_COLLECTION_NUMBER` | `int` | YES | - | - |  |
| `OWNERSHIP_CHANGE_NUMBER` | `int` | YES | - | - |  |
| `DEFERRED_REBIN` | `char(1)` | YES | - | - |  |
| `DEFERRED_PACKING` | `char(1)` | YES | - | - |  |
| `PARENT_RUN_NO` | `int` | YES | - | - |  |
| `ATMOSPHERE` | `char(5)` | YES | - | - |  |
| `FRUIT_CONDITION` | `char(5)` | YES | - | - |  |
| `DELIVERY_RIGHTS` | `int` | YES | - | - |  |
| `ORIG_OUT_TYPE` | `char(1)` | YES | - | - |  |
| `ORIG_OUT_NUMBER` | `int` | YES | - | - |  |
| `SCAN_USER` | `char(7)` | YES | - | - |  |
| `SCAN_DATE` | `datetime` | YES | - | - |  |
| `SCAN_TYPE` | `char(20)` | YES | - | - |  |
| `PREGRADE_NUMBER` | `int` | YES | - | - |  |
| `PRESORT_RUN_NO` | `int` | YES | - | - |  |
| `BROKERQUOTANUMBER` | `int` | YES | - | - |  |
| `PICK_DATE` | `datetime` | YES | - | - |  |
| `DEGREEN_HOURS` | `char(20)` | YES | - | - |  |
| `PRESORTER_EXIT` | `char(20)` | YES | - | - |  |
| `PRESORT_LOT_NO` | `char(30)` | YES | - | - |  |
| `DEGREEN_START` | `datetime` | YES | - | - |  |
| `DEGREEN_DURATION` | `int` | YES | - | - |  |
| `EXPECTED_GAS_OFF` | `datetime` | YES | - | - |  |
| `PRE_CS_SP` | `char(1)` | YES | - | - |  |
| `EXPERIMENTAL_BIN` | `char(1)` | YES | - | - |  |
| `SAMPLE_BIN` | `char(1)` | YES | - | - |  |
| `POOL_VARIETY` | `char(3)` | YES | - | - |  |
| `BIN_TICKET_PRINT_STATUS` | `char(1)` | YES | - | - |  |
| `GPS_LAT` | `decimal(11,7)` | YES | - | - |  |
| `GPS_LONG` | `decimal(11,7)` | YES | - | - |  |
| `PP_BIN_REGISTER_ID` | `int` | NO | - | - |  |
| `SYNC_STATUS` | `tinyint` | YES | - | - |  |
| `SYNC_DATE` | `datetime` | YES | - | - |  |
| `PICK_TEAM` | `char(10)` | YES | - | - |  |
| `TERM_CODE` | `char(4)` | YES | - | - |  |
| `PICK_CODE` | `char(2)` | YES | - | - |  |
| `TRAY_CONFIG` | `char(20)` | YES | - | - |  |
| `WRITEOFF_NUMBER` | `int` | YES | - | - |  |
| `BATCH_NO` | `char(20)` | YES | - | - |  |
| `ORIGINAL_FARM` | `char(7)` | YES | - | - |  |
| `ORIGINAL_GROWER` | `char(5)` | YES | - | - |  |
| `ASSET_ID` | `char(24)` | YES | - | - |  |
| `SEQ_NO` | `int` | NO | PT_PP_BINRG_bin_number (2) | - |  |
| `IS_FULL` | `char(1)` | YES | - | - |  |
| `DEL_VAR` | `char(20)` | YES | - | - |  |
| `MATURITY` | `char(5)` | YES | - | - |  |
| `GROWER_ID` | `int` | YES | - | - |  |
| `DRENCH` | `char(1)` | YES | - | - |  |
| `BUILD_UP` | `char(1)` | YES | - | - |  |
| `ORIGINAL_BIN` | `char(18)` | YES | - | - |  |
| `FIRST_TIME_ORCHARD_DELIVERED` | `tinyint` | YES | - | - |  |
| `FMS_ORCHARD_STATUS` | `char(8)` | YES | - | - |  |
| `PRINCIPAL_PRODUCER` | `char(7)` | YES | - | - |  |
| `DEFAULT_BIN_GRADE` | `char(5)` | YES | - | - |  |
| `ACTUAL_GAS_OFF_DATE` | `datetime` | YES | - | - |  |

Primary key: `BINNUMBER`, `SEQ_NO`. Foreign keys declared on this table: none in inspected database metadata. Extended-property column comments: none found.
#### `PaltrackRF.dbo.pp_run_header`

| Column | SQL type | Nullable | Primary key | Foreign key | Documented comment |
|---|---|---:|---|---|---|
| `RUN_NUMBER` | `int` | YES | - | - |  |
| `START_DATE_TIME` | `datetime` | YES | - | - |  |
| `END_DATE_TIME` | `datetime` | YES | - | - |  |
| `COMMODITY` | `char(2)` | YES | - | - |  |
| `TIPPED_VARIETY` | `char(3)` | YES | - | - |  |
| `PACKED_VARIETY` | `char(3)` | YES | - | - |  |
| `TIPPED_GRADE` | `varchar(5)` | YES | - | - |  |
| `POOL` | `varchar(5)` | YES | - | - |  |
| `FARM` | `varchar(7)` | YES | - | - |  |
| `SEASON` | `char(4)` | YES | - | - |  |
| `RUN_TYPE` | `char(1)` | YES | - | - |  |
| `RUN_STATUS` | `char(1)` | YES | - | - |  |
| `COMPLEX_CODE` | `varchar(5)` | YES | - | - |  |
| `TRANS_DATE_TIME` | `datetime` | YES | - | - |  |
| `TRANS_USER` | `char(7)` | YES | - | - |  |
| `PACK_LINE` | `varchar(10)` | YES | - | - |  |
| `AGENT` | `char(2)` | YES | - | - |  |
| `BINS_TIPPED` | `int` | YES | - | - |  |
| `BINS_REBINNED` | `int` | YES | - | - |  |
| `CARTONS_TIPPED` | `int` | YES | - | - |  |
| `MEOTRIN` | `char(1)` | YES | - | - |  |
| `ACAROL` | `char(1)` | YES | - | - |  |
| `CYPERMETHRIN` | `char(1)` | YES | - | - |  |
| `TIP_MULTI_PUC` | `char(1)` | YES | - | - |  |
| `RUN_HEADER_ID` | `int` | NO | PT_PP_RH_key_run_id (1) | - |  |
| `CLIENT` | `char(7)` | YES | - | - |  |
| `KGS_REBINNED` | `decimal(11,2)` | YES | - | - |  |
| `ORCHARD` | `char(15)` | YES | - | - |  |
| `SCALEUSED` | `char(1)` | YES | - | - |  |
| `BATCH_NO` | `char(20)` | YES | - | - |  |
| `LINE_NO` | `char(7)` | YES | - | - |  |
| `VAR_GRP` | `char(2)` | YES | - | - |  |
| `REBINS_TIPPED` | `int` | YES | - | - |  |
| `CONTACTCODE` | `char(10)` | YES | - | - |  |
| `DIFFICULTPACKING` | `char(1)` | YES | - | - |  |
| `SIMPACKING` | `char(1)` | YES | - | - |  |
| `PACKOUTFAXED` | `char(1)` | YES | - | - |  |
| `PROVISIONALFAXED` | `char(20)` | YES | - | - |  |
| `SERVICECODE` | `char(5)` | YES | - | - |  |
| `DEST_LOCN` | `char(7)` | YES | - | - |  |
| `ACCOUNT_NO` | `char(5)` | YES | - | - |  |
| `FOR_ACCOUNT_NO` | `char(5)` | YES | - | - |  |
| `SHIFTCODE` | `char(5)` | YES | - | - |  |
| `SHIFTSTARTDATETIME` | `datetime` | YES | - | - |  |
| `REPACK_LOCN` | `char(10)` | YES | - | - |  |
| `GRADE1PACKOUT` | `decimal(5,2)` | YES | - | - |  |
| `GRADE2PACKOUT` | `decimal(5,2)` | YES | - | - |  |
| `GRADE3PACKOUT` | `decimal(5,2)` | YES | - | - |  |
| `GRADEUGPACKOUT` | `decimal(5,2)` | YES | - | - |  |
| `OFSPERC` | `decimal(5,2)` | YES | - | - |  |
| `REJPERC` | `decimal(5,2)` | YES | - | - |  |
| `KGOFS` | `decimal(9,2)` | YES | - | - |  |
| `KGREJ` | `decimal(9,2)` | YES | - | - |  |
| `KGTIPPED` | `decimal(11,2)` | YES | - | - |  |
| `REBIN_GRADE` | `char(5)` | YES | - | - |  |
| `ALLOWACTIVEWITHBINSTIPPED` | `char(1)` | YES | - | - |  |
| `COLDWARM` | `char(1)` | YES | - | - |  |
| `SCALE_LINK` | `int` | YES | - | - |  |
| `DEFERRED_REBINS` | `char(1)` | YES | - | - |  |
| `DEFERRED_PACKING` | `char(1)` | YES | - | - |  |
| `CREATE_DATE_TIME` | `datetime` | YES | - | - |  |
| `RUN_ACTIVATED` | `char(1)` | YES | - | - |  |
| `PRESORTER_LOT_NO` | `char(255)` | YES | - | - |  |
| `PRESORTER_EXPORTED` | `char(1)` | YES | - | - |  |
| `PRESORTER_ORDER_NO` | `char(255)` | YES | - | - |  |
| `BIN_QTY_TO_TIP` | `int` | YES | - | - |  |
| `ORIGINAL_RUN_NUMBER` | `int` | YES | - | - |  |
| `PICK_DATE` | `datetime` | YES | - | - |  |
| `TCDOCUMENTEXPORTEDTOAX` | `tinyint` | YES | - | - |  |
| `RFDOCUMENTEXPORTEDTOAX` | `tinyint` | YES | - | - |  |
| `PHC` | `char(7)` | YES | - | - |  |
| `LINKED_FLAG` | `char(1)` | YES | - | - |  |
| `LINKED_RUN` | `int` | YES | - | - |  |
| `FMS_ORCHARD_STATUS` | `char(6)` | YES | - | - |  |
| `ACTIVE_FOR_TIPPING` | `char(1)` | YES | - | - |  |
| `TERM_CODE` | `char(4)` | YES | - | - |  |
| `PICK_CODE` | `char(2)` | YES | - | - |  |
| `SYNC_STATUS` | `tinyint` | YES | - | - |  |
| `SYNC_DATE` | `datetime` | YES | - | - |  |
| `DEL_VAR` | `char(20)` | YES | - | - |  |
| `BIN_TYPE` | `char(5)` | YES | - | - |  |
| `KGS_PACKED` | `decimal(11,2)` | YES | - | - |  |
| `PACKOUT_VARIANCE` | `decimal(7,2)` | YES | - | - |  |
| `REFERENCE_NUMBER` | `char(20)` | YES | - | - |  |
| `ALL_DISPATCHED` | `tinyint` | YES | - | - |  |
| `TARG_MKT` | `char(2)` | YES | - | - |  |
| `PRE_TREATMENT` | `char(20)` | YES | - | - |  |
| `SPECIAL_MARKET` | `char(1)` | YES | - | - |  |
| `BTM` | `char(1)` | YES | - | - |  |
| `VERSION` | `int` | YES | - | - |  |
| `LOCAL_MARKET_PUC` | `char(7)` | YES | - | - |  |

Primary key: `RUN_HEADER_ID`. Foreign keys declared on this table: none in inspected database metadata. Extended-property column comments: none found.

### 3. CTEs and supporting relational expressions in the deployed procedure

The names/outputs below are from the live definition retrieved from SQL Server. Projection columns are the explicit SELECT aliases. `p.*` means all columns produced by the immediately preceding CTE plus listed fields.

| CTE / expression | Definition location (live definition line) | Output columns |
|---|---:|---|
| `Projection` | 36 | Season, ProjectionDocEntry, CardCode, FatherCardCode, ProducerName, PUC, Orchard, FruitGroup, FruitCode, PlantYear, Age, TreeWidth, RowWidth, TreeCount, BIGStatus, U_Hectars, Bearing_Ha, AgeFactorPct |
| `ProjectionKeyed` | 116 | all Projection columns, Match_Key |
| `ProjectionRanked` | 138 | all ProjectionKeyed columns, ProjectionRow, ProjectionCandidates, ProjectionOwnerConflict |
| `PO` | 156 | Season, FatherCard, CardCode, Farm, PUC, Orchard, Orchard_DocEntry |
| `Delivery` | 202 | Season, Delivery_Date, Del_Number, Run_Number, Producer, Tipe, PUC, Orchard, Delivered_Packhouse, Cultivar, Variety, OGBins, OGBins_KG, Orchard_DocEntry |
| `DeliveryKeyed` | 349 | all Delivery columns, Match_Key |
| `CandidateBins` | 369 | SEASON, CLIENT, FARM, ORCHARD, PACKHOUSE |
| `TargetData` OUTER APPLY | 504 | TargetTonHa |

The deployed definition does **not** define `FinalCalc`, `TargetLookup`, or `FinalStatus`; there is no `Bins2023` CTE in the live body. The checked-in review draft has a distinct body and additional `Bins2023`, `Bins2024`, `Bins2025` CTEs. It does not define those requested CTE names either.


### 4. Repo schema scripts / migration search

- `docs/sql/views.sql` defines `dbo.vBinRegister`, `dbo.vBinRegisterDetail`, `dbo.vCurrentSensus`, and `dbo.vSolasCurrentSeason`; the deployed projection procedure reads base objects directly and does not reference these views.
- No migration or source-table DDL for the referenced GHC_SBO, GHS_FwApps/GHS_FxApps, or PaltrackRF objects was found in the repository.
- No `FruitGrpVarTarget`, `Qry_Data`, `FinalCalc`, `TargetLookup`, or `FinalStatus` object/CTE was found in either projection definition or the repository SQL scripts.
- Source object inventories were collected for the union of live and review-draft references: GHC_SBO (`@BK_FARMS`, `@BK_FARMSLINES`, `@BK_ORCHARDS`, `@VARIETY`, `OCRD`, `@SD_CONTRACTS`); GHS_FwApps (`FPS_CultivarGrp_FruitCode`, `FPS_CultivarGrp`, `Site`); GHS_FxApps (`FruitBenchmarks`); PaltrackRF2023/2024/2025 and PaltrackRF (`pp_bin_register`, `pp_run_header`).

## Part 2 - App-side schema

### TypeScript contracts, API calls, and aggregation helpers

#### `src/lib/farm-economics/types.ts`

```typescript
export type OrchardStatus =
  | "Critical"
  | "Young Orchard"
  | "Stable"
  | "Optimal"
  | "Under Production"
  | "No Delivery"
  | "No Target";

export interface OrchardRow {
  id: string;
  orchard: string;
  variety: string | null;
  age: number | null;
  totalHa: number | null;
  actualTonDelivered: number | null;
  actualTonHa: number | null;
  targetTonHa: number | null;
  pctTarget: number | null;
  status: OrchardStatus;
}

export interface ProducerOption {
  value: string;
  label: string;
}

export interface FarmEconomicsOptions {
  producers: ProducerOption[];
  seasons: string[];
  contexts: { producer: string; season: string }[];
}

export interface FarmEconomicsData {
  data: OrchardRow[];
  filterOptions: {
    pucs: string[];
    fruitGroups: string[];
    bigStatuses: string[];
  };
  warnings: string[];
}
```

#### `src/lib/types/farm-economics.ts`

```typescript
export interface OrchardSeasonalSummary {
  Season: number;
  Pad_Producer: string;
  ProducerName: string | null;
  PUC: string | null;
  Orchard: string | null;
  FruitCode: string | null;
  FruitGroup: string | null;
  Cultivar: string | null;
  Age: number | null;
  TreeCount: number | null;
  U_Hectars: number | null;
  Bins_Delivered: number | null;
  Kg_Delivered: number | null;
  Actual_Ton: number | null;
  "Actual ton/Ha": number | null;
  "Actual kg/Tree": number | null;
  "Target ton/Ha": number | null;
  "Target Ton": number | null;
  "Target kg/Tree": number | null;
  "Difference Ton": number | null;
  "Difference ton/Ha": number | null;
  "Difference kg/Tree": number | null;
  "% of Target": number | null;
  Status: string | null;
  Tree_Stages: string | null;
}
```

#### `src/app/(main)/farm-economics/report/model.ts`

```typescript
export type StatusKey = 'critical' | 'optimal' | 'stable' | 'youngBlock' | 'underProduction';

export interface ReportHeaderData {
  titleLines: string[];
  companyName: string;
  tagline: string;
  logoUrl?: string;
}

export interface FarmDetailsData {
  farm: string;
  season: string;
}

export interface KeyPerformanceOverviewData {
  totalOrchards: number;
  criticalOrchards: number;
  totalHa: number;
  totalBearingHa: number;
  totalBinsDelivered: number;
  avgTonPerHa: number;
  avgTargetTonPerHa: number;
  avgKgPerTree: number;
  avgTargetKgPerTree: number;
  percentOfTarget: number;
}

export interface StatusSummaryRow {
  status: StatusKey;
  blockCount: number;
  percentOfTotal: number;
  recommendedFocus: string;
}

export interface OrchardPerformanceRow {
  orchardNo: number;
  cultivar: string;
  totalHa: number;
  currentTonPerHa: number;
  targetTonPerHa: number;
  currentKgPerTree: number;
  targetKgPerTree: number;
  percentOfTarget: number;
  status: StatusKey;
}

export interface EconomicsReport {
  header: ReportHeaderData;
  farmDetails: FarmDetailsData;
  keyPerformanceOverview: KeyPerformanceOverviewData;
  statusSummary: StatusSummaryRow[];
  orchardPerformance: OrchardPerformanceRow[];
}
```

#### `src/app/(main)/farm-economics/report/production-model.ts`

```typescript
import type { StatusKey } from './model';

export interface ProductionIndicatorsRow {
  totalOrchards: number;
  totalHa: number;
  currentTonPerHa: number;
  targetTonPerHa: number;
  varianceTonPerHa: number;
  percentOfTarget: number;
  currentTons: number;
  targetTons: number;
  varianceTons: number;
}

export interface SeasonProductionRow extends ProductionIndicatorsRow {
  season: number;
}

export interface OrchardProductionRow extends Omit<ProductionIndicatorsRow, 'totalOrchards'> {
  orchardNo: number;
  cultivar: string;
  status: StatusKey;
}

export interface ProductionIndicatorsReport {
  keyProductionIndicators: SeasonProductionRow[];
  productionLastFourYears: SeasonProductionRow[];
  orchardProduction: OrchardProductionRow[];
}
```

#### `src/app/api/farm-economics/route.ts`

Query parameters: `options=1` or required four-digit `season`; optional `producer`, `puc`, `fruitGroup`, and `bigStatus`. The endpoint executes `dbo.stpBI_Orchard_Projection_vs_Delivery` with `@SeasonFrom` bound to `season`.

```typescript
interface ProcedureRow {
  Match_Key: string | null;
  Season: string | number | null;
  Pad_Producer: string | null;
  ProducerName: string | null;
  PUC: string | null;
  Orchard: string | null;
  FruitGroup: string | null;
  Cultivar: string | null;
  BIGStatus: string | null;
  Age: number | null;
  U_Hectars: number | null;
  Actual_Ton_Delivered: number | null;
  "Actual ton/Ha": number | null;
  "Target ton/Ha": number | null;
  "% of Target": number | null;
  Status: string | null;
  ProjectionCandidates: number | null;
  HasUnmatchedDelivery: number;
  HasProducerConflict: number;
}

const statusLabels: Record<string, OrchardStatus> = {
  "Jong Blok": "Young Orchard",
  "Geen Lewering": "No Delivery",
  "No Target": "No Target",
  Krities: "Critical",
  "Onder Produksie": "Under Production",
  Stabiel: "Stable",
  Optimaal: "Optimal",
};

function mapRow(row: ProcedureRow): OrchardRow {
  const status = row.Status && statusLabels[row.Status];
  if (!status) throw new Error(`Unexpected orchard status: ${row.Status}`);
  const percentage = numberOrNull(row["% of Target"], "% of Target");
  return {
    id: text(row.Match_Key),
    orchard: text(row.Orchard),
    variety: text(row.Cultivar) || null,
    age: numberOrNull(row.Age, "Age"),
    totalHa: numberOrNull(row.U_Hectars, "U_Hectars"),
    actualTonDelivered: numberOrNull(row.Actual_Ton_Delivered, "Actual_Ton_Delivered"),
    actualTonHa: numberOrNull(row["Actual ton/Ha"], "Actual ton/Ha"),
    targetTonHa: numberOrNull(row["Target ton/Ha"], "Target ton/Ha"),
    pctTarget: percentage === null ? null : percentage * 100,
    status,
  };
}

const result = await pool.request()
      .input("SeasonFrom", sql.Int, season)
      .execute<ProcedureRow>("dbo.stpBI_Orchard_Projection_vs_Delivery");

    if (!result.recordset.columns
```

#### `src/app/api/farm-economics/seasonal-summary/route.ts`

Query parameters: required four-digit `season`; optional `producer`. Producer accounts are restricted to their session `clientNumber`; Admin/Employee may provide a producer filter.

```typescript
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

const result = await pool.request()
      .input("Season", sql.Int, season)
      .input("ProducerFilter", sql.VarChar(50), producer || null)
      .execute("dbo.stpBI_Orchard_Seasonal_Summary");

    if (!result.recordset.columns
```

#### `src/lib/farm-economics/seasonal-client.ts`

```typescript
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
```

#### `src/lib/utils/farm-economics.ts`

```typescript
import type { OrchardSeasonalSummary } from "@/lib/types/farm-economics";

const statuses = [
  { status: "Young Block", aliases: ["Jong Blok", "Young Block", "Young Orchard"], focus: "Orchard younger than 3 years.", className: "bg-blue-100 text-blue-700" },
  { status: "Optimal", aliases: ["Optimaal", "Optimal"], focus: "Maintain strategy and monitor stability.", className: "bg-green-100 text-green-700" },
  { status: "Stable", aliases: ["Stabiel", "Stable"], focus: "Fine-tune nutrition and irrigation.", className: "bg-teal-100 text-teal-700" },
  { status: "Under Production", aliases: ["Onder Produksie", "Under Production"], focus: "Set strategy, nutrition and pruning.", className: "bg-purple-100 text-purple-700" },
  { status: "Critical", aliases: ["Krities", "Critical"], focus: "Soil analysis, root health, irrigation, pruning and cultivar-related issues.", className: "bg-red-100 text-red-700" },
] as const;

export function seasonalStatus(value: string | null) {
  const label = value?.trim() ?? "";
  const known = statuses.find((item) => item.aliases.some((alias) => alias.toLowerCase() === label.toLowerCase()));
  if (known) return known;
  if (label.toLowerCase() === "geen lewering" || label.toLowerCase() === "no delivery") {
    return { status: "No Delivery", focus: "No recommendation available.", className: "bg-amber-100 text-amber-700" };
  }
  return { status: label || "Unknown", focus: "No recommendation available.", className: "bg-gray-100 text-gray-700" };
}

type NumericField = "U_Hectars" | "Bins_Delivered" | "Actual ton/Ha" | "Target ton/Ha" | "Actual kg/Tree" | "Target kg/Tree" | "Actual_Ton" | "Target Ton";

function sumSeasonalField(data: OrchardSeasonalSummary[], field: NumericField): number | null {
  let total = 0;
  for (const row of data) {
    const value = row[field];
    if (value === null) return null;
    if (!Number.isFinite(value)) throw new Error(`Invalid numeric field: ${field}`);
    total += value;
  }
  return total;
}

function averageSeasonalField(data: OrchardSeasonalSummary[], field: NumericField): number | null {
  const total = sumSeasonalField(data, field);
  return total === null ? null : data.length ? total / data.length : 0;
}

export function calculateSeasonalKPIs(data: OrchardSeasonalSummary[]) {
  const totalOrchards = data.length;
  const sum = (field: NumericField) => sumSeasonalField(data, field);
  const average = (field: NumericField) => averageSeasonalField(data, field);
  const totalHa = sum("U_Hectars");
  const avgTonHa = average("Actual ton/Ha");
  const avgTargetTonHa = average("Target ton/Ha");
  return {
    totalOrchards,
    criticalOrchards: data.filter((row) => seasonalStatus(row.Status).status === "Critical").length,
    totalHa,
    totalBearingHa: totalHa,
    totalBinsDelivered: sum("Bins_Delivered"),
    avgTonHa,
    avgTargetTonHa,
    avgKgTree: average("Actual kg/Tree"),
    avgTargetKgTree: average("Target kg/Tree"),
    percentTarget: avgTonHa === null || avgTargetTonHa === null ? null : avgTargetTonHa === 0 ? 0 : (avgTonHa / avgTargetTonHa) * 100,
  };
}

export function calculateProductionKPIs(data: OrchardSeasonalSummary[]) {
  const hasMissingIdentity = data.some((row) => !row.Pad_Producer.trim() || !row.PUC?.trim() || !row.Orchard?.trim());
  const totalOrchards = hasMissingIdentity ? null : new Set(
    data.map((row) => JSON.stringify([row.Pad_Producer.trim(), row.PUC?.trim(), row.Orchard?.trim()]))
  ).size;
  const currentTonHa = averageSeasonalField(data, "Actual ton/Ha");
  const targetTonHa = averageSeasonalField(data, "Target ton/Ha");
  const currentTons = sumSeasonalField(data, "Actual_Ton");
  const targetTons = sumSeasonalField(data, "Target Ton");
  return {
    totalOrchards,
    totalHa: sumSeasonalField(data, "U_Hectars"),
    currentTonHa,
    targetTonHa,
    varianceTonHa: currentTonHa === null || targetTonHa === null ? null : currentTonHa - targetTonHa,
    percentTarget: currentTonHa === null || targetTonHa === null || targetTonHa === 0 ? null : (currentTonHa / targetTonHa) * 100,
    currentTons,
    targetTons,
    varianceTons: currentTons === null || targetTons === null ? null : currentTons - targetTons,
  };
}

export function calculateStatusSummary(data: OrchardSeasonalSummary[]) {
  const counts = new Map<string, { status: string; count: number; focus: string }>(
    statuses.map(({ status, focus }) => [status, { status, count: 0, focus }])
  );
  for (const row of data) {
    const { status, focus } = seasonalStatus(row.Status);
    const entry = counts.get(status) ?? { status, count: 0, focus };
    entry.count += 1;
    counts.set(status, entry);
  }
  return [...counts.values()].map((entry) => ({
    ...entry,
    percentage: data.length ? (entry.count / data.length) * 100 : 0,
  }));
}
```

### DataTbl components and consumed props

#### `src/components/data-tbl/DataTblFilters.tsx`

```typescript
"use client";

import { Card, CardContent } from "@/components/ui/card";
import type { ProducerOption } from "@/lib/farm-economics/types";

export interface DataTblFilterValues {
  producer: string;
  season: string;
  puc: string;
  fruitGroup: string;
  bigStatus: string;
}

export default function DataTblFilters({
  values,
  producers,
  seasons,
  pucs,
  fruitGroups,
  bigStatuses,
  disabled,
  onChange,
}: {
  values: DataTblFilterValues;
  producers: ProducerOption[];
  seasons: string[];
  pucs: string[];
  fruitGroups: string[];
  bigStatuses: string[];
  disabled: boolean;
  onChange: (field: keyof DataTblFilterValues, value: string) => void;
}) {
  const filters: { field: keyof DataTblFilterValues; label: string; options: ProducerOption[] }[] = [
    { field: "producer", label: "Producer", options: producers },
    { field: "puc", label: "PUC", options: pucs.map((value) => ({ value, label: value })) },
    { field: "season", label: "Season", options: seasons.map((value) => ({ value, label: value })) },
    { field: "fruitGroup", label: "Fruit Group", options: fruitGroups.map((value) => ({ value, label: value })) },
    { field: "bigStatus", label: "BigStatus", options: bigStatuses.map((value) => ({ value, label: value })) },
  ];

  return (
    <Card className="bg-white">
      <CardContent className="p-6">
        <div className="flex flex-wrap gap-4">
          {filters.map((filter) => (
            <div key={filter.field} className="min-w-[160px] flex-1 space-y-2">
              <label htmlFor={`table-${filter.field}`} className="block text-sm font-semibold text-gray-700">
                {filter.label}
              </label>
              <select
                id={`table-${filter.field}`}
                disabled={disabled}
                value={values[filter.field]}
                onChange={(event) => onChange(filter.field, event.target.value)}
                className="h-10 w-full rounded-md border border-gray-200 bg-white px-3 text-sm text-gray-700 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {filter.field !== "season" && <option value="">All {filter.label}</option>}
                {filter.options.map((option) => (
                  <option key={option.value} value={option.value}>{option.label}</option>
                ))}
              </select>
            </div>
          ))}
        </div>
      </CardContent>
    </Card>
  );
}
```

#### `src/components/data-tbl/DataTblTable.tsx`

```typescript
"use client";

import { Card } from "@/components/ui/card";
import type { OrchardRow } from "@/lib/farm-economics/types";
import StatusPill from "./StatusPill";

const headingClass = "sticky top-0 z-[1] whitespace-nowrap bg-gray-50 px-4 py-3 text-xs font-semibold uppercase tracking-wide text-gray-500";
const cellClass = "whitespace-nowrap px-4 py-3 text-sm text-gray-700";
const numericClass = `${cellClass} text-right tabular-nums`;
const decimal = (value: number | null) => value === null ? "-" : value.toFixed(2);

export default function DataTblTable({ data }: { data: OrchardRow[] }) {
  return (
    <Card className="overflow-hidden bg-white">
      <div className="max-h-[70vh] overflow-auto">
        <table className="w-full min-w-[1000px] border-collapse text-left">
          <caption className="sr-only">Orchard performance data</caption>
          <thead>
            <tr>
              <th scope="col" className={headingClass}>Orchard</th>
              <th scope="col" className={headingClass}>Variety</th>
              <th scope="col" className={`${headingClass} text-right`}>Age</th>
              <th scope="col" className={`${headingClass} text-right`}>Total Ha</th>
              <th scope="col" className={`${headingClass} text-right`}>Actual ton Delivered</th>
              <th scope="col" className={`${headingClass} text-right`}>Actual ton/Ha</th>
              <th scope="col" className={`${headingClass} text-right`}>Target ton/Ha</th>
              <th scope="col" className={`${headingClass} text-right`}>% of Target</th>
              <th scope="col" className={headingClass}>Status</th>
            </tr>
          </thead>
          <tbody>
            {data.map((row, index) => (
              <tr key={JSON.stringify([row.id, index])} className="border-t border-gray-100 even:bg-gray-50">
                <td className={cellClass}>{row.orchard}</td>
                <td className={cellClass}>{row.variety ?? "-"}</td>
                <td className={numericClass}>{row.age ?? "-"}</td>
                <td className={numericClass}>{decimal(row.totalHa)}</td>
                <td className={numericClass}>{decimal(row.actualTonDelivered)}</td>
                <td className={numericClass}>{decimal(row.actualTonHa)}</td>
                <td className={numericClass}>{decimal(row.targetTonHa)}</td>
                <td className={numericClass}>{row.pctTarget === null ? "-" : `${Math.round(row.pctTarget)}%`}</td>
                <td className={cellClass}><StatusPill status={row.status} /></td>
              </tr>
            ))}
            {data.length === 0 && (
              <tr>
                <td colSpan={9} className="px-4 py-8 text-center text-sm text-gray-500">
                  No orchard data matches the selected filters.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </Card>
  );
}
```

#### `src/components/data-tbl/StatusPill.tsx`

```typescript
"use client";

import type { OrchardStatus } from "@/lib/farm-economics/types";

const statusStyles: Record<OrchardStatus, string> = {
  Critical: "bg-red-100 text-red-700",
  "Young Orchard": "bg-slate-100 text-slate-700",
  Stable: "bg-teal-100 text-teal-700",
  Optimal: "bg-green-100 text-green-700",
  "Under Production": "bg-purple-100 text-purple-700",
  "No Delivery": "bg-amber-100 text-amber-700",
  "No Target": "bg-gray-100 text-gray-700",
};

export default function StatusPill({ status }: { status: OrchardStatus }) {
  return (
    <span className={`inline-flex whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-medium ${statusStyles[status]}`}>
      {status}
    </span>
  );
}
```

### Hardcoded mock data arrays still present in the report data files

#### `src/app/(main)/farm-economics/report/data.ts` (full source)

```typescript
import type { EconomicsReport } from './model';

// Replace this with an API call returning the same EconomicsReport shape.
export const dummyEconomicsReport: EconomicsReport = {
  header: {
    titleLines: ['ORCHARD ECONOMICS', 'CITRUS ORCHARD MANAGEMENT', 'ECONOMIC ANALYSIS'],
    companyName: 'GOEDE HOOP CITRUS (PTY) LTD',
    tagline: 'THE TRUE PARTNER OF CHOICE',
  },
  farmDetails: { farm: 'AMW BOERDERY', season: '2026' },
  keyPerformanceOverview: {
    totalOrchards: 12,
    criticalOrchards: 8,
    totalHa: 36.58,
    totalBearingHa: 27.06,
    totalBinsDelivered: 3027,
    avgTonPerHa: 37.62,
    avgTargetTonPerHa: 43.23,
    avgKgPerTree: 61.39,
    avgTargetKgPerTree: 71.02,
    percentOfTarget: 74,
  },
  statusSummary: [
    { status: 'youngBlock', blockCount: 1, percentOfTotal: 8, recommendedFocus: 'Orchard younger than 3 years.' },
    { status: 'optimal', blockCount: 2, percentOfTotal: 17, recommendedFocus: 'Maintain strategy and monitor stability.' },
    { status: 'stable', blockCount: 1, percentOfTotal: 8, recommendedFocus: 'Fine-tune nutrition and irrigation.' },
    { status: 'underProduction', blockCount: 0, percentOfTotal: 0, recommendedFocus: 'Set strategy, nutrition and pruning.' },
    { status: 'critical', blockCount: 8, percentOfTotal: 67, recommendedFocus: 'Soil analysis, root health, irrigation, pruning and cultivar-related issues.' },
  ],
  orchardPerformance: [
    { orchardNo: 9, cultivar: 'AGN', totalHa: 2.1, currentTonPerHa: 28.27, targetTonPerHa: 45, currentKgPerTree: 45.99, targetKgPerTree: 73.2, percentOfTarget: 63, status: 'critical' },
    { orchardNo: 13, cultivar: 'MKN', totalHa: 8.2, currentTonPerHa: 0, targetTonPerHa: 0, currentKgPerTree: 0, targetKgPerTree: 0, percentOfTarget: 0, status: 'youngBlock' },
    { orchardNo: 6, cultivar: 'MKN', totalHa: 5.25, currentTonPerHa: 31.45, targetTonPerHa: 55, currentKgPerTree: 47.24, targetKgPerTree: 82.62, percentOfTarget: 57, status: 'critical' },
    { orchardNo: 2, cultivar: 'MKN', totalHa: 2.5, currentTonPerHa: 40.16, targetTonPerHa: 55, currentKgPerTree: 56.28, targetKgPerTree: 77.07, percentOfTarget: 73, status: 'critical' },
    { orchardNo: 1, cultivar: 'MKN', totalHa: 1, currentTonPerHa: 36.37, targetTonPerHa: 55, currentKgPerTree: 60.61, targetKgPerTree: 91.67, percentOfTarget: 66, status: 'critical' },
    { orchardNo: 5, cultivar: 'NUL', totalHa: 1.84, currentTonPerHa: 17.62, targetTonPerHa: 55, currentKgPerTree: 31.84, targetKgPerTree: 99.41, percentOfTarget: 32, status: 'critical' },
    { orchardNo: 11, cultivar: 'NUL', totalHa: 1.79, currentTonPerHa: 27.71, targetTonPerHa: 41.25, currentKgPerTree: 43.32, targetKgPerTree: 64.49, percentOfTarget: 67, status: 'critical' },
    { orchardNo: 12, cultivar: 'NUL', totalHa: 1.74, currentTonPerHa: 20.62, targetTonPerHa: 27.5, currentKgPerTree: 32.09, targetKgPerTree: 42.8, percentOfTarget: 75, status: 'critical' },
    { orchardNo: 4, cultivar: 'NUL', totalHa: 1.35, currentTonPerHa: 47.83, targetTonPerHa: 55, currentKgPerTree: 99.03, targetKgPerTree: 113.88, percentOfTarget: 87, status: 'stable' },
    { orchardNo: 10, cultivar: 'WKR', totalHa: 4.2, currentTonPerHa: 24.13, targetTonPerHa: 40, currentKgPerTree: 39.76, targetKgPerTree: 65.91, percentOfTarget: 60, status: 'critical' },
    { orchardNo: 7, cultivar: 'WSH', totalHa: 1.51, currentTonPerHa: 69.41, targetTonPerHa: 45, currentKgPerTree: 106.95, targetKgPerTree: 69.34, percentOfTarget: 154, status: 'optimal' },
    { orchardNo: 3, cultivar: 'WSH', totalHa: 5.1, currentTonPerHa: 70.21, targetTonPerHa: 45, currentKgPerTree: 112.18, targetKgPerTree: 71.9, percentOfTarget: 156, status: 'optimal' },
  ],
};
```

#### `src/app/(main)/farm-economics/report/production-data.ts` (full source)

```typescript
import type { OrchardProductionRow, ProductionIndicatorsReport, SeasonProductionRow } from './production-model';

const s = (
  season: number, totalOrchards: number, totalHa: number, currentTonPerHa: number, targetTonPerHa: number,
  varianceTonPerHa: number, percentOfTarget: number, currentTons: number, targetTons: number, varianceTons: number,
): SeasonProductionRow => ({
  season, totalOrchards, totalHa, currentTonPerHa, targetTonPerHa, varianceTonPerHa, percentOfTarget, currentTons, targetTons, varianceTons,
});

const o = (
  orchardNo: number, cultivar: string, totalHa: number, currentTonPerHa: number, targetTonPerHa: number,
  varianceTonPerHa: number, percentOfTarget: number, currentTons: number, targetTons: number, varianceTons: number,
  status: OrchardProductionRow['status'],
): OrchardProductionRow => ({
  orchardNo, cultivar, totalHa, currentTonPerHa, targetTonPerHa, varianceTonPerHa, percentOfTarget, currentTons, targetTons, varianceTons, status,
});

// Replace this with an API call returning the same ProductionIndicatorsReport shape.
export const dummyProductionReport: ProductionIndicatorsReport = {
  keyProductionIndicators: [s(2026, 12, 36.58, 39.04, 47.16, -8.12, 83, 1107.96, 1338.34, -230.38)],
  productionLastFourYears: [
    s(2026, 12, 36.58, 39.04, 47.16, -8.12, 83, 1107.96, 1338.34, -230.38),
    s(2025, 12, 31.37, 39.17, 42.61, -3.44, 92, 1228.74, 1336.57, -107.82),
    s(2024, 12, 31.37, 24.02, 38.82, -14.8, 62, 709.01, 1145.84, -436.83),
    s(2023, 13, 36.96, 17.97, 36.54, -18.58, 49, 596.86, 1214.12, -617.26),
  ],
  orchardProduction: [
    o(9, 'AGN', 2.1, 28.27, 45, -16.73, 63, 59.38, 94.5, -35.12, 'critical'),
    o(13, 'MKN', 8.2, 0, 0, 0, 0, 0, 0, 0, 'youngBlock'),
    o(6, 'MKN', 5.25, 31.45, 55, -23.55, 57, 165.1, 288.75, -123.65, 'critical'),
    o(2, 'MKN', 2.5, 40.16, 55, -14.84, 73, 100.41, 137.5, -37.09, 'critical'),
    o(1, 'MKN', 1, 36.37, 55, -18.63, 66, 36.37, 55, -18.63, 'critical'),
    o(5, 'NUL', 1.84, 17.62, 55, -37.38, 32, 32.41, 101.2, -68.79, 'critical'),
    o(11, 'NUL', 1.79, 27.71, 41.25, -13.54, 67, 49.61, 73.84, -24.23, 'critical'),
    o(12, 'NUL', 1.74, 20.62, 27.5, -6.88, 75, 35.88, 47.85, -11.97, 'critical'),
    o(4, 'NUL', 1.35, 47.83, 55, -7.17, 87, 64.57, 74.25, -9.68, 'stable'),
    o(10, 'WKR', 4.2, 24.13, 40, -15.87, 60, 101.35, 168, -66.65, 'critical'),
    o(7, 'WSH', 1.51, 69.41, 45, 24.41, 154, 104.81, 67.95, 36.86, 'optimal'),
    o(3, 'WSH', 5.1, 70.21, 45, 25.21, 156, 358.08, 229.5, 128.58, 'optimal'),
  ],
};
```

## Part 3 - Mapping/formula answers

### Excel DataTbl columns to app-side fields

| Excel DataTbl column | API/app field | Actual SQL result source |
|---|---|---|
| Orchard | `OrchardRow.orchard` | `Orchard` (projection `p.Orchard`) |
| Variety | `OrchardRow.variety` | API maps `Cultivar`; live SQL SELECT sets `Cultivar = d.Variety` |
| Age | `OrchardRow.age` | `Age` |
| Total Ha | `OrchardRow.totalHa` | `U_Hectars` |
| Actual ton Delivered | `OrchardRow.actualTonDelivered` | `Actual_Ton_Delivered` |
| Actual ton/Ha | `OrchardRow.actualTonHa` | `Actual ton/Ha` |
| Target ton/Ha | `OrchardRow.targetTonHa` | `Target ton/Ha` |
| % of Target | `OrchardRow.pctTarget` | `% of Target`, API multiplies ratio by 100 |
| Status | `OrchardRow.status` | SQL `Status`, mapped to English by API `statusLabels` |

### Grouping/join key

App field: `OrchardRow.id`, assigned from SQL `Match_Key`. It is not just the orchard number. The exact deployed CTE expressions for both sides are:

```sql
    ProjectionKeyed AS (
        SELECT
            p.*,
            CAST(
                CONCAT(
                    CAST(p.Season AS varchar(4)), '-',
                    CASE
                        WHEN CAST(p.FatherCardCode AS varchar(50)) LIKE '%[A-Za-z]%' 
                            THEN CAST(p.FatherCardCode AS varchar(50)) COLLATE Latin1_General_CI_AS
                        WHEN LEN(LTRIM(RTRIM(CAST(p.FatherCardCode AS varchar(50))))) < 5 
                            THEN LEFT(LTRIM(RTRIM(CAST(p.FatherCardCode AS varchar(50)))) + '00000', 5) COLLATE Latin1_General_CI_AS
                        ELSE CAST(p.FatherCardCode AS varchar(50)) COLLATE Latin1_General_CI_AS
                    END,
                    '-',
                    CAST(p.PUC     AS varchar(50)) COLLATE Latin1_General_CI_AS, '-',
                    CAST(p.Orchard AS varchar(50)) COLLATE Latin1_General_CI_AS
                )
                AS varchar(200)
            ) COLLATE Latin1_General_CI_AS AS Match_Key
        FROM Projection p
    ),
    DeliveryKeyed AS (
        SELECT
            d.*,
            CAST(
                CONCAT(
                    CAST(d.Season AS varchar(4)), '-',
                    CASE
                        WHEN CAST(d.Producer AS varchar(50)) LIKE '%[A-Za-z]%' THEN CAST(d.Producer AS varchar(50)) COLLATE Latin1_General_CI_AS
                        WHEN LEN(LTRIM(RTRIM(CAST(d.Producer AS varchar(50))))) < 5 THEN LEFT(LTRIM(RTRIM(CAST(d.Producer AS varchar(50)))) + '00000', 5) COLLATE Latin1_General_CI_AS
                        ELSE CAST(d.Producer AS varchar(50)) COLLATE Latin1_General_CI_AS
                    END,
                    '-',
                    CAST(d.PUC     AS varchar(50)) COLLATE Latin1_General_CI_AS, '-',
                    CAST(d.Orchard AS varchar(50)) COLLATE Latin1_General_CI_AS
                )
                AS varchar(200)
            ) COLLATE Latin1_General_CI_AS AS Match_Key
        FROM Delivery d
    ),
```

The deployed procedure joins `p.Match_Key COLLATE ... = d.Match_Key COLLATE ...`; the complete join is in the full procedure above. In the client, the row identity is `id`; the seasonal KPI helper's orchard count is `data.length` (no `groupByOrchard` helper exists).
### Workbook source and DataTbl row reconciliation

The formula specification read was `E:\ProduceTrack\Downloads\Farm Economics - Produce Track - Shared.xlsx` (outside the repo), sheets `DataTbl`, `Overview Performance`, and `Overview Production`. The `DataTbl` sheet has 13 orchard records in rows 8-20. Its visible headers are in B7:J7. The actual output is a dynamic-array formula in B8; the values in C:J are its cached spill results.

The formula in `DataTbl!B8` is:

```excel
=IFERROR(_xlfn._xlws.SORT(_xlfn.CHOOSECOLS(_xlfn._xlws.FILTER(Qry_Data[],(Qry_Data[ProducerName]=$C$4)*(Qry_Data[Season]&""=$C$5&"")),8,10,20,26,38,26,38,44,46),2),"No Data Found")
```

The workbook table `Qry_Data` has 46 columns. The formula's selected positions are `8=Orchard`, `10=Variety`, `20=U_Hectars`, `26=Actual_Ton/Ha`, `38=Target_Ton/Ha`, `26=Actual_Ton/Ha`, `38=Target_Ton/Ha`, `44=%_of_Target`, and `46=Performance_Flag`. Compared with the DataTbl headers, this means the current spill does **not** put the intended fields in three columns: D (labeled Age) contains U_Hectars; E (labeled Total Ha) contains Actual_Ton/Ha; F (labeled Actual ton Delivered) contains Target_Ton/Ha. The `Qry_Data` source positions for Age, Total Ha, and Actual ton Delivered are 19, 20, and 25 respectively. For example, `DataTbl!D9=1.8975`, `E9=34.939130434782605`, and `F9=45`, while the matching `Qry_Data` row for Orchard 14 has Age `11`, U_Hectars `1.8975`, Actual_Ton_Delivered `66.296999999999997`, Actual_Ton/Ha `34.939130434782605`, and Target_Ton/Ha `45`.

The table below gives the requested orchard fields, resolving Age, hectares, delivered tonnes, and the full FruitCode from the same matching `Qry_Data` row. The displayed `DataTbl` target, percent, and status values are in H, I, and J, respectively; the actual-ton/ha value is in G. Values are preserved as stored in the workbook, not rounded.

| DataTbl row | Orchard | Variety (DataTbl) | FruitCode (`Qry_Data`) | Age | Total Ha | Actual ton Delivered | Actual ton/Ha | Target ton/Ha (`DataTbl` H) | % of Target (`DataTbl` I) | Status (`DataTbl` J) |
|---:|---|---|---|---:|---:|---:|---:|---:|---:|---|
| 8 | V8 | AGN | NV-AGN | 11 | 3.597 | 0 | 0 | 45 | 0 | No Delivery |
| 9 | 14 | AGN | NV-AGN | 11 | 1.8975 | 66.296999999999997 | 34.939130434782605 | 45 | 0.77642512077294679 | Under Production |
| 10 | 26B | AR9 | SC-AR9 | 7 | 3.96 | 147.96899999999999 | 37.365909090909092 | 55 | 0.67938016528925615 | Critical |
| 11 | 26C | AR9 | SC-AR9 | 10 | 3.96 | 183.017 | 46.216414141414141 | 65 | 0.7110217560217561 | Critical |
| 12 | V15 | LRI | SC-LRI | 6 | 3.4874999999999998 | 11.738 | 3.3657347670250894 | 25 | 0.13462939068100357 | Critical |
| 13 | V17 | MKN | VL-MKN | 5 | 3.2967 | 0 | 0 | 25 | 0 | No Delivery |
| 14 | V1 | MKN | VL-MKN | 31 | 6.36 | 137.92500000000001 | 21.686320754716981 | 55 | 0.39429674099485423 | Critical |
| 15 | V18 | MKN | VL-MKN | 22 | 3.8504999999999998 | 77.146000000000001 | 20.035320088300221 | 55 | 0.36427854706000401 | Critical |
| 16 | 26A | NOV | SC-NOV | 6 | 3.96 | 126.708 | 31.996969696969696 | 35 | 0.91419913419913423 | Stable |
| 17 | V16 | NOV | SC-NOV | 9 | 3.4874999999999998 | 16.911999999999999 | 4.8493189964157706 | 45 | 0.10776264436479489 | Critical |
| 18 | 15 | NOV | SC-NOV | 37 | 1.0395000000000001 | 94.917000000000002 | 91.310245310245307 | 45 | 2.0291165624498957 | Optimal |
| 19 | 13 | NUL | SC-NUL | 37 | 1.6995 | 93.843999999999994 | 55.218593704030596 | 55 | 1.0039744309823744 | Optimal |
| 20 | V10 | NUL | SC-NUL | 9 | 1.8975 | 22.213999999999999 | 11.706982872200262 | 55 | 0.21285423404000478 | Critical |

#### FruitCode to TargetTonHa from the DataTbl rows

`Variety` in the visible DataTbl is the short cultivar code; the corresponding `Qry_Data[FruitCode]` is shown below. The target numbers are the literal values in DataTbl H8:H20.

| FruitCode | DataTbl Variety | Orchard and age -> TargetTonHa (cell) | Distinct target values in this sample | Constant per variety in sample? |
|---|---|---|---|---|
| NV-AGN | AGN | V8 age 11 -> 45 (H8); 14 age 11 -> 45 (H9) | 45 | Yes, in these rows |
| SC-AR9 | AR9 | 26B age 7 -> 55 (H10); 26C age 10 -> 65 (H11) | 55, 65 | **No** |
| SC-LRI | LRI | V15 age 6 -> 25 (H12) | 25 | Yes, in this row |
| VL-MKN | MKN | V17 age 5 -> 25 (H13); V1 age 31 -> 55 (H14); V18 age 22 -> 55 (H15) | 25, 55 | **No** |
| SC-NOV | NOV | 26A age 6 -> 35 (H16); V16 age 9 -> 45 (H17); 15 age 37 -> 45 (H18) | 35, 45 | **No** |
| SC-NUL | NUL | 13 age 37 -> 55 (H19); V10 age 9 -> 55 (H20) | 55 | Yes, in these rows |

**Conclusion:** target ton/Ha is **not constant per variety** in this workbook sample. For the same `SC-AR9` FruitCode, age 7 has target 55 and age 10 has target 65; `VL-MKN` changes from 25 at age 5 to 55 at ages 22 and 31; `SC-NOV` changes from 35 at age 6 to 45 at ages 9 and 37. This supports an age-sensitive per-orchard target lookup; a single fixed target per variety would not reproduce the workbook values. The workbook rows do not establish that age is the *only* factor in every case.

### Overview Performance formula evidence

The sheet's KPI formulas are in row 12; row 13 repeats their expressions as notes. The displayed 2026 values are cached worksheet values for the selected producer/season.

| Cell | Label | Formula (or value) |
|---|---|---|
| B12 | Total Orchards | `=COUNTIFS(Qry_Data[ProducerName],'Overview Performance'!$C$4,Qry_Data[Season],'Overview Performance'!$C$5)` -> 13 |
| C12 | At Risk Orchards | `=COUNTIFS(Qry_Data[ProducerName],'Overview Performance'!$C$4,Qry_Data[Season],'Overview Performance'!$C$5,Qry_Data[Performance_Flag],"Critical")+COUNTIFS(Qry_Data[ProducerName],'Overview Performance'!$C$4,Qry_Data[Season],'Overview Performance'!$C$5,Qry_Data[Performance_Flag],"Under Production")` -> 8 |
| D12 | Total Ha | `=SUMIFS(Qry_Data[U_Hectars],Qry_Data[ProducerName],'Overview Performance'!$C$4,Qry_Data[Season],'Overview Performance'!$C$5)` |
| E12 | Total Bearing Ha | `=SUMIFS(Qry_Data[Bearing_Ha],Qry_Data[ProducerName],'Overview Performance'!$C$4,Qry_Data[Season],'Overview Performance'!$C$5)` |
| F12 | Total Bins Delivered | `=SUMIFS(Qry_Data[Qry_Deliveries.Total_Del_Bins],Qry_Data[ProducerName],'Overview Performance'!$C$4,Qry_Data[Season],'Overview Performance'!$C$5)` |
| G12 | Weighted Avg. Ton/Ha | `=IFERROR(SUMIFS(Qry_Data[Actual_Ton_Delivered],Qry_Data[ProducerName],$C$4,Qry_Data[Season],$C$5)/SUMIFS(Qry_Data[U_Hectars],Qry_Data[ProducerName],$C$4,Qry_Data[Season],$C$5),0)` |
| H12 | Weighted Avg. Target Ton/Ha | `=IFERROR(SUMIFS(Qry_Data[Target_Ton],Qry_Data[ProducerName],$C$4,Qry_Data[Season],$C$5)/SUMIFS(Qry_Data[U_Hectars],Qry_Data[ProducerName],$C$4,Qry_Data[Season],$C$5),0)` |
| I12 | Weighted Avg. Actual kg/Tree | `=IFERROR(SUMIFS(Qry_Data[Actual_Ton_Delivered],Qry_Data[ProducerName],$C$4,Qry_Data[Season],$C$5)*1000/SUMIFS(Qry_Data[TreeCount],Qry_Data[ProducerName],$C$4,Qry_Data[Season],$C$5),0)` |
| J12 | Weighted Avg. Target kg/Tree | `=IFERROR(SUMIFS(Qry_Data[Target_Ton],Qry_Data[ProducerName],$C$4,Qry_Data[Season],$C$5)*1000/SUMIFS(Qry_Data[TreeCount],Qry_Data[ProducerName],$C$4,Qry_Data[Season],$C$5),0)` |
| K12 | % of Target | `=I12/J12` -> `0.49086887502915311` |

`Overview Performance!K14` documents the percentage as weighted actual kg/tree divided by weighted target kg/tree. Its status summary counts `Performance_Flag` with `COUNTIFS` (C19:C24); D19 documents `=IF($B$12>0,C19/$B$12,0)` and is filled down. The status rows are Young Orchard, Optimal, Stable, Under Production, Critical, and No Delivery; cached counts are 0, 2, 1, 1, 7, and 2. The `Performance_Flag` M formula is documented in V13 and repeated in notes at B25/I25. V13 and B25 include an `Age is number` guard; I25 contains the alternate version without it:

```powerquery
= Table.AddColumn(#"Added Custom - Tree Stages", "Performance_Flag", each if [Age] is number and [Age] <= 3 then "Young Orchard" else if [Qry_Deliveries.Total_Del_Kg] = 0 then "No Delivery" else if [#"%_of_Target"] <= 0.75 then "Critical" else if [#"%_of_Target"] <= 0.85 then "Under Production" else if [#"%_of_Target"] <= 1 then "Stable" else "Optimal")
```

The alternate expression recorded at `I25` is:

```powerquery
= Table.AddColumn(#"Added Custom - Tree Stages", "Performance_Flag", each if [Age] <= 3 then "Young Orchard" else if [Qry_Deliveries.Total_Del_Kg] = 0 then "No Delivery" else if [#"%_of_Target"] <= 0.75 then "Critical" else if [#"%_of_Target"] <= 0.85 then "Under Production" else if [#"%_of_Target"] <= 1 then "Stable" else "Optimal")
```

### Overview Production formula evidence

For the current season (row 12), the sheet formulas are:

| Cell | Label | Formula (or value) |
|---|---|---|
| E12 | Weighted Avg. Ton/Ha | `=IFERROR(SUMIFS(Qry_Data[Actual_Ton_Delivered],Qry_Data[ProducerName],$C$4,Qry_Data[Season],$C$5)/SUMIFS(Qry_Data[U_Hectars],Qry_Data[ProducerName],$C$4,Qry_Data[Season],$C$5),0)` |
| F12 | Weighted Avg. Target Ton/Ha | `=IFERROR(SUMIFS(Qry_Data[Target_Ton],Qry_Data[ProducerName],$C$4,Qry_Data[Season],$C$5)/SUMIFS(Qry_Data[U_Hectars],Qry_Data[ProducerName],$C$4,Qry_Data[Season],$C$5),0)` |
| G12 | Difference Ton/Ha | `=E12-F12` |
| H12 | % Of Target | `=IFERROR(E12/F12,0)` |
| I12 | Actual Ton | `=SUMIFS(Qry_Data[Actual_Ton_Delivered],Qry_Data[ProducerName],$C$4,Qry_Data[Season],$C$5)` -> `978.6869999999999` |
| J12 | Target Ton | `=SUMIFS(Qry_Data[Target_Ton],Qry_Data[ProducerName],$C$4,Qry_Data[Season],$C$5)` -> `1993.7849999999999` |
| K12 | Difference Ton | `=I12-J12` |

The sheet repeats these calculations for earlier seasons in rows 20-22, changing the season criterion to B20/B21/B22; B20 is `=B12-1`, B21 `=B20-1`, and B22 `=B21-1`. The row 14 notes state actual/target ton/ha are total actual/target tons divided by total hectares, and describe `% of Target` as overall farm production comparing total actual against total target, giving larger orchards proportionally more influence.

### Excel and live-procedure formula reconciliation

| Metric | Excel formula or visible value | Live procedure expression | Result |
|---|---|---|---|
| `% of Target` | No per-row Excel formula is stored in the DataTbl spill; it selects `Qry_Data[%_of_Target]`. DataTbl I9 is `0.77642512077294679` (equal to the displayed G9/H9 ratio). Overview KPI: `K12=I12/J12`; production KPI: `H12=IFERROR(E12/F12,0)`. | `CASE WHEN p.TreeCount > 0 AND (COALESCE(TargetData.TargetTonHa, 0) * 1000.0 * p.U_Hectars) > 0 THEN (COALESCE(d.OGBins_KG, 0) / p.TreeCount) / ((COALESCE(TargetData.TargetTonHa, 0) * 1000.0 * p.U_Hectars) / p.TreeCount) ELSE 0 END AS [% of Target]` | **MATCH** - per-orchard SQL ratio simplifies to actual tonnes / target tonnes, equivalently actual ton/Ha / target ton/Ha when denominators are positive. Workbook overview uses weighted aggregate ratios, not a simple orchard mean. |
| `Status` | Power Query M at Overview Performance V13: `if [Age] is number and [Age] <= 3 then "Young Orchard" else if [Qry_Deliveries.Total_Del_Kg] = 0 then "No Delivery" else if [#"%_of_Target"] <= 0.75 then "Critical" else if [#"%_of_Target"] <= 0.85 then "Under Production" else if [#"%_of_Target"] <= 1 then "Stable" else "Optimal"`. | SQL CASE: `CASE WHEN p.Match_Key IS NOT NULL AND d.Match_Key IS NULL THEN N'Geen Lewering' WHEN COALESCE(p.Age, 0) <= 3 THEN N'Jong Blok' WHEN COALESCE(TargetData.TargetTonHa, 0) = 0 THEN N'No Target' WHEN (CASE WHEN p.TreeCount > 0 AND (COALESCE(TargetData.TargetTonHa, 0) * 1000.0 * p.U_Hectars) > 0 THEN (COALESCE(d.OGBins_KG, 0) / p.TreeCount) / ((COALESCE(TargetData.TargetTonHa, 0) * 1000.0 * p.U_Hectars) / p.TreeCount) ELSE 0 END) < 0.75 THEN N'Krities' WHEN (CASE WHEN p.TreeCount > 0 AND (COALESCE(TargetData.TargetTonHa, 0) * 1000.0 * p.U_Hectars) > 0 THEN (COALESCE(d.OGBins_KG, 0) / p.TreeCount) / ((COALESCE(TargetData.TargetTonHa, 0) * 1000.0 * p.U_Hectars) / p.TreeCount) ELSE 0 END) < 0.85 THEN N'Onder Produksie' WHEN (CASE WHEN p.TreeCount > 0 AND (COALESCE(TargetData.TargetTonHa, 0) * 1000.0 * p.U_Hectars) > 0 THEN (COALESCE(d.OGBins_KG, 0) / p.TreeCount) / ((COALESCE(TargetData.TargetTonHa, 0) * 1000.0 * p.U_Hectars) / p.TreeCount) ELSE 0 END) < 1.00 THEN N'Stabiel' ELSE N'Optimaal' END AS [Status],` | **DIVERGE** - Excel checks age before no-delivery, uses `<=` thresholds and has no No Target state; SQL checks unmatched delivery first and uses `<` thresholds (at 0.75/0.85/1.00, the resulting status differs). |
| `Target ton/Ha` | No per-row formula: DataTbl H8:H20 values are `45, 45, 55, 65, 25, 25, 55, 55, 35, 45, 45, 55, 55`; the FruitCode/age breakdown is above. | Output: `TargetData.TargetTonHa AS [Target ton/Ha]`, computed by the `TargetData` OUTER APPLY below. | **MATCH (target variability)** - the sample requires age-sensitive per-orchard targets, so the lookup is not over-engineered. This is not a value-by-value recomputation of the live benchmark data. |
| `Actual ton/Ha` | No per-row formula in the DataTbl spill: G9 `34.939130434782605`; Overview Production E12 is `IFERROR(SUMIFS(Actual_Ton_Delivered)/SUMIFS(U_Hectars),0)`. | `CASE WHEN p.U_Hectars > 0 THEN (COALESCE(d.OGBins_KG, 0) / 1000.0) / p.U_Hectars ELSE 0 END AS [Actual ton/Ha]` | **MATCH** - Orchard 14's workbook value is 66.296999999999997 tonnes / 1.8975 ha = the stored 34.939130434782605 ton/ha. |
| `Actual ton Delivered` | DataTbl F9 visibly shows `45`, but the B8 spill formula selects Qry_Data position 38 (`Target_Ton/Ha`) into F; the matching Qry_Data actual field is `66.296999999999997`. Overview Production I12 sums `Qry_Data[Actual_Ton_Delivered]`. | `(COALESCE(d.OGBins_KG, 0) / 1000.0) AS [Actual_Ton_Delivered]`; delivery CTE source: `SUM(IN_WEIGHT) AS OGBins_KG`. | **DIVERGE in DataTbl display mapping** - the procedure expression agrees with Qry_Data's actual-delivery value, but the DataTbl spill places Target_Ton/Ha in the Actual ton Delivered column. |

#### Exact live procedure expressions

`% of Target`:

```sql
        CASE 
            WHEN p.TreeCount > 0 AND (COALESCE(TargetData.TargetTonHa, 0) * 1000.0 * p.U_Hectars) > 0 
                THEN (COALESCE(d.OGBins_KG, 0) / p.TreeCount) / ((COALESCE(TargetData.TargetTonHa, 0) * 1000.0 * p.U_Hectars) / p.TreeCount)
            ELSE 0 
        END AS [% of Target],
```

`Status`:

```sql
        CASE
            WHEN p.Match_Key IS NOT NULL AND d.Match_Key IS NULL THEN N'Geen Lewering'
            WHEN COALESCE(p.Age, 0) <= 3 THEN N'Jong Blok'
            WHEN COALESCE(TargetData.TargetTonHa, 0) = 0 THEN N'No Target'
            WHEN (CASE 
                    WHEN p.TreeCount > 0 AND (COALESCE(TargetData.TargetTonHa, 0) * 1000.0 * p.U_Hectars) > 0 
                        THEN (COALESCE(d.OGBins_KG, 0) / p.TreeCount) / ((COALESCE(TargetData.TargetTonHa, 0) * 1000.0 * p.U_Hectars) / p.TreeCount)
                    ELSE 0 
                  END) < 0.75 THEN N'Krities'
            WHEN (CASE 
                    WHEN p.TreeCount > 0 AND (COALESCE(TargetData.TargetTonHa, 0) * 1000.0 * p.U_Hectars) > 0 
                        THEN (COALESCE(d.OGBins_KG, 0) / p.TreeCount) / ((COALESCE(TargetData.TargetTonHa, 0) * 1000.0 * p.U_Hectars) / p.TreeCount)
                    ELSE 0 
                  END) < 0.85 THEN N'Onder Produksie'
            WHEN (CASE 
                    WHEN p.TreeCount > 0 AND (COALESCE(TargetData.TargetTonHa, 0) * 1000.0 * p.U_Hectars) > 0 
                        THEN (COALESCE(d.OGBins_KG, 0) / p.TreeCount) / ((COALESCE(TargetData.TargetTonHa, 0) * 1000.0 * p.U_Hectars) / p.TreeCount)
                    ELSE 0 
                  END) < 1.00 THEN N'Stabiel'
            ELSE N'Optimaal'
        END AS [Status],
```

`Target ton/Ha` lookup:

```sql
    OUTER APPLY (
        SELECT TOP 1 
            COALESCE(
                CASE
                    WHEN FB.FruitCode IS NOT NULL AND p.Age > 40 THEN
                        (COALESCE(
                            CASE WHEN p.Age > 10 THEN V.U_Great10 WHEN p.Age = 10 THEN V.U_10Years WHEN p.Age = 9 THEN V.U_9Years WHEN p.Age = 8 THEN V.U_8Years WHEN p.Age = 7 THEN V.U_7Years WHEN p.Age = 6 THEN V.U_6Years WHEN p.Age = 5 THEN V.U_5Years WHEN p.Age = 4 THEN V.U_4Years WHEN p.Age = 3 THEN V.U_3Years WHEN p.Age = 2 THEN V.U_2Years WHEN p.Age = 1 THEN V.U_1Years ELSE 100.0 END
                        , 100.0) / 100.0) * 0.8 * COALESCE(FB.BenchmarkTonHa, 0)
                    WHEN FB.FruitCode IS NOT NULL THEN
                        (COALESCE(
                            CASE WHEN p.Age > 10 THEN V.U_Great10 WHEN p.Age = 10 THEN V.U_10Years WHEN p.Age = 9 THEN V.U_9Years WHEN p.Age = 8 THEN V.U_8Years WHEN p.Age = 7 THEN V.U_7Years WHEN p.Age = 6 THEN V.U_6Years WHEN p.Age = 5 THEN V.U_5Years WHEN p.Age = 4 THEN V.U_4Years WHEN p.Age = 3 THEN V.U_3Years WHEN p.Age = 2 THEN V.U_2Years WHEN p.Age = 1 THEN V.U_1Years ELSE 100.0 END
                        , 100.0) / 100.0) * COALESCE(FB.BenchmarkTonHa, 0)
                    ELSE 0.0
                END, 0
            ) AS TargetTonHa
        FROM GHS_FxApps.dbo.FruitBenchmarks FB
        LEFT JOIN GHC_SBO.dbo.[@VARIETY] V ON V.Code COLLATE database_default = RIGHT(FB.FruitCode, 3)
        WHERE p.FruitCode IS NOT NULL 
          AND TRIM(FB.FruitCode) COLLATE Latin1_General_CI_AS = TRIM(p.FruitCode) COLLATE Latin1_General_CI_AS
        ORDER BY FB.Season DESC
    ) AS TargetData
```

`Actual ton/Ha` and `Actual ton Delivered`:

```sql
CASE WHEN p.U_Hectars > 0 THEN (COALESCE(d.OGBins_KG, 0) / 1000.0) / p.U_Hectars ELSE 0 END AS [Actual ton/Ha],
(COALESCE(d.OGBins_KG, 0) / 1000.0) AS [Actual_Ton_Delivered],
```


## Part 4 - Gaps / evidence limits

- The workbook used is `E:\ProduceTrack\Downloads\Farm Economics - Produce Track - Shared.xlsx`, outside the repository. It was read-only evidence for this reconciliation and is not version-controlled. The claimed repo path `docs/reference/Farm Economics - Produce Track.xlsx` does not exist in this checkout.
- DataTbl notes A29:A31 describe the sheet as a copied interface-layout example. Its current spill formula also mis-maps its Age, Total Ha, and Actual ton Delivered columns. The per-orchard values reported above for those fields are taken from the workbook's `Qry_Data` table by the DataTbl orchard keys; DataTbl G/H/I/J and their corresponding query values agree for actual ton/ha, target ton/ha, percent, and status.
- The workbook provides `Qry_Data` output values and the described Power Query M `Performance_Flag` expression, but no direct worksheet formula for per-orchard Target_Ton/Ha, Actual_Ton_Delivered, or Actual_Ton/Ha. The report uses the visible query outputs where no formula is stored.
- The Excel status logic and live SQL status logic differ at threshold boundaries and in condition precedence/No Target handling, even though the displayed sample labels align for these 13 records.
- The app's current `calculateSeasonalKPIs` helper computes unweighted orchard averages for Actual/Target ton/ha and divides those averages; Excel's Overview Performance / Overview Production formulas use hectare- and tree-weighted totals. This is a separate app-vs-workbook aggregation difference; no code was changed per request.
- No repository migration or DDL defining the external source tables was found. Their actual columns, types, nullability, PKs, and declared FKs were read from SQL Server catalogs and listed in Part 1.
- No `FruitGrpVarTarget`, `Qry_Data`, `FinalCalc`, `TargetLookup`, or `FinalStatus` definition was found in the deployed proc or repo SQL files. `Qry_Data` exists in the workbook as a loaded query table; the deployed procedure's target lookup is `TargetData` OUTER APPLY.
- The repo's procedure file is a review draft; it is not evidence that its contents are deployed. The API executes the named stored procedure in the configured database. The live body in this report was retrieved from `ProduceTrack`.
- SQL Server stores the procedure definition without the `GO` batch separator. The report adds a delimiter after the exact body only for copy/paste execution.
