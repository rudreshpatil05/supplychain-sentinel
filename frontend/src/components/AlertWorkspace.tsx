
import { useMemo, useState } from "react";

import {
  AlertTriangle,
  Bell,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  CircleAlert,
  ClipboardList,
  Info,
  Package,
  Search,
  ShieldCheck,
  Truck,
  Warehouse,
  Zap,
} from "lucide-react";

import type {
  AlertCategory,
  AlertResponse,
  ControlTowerAlert,
} from "../types/api";

interface AlertWorkspaceProps {
  alerts: AlertResponse;
}

type SeverityFilter =
  | "All"
  | "Critical"
  | "High"
  | "Medium"
  | "Low";

type CategoryFilter =
  | "All"
  | AlertCategory;

function formatNumber(value: number): string {
  return new Intl.NumberFormat("en-IN").format(value);
}

function severityClass(severity: string): string {
  return `alert-severity-${severity.toLowerCase()}`;
}

function getCategoryLabel(category: AlertCategory): string {
  const labels: Record<AlertCategory, string> = {
    inventory: "Inventory",
    shipment: "Shipment",
    demand: "Demand",
    replenishment: "Replenishment",
  };

  return labels[category];
}

function CategoryIcon({
  category,
}: {
  category: AlertCategory;
}) {
  switch (category) {
    case "inventory":
      return <Package size={17} />;

    case "shipment":
      return <Truck size={17} />;

    case "demand":
      return <Zap size={17} />;

    case "replenishment":
      return <Warehouse size={17} />;

    default:
      return <Bell size={17} />;
  }
}

function AlertSeverityBadge({
  severity,
}: {
  severity: string;
}) {
  return (
    <span
      className={`alert-severity-badge ${severityClass(severity)}`}
    >
      <span />
      {severity}
    </span>
  );
}

function AlertDetails({
  alert,
}: {
  alert: ControlTowerAlert;
}) {
  return (
    <div className="alert-details">
      <div className="alert-detail-section">
        <div className="alert-detail-heading">
          <Info size={16} />
          <h4>Alert explanation</h4>
        </div>

        <p>{alert.message}</p>
      </div>

      <div className="alert-detail-section">
        <div className="alert-detail-heading">
          <ClipboardList size={16} />
          <h4>Supporting evidence</h4>
        </div>

        {alert.evidence.length > 0 ? (
          <ul className="alert-evidence-list">
            {alert.evidence.map((item, index) => (
              <li key={`${alert.id}-evidence-${index}`}>
                {item}
              </li>
            ))}
          </ul>
        ) : (
          <p>No supporting evidence supplied.</p>
        )}
      </div>

      <div className="alert-detail-section">
        <div className="alert-detail-heading">
          <CheckCircle2 size={16} />
          <h4>Recommended action</h4>
        </div>

        <p>{alert.recommended_action}</p>
      </div>

      <div className="alert-detail-section">
        <div className="alert-detail-heading">
          <Warehouse size={16} />
          <h4>Operational context</h4>
        </div>

        <div className="alert-context-grid">
          <div>
            <span>Product</span>
            <strong>
              {alert.product.name ?? "Not available"}
            </strong>
          </div>

          <div>
            <span>SKU</span>
            <strong>
              {alert.product.sku ?? "Not available"}
            </strong>
          </div>

          <div>
            <span>Warehouse</span>
            <strong>
              {alert.warehouse.code ?? "Not available"}
            </strong>
          </div>

          <div>
            <span>Location</span>
            <strong>
              {alert.warehouse.city ?? "Not available"}
            </strong>
          </div>

          <div>
            <span>Alert source</span>
            <strong>{alert.source.replaceAll("_", " ")}</strong>
          </div>

          <div>
            <span>Entity reference</span>
            <strong>{alert.entity_id}</strong>
          </div>
        </div>
      </div>

      <details className="alert-raw-details">
        <summary>View underlying engine data</summary>

        <pre>
          {JSON.stringify(alert.details, null, 2)}
        </pre>
      </details>
    </div>
  );
}

