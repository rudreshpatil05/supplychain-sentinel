
import { useMemo, useState } from "react";
import {
  AlertTriangle,
  BarChart3,
  CalendarDays,
  CheckCircle2,
  Database,
  Info,
  TrendingUp,
} from "lucide-react";
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

import type {
  ForecastModel,
  ForecastResponse,
} from "../types/api";
interface ForecastWorkspaceProps {
  forecast: ForecastResponse;
}

function formatDate(value: string): string {
  const date = new Date(`${value}T00:00:00`);

  if (Number.isNaN(date.getTime())) {
    return value;
  }

  return date.toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
  });
}

function formatNumber(value: number): string {
  return new Intl.NumberFormat("en-IN", {
    maximumFractionDigits: 1,
  }).format(value);
}

function modelLabel(model: ForecastModel): string {
  const labels: Record<ForecastModel, string> = {
    naive: "Naive",
    moving_average: "Moving average",
    trend_adjusted: "Trend adjusted",
  };

  return labels[model];
}

function freshnessLabel(value: string): string {
  if (value === "current") return "Current";
  if (value === "recent") return "Recent";
  return "Stale";
}

function FreshnessBadge({ value }: { value: string }) {
  const current = value === "current";
  const recent = value === "recent";

  return (
    <span
      className={`forecast-freshness ${
        current ? "current" : recent ? "recent" : "stale"
      }`}
    >
      {current ? (
        <CheckCircle2 size={14} />
      ) : (
        <AlertTriangle size={14} />
      )}
      {freshnessLabel(value)}
    </span>
  );
}

