USE [ProduceTrack];
GO

-- v2: stpBI_Orchard_Projection_vs_Delivery now returns ONE row per orchard (Match_Key),
-- with Status, % of Target and actuals already calculated on orchard totals.
-- This procedure therefore passes those values through without SUM()/MAX().
ALTER PROCEDURE [dbo].[stpBI_Orchard_Seasonal_Summary]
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

    -- The source procedure must return one row per orchard; fail loudly if it does not.
    IF EXISTS (
        SELECT 1 FROM #RawData
        WHERE Season = @Season
          AND Match_Status IN ('MATCHED', 'PROJECTED_ONLY')
          AND (@ProducerFilter IS NULL OR Pad_Producer = @ProducerFilter)
        GROUP BY Match_Key
        HAVING COUNT(*) > 1
    )
        THROW 51003, 'Projection procedure returned more than one row for an orchard (Match_Key).', 1;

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
        ISNULL(SumBinsDelivered, 0) AS [Bins_Delivered],
        ISNULL(SumKgDelivered, 0) AS [Kg_Delivered],
        ISNULL(Actual_Ton_Delivered, 0) AS [Actual_Ton],
        ISNULL([Actual ton/Ha], 0) AS [Actual ton/Ha],
        ISNULL([Actual kg/Tree], 0) AS [Actual kg/Tree],
        [Target ton/Ha],
        [Target Ton],
        [Target kg/Tree],
        [Difference Ton],
        [Difference ton/Ha],
        [Difference kg/Tree],
        [% of Target],
        [Status],
        [Tree_Stages]
    FROM #RawData
    WHERE Season = @Season
      AND Match_Status IN ('MATCHED', 'PROJECTED_ONLY')
      AND (@ProducerFilter IS NULL OR Pad_Producer = @ProducerFilter)
    ORDER BY ProducerName, Orchard;

    DROP TABLE #RawData;
END

GO
