
import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useState,
} from "react";

import {
  Activity,
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  Bell,
  Boxes,
  Building2,
  CheckCircle2,
  ChevronDown,
  CircleDollarSign,
  GitCompareArrows,
  LayoutDashboard,
  PackageCheck,
  RefreshCw,
  Search,
  ShieldCheck,
  Truck,
  TrendingUp,
  Warehouse,
  Zap,
} from "lucide-react";

import InventoryWorkspace from "./components/InventoryWorkspace";
import ShipmentsWorkspace from "./components/ShipmentsWorkspace";
import ReplenishmentWorkspace from "./components/ReplenishmentWorkspace";
import SuppliersWorkspace from "./components/SuppliersWorkspace";
import RecoveryWorkspace from "./components/RecoveryWorkspace";
import AlertWorkspace from "./components/AlertWorkspace";

import {
  getAlerts,
  getDemandAnomalies,
  getInventoryRisks,
  getRecoveryScenarios,
  getReplenishmentRecommendations,
  getShipmentDisruptions,
  getShipmentImpact,
  getSupplierPerformance,
} from "./lib/api";

import type {
  AlertResponse,
  DemandResponse,
  ImpactResponse,
  InventoryResponse,
  RecoveryResponse,
  ReplenishmentResponse,
  ShipmentResponse,
  SupplierResponse,
} from "./types/api";

import "./App.css";

const InventoryRiskChart = lazy(
  () => import("./components/InventoryRiskChart"),
);

// --------------------------------------------------
// TYPES
// --------------------------------------------------

interface DashboardData {
  inventory?: InventoryResponse;
  shipments?: ShipmentResponse;
  impact?: ImpactResponse;
  replenishment?: ReplenishmentResponse;
  suppliers?: SupplierResponse;
  demand?: DemandResponse;
  recovery?: RecoveryResponse;
  alerts?: AlertResponse;
}

type ModuleKey = keyof DashboardData;

interface DashboardFetchResult {
  data: DashboardData;
  errors: Partial<Record<ModuleKey, string>>;
}

// --------------------------------------------------
// FORMATTERS
// --------------------------------------------------

function formatCurrency(value: number): string {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(value);
}

function formatNumber(value: number): string {
  return new Intl.NumberFormat("en-IN").format(value);
}

function formatDays(value: number | null | undefined): string {
  if (
    value === null ||
    value === undefined ||
    !Number.isFinite(value)
  ) {
    return "—";
  }

  return `${value.toFixed(1)} days`;
}

