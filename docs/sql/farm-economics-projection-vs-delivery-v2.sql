USE [ProduceTrack];
GO

ALTER PROCEDURE [dbo].[stpBI_Orchard_Projection_vs_Delivery]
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
    -- 3) FINAL OUTPUT (one row per Match_Key; Status on orchard totals)
    ------------------------------------------------------------------
    , FinalRows AS (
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

        TargetData.TargetTonHa AS [TargetTonHa],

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
            CASE WHEN p.Age IS NULL THEN NULL ELSE
                FB.BenchmarkTonHa *
                (CASE WHEN p.Age >= 9 THEN V.U_9Years
                      WHEN p.Age = 8 THEN V.U_8Years
                      WHEN p.Age = 7 THEN V.U_7Years
                      WHEN p.Age = 6 THEN V.U_6Years
                      WHEN p.Age = 5 THEN V.U_5Years
                      WHEN p.Age = 4 THEN V.U_4Years
                      WHEN p.Age = 3 THEN V.U_3Years
                      WHEN p.Age = 2 THEN V.U_2Years
                      WHEN p.Age = 1 THEN V.U_1Years
                      ELSE 100.0 END / 100.0) *
                CASE WHEN p.Age > 40 THEN 0.8 ELSE 1.0 END
            END AS TargetTonHa
        FROM GHS_FxApps.dbo.FruitBenchmarks FB
        LEFT JOIN GHC_SBO.dbo.[@VARIETY] V ON V.Code COLLATE database_default = RIGHT(FB.FruitCode, 3)
        WHERE p.FruitCode IS NOT NULL 
          AND TRIM(FB.FruitCode) COLLATE Latin1_General_CI_AS = TRIM(p.FruitCode) COLLATE Latin1_General_CI_AS
        ORDER BY FB.Season DESC
    ) AS TargetData

    WHERE (@OnlyUnmatched = 0
           OR p.Match_Key IS NULL
           OR d.Match_Key IS NULL)
    ),

    FinalAgg AS (
        SELECT
            f.Match_Key,
            MAX(f.Match_Status)          AS Match_Status,
            MAX(f.Season)                AS Season,
            MAX(f.Pad_Producer)          AS Pad_Producer,
            MAX(f.ProducerName)          AS ProducerName,
            MAX(f.PUC)                   AS PUC,
            MAX(f.Orchard)               AS Orchard,
            MAX(f.FruitGroup)            AS FruitGroup,
            MAX(f.Cultivar)              AS Cultivar,
            MAX(f.FruitCode)             AS FruitCode,
            MAX(f.PlantYear)             AS PlantYear,
            MAX(f.TreeCount)             AS TreeCount,
            MAX(f.BIGStatus)             AS BIGStatus,
            MAX(f.Age)                   AS Age,
            MAX(f.U_Hectars)             AS U_Hectars,
            MAX(f.Bearing_Ha)            AS Bearing_Ha,
            MAX(f.ProjectionCandidates)  AS ProjectionCandidates,
            MAX(f.HasProducerConflict)   AS HasProducerConflict,
            MAX(f.HasUnmatchedDelivery)  AS HasUnmatchedDelivery,
            SUM(f.[Deliveries.SumBinsDelivered]) AS SumBinsDelivered,
            SUM(f.[Deliveries.SumKgDelivered])   AS SumKgDelivered,
            SUM(COALESCE(f.[Deliveries.SumKgDelivered], 0)) AS Total_KG,
            MAX(f.TargetTonHa)           AS TargetTonHa,
            MAX(f.Del_Season)            AS Del_Season,
            MAX(f.Delivery_Date)         AS Delivery_Date,
            MAX(f.Del_Number)            AS Del_Number,
            MAX(f.Run_Number)            AS Run_Number,
            MAX(f.Del_Producer)          AS Del_Producer,
            MAX(f.Tipe)                  AS Tipe,
            MAX(f.Del_PUC)               AS Del_PUC,
            MAX(f.Del_Orchard)           AS Del_Orchard,
            MAX(f.Delivered_Packhouse)   AS Delivered_Packhouse,
            MAX(f.Del_Variety)           AS Del_Variety,
            SUM(f.Del_OGBins)            AS Del_OGBins,
            SUM(f.Del_OGBins_KG)         AS Del_OGBins_KG,
            MAX(f.Orchard_DocEntry)      AS Orchard_DocEntry
        FROM FinalRows f
        GROUP BY f.Match_Key
    ),

    Calc AS (
        SELECT
            a.*,
            a.Total_KG / 1000.0                                   AS Actual_Ton,
            COALESCE(a.TargetTonHa, 0) * COALESCE(a.U_Hectars, 0) AS Target_Ton
        FROM FinalAgg a
    ),

    StatusCalc AS (
        SELECT
            c.*,
            CASE WHEN c.Target_Ton > 0 THEN c.Actual_Ton / c.Target_Ton ELSE 0 END AS Pct_Target
        FROM Calc c
    )

    SELECT
        s.Match_Key,
        s.Match_Status,
        s.Season                                  AS [Season],
        s.Pad_Producer                            AS [Pad_Producer],
        s.ProducerName                            AS [ProducerName],
        s.PUC                                     AS [PUC],
        s.Orchard                                 AS [Orchard],
        s.FruitGroup                              AS [FruitGroup],
        s.Cultivar                                AS [Cultivar],
        s.FruitCode                               AS [FruitCode],
        s.PlantYear                               AS [PlantYear],
        s.TreeCount                               AS [TreeCount],
        s.BIGStatus                               AS [BIGStatus],
        s.Age                                     AS [Age],
        s.U_Hectars                               AS [U_Hectars],
        s.Bearing_Ha                              AS [Bearing_Ha],
        s.ProjectionCandidates                    AS [ProjectionCandidates],
        s.HasProducerConflict                     AS [HasProducerConflict],
        s.HasUnmatchedDelivery                    AS [HasUnmatchedDelivery],
        s.SumBinsDelivered                        AS [Deliveries.SumBinsDelivered],
        s.SumKgDelivered                          AS [Deliveries.SumKgDelivered],

        s.Actual_Ton                              AS [Actual_Ton_Delivered],
        CASE WHEN s.U_Hectars > 0 THEN s.Actual_Ton / s.U_Hectars ELSE 0 END AS [Actual ton/Ha],
        CASE WHEN s.TreeCount > 0 THEN s.Total_KG / s.TreeCount ELSE 0 END   AS [Actual kg/Tree],

        s.TargetTonHa                             AS [Target ton/Ha],
        s.Target_Ton                              AS [Target Ton],
        CASE WHEN s.TreeCount > 0 THEN (COALESCE(s.TargetTonHa, 0) * 1000.0 * s.U_Hectars) / s.TreeCount ELSE 0 END AS [Target kg/Tree],

        CASE WHEN s.U_Hectars > 0 THEN s.Actual_Ton - s.Target_Ton ELSE 0 END AS [Difference Ton],
        CASE WHEN s.U_Hectars > 0 THEN s.Actual_Ton / s.U_Hectars - COALESCE(s.TargetTonHa, 0) ELSE 0 END AS [Difference ton/Ha],
        CASE WHEN s.TreeCount > 0 THEN (s.Total_KG / s.TreeCount) - (COALESCE(s.TargetTonHa, 0) * 1000.0 * s.U_Hectars) / s.TreeCount ELSE 0 END AS [Difference kg/Tree],

        s.Pct_Target                              AS [% of Target],

        CASE
            -- 1. Age takes precedence over delivery and target checks
            WHEN s.Age IS NOT NULL AND s.Age <= 3 THEN N'Jong Blok'
            WHEN s.Age IS NULL THEN N'No Target'
            -- 2. No Delivery (orchard total)
            WHEN s.Total_KG = 0 THEN N'Geen Lewering'
            -- 3. No Target (also covers zero hectares, which would divide by zero)
            WHEN s.Target_Ton = 0 THEN N'No Target'
            -- 4. Thresholds on orchard totals
            WHEN s.Pct_Target <= 0.75 THEN N'Krities'
            WHEN s.Pct_Target <= 0.85 THEN N'Onder Produksie'
            WHEN s.Pct_Target <= 1.00 THEN N'Stabiel'
            ELSE N'Optimaal'
        END                                       AS [Status],

        CASE
            WHEN COALESCE(s.Age, 0) <= 3 THEN N'Jong Blok'
            WHEN COALESCE(s.Age, 0) <= 6 THEN N'Opkomend'
            WHEN COALESCE(s.Age, 0) <= 10 THEN N'Volwasse'
            ELSE N'Ouer'
        END                                       AS [Tree_Stages],

        s.Del_Season,
        s.Delivery_Date,
        s.Del_Number,
        s.Run_Number,
        s.Del_Producer,
        s.Tipe,
        s.Del_PUC,
        s.Del_Orchard,
        s.Delivered_Packhouse,
        s.Del_Variety,
        s.Del_OGBins,
        s.Del_OGBins_KG,
        s.Orchard_DocEntry
    FROM StatusCalc s
    ORDER BY s.Match_Key COLLATE Latin1_General_CI_AS;

END

GO
