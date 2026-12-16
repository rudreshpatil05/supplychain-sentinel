import { useMemo, useState } from "react";
import { Search, X, Package, AlertTriangle } from "lucide-react";
import type {
  InventoryResponse,
  InventoryRisk,
  RiskLevel,
} from "../types/api";

interface InventoryWorkspaceProps {
  inventory: InventoryResponse;
}

const riskLevels: Array<"All" | RiskLevel> = [
  "All",
  "Critical",
  "High",
  "Medium",
  "Low",
];

function formatNumber(value: number): string {
  return new Intl.NumberFormat("en-IN", {
    maximumFractionDigits: 1,
  }).format(value);
}

function formatDays(value: number | null): string {
  if (value === null || !Number.isFinite(value)) {
    return "Unknown";
  }

  return `${formatNumber(value)} days`;
}

function getRiskClass(level: RiskLevel): string {
  return `status-${level.toLowerCase()}`;
}

export default function InventoryWorkspace({
  inventory,
}: InventoryWorkspaceProps) {
  const [search, setSearch] = useState("");
  const [selectedRisk, setSelectedRisk] = useState<
    "All" | RiskLevel
  >("All");

  const filteredInventory = useMemo(() => {
    const normalizedSearch = search.trim().toLowerCase();

    return inventory.data.filter((item) => {
      const matchesRisk =
        selectedRisk === "All" ||
        item.risk_level === selectedRisk;

      const searchableText = [
        item.sku,
        item.product_name,
        item.warehouse_code,
        item.warehouse_city,
        item.risk_reason,
      ]
        .join(" ")
        .toLowerCase();

      const matchesSearch =
        normalizedSearch.length === 0 ||
        searchableText.includes(normalizedSearch);

      return matchesRisk && matchesSearch;
    });
  }, [inventory.data, search, selectedRisk]);

  const filteredSummary = useMemo(() => {
    return filteredInventory.reduce(
      (summary, item) => {
        summary[item.risk_level] += 1;
        return summary;
      },
      {
        Critical: 0,
        High: 0,
        Medium: 0,
        Low: 0,
      },
    );
  }, [filteredInventory]);

  const hasFilters = search.trim() !== "" || selectedRisk !== "All";

  function clearFilters() {
    setSearch("");
    setSelectedRisk("All");
  }

  return (
    <section className="inventory-workspace">
      {/* INVENTORY SUMMARY */}

      <div className="inventory-workspace-summary">
        <article className="inventory-summary-card">
          <span className="inventory-summary-label">
            Total stock records
          </span>
          <strong>{formatNumber(inventory.total_records)}</strong>
          <span className="inventory-summary-note">
            All product and warehouse combinations
          </span>
        </article>

        <article className="inventory-summary-card">
          <span className="inventory-summary-label">
            Critical risks
          </span>
          <strong className="inventory-number-critical">
            {formatNumber(filteredSummary.Critical)}
          </strong>
          <span className="inventory-summary-note">
            Immediate planner attention
          </span>
        </article>

        <article className="inventory-summary-card">
          <span className="inventory-summary-label">
            High risks
          </span>
          <strong className="inventory-number-high">
            {formatNumber(filteredSummary.High)}
          </strong>
          <span className="inventory-summary-note">
            Stock approaching risk thresholds
          </span>
        </article>

        <article className="inventory-summary-card">
          <span className="inventory-summary-label">
            Matching records
          </span>
          <strong>{formatNumber(filteredInventory.length)}</strong>
          <span className="inventory-summary-note">
            Based on the current filters
          </span>
        </article>
      </div>

      {/* RISK DISTRIBUTION */}

      <article className="panel inventory-breakdown-panel">
        <div className="section-heading">
          <div>
            <span className="page-eyebrow">STOCK HEALTH</span>
            <h2>Inventory risk breakdown</h2>
            <p>
              Risk counts update when you search or filter records.
            </p>
          </div>
        </div>

        <div className="inventory-breakdown-grid">
          {riskLevels
            .filter((level): level is RiskLevel => level !== "All")
            .map((level) => (
              <button
                type="button"
                className={`inventory-risk-filter ${
                  selectedRisk === level ? "selected" : ""
                }`}
                key={level}
                onClick={() =>
                  setSelectedRisk((current) =>
                    current === level ? "All" : level,
                  )
                }
                aria-pressed={selectedRisk === level}
              >
                <span
                  className={`risk-stat-dot dot-${level.toLowerCase()}`}
                />
                <span>{level}</span>
                <strong>{filteredSummary[level]}</strong>
              </button>
            ))}
        </div>
      </article>

      {/* SEARCH AND FILTERS */}

      <article className="panel inventory-table-panel">
        <div className="section-heading">
          <div>
            <span className="page-eyebrow">INVENTORY REGISTER</span>
            <h2>Product and warehouse stock</h2>
            <p>
              Search stock positions and investigate individual risk signals.
            </p>
          </div>

          <span className="inventory-result-count">
            {filteredInventory.length} of {inventory.total_records} records
          </span>
        </div>

        <div className="inventory-toolbar">
          <label className="inventory-search">
            <Search size={16} />
            <input
              type="search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search SKU, product, warehouse..."
              aria-label="Search inventory records"
            />
            {search && (
              <button
                type="button"
                className="inventory-clear-search"
                onClick={() => setSearch("")}
                aria-label="Clear search"
              >
                <X size={15} />
              </button>
            )}
          </label>

          <label className="inventory-filter">
            <span>Risk level</span>
            <select
              value={selectedRisk}
              onChange={(event) =>
                setSelectedRisk(event.target.value as "All" | RiskLevel)
              }
              aria-label="Filter by risk level"
            >
              {riskLevels.map((level) => (
                <option key={level} value={level}>
                  {level === "All" ? "All risk levels" : level}
                </option>
              ))}
            </select>
          </label>

          {hasFilters && (
            <button
              type="button"
              className="inventory-reset-button"
              onClick={clearFilters}
            >
              <X size={14} />
              Clear filters
            </button>
          )}
        </div>

        {/* INVENTORY TABLE */}

        {filteredInventory.length > 0 ? (
          <div className="table-scroll">
            <table className="inventory-data-table">
              <thead>
                <tr>
                  <th>PRODUCT</th>
                  <th>WAREHOUSE</th>
                  <th>ON HAND</th>
                  <th>RESERVED</th>
                  <th>AVAILABLE</th>
                  <th>AVG. DEMAND / DAY</th>
                  <th>STOCK COVER</th>
                  <th>REORDER POINT</th>
                  <th>SAFETY STOCK</th>
                  <th>RISK</th>
                </tr>
              </thead>

              <tbody>
                {filteredInventory.map((item: InventoryRisk) => (
                  <tr
                    key={`${item.product_id}-${item.warehouse_id}`}
                  >
                    <td>
                      <strong className="inventory-sku">
                        {item.sku}
                      </strong>
                      <span className="cell-subtitle">
                        {item.product_name}
                      </span>
                    </td>

                    <td>
                      <strong>{item.warehouse_code}</strong>
                      <span className="cell-subtitle">
                        {item.warehouse_city}
                      </span>
                    </td>

                    <td>{formatNumber(item.quantity_on_hand)}</td>
                    <td>{formatNumber(item.quantity_reserved)}</td>

                    <td>
                      <strong>{formatNumber(item.available_stock)}</strong>
                    </td>

                    <td>{formatNumber(item.average_daily_demand)}</td>

                    <td>{formatDays(item.days_of_cover)}</td>

                    <td>{formatNumber(item.reorder_point)}</td>

                    <td>{formatNumber(item.safety_stock)}</td>

                    <td>
                      <span
                        className={`status-pill ${getRiskClass(item.risk_level)}`}
                      >
                        <span className="status-dot" />
                        {item.risk_level}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="inventory-empty-state">
            {hasFilters ? (
              <>
                <Search size={24} />
                <strong>No matching inventory records</strong>
                <span>
                  Try another search term or change the risk filter.
                </span>
                <button
                  type="button"
                  onClick={clearFilters}
                  className="inventory-reset-button"
                >
                  Clear filters
                </button>
              </>
            ) : (
              <>
                <Package size={24} />
                <strong>No inventory records returned</strong>
                <span>
                  The inventory API returned an empty dataset.
                </span>
              </>
            )}
          </div>
        )}
      </article>

      {/* RISK EXPLANATION */}

      <article className="panel inventory-guidance-panel">
        <AlertTriangle size={18} />
        <div>
          <strong>How to interpret inventory risk</strong>
          <p>
            Risk levels are calculated by the backend using available
            stock, safety stock, reorder point and estimated days of
            demand coverage. Review the risk reason in the API record
            before deciding on a replenishment or transfer action.
          </p>
        </div>
      </article>
    </section>
  );
}