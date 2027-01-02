
import { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  RefreshCw,
  Search,
  ShieldCheck,
  Truck,
  Users,
  X,
} from "lucide-react";
import { getSupplierRiskIntelligence } from "../lib/api";
import type {
  SupplierRiskIntelligenceResponse,
  SupplierRiskLevel,
  SupplierRiskRecord,
} from "../types/api";

type SortOption = "risk_desc" | "risk_asc" | "name_asc";

const RISK_LEVELS: SupplierRiskLevel[] = [
  "Critical",
  "High",
  "Medium",
  "Low",
];

function formatNumber(value: number | null | undefined, digits = 1) {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return "—";
  }

  return value.toFixed(digits);
}

function getRiskClass(level: SupplierRiskLevel) {
  return `supplier-risk-badge supplier-risk-badge-${level.toLowerCase()}`;
}

function getRiskBarClass(level: SupplierRiskLevel) {
  return `supplier-risk-score-fill supplier-risk-score-fill-${level.toLowerCase()}`;
}

function SupplierRiskWorkspace() {
  const [report, setReport] =
    useState<SupplierRiskIntelligenceResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [search, setSearch] = useState("");
  const [riskFilter, setRiskFilter] = useState<"All" | SupplierRiskLevel>(
    "All",
  );
  const [sortBy, setSortBy] = useState<SortOption>("risk_desc");
  const [selectedSupplierId, setSelectedSupplierId] = useState<number | null>(
    null,
  );

  async function loadReport(isRefresh = false) {
    if (isRefresh) {
      setRefreshing(true);
    } else {
      setLoading(true);
    }

    setError(null);

    try {
      const response = await getSupplierRiskIntelligence();
      setReport(response);

      setSelectedSupplierId((currentId) => {
        if (
          currentId !== null &&
          response.data.some((supplier) => supplier.supplier_id === currentId)
        ) {
          return currentId;
        }

        return null;
      });
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to load supplier risk intelligence.",
      );
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }

  useEffect(() => {
  void Promise.resolve().then(() => loadReport());
}, []);


  const filteredSuppliers = useMemo(() => {
    if (!report) return [];

    const normalizedSearch = search.trim().toLowerCase();

    const filtered = report.data.filter((supplier) => {
      const matchesSearch =
        !normalizedSearch ||
        supplier.supplier_name.toLowerCase().includes(normalizedSearch) ||
        supplier.supplier_code.toLowerCase().includes(normalizedSearch);

      const matchesRisk =
        riskFilter === "All" || supplier.risk_level === riskFilter;

      return matchesSearch && matchesRisk;
    });

    return [...filtered].sort((a, b) => {
      if (sortBy === "risk_asc") return a.risk_score - b.risk_score;

      if (sortBy === "name_asc") {
        return a.supplier_name.localeCompare(b.supplier_name);
      }

      return b.risk_score - a.risk_score;
    });
  }, [report, search, riskFilter, sortBy]);

  const selectedSupplier =
    report?.data.find(
      (supplier) => supplier.supplier_id === selectedSupplierId,
    ) ?? null;

  if (loading) {
    return (
      <section className="supplier-risk-workspace">
        <div className="supplier-risk-state">
          <RefreshCw className="supplier-risk-spin" size={22} />
          <h3>Loading supplier risk intelligence</h3>
          <p>Assessing supplier reliability and delivery exposure.</p>
        </div>
      </section>
    );
  }

  if (error && !report) {
    return (
      <section className="supplier-risk-workspace">
        <div className="supplier-risk-state supplier-risk-error-state">
          <AlertTriangle size={24} />
          <h3>Unable to load supplier risk report</h3>
          <p>{error}</p>
          <button
            type="button"
            className="supplier-risk-button"
            onClick={() => void loadReport()}
          >
            <RefreshCw size={15} />
            Retry
          </button>
        </div>
      </section>
    );
  }

  if (!report) return null;

  const summary = report.risk_level_summary;

  return (
    <section className="supplier-risk-workspace">
      <div className="supplier-risk-header">
        <div>
          <div className="supplier-risk-eyebrow">
            <ShieldCheck size={15} />
            SUPPLIER INTELLIGENCE
          </div>

          <h2>Supplier Risk Intelligence</h2>

          <p>
            Identify supplier delivery exposure, review risk drivers, and
            prioritize procurement monitoring.
          </p>
        </div>

        <button
          type="button"
          className="supplier-risk-button"
          onClick={() => void loadReport(true)}
          disabled={refreshing}
        >
          <RefreshCw
            size={15}
            className={refreshing ? "supplier-risk-spin" : ""}
          />
          {refreshing ? "Refreshing..." : "Refresh report"}
        </button>
      </div>

      {error && (
        <div className="supplier-risk-inline-error">
          <AlertTriangle size={16} />
          {error}
        </div>
      )}

      <div className="supplier-risk-kpi-grid">
        <article className="supplier-risk-kpi">
          <div className="supplier-risk-kpi-top">
            <span>Total suppliers</span>
            <Users size={18} />
          </div>
          <strong>{report.total_suppliers}</strong>
          <small>Suppliers assessed</small>
        </article>

        <article className="supplier-risk-kpi">
          <div className="supplier-risk-kpi-top">
            <span>Need attention</span>
            <AlertTriangle size={18} />
          </div>
          <strong>{report.suppliers_needing_attention}</strong>
          <small>High and Critical risk</small>
        </article>

        <article className="supplier-risk-kpi">
          <div className="supplier-risk-kpi-top">
            <span>Medium risk</span>
            <Truck size={18} />
          </div>
          <strong>{summary.Medium}</strong>
          <small>Require closer monitoring</small>
        </article>

        <article className="supplier-risk-kpi">
          <div className="supplier-risk-kpi-top">
            <span>Low risk</span>
            <ShieldCheck size={18} />
          </div>
          <strong>{summary.Low}</strong>
          <small>Continue normal monitoring</small>
        </article>
      </div>

      <div className="supplier-risk-level-overview">
        <div className="supplier-risk-level-heading">
          <div>
            <h3>Risk distribution</h3>
            <p>Supplier count by current risk classification</p>
          </div>
          <span>{report.total_suppliers} suppliers</span>
        </div>

        <div className="supplier-risk-distribution">
          {RISK_LEVELS.map((level) => {
            const count = summary[level] ?? 0;
            const percentage =
              report.total_suppliers > 0
                ? (count / report.total_suppliers) * 100
                : 0;

            return (
              <div className="supplier-risk-distribution-item" key={level}>
                <div className="supplier-risk-distribution-label">
                  <span className={getRiskClass(level)}>{level}</span>
                  <strong>{count}</strong>
                </div>
                <div className="supplier-risk-distribution-track">
                  <div
                    className={`supplier-risk-distribution-fill supplier-risk-distribution-fill-${level.toLowerCase()}`}
                    style={{ width: `${percentage}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </div>

      <div className="supplier-risk-register">
        <div className="supplier-risk-register-heading">
          <div>
            <h3>Supplier risk register</h3>
            <p>
              Search and inspect supplier risk scores, delivery metrics, and
              recommended actions.
            </p>
          </div>
          <span>{filteredSuppliers.length} results</span>
        </div>

        <div className="supplier-risk-toolbar">
          <label className="supplier-risk-search">
            <Search size={16} />
            <input
              type="search"
              placeholder="Search supplier name or code..."
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
          </label>

          <select
            value={riskFilter}
            onChange={(event) =>
              setRiskFilter(event.target.value as "All" | SupplierRiskLevel)
            }
            aria-label="Filter by risk level"
          >
            <option value="All">All risk levels</option>
            {RISK_LEVELS.map((level) => (
              <option value={level} key={level}>
                {level}
              </option>
            ))}
          </select>

          <select
            value={sortBy}
            onChange={(event) => setSortBy(event.target.value as SortOption)}
            aria-label="Sort suppliers"
          >
            <option value="risk_desc">Highest risk first</option>
            <option value="risk_asc">Lowest risk first</option>
            <option value="name_asc">Supplier name</option>
          </select>

          <button
            type="button"
            className="supplier-risk-clear-button"
            onClick={() => {
              setSearch("");
              setRiskFilter("All");
              setSortBy("risk_desc");
            }}
          >
            <X size={14} />
            Clear
          </button>
        </div>

        {filteredSuppliers.length === 0 ? (
          <div className="supplier-risk-empty">
            <Search size={22} />
            <strong>No matching suppliers</strong>
            <p>Try changing the search term or risk filter.</p>
          </div>
        ) : (
          <div className="supplier-risk-table-wrap">
            <table className="supplier-risk-table">
              <thead>
                <tr>
                  <th>Supplier</th>
                  <th>Risk score</th>
                  <th>Risk level</th>
                  <th>On-time rate</th>
                  <th>Overdue shipments</th>
                  <th>Evidence</th>
                  <th>Details</th>
                </tr>
              </thead>

              <tbody>
                {filteredSuppliers.map((supplier) => (
                  <tr
                    key={supplier.supplier_id}
                    className={
                      selectedSupplierId === supplier.supplier_id
                        ? "supplier-risk-row-selected"
                        : ""
                    }
                  >
                    <td>
                      <div className="supplier-risk-identity">
                        <strong>{supplier.supplier_name}</strong>
                        <small>{supplier.supplier_code}</small>
                      </div>
                    </td>

                    <td>
                      <div className="supplier-risk-score-cell">
                        <strong>{formatNumber(supplier.risk_score, 2)}</strong>
                        <div className="supplier-risk-score-track">
                          <div
                            className={getRiskBarClass(supplier.risk_level)}
                            style={{
                              width: `${Math.min(
                                100,
                                Math.max(0, supplier.risk_score),
                              )}%`,
                            }}
                          />
                        </div>
                      </div>
                    </td>

                    <td>
                      <span className={getRiskClass(supplier.risk_level)}>
                        {supplier.risk_level}
                      </span>
                    </td>

                    <td>
                      {supplier.delivery_metrics.on_time_delivery_rate === null
                        ? "—"
                        : `${formatNumber(
                            supplier.delivery_metrics.on_time_delivery_rate,
                          )}%`}
                    </td>

                    <td>
                      <strong>
                        {supplier.delivery_metrics.overdue_open_shipments}
                      </strong>
                      <small className="supplier-risk-cell-subtitle">
                        of {supplier.delivery_metrics.open_shipments} open
                      </small>
                    </td>

                    <td>
                      <span
                        className={`supplier-risk-evidence supplier-risk-evidence-${supplier.evidence.evidence_level.toLowerCase()}`}
                      >
                        {supplier.evidence.evidence_level}
                      </span>
                      <small className="supplier-risk-cell-subtitle">
                        {formatNumber(
                          supplier.evidence.evidence_confidence,
                        )}% confidence
                      </small>
                    </td>

                    <td>
                      <button
                        type="button"
                        className="supplier-risk-details-button"
                        onClick={() =>
                          setSelectedSupplierId((current) =>
                            current === supplier.supplier_id
                              ? null
                              : supplier.supplier_id,
                          )
                        }
                      >
                        {selectedSupplierId === supplier.supplier_id
                          ? "Close"
                          : "Inspect"}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {selectedSupplier && (
        <SupplierRiskDetails supplier={selectedSupplier} />
      )}

      <div className="supplier-risk-method-note">
        <div className="supplier-risk-method-icon">
          <ShieldCheck size={18} />
        </div>
        <div>
          <strong>How this risk score works</strong>
          <p>{report.scoring_method}</p>
          <p>
            Baseline reliability:{" "}
            {formatNumber(report.weights.baseline_reliability_risk * 100, 0)}%
            {" · "}
            Late-delivery performance:{" "}
            {formatNumber(report.weights.late_delivery_risk * 100, 0)}%
            {" · "}
            Overdue shipment exposure:{" "}
            {formatNumber(report.weights.overdue_shipment_risk * 100, 0)}%
          </p>
          <p>
            This is a rule-based, weighted risk assessment, not a trained
            machine-learning prediction. Low evidence confidence means the
            delivery history is limited. The report is read-only.
          </p>
        </div>
      </div>
    </section>
  );
}

function SupplierRiskDetails({
  supplier,
}: {
  supplier: SupplierRiskRecord;
}) {
  const metrics = supplier.delivery_metrics;
  const components = supplier.component_scores;

  const componentRows = [
    {
      label: "Baseline reliability risk",
      value: components.baseline_reliability_risk,
      weight: supplier.weights.baseline_reliability_risk,
    },
    {
      label: "Late-delivery risk",
      value: components.late_delivery_risk,
      weight: supplier.weights.late_delivery_risk,
    },
    {
      label: "Overdue shipment risk",
      value: components.overdue_shipment_risk,
      weight: supplier.weights.overdue_shipment_risk,
    },
  ];

  return (
    <section className="supplier-risk-detail-panel">
      <div className="supplier-risk-detail-header">
        <div>
          <span className="supplier-risk-detail-eyebrow">
            SUPPLIER ASSESSMENT
          </span>
          <h3>{supplier.supplier_name}</h3>
          <p>{supplier.supplier_code}</p>
        </div>

        <div className="supplier-risk-detail-score">
          <strong>{formatNumber(supplier.risk_score, 2)}</strong>
          <span className={getRiskClass(supplier.risk_level)}>
            {supplier.risk_level} risk
          </span>
        </div>
      </div>

      <div className="supplier-risk-recommendation">
        <strong>Recommended action</strong>
        <p>{supplier.recommended_action}</p>
      </div>

      <div className="supplier-risk-detail-grid">
        <div className="supplier-risk-detail-card">
          <h4>Risk components</h4>

          {componentRows.map((component) => (
            <div className="supplier-risk-component" key={component.label}>
              <div>
                <span>{component.label}</span>
                <strong>{formatNumber(component.value)} / 100</strong>
              </div>
              <div className="supplier-risk-component-track">
                <div
                  style={{
                    width: `${Math.min(100, Math.max(0, component.value))}%`,
                  }}
                />
              </div>
              <small>
                Weight: {formatNumber(component.weight * 100, 0)}%
              </small>
            </div>
          ))}
        </div>

        <div className="supplier-risk-detail-card">
          <h4>Delivery performance</h4>

          <div className="supplier-risk-metric-list">
            <div>
              <span>Baseline reliability</span>
              <strong>{formatNumber(metrics.baseline_reliability_score)}%</strong>
            </div>
            <div>
              <span>Purchase orders</span>
              <strong>{metrics.total_purchase_orders}</strong>
            </div>
            <div>
              <span>Completed deliveries</span>
              <strong>{metrics.completed_deliveries}</strong>
            </div>
            <div>
              <span>On-time deliveries</span>
              <strong>{metrics.on_time_deliveries}</strong>
            </div>
            <div>
              <span>Late deliveries</span>
              <strong>{metrics.late_deliveries}</strong>
            </div>
            <div>
              <span>Average delay</span>
              <strong>
                {formatNumber(metrics.average_delay_days)} days
              </strong>
            </div>
            <div>
              <span>Open shipments</span>
              <strong>{metrics.open_shipments}</strong>
            </div>
            <div>
              <span>Overdue open shipments</span>
              <strong>{metrics.overdue_open_shipments}</strong>
            </div>
            <div>
              <span>Orders without shipment</span>
              <strong>{metrics.orders_without_shipment}</strong>
            </div>
          </div>
        </div>

        <div className="supplier-risk-detail-card">
          <h4>Evidence quality</h4>
          <div className="supplier-risk-evidence-score">
            <strong>
              {formatNumber(supplier.evidence.evidence_confidence)}%
            </strong>
            <span>{supplier.evidence.evidence_level} evidence</span>
          </div>
          <p>
            {supplier.evidence.delivery_evidence_available
            ? `${metrics.completed_deliveries} completed deliveries are available for assessment.`
            : "No completed delivery history is currently available."}
          </p>
          <p>
            Evidence confidence is reported separately from the risk score.
            Treat low-confidence assessments cautiously.
          </p>
        </div>

        <div className="supplier-risk-detail-card">
          <h4>Risk reasons</h4>
          {supplier.risk_reasons.length > 0 ? (
            <ul className="supplier-risk-reasons">
              {supplier.risk_reasons.map((reason, index) => (
                <li key={`${supplier.supplier_id}-${index}`}>{reason}</li>
              ))}
            </ul>
          ) : (
            <p>No significant risk indicators were reported.</p>
          )}
        </div>
      </div>
    </section>
  );
}

export default SupplierRiskWorkspace;
