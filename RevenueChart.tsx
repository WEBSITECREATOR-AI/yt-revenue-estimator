"use client";

import React from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { CurrencyCode, EstimatorResult } from "@/lib/estimator/types";

interface RevenueChartProps {
  result: EstimatorResult;
  currency: CurrencyCode;
}

export function RevenueChart({ result, currency }: RevenueChartProps) {
  const isInr = currency === "INR";
  const pick = (usd: number, inr: number) => Math.round(isInr ? inr : usd);

  const data = [
    {
      name: "Long-Form",
      LOW: pick(result.formats.longForm.revenue.lowUsd, result.formats.longForm.revenue.lowInr),
      MID: pick(result.formats.longForm.revenue.midUsd, result.formats.longForm.revenue.midInr),
      HIGH: pick(result.formats.longForm.revenue.highUsd, result.formats.longForm.revenue.highInr),
    },
    {
      name: "Shorts",
      LOW: pick(result.formats.shorts.revenue.lowUsd, result.formats.shorts.revenue.lowInr),
      MID: pick(result.formats.shorts.revenue.midUsd, result.formats.shorts.revenue.midInr),
      HIGH: pick(result.formats.shorts.revenue.highUsd, result.formats.shorts.revenue.highInr),
    },
    {
      name: "Live",
      LOW: pick(result.formats.live.revenue.lowUsd, result.formats.live.revenue.lowInr),
      MID: pick(result.formats.live.revenue.midUsd, result.formats.live.revenue.midInr),
      HIGH: pick(result.formats.live.revenue.highUsd, result.formats.live.revenue.highInr),
    },
  ].filter((d) => d.HIGH > 0 || d.MID > 0);

  if (result.speculative.enabled && result.speculative.totalUsd > 0) {
    const specVal = pick(result.speculative.totalUsd, result.speculative.totalInr);
    data.push({
      name: "Speculative*",
      LOW: 0,
      MID: specVal,
      HIGH: specVal,
    });
  }

  if (data.length === 0) {
    return (
      <div className="flex h-48 items-center justify-center rounded-xl border border-dashed border-slate-300 text-sm text-slate-500 dark:border-slate-700 dark:text-slate-400">
        Enter monthly views above to see the revenue breakdown chart.
      </div>
    );
  }

  const symbol = isInr ? "₹" : "$";

  return (
    <div className="h-64 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 10, right: 16, left: 4, bottom: 4 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" opacity={0.25} />
          <XAxis dataKey="name" tick={{ fontSize: 12, fill: "#64748b" }} />
          <YAxis
            tick={{ fontSize: 12, fill: "#64748b" }}
            tickFormatter={(v: number) => `${symbol}${v >= 1000 ? `${(v / 1000).toFixed(0)}k` : v}`}
          />
          <Tooltip
            formatter={(value) => {
              const num = typeof value === "number" ? value : Number(value ?? 0);
              return `${symbol}${new Intl.NumberFormat(isInr ? "en-IN" : "en-US").format(
                Number.isFinite(num) ? num : 0
              )}`;
            }}
            contentStyle={{
              borderRadius: "0.75rem",
              border: "1px solid #cbd5e1",
              fontSize: "12px",
            }}
          />
          <Bar dataKey="LOW" fill="#94a3b8" radius={[4, 4, 0, 0]} />
          <Bar dataKey="MID" fill="#2563eb" radius={[4, 4, 0, 0]} />
          <Bar dataKey="HIGH" fill="#10b981" radius={[4, 4, 0, 0]} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