function formatDate(value: string | null): string {
  if (!value) {
    return "No sales records";
  }

  const parsedDate = new Date(`${value}T00:00:00`);

  if (Number.isNaN(parsedDate.getTime())) {
    return "Invalid date";
  }

  return parsedDate.toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

// --------------------------------------------------
// REUSABLE UI COMPONENTS
// --------------------------------------------------

function StatusPill({ value }: { value: string }) {
  const normalized = value.toLowerCase().replaceAll(" ", "-");

  return (
    <span className={`status-pill status-${normalized}`}>
      <span className="status-dot" />
      {value}
    </span>
  );
}

function SectionHeading({
  eyebrow,
  title,
  description,
  action,
}: {
  eyebrow: string;
  title: string;
  description?: string;
  action?: string;
}) {
  return (
    <div className="section-heading">
      <div>
        <div className="eyebrow">{eyebrow}</div>
        <h2>{title}</h2>
        {description && <p>{description}</p>}
      </div>

      {action && (
        <span className="section-action">{action}</span>
      )}
    </div>
  );
}

function ModuleError({ message }: { message?: string }) {
  return (
    <div className="module-error">
      <AlertTriangle size={17} />
      <span>
        {message ?? "No data available for this module."}
      </span>
    </div>
  );
}

// --------------------------------------------------
// DASHBOARD DATA FETCHING
// --------------------------------------------------

async function fetchDashboardData(): Promise<DashboardFetchResult> {
  const requests = await Promise.allSettled([
    getInventoryRisks(),
    getShipmentDisruptions(),
    getShipmentImpact(),
    getReplenishmentRecommendations(),
    getSupplierPerformance(),
    getDemandAnomalies(),
    getRecoveryScenarios(),
    getAlerts(),
  ]);

  const keys: ModuleKey[] = [
    "inventory",
    "shipments",
    "impact",
    "replenishment",
    "suppliers",
    "demand",
    "recovery",
    "alerts",
  ];

  const data: DashboardData = {};
  const errors: Partial<Record<ModuleKey, string>> = {};

  requests.forEach((result, index) => {
    const key = keys[index];

    if (!key) {
      return;
    }

    if (result.status === "rejected") {
      errors[key] =
        result.reason instanceof Error
          ? result.reason.message
          : "Unable to load this module.";

      return;
    }

    switch (key) {
      case "inventory":
        data.inventory = result.value as InventoryResponse;
        break;

      case "shipments":
        data.shipments = result.value as ShipmentResponse;
        break;

      case "impact":
        data.impact = result.value as ImpactResponse;
        break;

      case "replenishment":
        data.replenishment = result.value as ReplenishmentResponse;
        break;

      case "suppliers":
        data.suppliers = result.value as SupplierResponse;
        break;

      case "demand":
        data.demand = result.value as DemandResponse;
        break;

      case "recovery":
        data.recovery = result.value as RecoveryResponse;
        break;

      case "alerts":
        data.alerts = result.value as AlertResponse;
        break;
    }
  });

  return { data, errors };
}

// --------------------------------------------------
// MAIN APPLICATION
// --------------------------------------------------

function App() {
  const [data, setData] = useState<DashboardData>({});

  const [errors, setErrors] = useState<
    Partial<Record<ModuleKey, string>>
  >({});

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);
  const [activePage, setActivePage] = useState("Overview");

  // ------------------------------------------------
  // APPLY FETCHED DATA TO REACT STATE
  // ------------------------------------------------

  const applyDashboardData = useCallback(
    (result: DashboardFetchResult) => {
      setData(result.data);
      setErrors(result.errors);
      setLastUpdated(new Date());
      setLoading(false);
      setRefreshing(false);
    },
    [],
  );

  // ------------------------------------------------
  // MANUAL DASHBOARD REFRESH
  // ------------------------------------------------

  const refreshDashboard = useCallback(async () => {
    setRefreshing(true);

    try {
      const result = await fetchDashboardData();
      applyDashboardData(result);
    } catch (error) {
      setErrors((previousErrors) => ({
        ...previousErrors,
        inventory:
          error instanceof Error
            ? error.message
            : "Unable to refresh dashboard data.",
      }));

      setRefreshing(false);
    }
  }, [applyDashboardData]);

  // ------------------------------------------------
  // INITIAL DASHBOARD LOAD
  // ------------------------------------------------

  useEffect(() => {
    let cancelled = false;

    const initializeDashboard = async () => {
      try {
        const result = await fetchDashboardData();

        if (cancelled) {
          return;
        }

        applyDashboardData(result);
      } catch (error) {
        if (cancelled) {
          return;
        }

        setErrors({
          inventory:
            error instanceof Error
              ? error.message
              : "Unable to load dashboard data.",
        });

        setLoading(false);
      }
    };

    void initializeDashboard();

    return () => {
      cancelled = true;
    };
  }, [applyDashboardData]);

  // ------------------------------------------------
  // DASHBOARD DATA REFERENCES
  // ------------------------------------------------

  const inventory = data.inventory;
  const shipments = data.shipments;
  const impact = data.impact;
  const replenishment = data.replenishment;
  const suppliers = data.suppliers;
  const demand = data.demand;
  const recovery = data.recovery;
  const alerts = data.alerts;

  // ------------------------------------------------
  // KPI CALCULATIONS
  // ------------------------------------------------

  const criticalInventory =
    inventory?.risk_summary.critical ?? 0;

  const highInventory =
    inventory?.risk_summary.high ?? 0;

  const delayedShipments =
    shipments?.disrupted_shipments ?? 0;

  const criticalImpact =
    impact?.impact_summary.critical ?? 0;

  const totalOrderCost =
    replenishment?.total_estimated_order_cost ?? 0;

  const anomalyCount =
    demand?.total_anomalies ?? 0;

  const highSeverityAnomalies =
    (demand?.anomaly_summary.critical ?? 0) +
    (demand?.anomaly_summary.high ?? 0);

  const hasAnyData = Object.keys(data).length > 0;

  // --------------------------------------------------
  // SIDEBAR NAVIGATION
  // --------------------------------------------------

  const navigation = [
    { label: "Overview", icon: LayoutDashboard },
    { label: "Alerts", icon: Bell },
    { label: "Inventory", icon: Boxes },
    { label: "Shipments", icon: Truck },
    { label: "Replenishment", icon: PackageCheck },
    { label: "Suppliers", icon: Building2 },
    { label: "Demand analysis", icon: TrendingUp },
    { label: "Recovery", icon: GitCompareArrows },
  ];

  // --------------------------------------------------
  // RENDER
  // --------------------------------------------------

  return (
    <div className="app-shell">
      {/* SIDEBAR */}

      <aside className="sidebar">
        <div className="brand">
          <div className="brand-mark">
            <Activity size={21} strokeWidth={2.5} />
          </div>

          <div>
            <div className="brand-name">SupplyChain</div>
            <div className="brand-subtitle">
              SENTINEL PLATFORM
            </div>
          </div>
        </div>

        <div className="workspace-label">WORKSPACE</div>

        <div className="workspace-switcher">
          <div className="workspace-icon">
            <Warehouse size={17} />
          </div>

          <div className="workspace-copy">
            <strong>Operations HQ</strong>
            <span>Enterprise workspace</span>
          </div>

          <ChevronDown size={15} className="muted-icon" />
        </div>

        <div className="nav-label">MONITORING</div>

        <nav className="sidebar-nav">
          {navigation.map((item) => {
            const Icon = item.icon;

            return (
              <button
                key={item.label}
                className={`nav-item ${
                  activePage === item.label ? "active" : ""
                }`}
                onClick={() => setActivePage(item.label)}
              >
                <Icon size={18} />

                <span>{item.label}</span>

                {item.label === "Alerts" && alerts && (
                  <span className="nav-count">
                    {alerts.total_alerts}
                  </span>
                )}

                {item.label === "Shipments" &&
                  delayedShipments > 0 && (
                    <span className="nav-count">
                      {delayedShipments}
                    </span>
                  )}

                {item.label === "Recovery" &&
                  recovery &&
                  recovery.total_delayed_shipments_analyzed > 0 && (
                    <span className="nav-count">
                      {recovery.total_delayed_shipments_analyzed}
                    </span>
                  )}
              </button>
            );
          })}
        </nav>

        <div className="sidebar-bottom">
          <div className="system-status">
            <span className="system-indicator" />

            <div>
              <strong>System operational</strong>
              <span>API-connected workspace</span>
            </div>
          </div>

          <div className="sidebar-footer">
            <div className="avatar">SC</div>

            <div className="profile-copy">
              <strong>Operations team</strong>
              <span>Planner workspace</span>
            </div>

            <ChevronDown size={15} className="muted-icon" />
          </div>
        </div>
      </aside>

      {/* MAIN CONTENT */}

      <main className="main-content">
        {/* TOPBAR */}

        <header className="topbar">
          <div className="breadcrumb">
            <span>Workspace</span>
            <span className="breadcrumb-separator">/</span>
            <strong>{activePage}</strong>
          </div>

          <div className="topbar-actions">
            <div className="environment-tag">
              <span />
              API CONNECTED
            </div>

            <button
              className="icon-button"
              aria-label="Search"
            >
              <Search size={18} />
            </button>

            <button
              className="icon-button notification-button"
              aria-label="Notifications"
            >
              <Bell size={18} />

              {((alerts?.severity_summary.Critical ?? 0) +
                (alerts?.severity_summary.High ?? 0)) > 0 && (
                <span className="notification-dot" />
              )}
            </button>

            <div className="topbar-divider" />

            <div className="user-avatar">OP</div>
          </div>
        </header>

        <div className="page-content">
          {/* PAGE HEADING */}

          <section className="page-heading">
            <div>
              <div className="page-eyebrow">
                <Zap size={14} />
                SUPPLY CHAIN INTELLIGENCE
              </div>

              <h1>
                {activePage === "Overview"
                  ? "Control Tower"
                  : activePage}
              </h1>

              <p>
                {activePage === "Overview"
                  ? "Monitor operational risks, anticipate disruptions, and make smarter replenishment decisions."
                  : `Review ${activePage.toLowerCase()} signals and supporting operational data.`}
              </p>
            </div>

            <div className="heading-actions">
              <div className="updated-label">
                <span className="live-pulse" />

                {lastUpdated
                  ? `Updated ${lastUpdated.toLocaleTimeString("en-IN")}`
                  : "Waiting for data"}
              </div>

              <button
                className="refresh-button"
                onClick={() => void refreshDashboard()}
                disabled={refreshing}
              >
                <RefreshCw
                  size={15}
                  className={refreshing ? "spin" : ""}
                />

                {refreshing ? "Refreshing" : "Refresh data"}
              </button>
            </div>
          </section>

          {/* LOADING STATE */}

          {loading && (
            <div className="loading-banner">
              <RefreshCw size={17} className="spin" />
              Connecting to SupplyChain Sentinel services...
            </div>
          )}

          {/* COMPLETE ERROR STATE */}

          {!loading && !hasAnyData && (
            <div className="error-banner">
              <AlertTriangle size={20} />

              <div>
                <strong>Dashboard data unavailable</strong>

                <p>
                  Check that your FastAPI backend is running on
                  port 8000 and the frontend proxy is configured
                  correctly.
                </p>
              </div>

              <button
                onClick={() => void refreshDashboard()}
                disabled={refreshing}
              >
                Try again
              </button>
            </div>
          )}

          {/* PARTIAL API ERROR */}

          {Object.keys(errors).length > 0 && (
            <div className="partial-warning">
              <AlertTriangle size={16} />

              {Object.keys(errors).length} module(s) could not
              load. Other available modules are still displayed.
            </div>
          )}

          {/* KPI CARDS */}

          {activePage === "Overview" && (
            <section className="kpi-grid">
              <article className="kpi-card">
                <div className="kpi-topline">
                  <span className="kpi-icon icon-red">
                    <AlertTriangle size={19} />
                  </span>

                  <span className="kpi-trend negative">
                    <ArrowUpRight size={14} />
                    Needs attention
                  </span>
                </div>

                <div className="kpi-label">
                  Critical inventory risks
                </div>

                <div className="kpi-value">
                  {loading && !inventory
                    ? "—"
                    : formatNumber(criticalInventory)}
                </div>

                <div className="kpi-foot">
                  <span className="foot-emphasis">
                    {highInventory} high risk
                  </span>

                  <span>
                    of {inventory?.total_records ?? "—"} stock records
                  </span>
                </div>
              </article>

              <article className="kpi-card">
                <div className="kpi-topline">
                  <span className="kpi-icon icon-orange">
                    <Truck size={19} />
                  </span>

                  <span className="kpi-trend negative">
                    <ArrowUpRight size={14} />
                    Shipment alerts
                  </span>
                </div>

                <div className="kpi-label">
                  Disrupted shipments
                </div>

                <div className="kpi-value">
                  {loading && !shipments
                    ? "—"
                    : formatNumber(delayedShipments)}
                </div>

                <div className="kpi-foot">
                  <span className="foot-emphasis">
                    {criticalImpact} critical impact
                  </span>

                  <span>
                    of {shipments?.total_shipments ?? "—"} shipments
                  </span>
                </div>
              </article>

              <article className="kpi-card">
                <div className="kpi-topline">
                  <span className="kpi-icon icon-blue">
                    <CircleDollarSign size={19} />
                  </span>

                  <span className="kpi-trend neutral">
                    <Activity size={14} />
                    Planning estimate
                  </span>
                </div>

                <div className="kpi-label">
                  Suggested order value
                </div>

                <div className="kpi-value currency-value">
                  {loading && !replenishment
                    ? "—"
                    : formatCurrency(totalOrderCost)}
                </div>

                <div className="kpi-foot">
                  <span className="foot-emphasis">
                    {replenishment?.total_recommendations ?? "—"}{" "}
                    recommendations
                  </span>

                  <span>not yet approved</span>
                </div>
              </article>

              <article className="kpi-card">
                <div className="kpi-topline">
                  <span className="kpi-icon icon-purple">
                    <TrendingUp size={19} />
                  </span>

                  <span className="kpi-trend neutral">
                    <Activity size={14} />
                    Demand signals
                  </span>
                </div>

                <div className="kpi-label">
                  Demand anomalies
                </div>

                <div className="kpi-value">
                  {loading && !demand
                    ? "—"
                    : formatNumber(anomalyCount)}
                </div>

                <div className="kpi-foot">
                  <span className="foot-emphasis">
                    {demand?.anomaly_summary.demand_spikes ?? "—"}{" "}
                    demand spikes
                  </span>

                  <span>
                    {demand?.anomaly_summary.demand_drops ?? "—"} drops
                  </span>
                </div>
              </article>
            </section>
          )}

          {/* OVERVIEW PANELS */}

          {activePage === "Overview" && (
            <section className="overview-grid">
              <article className="panel inventory-panel">
                <SectionHeading
                  eyebrow="STOCK HEALTH"
                  title="Inventory risk distribution"
                  description="Risk classification across product and warehouse combinations."
                  action="API data"
                />

                {inventory ? (
                  <>
                    <div className="risk-total">
                      <div>
                        <span className="risk-total-number">
                          {inventory.total_records}
                        </span>

                        <span className="risk-total-caption">
                          total stock records
                        </span>
                      </div>

                      <div className="risk-legend">
                        <span>
                          <i className="dot-critical" />
                          Critical
                        </span>

                        <span>
                          <i className="dot-high" />
                          High
                        </span>

                        <span>
                          <i className="dot-medium" />
                          Medium
                        </span>

                        <span>
                          <i className="dot-low" />
                          Low
                        </span>
                      </div>
                    </div>

                    <Suspense
                      fallback={
                        <div className="risk-chart-wrap chart-loading">
                          Loading inventory chart...
                        </div>
                      }
                    >
                      <InventoryRiskChart
                        riskSummary={inventory.risk_summary}
                      />
                    </Suspense>

                    <div className="risk-stat-grid">
                      {(
                        ["critical", "high", "medium", "low"] as const
                      ).map((level) => (
                        <div className="risk-stat" key={level}>
                          <span
                            className={`risk-stat-dot dot-${level}`}
                          />

                          <span className="risk-stat-name">
                            {level.charAt(0).toUpperCase() +
                              level.slice(1)}
                          </span>

                          <strong>
                            {inventory.risk_summary[level]}
                          </strong>
                        </div>
                      ))}
                    </div>
                  </>
                ) : (
                  <ModuleError message={errors.inventory} />
                )}
              </article>

              <article className="panel shipment-panel">
                <SectionHeading
                  eyebrow="LOGISTICS WATCH"
                  title="Shipment health"
                  description="Current delivery status and disruption severity."
                />

                {shipments ? (
                  <>
                    <div className="shipment-summary">
                      <div className="shipment-summary-main">
                        <span className="shipment-number">
                          {shipments.disrupted_shipments}
                        </span>

                        <span>disrupted shipments</span>
                      </div>

                      <div className="shipment-summary-side">
                        <div>
                          <strong>
                            {shipments.total_shipments}
                          </strong>

                          <span>Total tracked</span>
                        </div>

                        <div>
                          <strong>
                            {shipments.on_time_or_in_transit}
                          </strong>

                          <span>On time / in transit</span>
                        </div>
                      </div>
                    </div>

                    <div className="severity-list">
                      {(
                        ["critical", "high", "medium", "none"] as const
                      ).map((level) => (
                        <div className="severity-row" key={level}>
                          <span
                            className={`severity-marker severity-${level}`}
                          />

                          <span>
                            {level === "none"
                              ? "No disruption"
                              : level}
                          </span>

                          <strong>
                            {shipments.severity_summary[level]}
                          </strong>
                        </div>
                      ))}
                    </div>
                  </>
                ) : (
                  <ModuleError message={errors.shipments} />
                )}
              </article>
            </section>
          )}

          {/* INVENTORY WORKSPACE */}

          {activePage === "Inventory" && !loading && (
            inventory ? (
              <InventoryWorkspace inventory={inventory} />
            ) : (
              <section className="panel">
                <ModuleError message={errors.inventory} />
              </section>
            )
          )}

          {/* SHIPMENT DISRUPTION TABLE - OVERVIEW ONLY */}

          {activePage === "Overview" && (
            <section className="panel table-panel">
              <SectionHeading
                eyebrow="IMMEDIATE ATTENTION"
                title="Shipment disruption monitor"
                description="Delayed shipments with their destination inventory context."
                action={`${shipments?.disrupted_shipments ?? 0} disruptions`}
              />

              {shipments ? (
                shipments.data.filter((item) => item.is_disrupted)
                  .length > 0 ? (
                  <div className="table-scroll">
                    <table>
                      <thead>
                        <tr>
                          <th>TRACKING REFERENCE</th>
                          <th>CARRIER</th>
                          <th>PRODUCT</th>
                          <th>DESTINATION</th>
                          <th>DELAY</th>
                          <th>STOCK COVER</th>
                          <th>SEVERITY</th>
                        </tr>
                      </thead>

                      <tbody>
                        {shipments.data
                          .filter((item) => item.is_disrupted)
                          .map((item) => (
                            <tr key={item.shipment_id}>
                              <td className="primary-cell">
                                {item.tracking_reference}
                              </td>

                              <td>{item.carrier}</td>

                              <td>
                                <strong>{item.product.sku}</strong>

                                <span className="cell-subtitle">
                                  {item.product.name}
                                </span>
                              </td>

                              <td>{item.warehouse.city}</td>

                              <td className="delay-cell">
                                {item.delay_days} days
                              </td>

                              <td>
                                {formatDays(
                                  item.inventory_impact.days_of_cover,
                                )}
                              </td>

                              <td>
                                <StatusPill value={item.severity} />
                              </td>
                            </tr>
                          ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <div className="empty-state">
                    <CheckCircle2 size={22} />
                    No disrupted shipments returned by the API.
                  </div>
                )
              ) : (
                <ModuleError message={errors.shipments} />
              )}
            </section>
          )}

          {/* SHIPMENTS WORKSPACE */}

          {activePage === "Shipments" && !loading && (
            shipments ? (
              <ShipmentsWorkspace
                shipments={shipments}
                impact={impact}
              />
            ) : (
              <section className="panel">
                <ModuleError message={errors.shipments} />
              </section>
            )
          )}

          {/* REPLENISHMENT WORKSPACE */}

          {activePage === "Replenishment" && !loading && (
            replenishment ? (
              <ReplenishmentWorkspace
                replenishment={replenishment}
              />
            ) : (
              <section className="panel">
                <ModuleError message={errors.replenishment} />
              </section>
            )
          )}

          {/* DEDICATED SUPPLIERS WORKSPACE */}

          {activePage === "Suppliers" && !loading && (
            suppliers ? (
              <SuppliersWorkspace suppliers={suppliers} />
            ) : (
              <section className="panel">
                <ModuleError message={errors.suppliers} />
              </section>
            )
          )}

          {/* RECOVERY WORKSPACE */}

          {activePage === "Recovery" && !loading && (
            recovery ? (
              <RecoveryWorkspace recovery={recovery} />
            ) : (
              <section className="panel">
                <ModuleError message={errors.recovery} />
              </section>
            )
          )}

          {/* CONTROL TOWER ALERTS WORKSPACE */}

          {activePage === "Alerts" && !loading && (
            alerts ? (
              <AlertWorkspace alerts={alerts} />
            ) : (
              <section className="panel">
                <ModuleError message={errors.alerts} />
              </section>
            )
          )}

          {/* OVERVIEW REPLENISHMENT AND SUPPLIER PANELS */}

          {activePage === "Overview" && (
            <section className="lower-grid">
              {/* COMPACT REPLENISHMENT */}

              <article className="panel replenishment-panel">
                <SectionHeading
                  eyebrow="PLANNER ACTIONS"
                  title="Replenishment priorities"
                  description="Highest-priority suggested orders."
                  action="Decision support"
                />

                {replenishment ? (
                  <>
                    <div className="replenishment-summary">
                      <div>
                        <span className="summary-label">
                          Recommendations
                        </span>

                        <strong>
                          {replenishment.total_recommendations}
                        </strong>
                      </div>

                      <div>
                        <span className="summary-label">
                          Mapped suppliers
                        </span>

                        <strong>
                          {replenishment.mapped_supplier_recommendations}
                        </strong>
                      </div>

                      <div>
                        <span className="summary-label">
                          Estimated value
                        </span>

                        <strong>
                          {formatCurrency(
                            replenishment.total_estimated_order_cost,
                          )}
                        </strong>
                      </div>
                    </div>

                    <div className="recommendation-list">
                      {replenishment.data
                        .slice()
                        .sort((a, b) => {
                          const order = {
                            Critical: 0,
                            High: 1,
                            Medium: 2,
                            Low: 3,
                          };

                          return order[a.priority] - order[b.priority];
                        })
                        .slice(0, 5)
                        .map((item) => (
                          <div
                            className="recommendation-row"
                            key={`${item.product_id}-${item.warehouse_id}`}
                          >
                            <div className="recommendation-product">
                              <div className="product-icon">
                                <PackageCheck size={17} />
                              </div>

                              <div>
                                <strong>{item.sku}</strong>

                                <span>
                                  {item.warehouse_city} ·{" "}
                                  {item.product_name}
                                </span>
                              </div>
                            </div>

                            <div className="recommendation-quantity">
                              <strong>
                                {formatNumber(
                                  item.recommended_quantity,
                                )}{" "}
                                units
                              </strong>

                              <span>
                                {formatCurrency(
                                  item.estimated_order_cost,
                                )}
                              </span>
                            </div>

                            <StatusPill value={item.priority} />
                          </div>
                        ))}
                    </div>

                    <p className="disclaimer">
                      Recommendations are planning estimates, not
                      approved purchase orders.
                    </p>
                  </>
                ) : (
                  <ModuleError message={errors.replenishment} />
                )}
              </article>

              {/* COMPACT SUPPLIER PERFORMANCE - OVERVIEW ONLY */}

              <article className="panel supplier-panel">
                <SectionHeading
                  eyebrow="SUPPLIER NETWORK"
                  title="Supplier performance"
                  description="Delivery history and outstanding shipment signals."
                />

                {suppliers ? (
                  <>
                    <div className="supplier-metrics">
                      <div>
                        <span>{suppliers.total_suppliers}</span>
                        <small>Suppliers</small>
                      </div>

                      <div>
                        <span>
                          {suppliers.total_completed_deliveries}
                        </span>

                        <small>Completed deliveries</small>
                      </div>

                      <div>
                        <span>
                          {suppliers.total_overdue_open_shipments}
                        </span>

                        <small>Overdue open shipments</small>
                      </div>
                    </div>

                    <div className="supplier-list">
                      {suppliers.data.slice(0, 5).map((supplier) => (
                        <div
                          className="supplier-row"
                          key={supplier.supplier_id}
                        >
                          <div className="supplier-avatar">
                            {supplier.supplier_code.slice(-2)}
                          </div>

                          <div className="supplier-name">
                            <strong>{supplier.supplier_name}</strong>
                            <span>{supplier.supplier_code}</span>
                          </div>

                          <div className="supplier-evidence">
                            <strong>
                              {supplier.on_time_delivery_rate.toFixed(0)}%
                            </strong>

                            <span>
                              {supplier.evidence_level} evidence
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>

                    <p className="disclaimer">
                      Delivery rates should be interpreted alongside
                      sample size and evidence level.
                    </p>
                  </>
                ) : (
                  <ModuleError message={errors.suppliers} />
                )}
              </article>
            </section>
          )}

          {/* DEMAND ANOMALY PANEL */}

          {(activePage === "Overview" ||
            activePage === "Demand analysis") && (
            <section className="panel demand-panel">
              <SectionHeading
                eyebrow="DEMAND INTELLIGENCE"
                title="Demand anomaly signals"
                description="Recent demand compared with the historical baseline."
                action={`${demand?.total_anomalies ?? 0} detected`}
              />

              {demand ? (
                <>
                  <div className="demand-summary">
                    <div className="demand-summary-card">
                      <span className="demand-icon spike">
                        <ArrowUpRight size={17} />
                      </span>

                      <div>
                        <strong>
                          {demand.anomaly_summary.demand_spikes}
                        </strong>

                        <span>Demand increases</span>
                      </div>
                    </div>

                    <div className="demand-summary-card">
                      <span className="demand-icon drop">
                        <ArrowDownRight size={17} />
                      </span>

                      <div>
                        <strong>
                          {demand.anomaly_summary.demand_drops}
                        </strong>

                        <span>Demand decreases</span>
                      </div>
                    </div>

                    <div className="demand-summary-card">
                      <span className="demand-icon severity">
                        <AlertTriangle size={17} />
                      </span>

                      <div>
                        <strong>
                          {highSeverityAnomalies}
                        </strong>

                        <span>High &amp; critical signals</span>
                      </div>
                    </div>
                  </div>

                  {/* DEMAND DATA FRESHNESS */}

                  <div className="demand-freshness">
                    <div className="demand-freshness-header">
                      <div>
                        <span className="freshness-eyebrow">
                          DATA QUALITY
                        </span>

                        <h3>Sales data freshness</h3>

                        <p>
                          Daily sales coverage across product and
                          warehouse combinations.
                        </p>
                      </div>

                      <span
                        className={`freshness-status ${
                          demand.data_freshness.status === "current"
                            ? "current"
                            : "degraded"
                        }`}
                      >
                        <span className="freshness-status-dot" />

                        {demand.data_freshness.status === "current"
                          ? "Data current"
                          : "Data quality warning"}
                      </span>
                    </div>

                    <div className="freshness-metrics">
                      <div className="freshness-metric">
                        <strong>
                          {demand.data_freshness.current_pairs}/
                          {demand.data_freshness.total_pairs}
                        </strong>

                        <span>Complete pairs</span>
                      </div>

                      <div className="freshness-metric">
                        <strong>
                          {demand.data_freshness.recent_days_expected} days
                        </strong>

                        <span>Recent window</span>
                      </div>

                      <div className="freshness-metric">
                        <strong>
                          {demand.data_freshness.baseline_days_expected} days
                        </strong>

                        <span>Baseline window</span>
                      </div>

                      <div className="freshness-metric">
                        <strong>
                          {demand.total_incomplete_pairs}
                        </strong>

                        <span>Incomplete pairs</span>
                      </div>
                    </div>

                    <div className="freshness-footer">
                      <span>
                        Latest sales record:{" "}
                        <strong>
                          {formatDate(
                            demand.data_freshness.latest_sale_date,
                          )}
                        </strong>
                      </span>

                      <span>
                        {demand.pairs_used_for_anomaly_analysis} pairs
                        used for analysis
                      </span>
                    </div>

                    {demand.total_incomplete_pairs > 0 && (
                      <div className="incomplete-data-list">
                        <strong>
                          Pairs excluded due to incomplete sales data
                        </strong>

                        {demand.incomplete_data.map((item) => (
                          <div
                            className="incomplete-data-row"
                            key={`${item.product_id}-${item.warehouse_id}`}
                          >
                            <div>
                              <strong>{item.sku}</strong>
                              <span>{item.warehouse_city}</span>
                            </div>

                            <span className="incomplete-data-reason">
                              {item.missing_recent_days > 0 &&
                                `${item.missing_recent_days} recent day(s) missing`}

                              {item.missing_recent_days > 0 &&
                                item.missing_baseline_days > 0 &&
                                " · "}

                              {item.missing_baseline_days > 0 &&
                                `${item.missing_baseline_days} baseline day(s) missing`}

                              {item.status === "stale" && " · Stale"}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* DEMAND ANOMALY TABLE */}

                  <div className="table-scroll">
                    <table>
                      <thead>
                        <tr>
                          <th>PRODUCT</th>
                          <th>WAREHOUSE</th>
                          <th>DIRECTION</th>
                          <th>BASELINE / DAY</th>
                          <th>RECENT / DAY</th>
                          <th>CHANGE</th>
                          <th>SEVERITY</th>
                        </tr>
                      </thead>

                      <tbody>
                        {demand.data.length > 0 ? (
                          demand.data.slice(0, 6).map((item) => (
                            <tr
                              key={`${item.product_id}-${item.warehouse_id}`}
                            >
                              <td>
                                <strong>{item.sku}</strong>

                                <span className="cell-subtitle">
                                  {item.product_name}
                                </span>
                              </td>

                              <td>{item.warehouse_city}</td>

                              <td>
                                <span
                                  className={`direction ${item.direction.toLowerCase()}`}
                                >
                                  {item.direction === "Increase" ? (
                                    <ArrowUpRight size={14} />
                                  ) : (
                                    <ArrowDownRight size={14} />
                                  )}

                                  {item.direction}
                                </span>
                              </td>

                              <td>
                                {item.baseline_daily_demand.toFixed(2)}
                              </td>

                              <td>
                                {item.recent_daily_demand.toFixed(2)}
                              </td>

                              <td
                                className={
                                  item.change_percentage >= 0
                                    ? "positive-change"
                                    : "negative-change"
                                }
                              >
                                {item.change_percentage > 0 ? "+" : ""}
                                {item.change_percentage.toFixed(1)}%
                              </td>

                              <td>
                                <StatusPill value={item.severity} />
                              </td>
                            </tr>
                          ))
                        ) : (
                          <tr>
                            <td colSpan={7}>
                              <div className="empty-state">
                                <CheckCircle2 size={19} />
                                No demand anomalies detected in the
                                available complete data.
                              </div>
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>

                  <p className="disclaimer">
                    Anomaly signals identify changes in demand; they
                    do not establish the cause of those changes.
                    Incomplete product–warehouse pairs are excluded
                    from anomaly calculations.
                  </p>
                </>
              ) : (
                <ModuleError message={errors.demand} />
              )}
            </section>
          )}

          {/* FOOTER */}

          <footer className="page-footer">
            <div>
              <ShieldCheck size={15} />
              SupplyChain Sentinel · Decision support only
            </div>

            <span>
              {lastUpdated
                ? `Last synchronized ${lastUpdated.toLocaleString("en-IN")}`
                : "Awaiting first synchronization"}
            </span>
          </footer>
        </div>
      </main>
    </div>
  );
}

export default App;