function AlertRow({
  alert,
  expanded,
  onToggle,
}: {
  alert: ControlTowerAlert;
  expanded: boolean;
  onToggle: () => void;
}) {
  return (
    <article className="alert-row">
      <button
        type="button"
        className="alert-row-main"
        onClick={onToggle}
        aria-expanded={expanded}
      >
        <div className="alert-row-category">
          <div className={`alert-category-icon alert-category-${alert.category}`}>
            <CategoryIcon category={alert.category} />
          </div>

          <div>
            <strong>{getCategoryLabel(alert.category)}</strong>
            <span>{alert.source.replaceAll("_", " ")}</span>
          </div>
        </div>

        <div className="alert-row-description">
          <strong>{alert.title}</strong>
          <span>{alert.message}</span>
        </div>

        <div className="alert-row-product">
          <strong>{alert.product.sku ?? "General alert"}</strong>
          <span>{alert.warehouse.code ?? "No warehouse"}</span>
        </div>

        <div className="alert-row-status">
          <AlertSeverityBadge severity={alert.severity} />
        </div>

        <div className="alert-row-expand">
          {expanded ? (
            <ChevronUp size={18} />
          ) : (
            <ChevronDown size={18} />
          )}
        </div>
      </button>

      {expanded && <AlertDetails alert={alert} />}
    </article>
  );
}

