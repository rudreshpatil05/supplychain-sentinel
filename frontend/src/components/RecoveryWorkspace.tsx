import { useMemo, useState } from "react";

import {
  AlertTriangle,
  ArrowRight,
  Building2,
  CheckCircle2,
  Clock3,
  GitCompareArrows,
  Info,
  Package,
  Search,
  ShieldAlert,
  Truck,
  Warehouse,
} from "lucide-react";

import type {
  RecoveryResponse,
  RecoveryScenario,
  RecoveryShipment,
  RecoveryStrategy,
  Severity,
} from "../types/api";

// --------------------------------------------------
// TYPES
// --------------------------------------------------

interface RecoveryWorkspaceProps {
  recovery: RecoveryResponse;
}

type SeverityFilter = "All" | Severity;

// --------------------------------------------------
// FORMATTERS
// --------------------------------------------------

function formatCurrency(value: number | null | undefined): string {
  if (
    value === null ||
    value === undefined ||
    !Number.isFinite(value)
  ) {
    return "Unavailable";
  }

  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(value);
}

function formatNumber(value: number | null | undefined): string {
  if (
    value === null ||
    value === undefined ||
    !Number.isFinite(value)
  ) {
    return "—";
  }

  return new Intl.NumberFormat("en-IN").format(value);
}

function formatDays(value: number | null | undefined): string {
  if (
    value === null ||
    value === undefined ||
    !Number.isFinite(value)
  ) {
    return "Unavailable";
  }

  return `${value.toFixed(1)} days`;
}

// --------------------------------------------------
// STRATEGY HELPERS
// --------------------------------------------------

function getStrategyLabel(strategy: RecoveryStrategy): string {
  switch (strategy) {
    case "wait_for_shipment":
      return "Wait for shipment";

    case "alternative_supplier":
      return "Alternative supplier";

    case "warehouse_transfer":
      return "Warehouse transfer";

    default:
      return "Recovery strategy";
  }
}

function getStrategyIcon(strategy: RecoveryStrategy) {
  switch (strategy) {
    case "wait_for_shipment":
      return <Clock3 size={18} />;

    case "alternative_supplier":
      return <Truck size={18} />;

    case "warehouse_transfer":
      return <Warehouse size={18} />;

    default:
      return <GitCompareArrows size={18} />;
  }
}

// --------------------------------------------------
// STATUS HELPERS
// --------------------------------------------------

function getSeverityClass(severity: string): string {
  return `status-${severity.toLowerCase().replaceAll(" ", "-")}`;
}

function getRiskClass(risk: string): string {
  return `recovery-risk-${risk.toLowerCase().replaceAll(" ", "-")}`;
}

// --------------------------------------------------
// SCENARIO CARD
// --------------------------------------------------

