
import { useEffect, useMemo, useState } from "react";
import { getInventoryNetworkOptimization } from "../lib/api";
import type {
  InventoryNetworkOptimizationResponse,
  NetworkTransferRecommendation,
} from "../types/api";

// Format numbers using the Indian numbering system.
const numberFormatter = new Intl.NumberFormat("en-IN", {
  maximumFractionDigits: 1,
});

// Format inventory value in INR.
const currencyFormatter = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  maximumFractionDigits: 0,
});

function formatNumber(value: number): string {
  return numberFormatter.format(value);
}

function formatCurrency(value: number): string {
  return currencyFormatter.format(value);
}

// Generate a stable key for each transfer recommendation.
function getTransferKey(
  recommendation: NetworkTransferRecommendation,
): string {
  return [
    recommendation.sku,
    recommendation.source_warehouse.warehouse_code,
    recommendation.destination_warehouse.warehouse_code,
  ].join("-");
}

function InventoryNetworkWorkspace() {
  // API response state.
  const [result, setResult] =
    useState<InventoryNetworkOptimizationResponse | null>(null);

  // Optimization configuration.
  const [periodDays, setPeriodDays] = useState(30);
  const [planningDays, setPlanningDays] = useState(7);

  // Search and display controls.
  const [searchTerm, setSearchTerm] = useState("");
  const [showAllTransfers, setShowAllTransfers] = useState(false);
  const [expandedTransfer, setExpandedTransfer] = useState<string | null>(
    null,
  );

  // Request state.
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  // Fetch optimization results from FastAPI.
  useEffect(() => {
    let cancelled = false;

    async function loadOptimization() {
      try {
        setLoading(true);
        setError("");

        const response = await getInventoryNetworkOptimization(
          periodDays,
          planningDays,
        );

        if (!cancelled) {
          setResult(response);
        }
      } catch (requestError) {
        if (!cancelled) {
          const message =
            requestError instanceof Error
              ? requestError.message
              : "Unable to load inventory network optimization.";

          setError(message);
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
  }, [periodDays, planningDays]);

  // Manually refresh using the current optimization parameters.
  async function handleRefresh() {
    try {
      setLoading(true);
      setError("");

      const response = await getInventoryNetworkOptimization(
        periodDays,
        planningDays,
      );

      setResult(response);
    } catch (requestError) {
      const message =
        requestError instanceof Error
          ? requestError.message
          : "Unable to refresh optimization data.";

      setError(message);
    } finally {
      setLoading(false);
    }
  }

  // Filter recommendations using SKU, product, warehouse or city.
  const filteredRecommendations = useMemo(() => {
    const recommendations = result?.recommendations ?? [];
    const normalizedSearch = searchTerm.trim().toLowerCase();

    if (!normalizedSearch) {
      return recommendations;
    }

    return recommendations.filter((recommendation) => {
      const searchableText = [
        recommendation.sku,
        recommendation.product_name,
        recommendation.source_warehouse.warehouse_code,
        recommendation.source_warehouse.warehouse_city,
        recommendation.destination_warehouse.warehouse_code,
        recommendation.destination_warehouse.warehouse_city,
      ]
        .join(" ")
        .toLowerCase();

      return searchableText.includes(normalizedSearch);
    });
  }, [result, searchTerm]);

  const visibleRecommendations = showAllTransfers
    ? filteredRecommendations
    : filteredRecommendations.slice(0, 8);

  // Summary cards.
  const summaryCards = [
    {
      label: "Products analyzed",
      value: result
        ? formatNumber(result.total_products_analyzed)
        : "—",
      description: "Unique products in the network",
    },
    {
      label: "Transfer recommendations",
      value: result
        ? formatNumber(result.total_transfer_recommendations)
        : "—",
      description: "Suggested warehouse transfers",
    },
    {
      label: "Recommended transfer units",
      value: result
        ? formatNumber(result.total_recommended_transfer_units)
        : "—",
      description: "Total units proposed for transfer",
    },
    {
      label: "Estimated inventory value",
      value: result
        ? formatCurrency(result.total_estimated_transfer_inventory_value)
        : "—",
      description: "Value of inventory being transferred",
    },
  ];

  return (
    <section className="network-workspace">
      {/* Header */}
      <div className="network-header">
        <div>
          <p className="network-eyebrow">INVENTORY INTELLIGENCE</p>

          <h2>Inventory Network Optimization</h2>

          <p className="network-subtitle">
            Identify warehouse-level inventory imbalances and review
            recommended stock transfers.
          </p>
        </div>

        <button
          type="button"
          className="network-refresh-button"
          onClick={() => void handleRefresh()}
          disabled={loading}
        >
          {loading ? "Refreshing..." : "Refresh analysis"}
        </button>
      </div>

      {/* Analysis configuration */}
      <div className="network-controls">
        <label className="network-control">
          <span>Demand analysis period</span>

          <select
            value={periodDays}
            onChange={(event) => setPeriodDays(Number(event.target.value))}
            disabled={loading}
          >
            <option value={30}>Last 30 days</option>
            <option value={45}>Last 45 days</option>
            <option value={60}>Last 60 days</option>
            <option value={90}>Last 90 days</option>
          </select>
        </label>

        <label className="network-control">
          <span>Planning horizon</span>

          <select
            value={planningDays}
            onChange={(event) => setPlanningDays(Number(event.target.value))}
            disabled={loading}
          >
            <option value={7}>Next 7 days</option>
            <option value={14}>Next 14 days</option>
            <option value={21}>Next 21 days</option>
            <option value={30}>Next 30 days</option>
          </select>
        </label>
      </div>

      {/* Error state */}
      {error && (
        <div className="network-error" role="alert">
          <strong>Unable to load optimization data.</strong>

          <span>{error}</span>

          <button
            type="button"
            onClick={() => void handleRefresh()}
          >
            Try again
          </button>
        </div>
      )}

      {/* Initial loading state */}
      {loading && !result && (
        <div className="network-state">
          <div className="network-loader" />
          <p>Analyzing inventory across warehouses...</p>
        </div>
      )}

      {/* Main workspace */}
      {result && (
        <>
          {/* Summary cards */}
          <div className="network-summary-grid">
            {summaryCards.map((card) => (
              <article
                className="network-summary-card"
                key={card.label}
              >
                <p>{card.label}</p>
                <h3>{card.value}</h3>
                <span>{card.description}</span>
              </article>
            ))}
          </div>

          {/* Network overview */}
          <div className="network-section-heading">
            <div>
              <h3>Network analysis overview</h3>

              <p>
                {result.total_product_warehouse_records_analyzed}{" "}
                product-warehouse records analyzed across{" "}
                {result.total_warehouses_analyzed} warehouses.
              </p>
            </div>

            <span className="network-readonly-label">
              {result.read_only
                ? "Read-only recommendations"
                : "Review mode"}
            </span>
          </div>

          {/* Product-level warehouse analysis */}
          <div className="network-overview-grid">
            {result.data.map((product) => (
              <article
                className="network-product-card"
                key={product.product_id}
              >
                <div className="network-product-heading">
                  <div>
                    <strong>{product.sku}</strong>
                    <h4>{product.product_name}</h4>
                  </div>

                  <span className="network-location-count">
                    {product.warehouse_count} locations
                  </span>
                </div>

                <div className="network-product-metrics">
                  <div>
                    <span>Available stock</span>
                    <strong>
                      {formatNumber(product.total_available_stock)}
                    </strong>
                  </div>

                  <div>
                    <span>Transferable surplus</span>
                    <strong>
                      {formatNumber(product.total_transferable_surplus)}
                    </strong>
                  </div>

                  <div>
                    <span>Recipient shortage</span>
                    <strong>
                      {formatNumber(product.total_recipient_shortage)}
                    </strong>
                  </div>

                  <div>
                    <span>Uncovered shortage</span>
                    <strong>
                      {formatNumber(
                        product.uncovered_shortage_after_recommendations,
                      )}
                    </strong>
                  </div>
                </div>

                {/* Warehouse-level stock position */}
                <div className="network-warehouse-list">
                  {product.warehouses.map((warehouse) => (
                    <div
                      className="network-warehouse-row"
                      key={warehouse.warehouse_id}
                    >
                      <div>
                        <strong>{warehouse.warehouse_code}</strong>
                        <span>{warehouse.warehouse_city}</span>
                      </div>

                      <div>
                        <span>Available</span>
                        <strong>
                          {formatNumber(warehouse.available_stock)}
                        </strong>
                      </div>

                      <div>
                        <span>Days of cover</span>
                        <strong>
                          {warehouse.days_of_cover === null
                            ? "N/A"
                            : formatNumber(warehouse.days_of_cover)}
                        </strong>
                      </div>

                      <div>
                        <span>Surplus</span>
                        <strong>
                          {formatNumber(warehouse.transferable_surplus)}
                        </strong>
                      </div>

                      <div>
                        <span>Shortage</span>
                        <strong>
                          {formatNumber(warehouse.recipient_shortage)}
                        </strong>
                      </div>
                    </div>
                  ))}
                </div>
              </article>
            ))}
          </div>

          {/* Transfer recommendations */}
          <div className="network-transfers-section">
            <div className="network-section-heading">
              <div>
                <h3>Recommended warehouse transfers</h3>

                <p>
                  Review proposed transfers before taking any operational
                  action.
                </p>
              </div>

              <span className="network-transfer-count">
                {filteredRecommendations.length} recommendations
              </span>
            </div>

            {/* Search */}
            <div className="network-search-row">
              <input
                type="search"
                placeholder="Search SKU, product, warehouse or city..."
                value={searchTerm}
                onChange={(event) => setSearchTerm(event.target.value)}
                aria-label="Search transfer recommendations"
              />
            </div>

            {/* Empty state */}
            {visibleRecommendations.length === 0 ? (
              <div className="network-empty">
                <h4>No transfer recommendations found</h4>

                <p>
                  Try another search term or adjust the analysis parameters.
                </p>
              </div>
            ) : (
              <div className="network-transfer-list">
                {visibleRecommendations.map((recommendation) => {
                  const transferKey = getTransferKey(recommendation);
                  const isExpanded = expandedTransfer === transferKey;

                  return (
                    <article
                      className="network-transfer-card"
                      key={transferKey}
                    >
                      <div className="network-transfer-main">
                        {/* Product */}
                        <div className="network-transfer-product">
                          <strong>{recommendation.sku}</strong>
                          <span>{recommendation.product_name}</span>
                        </div>

                        {/* Source and destination */}
                        <div className="network-transfer-route">
                          <div>
                            <span>Source warehouse</span>

                            <strong>
                              {
                                recommendation.source_warehouse
                                  .warehouse_code
                              }
                            </strong>

                            <small>
                              {
                                recommendation.source_warehouse
                                  .warehouse_city
                              }
                            </small>
                          </div>

                          <span className="network-route-arrow">→</span>

                          <div>
                            <span>Destination warehouse</span>

                            <strong>
                              {
                                recommendation.destination_warehouse
                                  .warehouse_code
                              }
                            </strong>

                            <small>
                              {
                                recommendation.destination_warehouse
                                  .warehouse_city
                              }
                            </small>
                          </div>
                        </div>

                        {/* Quantity */}
                        <div className="network-transfer-quantity">
                          <span>Transfer quantity</span>

                          <strong>
                            {formatNumber(
                              recommendation.recommended_transfer_quantity,
                            )}
                            <small> units</small>
                          </strong>
                        </div>

                        {/* Inventory value */}
                        <div className="network-transfer-value">
                          <span>Inventory value</span>

                          <strong>
                            {formatCurrency(
                              recommendation.estimated_transfer_value,
                            )}
                          </strong>
                        </div>

                        {/* Expand details */}
                        <button
                          type="button"
                          className="network-details-button"
                          onClick={() =>
                            setExpandedTransfer(
                              isExpanded ? null : transferKey,
                            )
                          }
                          aria-expanded={isExpanded}
                        >
                          {isExpanded ? "Hide details" : "View details"}
                        </button>
                      </div>

                      {/* Expanded recommendation details */}
                      {isExpanded && (
                        <div className="network-transfer-details">
                          <div className="network-detail-grid">
                            <div>
                              <span>Donor stock after transfer</span>

                              <strong>
                                {formatNumber(
                                  recommendation
                                    .remaining_donor_stock_after_transfer,
                                )}
                              </strong>
                            </div>

                            <div>
                              <span>Recipient original shortage</span>

                              <strong>
                                {formatNumber(
                                  recommendation.recipient_original_shortage,
                                )}
                              </strong>
                            </div>

                            <div>
                              <span>Recipient shortage remaining</span>

                              <strong>
                                {formatNumber(
                                  recommendation.recipient_remaining_shortage,
                                )}
                              </strong>
                            </div>

                            <div>
                              <span>Dependable incoming stock</span>

                              <strong>
                                {formatNumber(
                                  recommendation
                                    .recipient_dependable_incoming_stock,
                                )}
                              </strong>
                            </div>

                            <div>
                              <span>Donor daily demand</span>

                              <strong>
                                {formatNumber(
                                  recommendation.donor_daily_demand,
                                )}
                              </strong>
                            </div>

                            <div>
                              <span>Recipient daily demand</span>

                              <strong>
                                {formatNumber(
                                  recommendation.recipient_daily_demand,
                                )}
                              </strong>
                            </div>
                          </div>

                          <p className="network-cost-note">
                            {recommendation.transfer_cost_status}
                          </p>

                          {/* Evidence and assumptions */}
                          <div className="network-evidence-columns">
                            <div>
                              <h5>Evidence</h5>

                              {recommendation.evidence.length > 0 ? (
                                <ul>
                                  {recommendation.evidence.map(
                                    (item, index) => (
                                      <li
                                        key={`${transferKey}-evidence-${index}`}
                                      >
                                        {item}
                                      </li>
                                    ),
                                  )}
                                </ul>
                              ) : (
                                <p>No additional evidence provided.</p>
                              )}
                            </div>

                            <div>
                              <h5>Assumptions</h5>

                              {recommendation.assumptions.length > 0 ? (
                                <ul>
                                  {recommendation.assumptions.map(
                                    (item, index) => (
                                      <li
                                        key={`${transferKey}-assumption-${index}`}
                                      >
                                        {item}
                                      </li>
                                    ),
                                  )}
                                </ul>
                              ) : (
                                <p>No additional assumptions provided.</p>
                              )}
                            </div>
                          </div>
                        </div>
                      )}
                    </article>
                  );
                })}
              </div>
            )}

            {/* Show more / fewer */}
            {filteredRecommendations.length > 8 && (
              <button
                type="button"
                className="network-show-more"
                onClick={() =>
                  setShowAllTransfers((current) => !current)
                }
              >
                {showAllTransfers
                  ? "Show fewer recommendations"
                  : `Show all ${filteredRecommendations.length} recommendations`}
              </button>
            )}
          </div>

          {/* Backend limitations */}
          {result.limitations.length > 0 && (
            <div className="network-limitations">
              <h4>Optimization limitations</h4>

              <ul>
                {result.limitations.map((limitation, index) => (
                  <li key={`limitation-${index}`}>{limitation}</li>
                ))}
              </ul>
            </div>
          )}

          {/* Read-only disclaimer */}
          <p className="network-disclaimer">
            These are decision-support recommendations generated from
            inventory and demand data. No inventory is moved automatically.
            Review operational feasibility before approving a transfer.
          </p>
        </>
      )}
    </section>
  );
}

export default InventoryNetworkWorkspace;