export default function AlertWorkspace({
  alerts,
}: AlertWorkspaceProps) {
  const [search, setSearch] = useState("");

  const [selectedSeverity, setSelectedSeverity] =
    useState<SeverityFilter>("All");

  const [selectedCategory, setSelectedCategory] =
    useState<CategoryFilter>("All");

  const [expandedAlertId, setExpandedAlertId] =
    useState<string | null>(null);

  const filteredAlerts = useMemo(() => {
    const normalizedSearch = search.trim().toLowerCase();

    return alerts.data.filter((alert) => {
      const matchesSearch =
        normalizedSearch.length === 0 ||
        [
          alert.id,
          alert.title,
          alert.message,
          alert.product.sku,
          alert.product.name,
          alert.warehouse.code,
          alert.warehouse.city,
          alert.recommended_action,
        ]
          .join(" ")
          .toLowerCase()
          .includes(normalizedSearch);

      const matchesSeverity =
        selectedSeverity === "All" ||
        alert.severity === selectedSeverity;

      const matchesCategory =
        selectedCategory === "All" ||
        alert.category === selectedCategory;

      return (
        matchesSearch &&
        matchesSeverity &&
        matchesCategory
      );
    });
  }, [
    alerts.data,
    search,
    selectedSeverity,
    selectedCategory,
  ]);

  const criticalCount =
    alerts.severity_summary.Critical;

  const highCount =
    alerts.severity_summary.High;

  const mediumCount =
    alerts.severity_summary.Medium;

  const hasActiveFilters =
    search.trim().length > 0 ||
    selectedSeverity !== "All" ||
    selectedCategory !== "All";

  function resetFilters() {
    setSearch("");
    setSelectedSeverity("All");
    setSelectedCategory("All");
    setExpandedAlertId(null);
  }

  return (
    <div className="alert-workspace">
      {/* READ-ONLY NOTICE */}

      <section className="alert-readonly-notice">
        <div className="alert-readonly-icon">
          <ShieldCheck size={19} />
        </div>

        <div>
          <strong>Decision-support monitoring</strong>

          <p>
            Alerts consolidate operational signals.
            Recommendations require human review.
            No inventory or purchase-order changes are
            performed automatically.
          </p>
        </div>

        <span className="alert-readonly-label">
          READ ONLY
        </span>
      </section>

      {/* KPI SUMMARY */}

      <section className="alert-kpi-grid">
        <article className="alert-kpi-card">
          <div className="alert-kpi-top">
            <span>Total alerts</span>
            <Bell size={18} />
          </div>

          <strong>{formatNumber(alerts.total_alerts)}</strong>

          <span className="alert-kpi-caption">
            Across all monitoring engines
          </span>
        </article>

        <article className="alert-kpi-card alert-kpi-critical">
          <div className="alert-kpi-top">
            <span>Critical</span>
            <CircleAlert size={18} />
          </div>

          <strong>{formatNumber(criticalCount)}</strong>

          <span className="alert-kpi-caption">
            Immediate review recommended
          </span>
        </article>

        <article className="alert-kpi-card alert-kpi-high">
          <div className="alert-kpi-top">
            <span>High priority</span>
            <AlertTriangle size={18} />
          </div>

          <strong>{formatNumber(highCount)}</strong>

          <span className="alert-kpi-caption">
            Requires operational attention
          </span>
        </article>

        <article className="alert-kpi-card alert-kpi-medium">
          <div className="alert-kpi-top">
            <span>Medium priority</span>
            <Info size={18} />
          </div>

          <strong>{formatNumber(mediumCount)}</strong>

          <span className="alert-kpi-caption">
            Monitor and review
          </span>
        </article>
      </section>

      {/* CATEGORY SUMMARY */}

      <section className="alert-category-summary">
        <div className="alert-section-title">
          <div>
            <span className="eyebrow">MONITORING SOURCES</span>
            <h2>Alert distribution</h2>
          </div>

          <span className="alert-period">
            Last {alerts.period_days} days
          </span>
        </div>

        <div className="alert-category-grid">
          {(
            [
              "inventory",
              "shipment",
              "demand",
              "replenishment",
            ] as AlertCategory[]
          ).map((category) => (
            <button
              type="button"
              key={category}
              className={`alert-category-card ${
                selectedCategory === category
                  ? "selected"
                  : ""
              }`}
              onClick={() =>
                setSelectedCategory(
                  selectedCategory === category
                    ? "All"
                    : category,
                )
              }
            >
              <div className={`alert-category-icon alert-category-${category}`}>
                <CategoryIcon category={category} />
              </div>

              <div>
                <span>{getCategoryLabel(category)}</span>
                <strong>
                  {formatNumber(
                    alerts.category_summary[category],
                  )}
                </strong>
              </div>
            </button>
          ))}
        </div>
      </section>

      {/* ALERT REGISTER */}

      <section className="alert-register panel">
        <div className="alert-section-title">
          <div>
            <span className="eyebrow">OPERATIONAL MONITORING</span>
            <h2>Alert register</h2>
            <p>
              Prioritized alerts from the supply-chain
              analytical engines.
            </p>
          </div>

          <span className="alert-result-count">
            {filteredAlerts.length} of {alerts.total_alerts} alerts
          </span>
        </div>

        {/* FILTER TOOLBAR */}

        <div className="alert-toolbar">
          <div className="alert-search">
            <Search size={17} />

            <input
              type="search"
              placeholder="Search SKU, product, warehouse or alert..."
              value={search}
              onChange={(event) =>
                setSearch(event.target.value)
              }
            />
          </div>

          <label className="alert-filter">
            <span>Severity</span>

            <select
              value={selectedSeverity}
              onChange={(event) =>
                setSelectedSeverity(
                  event.target.value as SeverityFilter,
                )
              }
            >
              <option value="All">All severities</option>
              <option value="Critical">Critical</option>
              <option value="High">High</option>
              <option value="Medium">Medium</option>
              <option value="Low">Low</option>
            </select>
          </label>

          <label className="alert-filter">
            <span>Category</span>

            <select
              value={selectedCategory}
              onChange={(event) =>
                setSelectedCategory(
                  event.target.value as CategoryFilter,
                )
              }
            >
              <option value="All">All categories</option>
              <option value="inventory">Inventory</option>
              <option value="shipment">Shipment</option>
              <option value="demand">Demand</option>
              <option value="replenishment">
                Replenishment
              </option>
            </select>
          </label>

          {hasActiveFilters && (
            <button
              type="button"
              className="alert-reset-button"
              onClick={resetFilters}
            >
              Reset filters
            </button>
          )}
        </div>

        {/* ALERT LIST */}

        {filteredAlerts.length > 0 ? (
          <div className="alert-list">
            <div className="alert-list-header">
              <span>CATEGORY</span>
              <span>ALERT DESCRIPTION</span>
              <span>PRODUCT / LOCATION</span>
              <span>SEVERITY</span>
              <span />
            </div>

            {filteredAlerts.map((alert) => (
              <AlertRow
                key={alert.id}
                alert={alert}
                expanded={expandedAlertId === alert.id}
                onToggle={() =>
                  setExpandedAlertId(
                    expandedAlertId === alert.id
                      ? null
                      : alert.id,
                  )
                }
              />
            ))}
          </div>
        ) : (
          <div className="alert-empty-state">
            <CheckCircle2 size={32} />

            <h3>
              {alerts.total_alerts === 0
                ? "No active alerts"
                : "No matching alerts"}
            </h3>

            <p>
              {alerts.total_alerts === 0
                ? "The monitoring engines have not generated any alerts."
                : "Try changing your search or filter criteria."}
            </p>

            {hasActiveFilters && (
              <button
                type="button"
                onClick={resetFilters}
              >
                Clear filters
              </button>
            )}
          </div>
        )}
      </section>

      {/* DECISION NOTE */}

      <section className="alert-decision-note">
        <Info size={17} />

        <p>{alerts.decision_note}</p>
      </section>
    </div>
  );
}
