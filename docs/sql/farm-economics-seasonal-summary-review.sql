-- REVIEW ONLY: Do not apply without reviewing delivery identity and reconciling totals.
-- Duplicate rows are collapsed only within the same orchard output group and
-- delivery identity. The source procedure may already have duplicated bins.
-- Status is retained from the source procedure; it is calculated per delivery.
CREATE OR ALTER PROCEDURE [dbo].[stpBI_Orchard_Seasonal_Summary]
    @Season int,
    @ProducerFilter varchar(50) = NULL
AS
BEGIN
    SET NOCOUNT ON;

    IF OBJECT_ID('tempdb..#RawData') IS NOT NULL DROP TABLE #RawData;

    CREATE TABLE #RawData (
        Match_Key varchar(200), Match_Status varchar(20),
        Season int, Pad_Producer varchar(50), ProducerName varchar(100),
        PUC varchar(50), Orchard varchar(50), FruitGroup varchar(100),
        Cultivar varchar(50), FruitCode varchar(50), PlantYear int, TreeCount int,
        BIGStatus varchar(50), Age int, U_Hectars decimal(18,4), Bearing_Ha decimal(18,4),
        ProjectionCandidates int, HasProducerConflict bit, HasUnmatchedDelivery bit,
        SumBinsDelivered int, SumKgDelivered decimal(18,2),
        Actual_Ton_Delivered decimal(18,4), [Actual ton/Ha] decimal(18,4), [Actual kg/Tree] decimal(18,4),
        [Target ton/Ha] decimal(18,4), [Target Ton] decimal(18,4), [Target kg/Tree] decimal(18,4),
        [Difference Ton] decimal(18,4), [Difference ton/Ha] decimal(18,4), [Difference kg/Tree] decimal(18,4),
        [% of Target] decimal(18,4), [Status] nvarchar(50), [Tree_Stages] nvarchar(50),
        Del_Season int, Delivery_Date date, Del_Number varchar(100), Run_Number varchar(100),
        Del_Producer varchar(50), Tipe varchar(50), Del_PUC varchar(50), Del_Orchard varchar(50),
        Delivered_Packhouse varchar(50), Del_Variety varchar(50),
        Del_OGBins int, Del_OGBins_KG decimal(18,2), Orchard_DocEntry int
    );

    INSERT INTO #RawData
    EXEC [dbo].[stpBI_Orchard_Projection_vs_Delivery]
        @SeasonFrom = @Season,
        @OnlyUnmatched = 0;

    IF EXISTS (
        SELECT 1 FROM #RawData
        WHERE Season = @Season
          AND Match_Status = 'MATCHED'
          AND (@ProducerFilter IS NULL OR Pad_Producer = @ProducerFilter)
          AND (Del_Number IS NULL OR Run_Number IS NULL OR Delivery_Date IS NULL
               OR SumBinsDelivered IS NULL OR SumKgDelivered IS NULL)
    )
        THROW 51001, 'Matched delivery has a missing identifier or total.', 1;

    -- Different totals for the same key are ambiguous; never silently choose one.
    IF EXISTS (
        SELECT 1 FROM #RawData
        WHERE Season = @Season
          AND Match_Status = 'MATCHED'
          AND (@ProducerFilter IS NULL OR Pad_Producer = @ProducerFilter)
        GROUP BY Season, Pad_Producer, ProducerName, PUC, Orchard, FruitCode, FruitGroup,
                 Cultivar, Age, TreeCount, U_Hectars, Del_Number, Run_Number, Delivery_Date,
                 Del_Producer, Tipe, Del_PUC, Del_Orchard, Delivered_Packhouse, Del_Variety, Orchard_DocEntry
        HAVING MIN(SumBinsDelivered) <> MAX(SumBinsDelivered)
            OR MIN(SumKgDelivered) <> MAX(SumKgDelivered)
    )
        THROW 51002, 'Duplicate delivery identifiers have conflicting totals.', 1;

    ;WITH UniqueDeliveries AS (
        SELECT Season, Pad_Producer, ProducerName, PUC, Orchard, FruitCode, FruitGroup,
               Cultivar, Age, TreeCount, U_Hectars,
               Del_Number, Run_Number, Delivery_Date, Del_Producer, Tipe,
               Del_PUC, Del_Orchard, Delivered_Packhouse, Del_Variety, Orchard_DocEntry,
               MAX(SumBinsDelivered) AS SumBinsDelivered,
               MAX(SumKgDelivered) AS SumKgDelivered,
               MAX([Target ton/Ha]) AS [Target ton/Ha],
               MAX([Target Ton]) AS [Target Ton],
               MAX([Target kg/Tree]) AS [Target kg/Tree],
               MAX([Status]) AS [Status],
               MAX([Tree_Stages]) AS [Tree_Stages]
        FROM #RawData
        WHERE Season = @Season
          AND Match_Status IN ('MATCHED', 'PROJECTED_ONLY')
          AND (@ProducerFilter IS NULL OR Pad_Producer = @ProducerFilter)
        GROUP BY Season, Pad_Producer, ProducerName, PUC, Orchard, FruitCode, FruitGroup,
                 Cultivar, Age, TreeCount, U_Hectars, Del_Number, Run_Number, Delivery_Date,
                 Del_Producer, Tipe, Del_PUC, Del_Orchard, Delivered_Packhouse, Del_Variety, Orchard_DocEntry
    )
    SELECT
        Season,
        Pad_Producer,
        ProducerName,
        PUC,
        Orchard,
        FruitCode,
        FruitGroup,
        Cultivar,
        Age,
        TreeCount,
        U_Hectars,
        ISNULL(SUM(SumBinsDelivered), 0) AS [Bins_Delivered],
        ISNULL(SUM(SumKgDelivered), 0) AS [Kg_Delivered],
        (ISNULL(SUM(SumKgDelivered), 0) / 1000.0) AS [Actual_Ton],
        CASE WHEN MAX(U_Hectars) > 0 THEN (ISNULL(SUM(SumKgDelivered), 0) / 1000.0) / MAX(U_Hectars) ELSE 0 END AS [Actual ton/Ha],
        CASE WHEN MAX(TreeCount) > 0 THEN ISNULL(SUM(SumKgDelivered), 0) / MAX(TreeCount) ELSE 0 END AS [Actual kg/Tree],
        MAX([Target ton/Ha]) AS [Target ton/Ha],
        MAX([Target Ton]) AS [Target Ton],
        MAX([Target kg/Tree]) AS [Target kg/Tree],
        CASE WHEN MAX(U_Hectars) > 0
             THEN (ISNULL(SUM(SumKgDelivered), 0) / 1000.0) - MAX([Target Ton])
             ELSE 0 END AS [Difference Ton],
        CASE WHEN MAX(U_Hectars) > 0
             THEN ((ISNULL(SUM(SumKgDelivered), 0) / 1000.0) / MAX(U_Hectars)) - MAX([Target ton/Ha])
             ELSE 0 END AS [Difference ton/Ha],
        CASE WHEN MAX(TreeCount) > 0
             THEN (ISNULL(SUM(SumKgDelivered), 0) / MAX(TreeCount)) - MAX([Target kg/Tree])
             ELSE 0 END AS [Difference kg/Tree],
        CASE WHEN MAX(TreeCount) > 0 AND MAX([Target kg/Tree]) > 0
             THEN (ISNULL(SUM(SumKgDelivered), 0) / MAX(TreeCount)) / MAX([Target kg/Tree])
             ELSE 0 END AS [% of Target],
        MAX([Status]) AS [Status],
        MAX([Tree_Stages]) AS [Tree_Stages]
    FROM UniqueDeliveries
    GROUP BY
        Season, Pad_Producer, ProducerName, PUC, Orchard, FruitCode, FruitGroup,
        Cultivar, Age, TreeCount, U_Hectars
    ORDER BY ProducerName, Orchard;

    DROP TABLE #RawData;
END
