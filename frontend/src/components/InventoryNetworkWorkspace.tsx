
import { useEffect, useState } from "react";
import type { CSSProperties } from "react";

import { getInventoryNetworkOptimization } from "../lib/api";

import type {
  InventoryNetworkOptimizationResponse,
  NetworkTransferRecommendation,
  ProductNetworkResult,
} from "../types/api";

// Stable empty arrays prevent unnecessary useMemo recalculations.
const EMPTY_PRODUCTS: ProductNetworkResult[] = [];
const EMPTY_RECOMMENDATIONS: NetworkTransferRecommendation[] = [];

// Format numerical values using Indian number formatting.
const formatNumber = (value: number | null | undefined) =>
  new Intl.NumberFormat("en-IN", {
    maximumFractionDigits: 1,
  }).format(value ?? 0);

// Format monetary values in INR.
const formatCurrency = (value: number | null | undefined) =>
  new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(value ?? 0);

// Generate a stable key for each transfer recommendation.
const getTransferKey = (transfer: NetworkTransferRecommendation) =>
  `${transfer.product_id}-${transfer.source_warehouse.warehouse_id}-${transfer.destination_warehouse.warehouse_id}`;

// Explicit CSSProperties typing fixes TypeScript flexDirection errors.
const styles: Record<string, CSSProperties> = {
  container: {
    display: "flex",
    flexDirection: "column",
    gap: "22px",
    width: "100%",
    color: "#172033",
  },
  header: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "flex-start",
    flexWrap: "wrap",
    gap: "16px",
  },
  title: {
    margin: 0,
    fontSize: "24px",
    fontWeight: 750,
    color: "#172033",
  },
  subtitle: {
    margin: "7px 0 0",
    color: "#64748b",
    fontSize: "13px",
    lineHeight: 1.6,
  },
  controls: {
    display: "flex",
    gap: "10px",
    flexWrap: "wrap",
    alignItems: "center",
  },
  select: {
    padding: "9px 12px",
    border: "1px solid #dbe2ea",
    borderRadius: "8px",
    background: "#fff",
    color: "#172033",
    fontSize: "13px",
  },
  button: {
    padding: "10px 16px",
    border: "none",
    borderRadius: "8px",
    background: "#2457d6",
    color: "#fff",
    fontWeight: 650,
    fontSize: "13px",
    cursor: "pointer",
  },
  secondaryButton: {
    padding: "8px 12px",
    border: "1px solid #dbe2ea",
    borderRadius: "7px",
    background: "#fff",
    color: "#334155",
    fontSize: "12px",
    cursor: "pointer",
  },
  grid: {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fit, minmax(175px, 1fr))",
    gap: "13px",
  },
  card: {
    padding: "17px",
    border: "1px solid #e2e8f0",
    borderRadius: "11px",
    background: "#fff",
  },
  metricLabel: {
    color: "#64748b",
    fontSize: "12px",
    fontWeight: 550,
  },
  metricValue: {
    marginTop: "9px",
    fontSize: "23px",
    fontWeight: 750,
    color: "#172033",
  },
  sectionTitle: {
    margin: 0,
    fontSize: "16px",
    fontWeight: 700,
    color: "#172033",
  },
  muted: {
    color: "#64748b",
    fontSize: "12px",
  },
  tableWrapper: {
    overflowX: "auto",
    width: "100%",
  },
  table: {
    width: "100%",
    borderCollapse: "collapse",
    fontSize: "12px",
    minWidth: "650px",
  },
  th: {
    padding: "11px 10px",
    textAlign: "left",
    background: "#f8fafc",
    color: "#64748b",
    fontWeight: 650,
    borderBottom: "1px solid #e2e8f0",
    whiteSpace: "nowrap",
  },
  td: {
    padding: "12px 10px",
    borderBottom: "1px solid #edf0f4",
    color: "#334155",
    verticalAlign: "middle",
  },
  productButton: {
    width: "100%",
    padding: "13px",
    border: "1px solid #e2e8f0",
    borderRadius: "9px",
    background: "#fff",
    textAlign: "left",
    cursor: "pointer",
    color: "#172033",
  },
  selectedProductButton: {
    border: "1px solid #2457d6",
    background: "#f2f6ff",
  },
  badge: {
    display: "inline-block",
    padding: "4px 8px",
    borderRadius: "20px",
    background: "#eff6ff",
    color: "#2457d6",
    fontSize: "11px",
    fontWeight: 650,
  },
  warning: {
    padding: "13px 15px",
    border: "1px solid #f5d6a0",
    borderRadius: "9px",
    background: "#fffaf0",
    color: "#805414",
    fontSize: "12px",
    lineHeight: 1.6,
  },
  error: {
    padding: "14px",
    border: "1px solid #fecaca",
    borderRadius: "9px",
    background: "#fef2f2",
    color: "#b91c1c",
    fontSize: "13px",
  },
  empty: {
    padding: "28px",
    textAlign: "center",
    border: "1px dashed #cbd5e1",
    borderRadius: "10px",
    color: "#64748b",
    fontSize: "13px",
    background: "#fff",
  },
  details: {
    padding: "14px",
    background: "#f8fafc",
    borderRadius: "8px",
    marginTop: "10px",
    fontSize: "12px",
    lineHeight: 1.7,
  },
};