export default function ForecastWorkspace({
  forecast,
}: ForecastWorkspaceProps) {
  const [selectedKey, setSelectedKey] = useState("");

  const selectedForecast = useMemo(() => {
    if (forecast.data.length === 0) {
      return undefined;
    }

    return (
      forecast.data.find(
        (item) =>
          `${item.product_id}-${item.warehouse_id}` === selectedKey,
      ) ?? forecast.data[0]
    );
  }, [forecast.data, selectedKey]);

  const modelComparison = useMemo(() => {
    if (!selectedForecast) {
      return [];
    }

    return selectedForecast.evaluation
      .slice()
      .sort((a, b) => {
        const left = a.wape_percentage ?? Infinity;
        const right = b.wape_percentage ?? Infinity;
        return left - right;
      });
  }, [selectedForecast]);

  const chartData = useMemo(() => {
    if (!selectedForecast) {
      return [];
    }

    return selectedForecast.forecast.map((item) => ({
      date: formatDate(item.forecast_date),
      demand: item.predicted_demand,
      day: item.day,
    }));
  }, [selectedForecast]);

  if (forecast.data.length === 0) {
    return (
      <section className="panel forecast-empty">
        <AlertTriangle size={22} />
        <h3>No demand forecasts available</h3>
        <p>
          The forecasting API did not return any product and
          warehouse combinations with sufficient historical data.
        </p>
      </section>
    );
  }

  return (
    <div className="forecast-workspace">
      <section className="forecast-header">
        <div>
          <div className="eyebrow">DEMAND INTELLIGENCE</div>
          <h2>Demand forecasting</h2>
          <p>
            Statistical demand projections with historical model
            evaluation and data quality monitoring.
          </p>
        </div>

        <div className="forecast-header-icon">
          <TrendingUp size={25} />
        </div>
      </section>

      <section className="forecast-kpi-grid">
        <article className="forecast-kpi">
          <div className="forecast-kpi-icon blue">
            <Database size={18} />
          </div>
          <span>Product / warehouse pairs</span>
          <strong>{forecast.total_product_warehouse_pairs}</strong>
          <small>Available combinations</small>
        </article>

        <article className="forecast-kpi">
          <div className="forecast-kpi-icon green">
            <CheckCircle2 size={18} />
          </div>
          <span>Successful forecasts</span>
          <strong>{forecast.successful_forecasts}</strong>
          <small>
            {forecast.insufficient_history_count} insufficient history
          </small>
        </article>

        <article className="forecast-kpi">
          <div className="forecast-kpi-icon purple">
            <CalendarDays size={18} />
          </div>
          <span>Forecast horizon</span>
          <strong>{forecast.forecast_horizon_days} days</strong>
          <small>Future daily demand</small>
        </article>

        <article className="forecast-kpi">
          <div className="forecast-kpi-icon amber">
            <BarChart3 size={18} />
          </div>
          <span>History window</span>
          <strong>{forecast.history_window_days} days</strong>
          <small>Configured lookback period</small>
        </article>
      </section>

      <section className="forecast-quality-banner">
        <div className="forecast-quality-icon">
          <AlertTriangle size={19} />
        </div>

        <div>
          <strong>Sales data freshness: {freshnessLabel(forecast.data_freshness)}</strong>
          <p>
            Latest sales record:{" "}
            {forecast.latest_overall_sales_date
              ? formatDate(forecast.latest_overall_sales_date)
              : "Unavailable"}
            . Forecasts are based on the available historical records.
            Refresh the underlying sales data before relying on these
            projections for operational planning.
          </p>
        </div>
      </section>

      <section className="panel forecast-analysis-panel">
        <div className="forecast-panel-heading">
          <div>
            <div className="eyebrow">FORECAST EXPLORER</div>
            <h3>Product demand projection</h3>
            <p>Select a product and warehouse combination.</p>
          </div>

          <FreshnessBadge
            value={selectedForecast?.data_freshness ?? "stale"}
          />
        </div>

        <div className="forecast-selector-grid">
          <label>
            <span>Product and warehouse</span>

            <select
              value={
                selectedForecast
                  ? `${selectedForecast.product_id}-${selectedForecast.warehouse_id}`
                  : ""
              }
              onChange={(event) => setSelectedKey(event.target.value)}
            >
              {forecast.data.map((item) => (
                <option
                  key={`${item.product_id}-${item.warehouse_id}`}
                  value={`${item.product_id}-${item.warehouse_id}`}
                >
                  {item.sku} — {item.warehouse_city}
                </option>
              ))}
            </select>
          </label>

          {selectedForecast && (
            <div className="forecast-selection-info">
              <span>Selected product</span>
              <strong>{selectedForecast.product_name}</strong>
              <small>
                {selectedForecast.warehouse_code} ·{" "}
                {selectedForecast.warehouse_city}
              </small>
            </div>
          )}
        </div>

        {selectedForecast && (
          <>
            <div className="forecast-product-metrics">
              <div>
                <span>Forecast demand</span>
                <strong>
                  {formatNumber(selectedForecast.total_forecast_demand)}
                  {" "}units
                </strong>
              </div>

              <div>
                <span>Daily average</span>
                <strong>
                  {formatNumber(selectedForecast.average_daily_forecast)}
                  {" "}units
                </strong>
              </div>

              <div>
                <span>Historical records</span>
                <strong>{selectedForecast.historical_days} days</strong>
              </div>

              <div>
                <span>Selected model</span>
                <strong>
                  {modelLabel(selectedForecast.selected_model)}
                </strong>
              </div>
            </div>

            <div className="forecast-chart-heading">
              <div>
                <h3>Predicted daily demand</h3>
                <p>
                  Forecast from{" "}
                  {formatDate(selectedForecast.forecast[0]?.forecast_date ?? "")}
                </p>
              </div>

              <span className="forecast-chart-legend">
                <span />
                Predicted units
              </span>
            </div>

            <div className="forecast-chart">
              {chartData.length > 0 ? (
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart
                    data={chartData}
                    margin={{
                      top: 15,
                      right: 20,
                      left: 0,
                      bottom: 5,
                    }}
                  >
                    <CartesianGrid
                      strokeDasharray="3 3"
                      vertical={false}
                      stroke="#e8edf4"
                    />

                    <XAxis
                      dataKey="date"
                      tick={{ fill: "#748197", fontSize: 12 }}
                      axisLine={false}
                      tickLine={false}
                    />

                    <YAxis
                      tick={{ fill: "#748197", fontSize: 12 }}
                      axisLine={false}
                      tickLine={false}
                      width={45}
                    />

                    <Tooltip
                      formatter={(value) => [
                        `${formatNumber(Number(value))} units`,
                        "Predicted demand",
                      ]}
                    />

                    <Line
                      type="monotone"
                      dataKey="demand"
                      name="Predicted demand"
                      stroke="#315efb"
                      strokeWidth={3}
                      dot={{ r: 4, fill: "#315efb" }}
                      activeDot={{ r: 6 }}
                    />
                  </LineChart>
                </ResponsiveContainer>
              ) : (
                <div className="empty-state">
                  No daily forecast points available.
                </div>
              )}
            </div>

            <div className="forecast-table-wrap">
              <h3>Daily forecast breakdown</h3>

              <table>
                <thead>
                  <tr>
                    <th>DAY</th>
                    <th>FORECAST DATE</th>
                    <th>PREDICTED DEMAND</th>
                  </tr>
                </thead>

                <tbody>
                  {selectedForecast.forecast.map((item) => (
                    <tr key={item.day}>
                      <td>Day {item.day}</td>
                      <td>{formatDate(item.forecast_date)}</td>
                      <td>
                        <strong>
                          {formatNumber(item.predicted_demand)} units
                        </strong>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </section>

      {selectedForecast && (
        <section className="panel forecast-model-panel">
          <div className="forecast-panel-heading">
            <div>
              <div className="eyebrow">MODEL VALIDATION</div>
              <h3>Historical model comparison</h3>
              <p>
                Models are compared using chronological backtesting.
                Lower WAPE indicates lower historical percentage error.
              </p>
            </div>
          </div>

          <div className="forecast-model-selected">
            <div>
              <span>Selected model</span>
              <strong>
                {modelLabel(selectedForecast.selected_model)}
              </strong>
            </div>

            <span className="forecast-selected-tag">
              Selected by historical WAPE
            </span>
          </div>

          <div className="forecast-table-wrap">
            <table>
              <thead>
                <tr>
                  <th>MODEL</th>
                  <th>MAE</th>
                  <th>RMSE</th>
                  <th>WAPE</th>
                  <th>FOLDS</th>
                </tr>
              </thead>

              <tbody>
                {modelComparison.map((item) => (
                  <tr key={item.model}>
                    <td>
                      <strong>{modelLabel(item.model)}</strong>

                      {item.model === selectedForecast.selected_model && (
                        <span className="forecast-model-tag">
                          Selected
                        </span>
                      )}
                    </td>

                    <td>{formatNumber(item.mae)}</td>
                    <td>{formatNumber(item.rmse)}</td>
                    <td>
                      {item.wape_percentage === null
                        ? "N/A"
                        : `${formatNumber(item.wape_percentage)}%`}
                    </td>
                    <td>{item.folds}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="forecast-model-explanation">
            <Info size={17} />

            <p>{selectedForecast.selection_reason}</p>
          </div>
        </section>
      )}

      <section className="forecast-method-note">
        <Info size={18} />

        <div>
          <strong>Forecasting methodology and limitations</strong>
          <p>
            This module evaluates naive, moving-average and
            trend-adjusted statistical baselines. It selects the model
            with the lowest available historical WAPE. Historical
            performance does not guarantee future accuracy. Forecasts
            are estimates and must be reviewed alongside current sales,
            inventory and supplier information.
          </p>
        </div>
      </section>

      <div className="forecast-readonly-note">
        <CheckCircle2 size={16} />
        Read-only forecasting · No inventory or purchase orders are modified.
      </div>
    </div>
  );
}
