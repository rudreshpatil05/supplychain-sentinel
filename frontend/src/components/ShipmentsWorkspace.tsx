import { useMemo, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Search,
  Truck,
  X,
} from "lucide-react";

import type {
  ImpactResponse,
  ShipmentDisruption,
  ShipmentResponse,
} from "../types/api";

interface ShipmentsWorkspaceProps {
  shipments: ShipmentResponse;
  impact?: ImpactResponse;
}

type ShipmentFilter = "All" | "Disrupted" | "On time";

function formatNumber(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return "—";
  }

  return new Intl.NumberFormat("en-IN", {
    maximumFractionDigits: 1,
  }).format(value);
}

function formatDays(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return "Unknown";
  }

  return `${formatNumber(value)} days`;
}

function formatDate(value: string | null): string {
  if (!value) {
    return "Not available";
  }

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return "Not available";
  }

  return new Intl.DateTimeFormat("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(date);
}

function severityClass(value: string): string {
  return `shipment-severity-${value.toLowerCase()}`;
}

function getImpactLabel(
  shipment: ShipmentDisruption,
  impact?: ImpactResponse,
): string {
  const matchingImpact = impact?.data.find(
    (item) => item.shipment_id === shipment.shipment_id,
  );

  return matchingImpact?.inventory_impact_level ?? "Unknown";
}

