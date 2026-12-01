'use client';

import { LineChart, Line, XAxis, YAxis, CartesianGrid } from 'recharts';
import { ChartContainer, ChartTooltip, ChartTooltipContent, ChartLegend, ChartLegendContent, type ChartConfig } from "@/components/ui/chart";

interface LineChartProps {
  data: Record<string, string | number>[];
  config: ChartConfig;
  xAxisKey: string;
}

export default function ReusableLineChart({ data, config, xAxisKey }: LineChartProps) {
  const lines = Object.keys(config);

  return (
    <ChartContainer config={config} className="w-full h-full">
        <LineChart
          data={data}
          margin={{
            top: 20,
            right: 20,
            bottom: 20,
            left: 20,
          }}
        >
          <CartesianGrid vertical={false} />
          <XAxis
            dataKey={xAxisKey}
            tickLine={false}
            axisLine={false}
            tickMargin={8}
            tickFormatter={(value) => value}
          />
          <YAxis
             tickLine={false}
             axisLine={false}
             tickMargin={8}
          />
          <ChartTooltip
            cursor={false}
            content={<ChartTooltipContent indicator="dot" />}
          />
          <ChartLegend content={<ChartLegendContent />} />
          {lines.map((lineKey) => (
            <Line
              key={lineKey}
              dataKey={lineKey}
              type="monotone"
              stroke={config[lineKey].color}
              strokeWidth={2}
              dot={false}
            />
          ))}
        </LineChart>
    </ChartContainer>
  );
}