function ScenarioCard({
  scenario,
}: {
  scenario: RecoveryScenario;
}) {
  return (
    <article className="recovery-scenario-card">
      <div className="recovery-scenario-header">
        <div className="recovery-strategy-title">
          <span className="recovery-strategy-icon">
            {getStrategyIcon(scenario.strategy)}
          </span>

          <div>
            <h4>{scenario.title}</h4>
            <span>{getStrategyLabel(scenario.strategy)}</span>
          </div>
        </div>

        <span
          className={`recovery-risk-badge ${getRiskClass(
            scenario.stockout_risk,
          )}`}
        >
          {scenario.stockout_risk} risk
        </span>
      </div>

      <p className="recovery-scenario-description">
        {scenario.description}
      </p>

      <div className="recovery-scenario-metrics">
        <div>
          <span>Estimated cost</span>
          <strong>{formatCurrency(scenario.estimated_cost)}</strong>
          <small>{scenario.cost_status}</small>
        </div>

        <div>
          <span>Recovery time</span>
          <strong>
            {formatDays(scenario.estimated_recovery_days)}
          </strong>
          <small>{scenario.recovery_time_status}</small>
        </div>
      </div>

      {/* WAIT STRATEGY */}

      {scenario.strategy === "wait_for_shipment" && (
        <div className="recovery-detail-grid">
          <div>
            <span>Current delay</span>
            <strong>
              {formatNumber(scenario.delay_days)} days
            </strong>
          </div>

          <div>
            <span>Projected stock</span>
            <strong>
              {formatNumber(scenario.projected_stock)} units
            </strong>
          </div>

          <div>
            <span>Remaining stock cover</span>
            <strong>
              {formatDays(
                scenario.estimated_remaining_days_of_cover,
              )}
            </strong>
          </div>
        </div>
      )}

      {/* ALTERNATIVE SUPPLIER STRATEGY */}

      {scenario.strategy === "alternative_supplier" && (
        <>
          <div className="recovery-detail-heading">
            <Building2 size={15} />
            Alternative supplier
          </div>

          <div className="recovery-supplier-box">
            <div>
              <strong>
                {scenario.supplier?.supplier_name ?? "Unknown supplier"}
              </strong>

              <span>
                {scenario.supplier?.supplier_code ?? "No supplier code"}
              </span>
            </div>

            <div className="recovery-rank">
              <strong>
                #{scenario.supplier?.rank ?? "—"}
              </strong>
              <span>Ranking</span>
            </div>
          </div>

          <div className="recovery-detail-grid">
            <div>
              <span>Recommended quantity</span>
              <strong>
                {formatNumber(scenario.recommended_quantity)} units
              </strong>
            </div>

            <div>
              <span>Available stock</span>
              <strong>
                {formatNumber(scenario.available_stock)} units
              </strong>
            </div>

            <div>
              <span>Incoming stock</span>
              <strong>
                {formatNumber(scenario.dependable_incoming_stock)} units
              </strong>
            </div>

            <div>
              <span>Minimum order quantity</span>
              <strong>
                {formatNumber(scenario.minimum_order_quantity)} units
              </strong>
            </div>

            <div>
              <span>Unit cost</span>
              <strong>
                {formatCurrency(scenario.unit_cost)}
              </strong>
            </div>

            <div>
              <span>MOQ applied</span>
              <strong>
                {scenario.moq_applied ? "Yes" : "No"}
              </strong>
            </div>
          </div>

          {scenario.supplier_evidence && (
            <div className="recovery-evidence-box">
              <strong>Supplier delivery evidence</strong>

              <div>
                <span>
                  Completed deliveries:{" "}
                  {formatNumber(
                    scenario.supplier_evidence.completed_deliveries,
                  )}
                </span>

                <span>
                  Evidence:{" "}
                  {scenario.supplier_evidence.evidence_level ?? "Unknown"}
                </span>

                <span>
                  Overdue shipments:{" "}
                  {formatNumber(
                    scenario.supplier_evidence.overdue_open_shipments,
                  )}
                </span>
              </div>
            </div>
          )}
        </>
      )}

      {/* WAREHOUSE TRANSFER STRATEGY */}

      {scenario.strategy === "warehouse_transfer" && (
        <>
          <div className="recovery-transfer-route">
            <div>
              <Warehouse size={17} />

              <span>
                <strong>
                  {scenario.source_warehouse?.warehouse_city ??
                    "Source warehouse"}
                </strong>

                <small>
                  {scenario.source_warehouse?.warehouse_code ?? "—"}
                </small>
              </span>
            </div>

            <ArrowRight size={19} />

            <div>
              <Package size={17} />

              <span>
                <strong>
                  {scenario.destination_warehouse?.warehouse_city ??
                    "Destination warehouse"}
                </strong>

                <small>
                  {scenario.destination_warehouse?.warehouse_code ?? "—"}
                </small>
              </span>
            </div>
          </div>

          <div className="recovery-detail-grid">
            <div>
              <span>Transfer quantity</span>
              <strong>
                {formatNumber(
                  scenario.recommended_transfer_quantity,
                )} units
              </strong>
            </div>

            <div>
              <span>Recipient estimated need</span>
              <strong>
                {formatNumber(
                  scenario.recipient_estimated_need,
                )} units
              </strong>
            </div>

            <div>
              <span>Donor available stock</span>
              <strong>
                {formatNumber(scenario.donor_available_stock)} units
              </strong>
            </div>

            <div>
              <span>Donor protected stock</span>
              <strong>
                {formatNumber(scenario.donor_protected_stock)} units
              </strong>
            </div>

            <div>
              <span>Remaining donor stock</span>
              <strong>
                {formatNumber(
                  scenario.remaining_donor_stock_after_transfer,
                )} units
              </strong>
            </div>

            <div>
              <span>Donor daily demand</span>
              <strong>
                {formatNumber(scenario.donor_daily_demand)} units
              </strong>
            </div>
          </div>
        </>
      )}

      {/* ASSUMPTIONS AND EVIDENCE */}

      <details className="recovery-details">
        <summary>
          <Info size={15} />
          Assumptions and evidence
        </summary>

        <div className="recovery-details-content">
          <div>
            <strong>Assumptions</strong>

            {scenario.assumptions.length > 0 ? (
              <ul>
                {scenario.assumptions.map((item, index) => (
                  <li key={`assumption-${index}`}>{item}</li>
                ))}
              </ul>
            ) : (
              <p>No assumptions provided.</p>
            )}
          </div>

          <div>
            <strong>Evidence</strong>

            {scenario.evidence.length > 0 ? (
              <ul>
                {scenario.evidence.map((item, index) => (
                  <li key={`evidence-${index}`}>{item}</li>
                ))}
              </ul>
            ) : (
              <p>No supporting evidence provided.</p>
            )}
          </div>
        </div>
      </details>
    </article>
  );
}

