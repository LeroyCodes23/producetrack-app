USE [ProduceTrack];
GO

DECLARE @SeasonFrom int = 2026;
DECLARE @ProducerName nvarchar(200) = N'24 RIVIERE BOERDERY (PTY) LTD';

-- The procedure has no producer parameter and emits delivery-level rows.
-- Capture its 46 columns, then aggregate by Match_Key for orchard-level metrics.
CREATE TABLE #ProcedureResults (
    c01 sql_variant NULL, c02 sql_variant NULL, c03 sql_variant NULL, c04 sql_variant NULL,
    c05 sql_variant NULL, c06 sql_variant NULL, c07 sql_variant NULL, c08 sql_variant NULL,
    c09 sql_variant NULL, c10 sql_variant NULL, c11 sql_variant NULL, c12 sql_variant NULL,
    c13 sql_variant NULL, c14 sql_variant NULL, c15 sql_variant NULL, c16 sql_variant NULL,
    c17 sql_variant NULL, c18 sql_variant NULL, c19 sql_variant NULL, c20 sql_variant NULL,
    c21 sql_variant NULL, c22 sql_variant NULL, c23 sql_variant NULL, c24 sql_variant NULL,
    c25 sql_variant NULL, c26 sql_variant NULL, c27 sql_variant NULL, c28 sql_variant NULL,
    c29 sql_variant NULL, c30 sql_variant NULL, c31 sql_variant NULL, c32 sql_variant NULL,
    c33 sql_variant NULL, c34 sql_variant NULL, c35 sql_variant NULL, c36 sql_variant NULL,
    c37 sql_variant NULL, c38 sql_variant NULL, c39 sql_variant NULL, c40 sql_variant NULL,
    c41 sql_variant NULL, c42 sql_variant NULL, c43 sql_variant NULL, c44 sql_variant NULL,
    c45 sql_variant NULL, c46 sql_variant NULL
);

INSERT INTO #ProcedureResults
EXEC dbo.stpBI_Orchard_Projection_vs_Delivery
    @SeasonFrom = @SeasonFrom,
    @OnlyUnmatched = 0;

;WITH OrchardRows AS (
    SELECT
        CONVERT(nvarchar(50), c01) AS Match_Key,
        CONVERT(nvarchar(50), c07) AS Orchard,
        MAX(TRY_CONVERT(int, c14)) AS Age,
        MAX(TRY_CONVERT(decimal(18, 6), c15)) AS Total_Ha,
        SUM(TRY_CONVERT(decimal(18, 6), c22)) AS Actual_Ton_Delivered,
        MAX(TRY_CONVERT(decimal(18, 6), c25)) AS Target_Ton_Ha,
        MAX(CASE WHEN CONVERT(nvarchar(20), c02) = N'PROJECTED_ONLY' THEN 1 ELSE 0 END) AS Has_No_Delivery,
        MIN(CONVERT(nvarchar(20), c32)) AS Procedure_Status,
        COUNT(DISTINCT CONVERT(nvarchar(20), c32)) AS Procedure_Status_Count
    FROM #ProcedureResults
    WHERE TRY_CONVERT(int, c03) = @SeasonFrom
      AND CONVERT(nvarchar(200), c05) = @ProducerName
      AND CONVERT(nvarchar(50), c07) IN
          (N'V8', N'14', N'26B', N'26C', N'V15', N'V17', N'V1', N'V18', N'26A', N'V16', N'15', N'13', N'V10')
    GROUP BY CONVERT(nvarchar(50), c01), CONVERT(nvarchar(50), c07)
),
OrchardMetrics AS (
    SELECT *,
        CASE WHEN Total_Ha > 0 THEN Actual_Ton_Delivered / Total_Ha ELSE 0 END AS Actual_Ton_Ha,
        CASE WHEN Target_Ton_Ha > 0 AND Total_Ha > 0
             THEN Actual_Ton_Delivered / (Target_Ton_Ha * Total_Ha)
             ELSE 0
        END AS Pct_Target
    FROM OrchardRows
)
SELECT
    Orchard,
    Age,
    Actual_Ton_Delivered,
    Actual_Ton_Ha AS [Actual ton/Ha],
    Target_Ton_Ha AS [Target ton/Ha],
    Pct_Target AS [% of Target],
    CASE
        WHEN Age <= 3 THEN N'Jong Blok'
        WHEN Has_No_Delivery = 1 THEN N'Geen Lewering'
        WHEN COALESCE(Target_Ton_Ha, 0) = 0 THEN N'No Target'
        WHEN Pct_Target <= 0.75 THEN N'Krities'
        WHEN Pct_Target <= 0.85 THEN N'Onder Produksie'
        WHEN Pct_Target <= 1.00 THEN N'Stabiel'
        ELSE N'Optimaal'
    END AS [Status],
    CASE WHEN Procedure_Status_Count = 1 THEN Procedure_Status ELSE N'Multiple' END AS [Procedure Status]
FROM OrchardMetrics
ORDER BY CASE Orchard
    WHEN N'V8' THEN 1 WHEN N'14' THEN 2 WHEN N'26B' THEN 3 WHEN N'26C' THEN 4
    WHEN N'V15' THEN 5 WHEN N'V17' THEN 6 WHEN N'V1' THEN 7 WHEN N'V18' THEN 8
    WHEN N'26A' THEN 9 WHEN N'V16' THEN 10 WHEN N'15' THEN 11 WHEN N'13' THEN 12
    WHEN N'V10' THEN 13
END;

DROP TABLE #ProcedureResults;
GO