export default function ShipmentsWorkspace({
  shipments,
  impact,
}: ShipmentsWorkspaceProps) {
  const [search, setSearch] = useState("");
  const [selectedFilter, setSelectedFilter] =
    useState<ShipmentFilter>("All");
  const [selectedSeverity, setSelectedSeverity] = useState("All");

  const filteredShipments = useMemo(() => {
    const normalizedSearch = search.trim().toLowerCase();

    return shipments.data.filter((shipment) => {
      const matchesSearch =
        normalizedSearch.length === 0 ||
        [
          shipment.tracking_reference,
          shipment.carrier,
          shipment.product.sku,
          shipment.product.name,
          shipment.supplier.name,
          shipment.supplier.code,
          shipment.warehouse.code,
          shipment.warehouse.city,
          shipment.purchase_order.po_number,
          shipment.shipment_state,
        ]
          .join(" ")
          .toLowerCase()
          .includes(normalizedSearch);

      const matchesStatus =
        selectedFilter === "All" ||
        (selectedFilter === "Disrupted" && shipment.is_disrupted) ||
        (selectedFilter === "On time" && !shipment.is_disrupted);

      const matchesSeverity =
        selectedSeverity === "All" ||
        shipment.severity.toLowerCase() ===
          selectedSeverity.toLowerCase();

      return matchesSearch && matchesStatus && matchesSeverity;
    });
  }, [shipments.data, search, selectedFilter, selectedSeverity]);

  const criticalCount = shipments.severity_summary.critical;
  const highCount = shipments.severity_summary.high;
  const mediumCount = shipments.severity_summary.medium;

  const criticalImpactCount =
    impact?.impact_summary.critical ?? 0;

  const hasFilters =
    search.trim() !== "" ||
    selectedFilter !== "All" ||
    selectedSeverity !== "All";

  function clearFilters() {
    setSearch("");
    setSelectedFilter("All");
    setSelectedSeverity("All");
  }

  return (
    <section className="shipments-workspace">
      {/* SHIPMENT SUMMARY */}
      <div className="shipment-workspace-summary">
        <article className="shipment-summary-card">
          <span className="shipment-summary-label">
            Total shipments
          </span>
          <strong>{formatNumber(shipments.total_shipments)}</strong>
          <span className="shipment-summary-note">
            All tracked shipment records
          </span>
        </article>

        <article className="shipment-summary-card">
          <span className="shipment-summary-label">
            Disrupted shipments
          </span>
          <strong className="shipment-number-danger">
            {formatNumber(shipments.disrupted_shipments)}
          </strong>
          <span className="shipment-summary-note">
            Deliveries classified as delayed
          </span>
        </article>

        <article className="shipment-summary-card">
          <span className="shipment-summary-label">
            Critical delays
          </span>
          <strong className="shipment-number-danger">
            {formatNumber(criticalCount)}
          </strong>
          <span className="shipment-summary-note">
            Highest delay severity
          </span>
        </article>

        <article className="shipment-summary-card">
          <span className="shipment-summary-label">
            Critical inventory impact
          </span>
          <strong className="shipment-number-warning">
            {impact ? formatNumber(criticalImpactCount) : "—"}
          </strong>
          <span className="shipment-summary-note">
            Additional-delay scenario
          </span>
        </article>
      </div>

      {/* DELAY SEVERITY BREAKDOWN */}
      <article className="panel shipment-severity-panel">
        <div className="section-heading">
          <div>
            <span className="page-eyebrow">DELIVERY EXCEPTIONS</span>
            <h2>Delay severity breakdown</h2>
            <p>
              Shipment counts grouped by the backend delay classification.
            </p>
          </div>
        </div>

        <div className="shipment-severity-grid">
          <div className="shipment-severity-item">
            <span className="shipment-severity-indicator severity-critical" />
            <span>Critical</span>
            <strong>{criticalCount}</strong>
          </div>

          <div className="shipment-severity-item">
            <span className="shipment-severity-indicator severity-high" />
            <span>High</span>
            <strong>{highCount}</strong>
          </div>

          <div className="shipment-severity-item">
            <span className="shipment-severity-indicator severity-medium" />
            <span>Medium</span>
            <strong>{mediumCount}</strong>
          </div>

          <div className="shipment-severity-item">
            <span className="shipment-severity-indicator severity-none" />
            <span>No disruption</span>
            <strong>{shipments.severity_summary.none}</strong>
          </div>
        </div>
      </article>

      {/* SHIPMENT REGISTER */}
      <article className="panel shipment-register-panel">
        <div className="section-heading">
          <div>
            <span className="page-eyebrow">LOGISTICS MONITOR</span>
            <h2>Shipment register</h2>
            <p>
              Investigate deliveries, supplier information and destination
              inventory exposure.
            </p>
          </div>

          <span className="shipment-result-count">
            {filteredShipments.length} of {shipments.total_shipments} records
          </span>
        </div>

        {/* SEARCH AND FILTERS */}
        <div className="shipment-toolbar">
          <label className="shipment-search">
            <Search size={16} />

            <input
              type="search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search tracking, SKU, supplier, carrier..."
              aria-label="Search shipments"
            />

            {search && (
              <button
                type="button"
                className="shipment-clear-search"
                onClick={() => setSearch("")}
                aria-label="Clear search"
              >
                <X size={15} />
              </button>
            )}
          </label>

          <label className="shipment-filter">
            <span>Shipment status</span>
            <select
              value={selectedFilter}
              onChange={(event) =>
                setSelectedFilter(event.target.value as ShipmentFilter)
              }
            >
              <option value="All">All shipments</option>
              <option value="Disrupted">Disrupted</option>
              <option value="On time">Not disrupted</option>
            </select>
          </label>

          <label className="shipment-filter">
            <span>Delay severity</span>
            <select
              value={selectedSeverity}
              onChange={(event) => setSelectedSeverity(event.target.value)}
            >
              <option value="All">All severities</option>
              <option value="Critical">Critical</option>
              <option value="High">High</option>
              <option value="Medium">Medium</option>
              <option value="None">None</option>
            </select>
          </label>

          {hasFilters && (
            <button
              type="button"
              className="shipment-reset-button"
              onClick={clearFilters}
            >
              <X size={14} />
              Clear filters
            </button>
          )}
        </div>

        {/* SHIPMENT TABLE */}
        {filteredShipments.length > 0 ? (
          <div className="table-scroll">
            <table className="shipment-data-table">
              <thead>
                <tr>
                  <th>TRACKING / PO</th>
                  <th>CARRIER</th>
                  <th>PRODUCT</th>
                  <th>SUPPLIER</th>
                  <th>DESTINATION</th>
                  <th>EXPECTED DELIVERY</th>
                  <th>DELAY</th>
                  <th>STOCK COVER</th>
                  <th>INVENTORY IMPACT</th>
                  <th>SEVERITY</th>
                </tr>
              </thead>

              <tbody>
                {filteredShipments.map((shipment) => {
                  const impactLabel = getImpactLabel(shipment, impact);

                  return (
                    <tr key={shipment.shipment_id}>
                      <td>
                        <strong className="shipment-tracking">
                          {shipment.tracking_reference}
                        </strong>
                        <span className="cell-subtitle">
                          {shipment.purchase_order.po_number}
                        </span>
                      </td>

                      <td>{shipment.carrier}</td>

                      <td>
                        <strong>{shipment.product.sku}</strong>
                        <span className="cell-subtitle">
                          {shipment.product.name}
                        </span>
                      </td>

                      <td>
                        <strong>{shipment.supplier.code}</strong>
                        <span className="cell-subtitle">
                          {shipment.supplier.name}
                        </span>
                      </td>

                      <td>
                        <strong>{shipment.warehouse.code}</strong>
                        <span className="cell-subtitle">
                          {shipment.warehouse.city}
                        </span>
                      </td>

                      <td>
                        {formatDate(shipment.expected_delivery_date)}
                      </td>

                      <td>
                        <strong>
                          {shipment.delay_days > 0
                            ? `${shipment.delay_days} days`
                            : "—"}
                        </strong>
                      </td>

                      <td>
                        {formatDays(shipment.inventory_impact.days_of_cover)}
                      </td>

                      <td>
                        <span
                          className={`shipment-impact-pill ${severityClass(
                            impactLabel,
                          )}`}
                        >
                          {impactLabel}
                        </span>
                      </td>

                      <td>
                        <span
                          className={`shipment-severity-pill ${severityClass(
                            shipment.severity,
                          )}`}
                        >
                          {shipment.severity}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="shipment-empty-state">
            {hasFilters ? (
              <>
                <Search size={24} />
                <strong>No matching shipments</strong>
                <span>
                  Try another search term or change the selected filters.
                </span>
                <button
                  type="button"
                  className="shipment-reset-button"
                  onClick={clearFilters}
                >
                  Clear filters
                </button>
              </>
            ) : (
              <>
                <Truck size={24} />
                <strong>No shipment records returned</strong>
                <span>The shipment API returned an empty dataset.</span>
              </>
            )}
          </div>
        )}
      </article>

      {/* INVENTORY IMPACT SCENARIO */}
      <article className="panel shipment-impact-panel">
        <div className="section-heading">
          <div>
            <span className="page-eyebrow">INVENTORY EXPOSURE</span>
            <h2>Potential impact of further delays</h2>
            <p>
              Scenario estimates for delayed shipments, matched by shipment ID.
            </p>
          </div>
        </div>

        {impact ? (
          <>
            <div className="shipment-impact-summary">
              <div>
                <strong>{impact.impact_summary.critical}</strong>
                <span>Critical</span>
              </div>
              <div>
                <strong>{impact.impact_summary.high}</strong>
                <span>High</span>
              </div>
              <div>
                <strong>{impact.impact_summary.medium}</strong>
                <span>Medium</span>
              </div>
              <div>
                <strong>{impact.impact_summary.low}</strong>
                <span>Low</span>
              </div>
              <div>
                <strong>{impact.impact_summary.unknown}</strong>
                <span>Unknown</span>
              </div>
            </div>

            <div className="shipment-scenario-note">
              <AlertTriangle size={17} />
              <p>{impact.scenario_assumption}</p>
            </div>

            {impact.data.length > 0 ? (
              <div className="shipment-impact-list">
                {impact.data.slice(0, 6).map((item) => {
                  const shipment = shipments.data.find(
                    (record) => record.shipment_id === item.shipment_id,
                  );

                  return (
                    <div
                      className="shipment-impact-row"
                      key={item.shipment_id}
                    >
                      <div className="shipment-impact-identity">
                        <strong>{item.tracking_reference}</strong>
                        <span>
                          {shipment
                            ? `${shipment.product.sku} · ${shipment.warehouse.code}`
                            : `Shipment #${item.shipment_id}`}
                        </span>
                      </div>

                      <div className="shipment-impact-metric">
                        <strong>
                          {formatDays(
                            item.inventory_impact.estimated_remaining_days_of_cover,
                          )}
                        </strong>
                        <span>Estimated remaining cover</span>
                      </div>

                      <div className="shipment-impact-metric">
                        <strong>
                          {formatNumber(
                            item.inventory_impact.projected_stock_after_scenario,
                          )}
                        </strong>
                        <span>Projected stock</span>
                      </div>

                      <span
                        className={`shipment-impact-pill ${severityClass(
                          item.inventory_impact_level,
                        )}`}
                      >
                        {item.inventory_impact_level}
                      </span>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="shipment-empty-state">
                <CheckCircle2 size={22} />
                No delayed shipments were included in the impact analysis.
              </div>
            )}
          </>
        ) : (
          <div className="shipment-empty-state">
            <AlertTriangle size={22} />
            <strong>Impact analysis unavailable</strong>
            <span>
              Shipment disruption data is available, but the impact API did not
              return data.
            </span>
          </div>
        )}
      </article>
    </section>
  );
}