// --------------------------------------------------
// SHIPMENT RECOVERY CARD
// --------------------------------------------------

function ShipmentRecoveryCard({
  shipment,
}: {
  shipment: RecoveryShipment;
}) {
  return (
    <article className="recovery-shipment-card">
      <div className="recovery-shipment-header">
        <div>
          <div className="recovery-shipment-reference">
            <Truck size={17} />
            {shipment.tracking_reference}
          </div>

          <h3>{shipment.product.name}</h3>

          <p>
            {shipment.product.sku} · {shipment.warehouse.city}
          </p>
        </div>

        <span
          className={`status-pill ${getSeverityClass(
            shipment.severity,
          )}`}
        >
          <span className="status-dot" />
          {shipment.severity}
        </span>
      </div>

      <div className="recovery-shipment-summary">
        <div>
          <span>Shipment delay</span>
          <strong>{shipment.delay_days} days</strong>
        </div>

        <div>
          <span>Current supplier</span>
          <strong>{shipment.supplier.name}</strong>
        </div>

        <div>
          <span>Inventory impact</span>
          <strong>{shipment.current_inventory_impact}</strong>
        </div>

        <div>
          <span>Available scenarios</span>
          <strong>{shipment.scenario_count}</strong>
        </div>
      </div>

      <div className="recovery-scenarios-heading">
        <div>
          <h4>Recovery options</h4>
          <p>Compare the possible operational responses.</p>
        </div>

        <span>{shipment.scenarios.length} options</span>
      </div>

      {shipment.scenarios.length > 0 ? (
        <div className="recovery-scenarios-grid">
          {shipment.scenarios.map((scenario, index) => (
            <ScenarioCard
              key={`${shipment.shipment_id}-${scenario.strategy}-${index}`}
              scenario={scenario}
            />
          ))}
        </div>
      ) : (
        <div className="recovery-empty-scenarios">
          <Info size={17} />
          No recovery options could be generated for this shipment.
        </div>
      )}

      <div className="recovery-decision-note">
        <ShieldAlert size={17} />

        <span>{shipment.decision_note}</span>
      </div>
    </article>
  );
}

// --------------------------------------------------
// MAIN RECOVERY WORKSPACE
// --------------------------------------------------