// Reusable summary card.
interface SummaryCardProps {
  label: string;
  value: string;
  description: string;
}

function SummaryCard({
  label,
  value,
  description,
}: SummaryCardProps) {
  return (
    <div style={styles.card}>
      <div style={styles.metricLabel}>{label}</div>

      <div style={styles.metricValue}>{value}</div>

      <div style={{ ...styles.muted, marginTop: "5px" }}>
        {description}
      </div>
    </div>
  );
}

// Individual transfer recommendation with expandable evidence.
interface TransferCardProps {
  transfer: NetworkTransferRecommendation;
}

function TransferCard({ transfer }: TransferCardProps) {
  const [expanded, setExpanded] = useState(false);

  return (
    <div
      style={{
        ...styles.card,
        padding: "14px",
        marginBottom: "10px",
      }}
    >
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "flex-start",
          gap: "12px",
          flexWrap: "wrap",
        }}
      >
        <div>
          <div style={{ fontWeight: 700, fontSize: "13px" }}>
            {transfer.source_warehouse.warehouse_code}
            {" → "}
            {transfer.destination_warehouse.warehouse_code}
          </div>

          <div style={{ ...styles.muted, marginTop: "5px" }}>
            {transfer.source_warehouse.warehouse_city}
            {" → "}
            {transfer.destination_warehouse.warehouse_city}
          </div>
        </div>

        <span style={styles.badge}>
          {formatNumber(transfer.recommended_transfer_quantity)} units
        </span>
      </div>

      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(120px, 1fr))",
          gap: "12px",
          marginTop: "15px",
        }}
      >
        <div>
          <div style={styles.metricLabel}>Inventory value</div>

          <div style={{ fontWeight: 650, marginTop: "4px" }}>
            {formatCurrency(transfer.estimated_transfer_value)}
          </div>
        </div>

        <div>
          <div style={styles.metricLabel}>Remaining shortage</div>

          <div style={{ fontWeight: 650, marginTop: "4px" }}>
            {formatNumber(transfer.recipient_remaining_shortage)}
          </div>
        </div>

        <div>
          <div style={styles.metricLabel}>Transfer cost</div>

          <div style={{ fontWeight: 650, marginTop: "4px" }}>
            {transfer.transfer_cost_status}
          </div>
        </div>
      </div>

      <button
        type="button"
        style={{
          ...styles.secondaryButton,
          marginTop: "13px",
        }}
        onClick={() => setExpanded((previous) => !previous)}
      >
        {expanded ? "Hide details" : "View evidence and assumptions"}
      </button>

      {expanded && (
        <div style={styles.details}>
          <div>
            <strong>Donor available stock:</strong>{" "}
            {formatNumber(transfer.donor_available_stock)}
          </div>

          <div>
            <strong>Donor protected stock:</strong>{" "}
            {formatNumber(transfer.donor_protected_stock)}
          </div>

          <div>
            <strong>Donor stock after transfer:</strong>{" "}
            {formatNumber(transfer.remaining_donor_stock_after_transfer)}
          </div>

          <div>
            <strong>Recipient available stock:</strong>{" "}
            {formatNumber(transfer.recipient_available_stock)}
          </div>

          <div>
            <strong>Recipient incoming stock:</strong>{" "}
            {formatNumber(transfer.recipient_dependable_incoming_stock)}
          </div>

          <div>
            <strong>Original recipient shortage:</strong>{" "}
            {formatNumber(transfer.recipient_original_shortage)}
          </div>

          <div style={{ marginTop: "12px" }}>
            <strong>Evidence</strong>

            {transfer.evidence.length > 0 ? (
              <ul>
                {transfer.evidence.map((item, index) => (
                  <li key={`${index}-${item}`}>{item}</li>
                ))}
              </ul>
            ) : (
              <p>No additional evidence supplied.</p>
            )}
          </div>

          <div>
            <strong>Assumptions</strong>

            {transfer.assumptions.length > 0 ? (
              <ul>
                {transfer.assumptions.map((item, index) => (
                  <li key={`${index}-${item}`}>{item}</li>
                ))}
              </ul>
            ) : (
              <p>No additional assumptions supplied.</p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

// Main inventory network optimization workspace.
export default function InventoryNetworkWorkspace() {
  const [periodDays, setPeriodDays] = useState(30);
  const [planningDays, setPlanningDays] = useState(7);

  const [result, setResult] =
    useState<InventoryNetworkOptimizationResponse | null>(null);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [selectedSku, setSelectedSku] = useState("");
  const [search, setSearch] = useState("");

  // Incrementing this value forces a fresh API request.
  const [refreshKey, setRefreshKey] = useState(0);

  // Fetch optimization results whenever filters or refresh key change.
  useEffect(() => {
    let cancelled = false;

    async function loadOptimization() {
      setLoading(true);
      setError(null);

      try {
        const response = await getInventoryNetworkOptimization(
          periodDays,
          planningDays,
        );

        if (!cancelled) {
          setResult(response);

          setSelectedSku((currentSku) => {
            const exists = response.data.some(
              (product) => product.sku === currentSku,
            );

            return exists
              ? currentSku
              : response.data[0]?.sku ?? "";
          });
        }
      } catch (err) {
        if (!cancelled) {
          setError(
            err instanceof Error
              ? err.message
              : "Unable to load inventory network optimization.",
          );
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }

    void loadOptimization();

    return () => {
      cancelled = true;
    };
  }, [periodDays, planningDays, refreshKey]);

  // Use stable fallback arrays when API data is unavailable.
  const products = result?.data ?? EMPTY_PRODUCTS;

  // Find the currently selected product.
  const selectedProduct = products.find(
    (product) => product.sku === selectedSku,
  );

  // Get transfer recommendations for the selected product.
  const recommendations =
    selectedProduct?.recommendations ?? EMPTY_RECOMMENDATIONS;

  // Search and filter transfer recommendations.
const normalizedSearch = search.trim().toLowerCase();

const filteredRecommendations = recommendations.filter((transfer) => {
  if (!normalizedSearch) {
    return true;
  }

  const searchableText = [
    transfer.sku,
    transfer.product_name,
    transfer.source_warehouse.warehouse_code,
    transfer.source_warehouse.warehouse_city,
    transfer.destination_warehouse.warehouse_code,
    transfer.destination_warehouse.warehouse_city,
  ]
    .join(" ")
    .toLowerCase();

  return searchableText.includes(normalizedSearch);
});
  // Dashboard summary metrics.
  const summaryCards = result
    ? [
        {
          label: "Products analyzed",
          value: formatNumber(result.total_products_analyzed),
          description: "Products evaluated across the network",
        },
        {
          label: "Warehouses analyzed",
          value: formatNumber(result.total_warehouses_analyzed),
          description: "Warehouse locations included",
        },
        {
          label: "Transfer recommendations",
          value: formatNumber(result.total_transfer_recommendations),
          description: "Suggested inventory transfers",
        },
        {
          label: "Recommended transfer units",
          value: formatNumber(result.total_recommended_transfer_units),
          description: "Total units suggested for transfer",
        },
        {
          label: "Estimated inventory value",
          value: formatCurrency(
            result.total_estimated_transfer_inventory_value,
          ),
          description: "Value of suggested transferred inventory",
        },
      ]
    : [];

  // Initial loading state.
  if (loading && !result) {
    return (
      <div style={styles.container}>
        <h2 style={styles.title}>
          Inventory Network Optimization
        </h2>

        <div style={styles.empty}>
          Loading inventory network optimization data...
        </div>
      </div>
    );
  }

  return (
    <div style={styles.container}>
      {/* Workspace header and controls */}
      <div style={styles.header}>
        <div>
          <h2 style={styles.title}>
            Inventory Network Optimization
          </h2>

          <p style={styles.subtitle}>
            Analyze stock distribution across warehouses and identify
            opportunities to transfer surplus inventory to locations
            experiencing shortages.
          </p>
        </div>

        <div style={styles.controls}>
          <select
            aria-label="Sales analysis period"
            style={styles.select}
            value={periodDays}
            onChange={(event) =>
              setPeriodDays(Number(event.target.value))
            }
          >
            <option value={7}>Last 7 days</option>
            <option value={14}>Last 14 days</option>
            <option value={30}>Last 30 days</option>
            <option value={60}>Last 60 days</option>
            <option value={90}>Last 90 days</option>
          </select>

          <select
            aria-label="Planning horizon"
            style={styles.select}
            value={planningDays}
            onChange={(event) =>
              setPlanningDays(Number(event.target.value))
            }
          >
            <option value={3}>3-day planning</option>
            <option value={7}>7-day planning</option>
            <option value={14}>14-day planning</option>
            <option value={21}>21-day planning</option>
            <option value={30}>30-day planning</option>
          </select>

          <button
            type="button"
            style={{
              ...styles.button,
              opacity: loading ? 0.65 : 1,
              cursor: loading ? "not-allowed" : "pointer",
            }}
            disabled={loading}
            onClick={() =>
              setRefreshKey((current) => current + 1)
            }
          >
            {loading ? "Refreshing..." : "Refresh"}
          </button>
        </div>
      </div>

      {/* API error state */}
      {error && (
        <div style={styles.error}>
          <strong>Optimization request failed:</strong> {error}
        </div>
      )}

      {result && (
        <>
          {/* Summary metrics */}
          <div style={styles.grid}>
            {summaryCards.map((card) => (
              <SummaryCard
                key={card.label}
                label={card.label}
                value={card.value}
                description={card.description}
              />
            ))}
          </div>

          {/* Read-only information */}
          <div style={styles.warning}>
            <strong>Decision-support notice:</strong> These are
            recommendations generated from available inventory and demand
            data. They do not execute warehouse transfers or modify
            inventory records.
          </div>

          {/* Product selection */}
          <section style={styles.card}>
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                flexWrap: "wrap",
                gap: "12px",
                marginBottom: "15px",
              }}
            >
              <div>
                <h3 style={styles.sectionTitle}>
                  Product network analysis
                </h3>

                <p style={{ ...styles.muted, marginTop: "5px" }}>
                  Select a product to inspect its warehouse positions and
                  suggested transfers.
                </p>
              </div>

              <span style={styles.badge}>
                {products.length} products
              </span>
            </div>

            {products.length === 0 ? (
              <div style={styles.empty}>
                No product network data is currently available.
              </div>
            ) : (
              <div
                style={{
                  display: "grid",
                  gridTemplateColumns:
                    "repeat(auto-fit, minmax(210px, 1fr))",
                  gap: "10px",
                }}
              >
                {products.map((product) => {
                  const selected = product.sku === selectedSku;

                  return (
                    <button
                      type="button"
                      key={product.product_id}
                      style={{
                        ...styles.productButton,
                        ...(selected
                          ? styles.selectedProductButton
                          : {}),
                      }}
                      onClick={() => setSelectedSku(product.sku)}
                    >
                      <div
                        style={{
                          display: "flex",
                          justifyContent: "space-between",
                          gap: "8px",
                        }}
                      >
                        <strong>{product.sku}</strong>

                        <span style={styles.badge}>
                          {product.recommendations.length} transfers
                        </span>
                      </div>

                      <div
                        style={{
                          fontSize: "12px",
                          marginTop: "7px",
                          color: "#64748b",
                        }}
                      >
                        {product.product_name}
                      </div>

                      <div
                        style={{
                          display: "flex",
                          justifyContent: "space-between",
                          gap: "8px",
                          marginTop: "13px",
                          fontSize: "11px",
                        }}
                      >
                        <span>
                          Available:{" "}
                          <strong>
                            {formatNumber(
                              product.total_available_stock,
                            )}
                          </strong>
                        </span>

                        <span>
                          Shortage:{" "}
                          <strong>
                            {formatNumber(
                              product.total_recipient_shortage,
                            )}
                          </strong>
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </section>

          {/* Selected product warehouse analysis */}
          {selectedProduct && (
            <>
              <section style={styles.card}>
                <h3 style={styles.sectionTitle}>
                  {selectedProduct.sku} — Warehouse positions
                </h3>

                <p style={{ ...styles.muted, margin: "6px 0 14px" }}>
                  {selectedProduct.product_name}
                </p>

                <div style={styles.tableWrapper}>
                  <table style={styles.table}>
                    <thead>
                      <tr>
                        <th style={styles.th}>Warehouse</th>
                        <th style={styles.th}>City</th>
                        <th style={styles.th}>Available stock</th>
                        <th style={styles.th}>Daily demand</th>
                        <th style={styles.th}>Days of cover</th>
                        <th style={styles.th}>Transferable surplus</th>
                        <th style={styles.th}>Recipient shortage</th>
                      </tr>
                    </thead>

                    <tbody>
                      {selectedProduct.warehouses.map((warehouse) => (
                        <tr key={warehouse.warehouse_id}>
                          <td style={styles.td}>
                            <strong>{warehouse.warehouse_code}</strong>
                          </td>

                          <td style={styles.td}>
                            {warehouse.warehouse_city}
                          </td>

                          <td style={styles.td}>
                            {formatNumber(warehouse.available_stock)}
                          </td>

                          <td style={styles.td}>
                            {formatNumber(
                              warehouse.average_daily_demand,
                            )}
                          </td>

                          <td style={styles.td}>
                            {warehouse.days_of_cover === null
                              ? "N/A"
                              : formatNumber(warehouse.days_of_cover)}
                          </td>

                          <td style={styles.td}>
                            {formatNumber(
                              warehouse.transferable_surplus,
                            )}
                          </td>

                          <td style={styles.td}>
                            {formatNumber(
                              warehouse.recipient_shortage,
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {/* Selected product summary */}
                <div
                  style={{
                    display: "grid",
                    gridTemplateColumns:
                      "repeat(auto-fit, minmax(150px, 1fr))",
                    gap: "12px",
                    marginTop: "18px",
                  }}
                >
                  <div>
                    <div style={styles.metricLabel}>
                      Total available stock
                    </div>

                    <div style={styles.metricValue}>
                      {formatNumber(
                        selectedProduct.total_available_stock,
                      )}
                    </div>
                  </div>

                  <div>
                    <div style={styles.metricLabel}>
                      Transferable surplus
                    </div>

                    <div style={styles.metricValue}>
                      {formatNumber(
                        selectedProduct.total_transferable_surplus,
                      )}
                    </div>
                  </div>

                  <div>
                    <div style={styles.metricLabel}>
                      Total shortage
                    </div>

                    <div style={styles.metricValue}>
                      {formatNumber(
                        selectedProduct.total_recipient_shortage,
                      )}
                    </div>
                  </div>

                  <div>
                    <div style={styles.metricLabel}>
                      Uncovered shortage after recommendations
                    </div>

                    <div style={styles.metricValue}>
                      {formatNumber(
                        selectedProduct.uncovered_shortage_after_recommendations,
                      )}
                    </div>
                  </div>
                </div>
              </section>

              {/* Transfer recommendations */}
              <section style={styles.card}>
                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    flexWrap: "wrap",
                    gap: "12px",
                    marginBottom: "15px",
                  }}
                >
                  <div>
                    <h3 style={styles.sectionTitle}>
                      Recommended warehouse transfers
                    </h3>

                    <p style={{ ...styles.muted, marginTop: "5px" }}>
                      Suggested movement of inventory between warehouses.
                    </p>
                  </div>

                  <input
                    type="search"
                    placeholder="Search warehouse or product..."
                    aria-label="Search transfer recommendations"
                    value={search}
                    onChange={(event) => setSearch(event.target.value)}
                    style={{
                      ...styles.select,
                      minWidth: "220px",
                    }}
                  />
                </div>

                {filteredRecommendations.length === 0 ? (
                  <div style={styles.empty}>
                    {recommendations.length === 0
                      ? "No transfer recommendations are available for this product."
                      : "No transfers match your search."}
                  </div>
                ) : (
                  filteredRecommendations.map((transfer) => (
                    <TransferCard
                      key={getTransferKey(transfer)}
                      transfer={transfer}
                    />
                  ))
                )}
              </section>
            </>
          )}

          {/* Optimization limitations */}
          {result.limitations.length > 0 && (
            <section style={styles.card}>
              <h3 style={styles.sectionTitle}>
                Optimization limitations
              </h3>

              <ul
                style={{
                  color: "#64748b",
                  fontSize: "12px",
                  lineHeight: 1.8,
                  paddingLeft: "20px",
                }}
              >
                {result.limitations.map((limitation, index) => (
                  <li key={`${index}-${limitation}`}>
                    {limitation}
                  </li>
                ))}
              </ul>
            </section>
          )}

          {/* Optimization method and status */}
          <div style={styles.warning}>
            <strong>Optimization method:</strong>{" "}
            {result.optimization_method}

            <br />

            <strong>Mode:</strong>{" "}
            {result.read_only
              ? "Read-only recommendations"
              : "Operational mode"}

            <br />

            Planning horizon: {result.planning_days} days. Sales analysis
            period: {result.period_days} days.
          </div>
        </>
      )}
    </div>
  );
}
