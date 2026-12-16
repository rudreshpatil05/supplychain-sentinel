import {
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
} from "recharts";
import type { InventoryResponse } from "../types/api";

interface InventoryRiskChartProps {
  riskSummary: InventoryResponse["risk_summary"];
}

export default function InventoryRiskChart({
  riskSummary,
}: InventoryRiskChartProps) {
  const chartData = [
    { name: "Critical", value: riskSummary.critical },
    { name: "High", value: riskSummary.high },
    { name: "Medium", value: riskSummary.medium },
    { name: "Low", value: riskSummary.low },
  ];

  return (
    <div className="risk-chart-wrap">
      <ResponsiveContainer width="100%" height="100%">
        <PieChart>
          <Pie
            data={chartData}
            dataKey="value"
            nameKey="name"
            cx="50%"
            cy="50%"
            innerRadius={52}
            outerRadius={76}
            paddingAngle={3}
            stroke="none"
          >
            <Cell fill="#e25e64" />
            <Cell fill="#e9a04e" />
            <Cell fill="#e8c45a" />
            <Cell fill="#54b78a" />
          </Pie>
          <Tooltip
            formatter={(value) => [
              `${Number(value).toLocaleString("en-IN")} records`,
              "Inventory",
            ]}
          />
        </PieChart>
      </ResponsiveContainer>
    </div>
  );
}