function RecoveryWorkspace({
  recovery,
}: RecoveryWorkspaceProps) {
  const [search, setSearch] = useState("");
  const [severityFilter, setSeverityFilter] =
    useState<SeverityFilter>("All");

  const filteredShipments = useMemo(() => {
    const normalizedSearch = search.trim().toLowerCase();

    return recovery.data.filter((shipment) => {
      const matchesSeverity =
        severityFilter === "All" ||
        shipment.severity === severityFilter;

      const searchableText = [
        shipment.tracking_reference,
        shipment.product.sku,
        shipment.product.name,
        shipment.warehouse.city,
        shipment.supplier.name,
      ]
        .join(" ")
        .toLowerCase();

      const matchesSearch =
        !normalizedSearch ||
        searchableText.includes(normalizedSearch);

      return matchesSeverity && matchesSearch;
    });
  }, [recovery.data, search, severityFilter]);

  return (
    <section className="recovery-workspace">
      {/* KPI SUMMARY */}

      <div className="recovery-kpi-grid">
        <article className="recovery-kpi-card">
          <span className="recovery-kpi-icon">
            <AlertTriangle size={19} />
          </span>

          <div>
            <span>Delayed shipments analyzed</span>
            <strong>
              {formatNumber(
                recovery.total_delayed_shipments_analyzed,
              )}
            </strong>
          </div>
        </article>

        <article className="recovery-kpi-card">
          <span className="recovery-kpi-icon">
            <GitCompareArrows size={19} />
          </span>

          <div>
            <span>Total recovery scenarios</span>
            <strong>
              {formatNumber(recovery.total_scenarios)}
            </strong>
          </div>
        </article>

        <article className="recovery-kpi-card">
          <span className="recovery-kpi-icon">
            <Clock3 size={19} />
          </span>

          <div>
            <span>Wait strategies</span>
            <strong>
              {formatNumber(
                recovery.strategy_summary.wait_for_shipment,
              )}
            </strong>
          </div>
        </article>

        <article className="recovery-kpi-card">
          <span className="recovery-kpi-icon">
            <Truck size={19} />
          </span>

          <div>
            <span>Alternative suppliers</span>
            <strong>
              {formatNumber(
                recovery.strategy_summary.alternative_supplier,
              )}
            </strong>
          </div>
        </article>

        <article className="recovery-kpi-card">
          <span className="recovery-kpi-icon">
            <Warehouse size={19} />
          </span>

          <div>
            <span>Warehouse transfers</span>
            <strong>
              {formatNumber(
                recovery.strategy_summary.warehouse_transfer,
              )}
            </strong>
          </div>
        </article>
      </div>

      {/* READ-ONLY NOTICE */}

      <div className="recovery-readonly-notice">
        <CheckCircle2 size={19} />

        <div>
          <strong>Human-reviewed recovery recommendations</strong>

          <p>
            These scenarios are estimates to support planner
            decisions. No purchase orders or inventory transfers
            are automatically created.
          </p>
        </div>

        <span>
          {recovery.read_only ? "READ ONLY" : "REVIEW REQUIRED"}
        </span>
      </div>

      {/* FILTERS */}

      <div className="recovery-filter-panel">
        <div>
          <h3>Shipment recovery analysis</h3>

          <p>
            Review delayed shipments and compare their available
            recovery strategies.
          </p>
        </div>

        <div className="recovery-filters">
          <label className="recovery-search">
            <Search size={16} />

            <input
              type="search"
              placeholder="Search shipment, SKU, supplier..."
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
          </label>

          <select
            value={severityFilter}
            onChange={(event) =>
              setSeverityFilter(
                event.target.value as SeverityFilter,
              )
            }
            aria-label="Filter shipments by severity"
          >
            <option value="All">All severities</option>
            <option value="Critical">Critical</option>
            <option value="High">High</option>
            <option value="Medium">Medium</option>
            <option value="None">None</option>
          </select>
        </div>
      </div>

      {/* RESULTS */}

      <div className="recovery-results-heading">
        <strong>
          {filteredShipments.length} shipment(s) found
        </strong>

        <span>
          Analysis window: {recovery.period_days} days
        </span>
      </div>

      {filteredShipments.length > 0 ? (
        <div className="recovery-shipment-list">
          {filteredShipments.map((shipment) => (
            <ShipmentRecoveryCard
              key={shipment.shipment_id}
              shipment={shipment}
            />
          ))}
        </div>
      ) : (
        <div className="recovery-empty-state">
          <CheckCircle2 size={28} />

          <h3>No matching recovery scenarios</h3>

          <p>
            Try changing your search or severity filter.
          </p>
        </div>
      )}

      {/* IMPORTANT COST DISCLAIMER */}

      <div className="recovery-footer-note">
        <Info size={16} />

        <p>
          Alternative supplier costs use configured unit costs and
          exclude freight, taxes and emergency premiums. Warehouse
          transfer costs and transit times are unavailable where
          operational data has not been configured. Supplier evidence
          should be interpreted alongside delivery history and sample
          size.
        </p>
      </div>
    </section>
  );
}

export default RecoveryWorkspace;