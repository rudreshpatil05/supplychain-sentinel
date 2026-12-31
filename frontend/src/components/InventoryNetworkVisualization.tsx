
import { useEffect, useId, useMemo, useState } from "react";
import { getInventoryNetworkOptimization } from "../lib/api";
import type {
  InventoryNetworkOptimizationResponse,
  NetworkTransferRecommendation,
  ProductNetworkResult,
} from "../types/api";
const EMPTY_WAREHOUSES: ProductNetworkResult["warehouses"] = [];

const EMPTY_RECOMMENDATIONS: NetworkTransferRecommendation[] = [];
const numberFormatter = new Intl.NumberFormat("en-IN", {
  maximumFractionDigits: 1,
});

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

function getTransferKey(
  recommendation: NetworkTransferRecommendation,
): string {
  return [
    recommendation.sku,
    recommendation.source_warehouse.warehouse_code,
    recommendation.destination_warehouse.warehouse_code,
  ].join("-");
}

interface WarehousePosition {
  x: number;
  y: number;
}

function getWarehousePositions(
  warehouseCount: number,
): WarehousePosition[] {
  if (warehouseCount === 0) {
    return [];
  }

  if (warehouseCount === 1) {
    return [{ x: 450, y: 205 }];
  }

  if (warehouseCount === 2) {
    return [
      { x: 250, y: 205 },
      { x: 650, y: 205 },
    ];
  }

  const centerX = 450;
  const centerY = 205;
  const radius = 145;

  return Array.from({ length: warehouseCount }, (_, index) => {
    const angle =
      -Math.PI / 2 + (2 * Math.PI * index) / warehouseCount;

    return {
      x: centerX + radius * Math.cos(angle),
      y: centerY + radius * Math.sin(angle),
    };
  });
}

function InventoryNetworkVisualization() {
  const markerId = `inventory-network-arrow-${useId().replace(
    /:/g,
    "",
  )}`;

  const [result, setResult] =
    useState<InventoryNetworkOptimizationResponse | null>(null);

  const [selectedSku, setSelectedSku] = useState("");
  const [selectedTransferKey, setSelectedTransferKey] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  // Load network optimization data from the existing backend endpoint.
  useEffect(() => {
    let cancelled = false;

    async function loadNetwork() {
      try {
        setLoading(true);
        setError("");

        const response = await getInventoryNetworkOptimization(30, 7);

        if (!cancelled) {
          setResult(response);

          setSelectedSku((currentSku) => {
            const stillExists = response.data.some(
              (product) => product.sku === currentSku,
            );

            return stillExists
              ? currentSku
              : response.data[0]?.sku ?? "";
          });
        }
      } catch (requestError) {
        if (!cancelled) {
          setError(
            requestError instanceof Error
              ? requestError.message
              : "Unable to load inventory network data.",
          );
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }

    void loadNetwork();

    return () => {
      cancelled = true;
    };
  }, []);

  // Get the selected product's network information.
  const selectedProduct = useMemo<ProductNetworkResult | undefined>(
    () =>
      result?.data.find((product) => product.sku === selectedSku),
    [result, selectedSku],
  );

  const warehouses =
    selectedProduct?.warehouses ?? EMPTY_WAREHOUSES;

  const recommendations =
    selectedProduct?.recommendations ?? EMPTY_RECOMMENDATIONS;

  // Create a position for every warehouse in the SVG diagram.
  const warehousePositions = useMemo(
    () => getWarehousePositions(warehouses.length),
    [warehouses.length],
  );

  // Build a lookup between warehouse IDs and SVG positions.
  const positionByWarehouseId = useMemo(() => {
    const positions = new Map<number, WarehousePosition>();

    warehouses.forEach((warehouse, index) => {
      const position = warehousePositions[index];

      if (position) {
        positions.set(warehouse.warehouse_id, position);
      }
    });

    return positions;
  }, [warehouses, warehousePositions]);

  // Keep the selected transfer valid when the product changes.
// Keep the selected transfer valid without updating state inside an effect.
  // Keep the selected transfer valid without updating state inside an effect.
const activeTransferKey = recommendations.some(
  (recommendation) =>
    getTransferKey(recommendation) === selectedTransferKey,
)
  ? selectedTransferKey
  : recommendations[0]
    ? getTransferKey(recommendations[0])
    : "";

  const selectedTransfer = recommendations.find(
    (recommendation) =>
      getTransferKey(recommendation) === selectedTransferKey,
  );

  const totalSurplus = warehouses.reduce(
    (total, warehouse) => total + warehouse.transferable_surplus,
    0,
  );

  const totalShortage = warehouses.reduce(
    (total, warehouse) => total + warehouse.recipient_shortage,
    0,
  );

  const totalTransferUnits = recommendations.reduce(
    (total, recommendation) =>
      total + recommendation.recommended_transfer_quantity,
    0,
  );

  if (loading) {
    return (
      <section className="inventory-network-map">
        <div className="inventory-network-map__state">
          <div className="inventory-network-map__spinner" />
          <h3>Loading inventory network...</h3>
          <p>Analyzing warehouse stock and transfer recommendations.</p>
        </div>
      </section>
    );
  }

  if (error) {
    return (
      <section className="inventory-network-map">
        <div className="inventory-network-map__state inventory-network-map__state--error">
          <h3>Unable to load inventory network</h3>
          <p>{error}</p>
          <button
            type="button"
            onClick={() => window.location.reload()}
          >
            Reload page
          </button>
        </div>
      </section>
    );
  }

  if (!result || result.data.length === 0) {
    return (
      <section className="inventory-network-map">
        <div className="inventory-network-map__state">
          <h3>No product network data available</h3>
          <p>
            The optimization API did not return any product-level
            warehouse records.
          </p>
        </div>
      </section>
    );
  }

  return (
    <section className="inventory-network-map">
      <header className="inventory-network-map__header">
        <div>
          <span className="inventory-network-map__eyebrow">
            SUPPLY CHAIN INTELLIGENCE
          </span>

          <h2>Inventory Network Visualization</h2>

          <p>
            Visualize warehouse inventory positions and recommended
            stock transfers across your distribution network.
          </p>
        </div>

        <div className="inventory-network-map__filter">
          <label htmlFor="inventory-network-product">
            Select product
          </label>

          <select
            id="inventory-network-product"
            value={selectedSku}
            onChange={(event) => setSelectedSku(event.target.value)}
          >
            {result.data.map((product) => (
              <option key={product.product_id} value={product.sku}>
                {product.sku} — {product.product_name}
              </option>
            ))}
          </select>
        </div>
      </header>

      {selectedProduct && (
        <>
          <div className="inventory-network-map__summary">
            <article>
              <span>Warehouses</span>
              <strong>{warehouses.length}</strong>
              <small>Analyzed locations</small>
            </article>

            <article>
              <span>Transferable surplus</span>
              <strong>{formatNumber(totalSurplus)}</strong>
              <small>Units potentially available</small>
            </article>

            <article>
              <span>Recipient shortage</span>
              <strong>{formatNumber(totalShortage)}</strong>
              <small>Units required before transfers</small>
            </article>

            <article>
              <span>Recommended transfers</span>
              <strong>{formatNumber(totalTransferUnits)}</strong>
              <small>Units proposed by optimizer</small>
            </article>
          </div>

          <div className="inventory-network-map__product">
            <div>
              <span>Selected product</span>
              <strong>{selectedProduct.product_name}</strong>
              <small>{selectedProduct.sku}</small>
            </div>

            <div>
              <span>Uncovered shortage</span>
              <strong>
                {formatNumber(
                  selectedProduct.uncovered_shortage_after_recommendations,
                )}{" "}
                units
              </strong>
            </div>
          </div>

          <div className="inventory-network-map__content">
            <div className="inventory-network-map__diagram-panel">
              <div className="inventory-network-map__panel-heading">
                <div>
                  <h3>Warehouse transfer network</h3>
                  <p>
                    Select a transfer connection to inspect its
                    recommendation.
                  </p>
                </div>

                <span className="inventory-network-map__period">
                  {result.planning_days}-day planning horizon
                </span>
              </div>

              <div className="inventory-network-map__legend">
                <span>
                  <i className="inventory-network-map__legend-dot inventory-network-map__legend-dot--surplus" />
                  Transferable surplus
                </span>

                <span>
                  <i className="inventory-network-map__legend-dot inventory-network-map__legend-dot--shortage" />
                  Recipient shortage
                </span>

                <span>
                  <i className="inventory-network-map__legend-line" />
                  Recommended transfer
                </span>
              </div>

              {warehouses.length === 0 ? (
                <div className="inventory-network-map__empty">
                  No warehouse records are available for this product.
                </div>
              ) : (
                <div className="inventory-network-map__svg-wrapper">
                  <svg
                    className="inventory-network-map__svg"
                    viewBox="0 0 900 410"
                    role="img"
                    aria-label={`Warehouse transfer network for ${selectedProduct.product_name}`}
                  >
                    <defs>
                      <marker
                        id={markerId}
                        markerWidth="8"
                        markerHeight="8"
                        refX="6"
                        refY="3"
                        orient="auto"
                      >
                        <path
                          d="M0,0 L0,6 L7,3 z"
                          fill="#315ee8"
                        />
                      </marker>
                    </defs>

                    {/* Transfer connections are drawn behind warehouse nodes. */}
                    {recommendations.map((recommendation) => {
                      const source = positionByWarehouseId.get(
                        recommendation.source_warehouse.warehouse_id,
                      );

                      const destination = positionByWarehouseId.get(
                        recommendation.destination_warehouse.warehouse_id,
                      );

                      if (!source || !destination) {
                        return null;
                      }

                      const transferKey = getTransferKey(recommendation);
                      const isSelected =
                        activeTransferKey === transferKey;

                      const middleX = (source.x + destination.x) / 2;
                      const middleY = (source.y + destination.y) / 2;

                      return (
                        <g
                          key={transferKey}
                          className="inventory-network-map__connection"
                          onClick={() =>
                            setSelectedTransferKey(transferKey)
                          }
                          role="button"
                          tabIndex={0}
                          aria-label={`Transfer ${recommendation.recommended_transfer_quantity} units from ${recommendation.source_warehouse.warehouse_code} to ${recommendation.destination_warehouse.warehouse_code}`}
                          onKeyDown={(event) => {
                            if (
                              event.key === "Enter" ||
                              event.key === " "
                            ) {
                              event.preventDefault();
                              setSelectedTransferKey(transferKey);
                            }
                          }}
                        >
                          <line
                            x1={source.x}
                            y1={source.y}
                            x2={destination.x}
                            y2={destination.y}
                            className={
                              isSelected
                                ? "inventory-network-map__edge inventory-network-map__edge--selected"
                                : "inventory-network-map__edge"
                            }
                            markerEnd={`url(#${markerId})`}
                          />

                          <rect
                            x={middleX - 35}
                            y={middleY - 14}
                            width="70"
                            height="28"
                            rx="8"
                            className="inventory-network-map__edge-label"
                          />

                          <text
                            x={middleX}
                            y={middleY + 4}
                            textAnchor="middle"
                            className="inventory-network-map__edge-text"
                          >
                            {formatNumber(
                              recommendation.recommended_transfer_quantity,
                            )}{" "}
                            units
                          </text>
                        </g>
                      );
                    })}

                    {/* Warehouse nodes. */}
                    {warehouses.map((warehouse, index) => {
                      const position = warehousePositions[index];

                      if (!position) {
                        return null;
                      }

                      const hasSurplus =
                        warehouse.transferable_surplus > 0;

                      const hasShortage =
                        warehouse.recipient_shortage > 0;

                      const nodeClass = hasSurplus
                        ? "inventory-network-map__node inventory-network-map__node--surplus"
                        : hasShortage
                          ? "inventory-network-map__node inventory-network-map__node--shortage"
                          : "inventory-network-map__node";

                      return (
                        <g
                          key={warehouse.warehouse_id}
                          className={nodeClass}
                        >
                          <rect
                            x={position.x - 82}
                            y={position.y - 51}
                            width="164"
                            height="102"
                            rx="13"
                            className="inventory-network-map__node-card"
                          />

                          <text
                            x={position.x}
                            y={position.y - 22}
                            textAnchor="middle"
                            className="inventory-network-map__node-code"
                          >
                            {warehouse.warehouse_code}
                          </text>

                          <text
                            x={position.x}
                            y={position.y - 3}
                            textAnchor="middle"
                            className="inventory-network-map__node-city"
                          >
                            {warehouse.warehouse_city}
                          </text>

                          <text
                            x={position.x}
                            y={position.y + 19}
                            textAnchor="middle"
                            className="inventory-network-map__node-stock"
                          >
                            {formatNumber(warehouse.available_stock)}{" "}
                            available
                          </text>

                          <text
                            x={position.x}
                            y={position.y + 37}
                            textAnchor="middle"
                            className="inventory-network-map__node-status"
                          >
                            {hasSurplus
                              ? `${formatNumber(warehouse.transferable_surplus)} surplus`
                              : hasShortage
                                ? `${formatNumber(warehouse.recipient_shortage)} shortage`
                                : "Balanced"}
                          </text>
                        </g>
                      );
                    })}
                  </svg>
                </div>
              )}

              {recommendations.length === 0 && (
                <div className="inventory-network-map__empty">
                  No transfer recommendations exist for this product.
                </div>
              )}
            </div>

            <aside className="inventory-network-map__details">
              <h3>Transfer details</h3>

              {selectedTransfer ? (
                <>
                  <div className="inventory-network-map__route">
                    <div>
                      <span>Source warehouse</span>
                      <strong>
                        {selectedTransfer.source_warehouse.warehouse_code}
                      </strong>
                      <small>
                        {selectedTransfer.source_warehouse.warehouse_city}
                      </small>
                    </div>

                    <span className="inventory-network-map__route-arrow">
                      →
                    </span>

                    <div>
                      <span>Destination warehouse</span>
                      <strong>
                        {
                          selectedTransfer.destination_warehouse
                            .warehouse_code
                        }
                      </strong>
                      <small>
                        {
                          selectedTransfer.destination_warehouse
                            .warehouse_city
                        }
                      </small>
                    </div>
                  </div>

                  <div className="inventory-network-map__quantity">
                    <span>Recommended transfer quantity</span>
                    <strong>
                      {formatNumber(
                        selectedTransfer.recommended_transfer_quantity,
                      )}{" "}
                      units
                    </strong>
                  </div>

                  <dl className="inventory-network-map__metrics">
                    <div>
                      <dt>Donor available stock</dt>
                      <dd>
                        {formatNumber(selectedTransfer.donor_available_stock)}
                      </dd>
                    </div>

                    <div>
                      <dt>Donor protected stock</dt>
                      <dd>
                        {formatNumber(selectedTransfer.donor_protected_stock)}
                      </dd>
                    </div>

                    <div>
                      <dt>Donor stock after transfer</dt>
                      <dd>
                        {formatNumber(
                          selectedTransfer.remaining_donor_stock_after_transfer,
                        )}
                      </dd>
                    </div>

                    <div>
                      <dt>Recipient original shortage</dt>
                      <dd>
                        {formatNumber(
                          selectedTransfer.recipient_original_shortage,
                        )}
                      </dd>
                    </div>

                    <div>
                      <dt>Recipient remaining shortage</dt>
                      <dd>
                        {formatNumber(
                          selectedTransfer.recipient_remaining_shortage,
                        )}
                      </dd>
                    </div>

                    <div>
                      <dt>Estimated inventory value</dt>
                      <dd>
                        {formatCurrency(
                          selectedTransfer.estimated_transfer_value,
                        )}
                      </dd>
                    </div>
                  </dl>

                  <p className="inventory-network-map__cost-note">
                    {selectedTransfer.transfer_cost_status}
                  </p>
                </>
              ) : (
                <p className="inventory-network-map__empty">
                  Select a transfer connection in the network diagram to
                  view its details.
                </p>
              )}
            </aside>
          </div>

          <div className="inventory-network-map__warehouse-list">
            <h3>Warehouse inventory positions</h3>

            <div className="inventory-network-map__warehouse-grid">
              {warehouses.map((warehouse) => (
                <article key={warehouse.warehouse_id}>
                  <div>
                    <strong>{warehouse.warehouse_code}</strong>
                    <span>{warehouse.warehouse_city}</span>
                  </div>

                  <dl>
                    <div>
                      <dt>Available stock</dt>
                      <dd>{formatNumber(warehouse.available_stock)}</dd>
                    </div>

                    <div>
                      <dt>Daily demand</dt>
                      <dd>
                        {formatNumber(warehouse.average_daily_demand)}
                      </dd>
                    </div>

                    <div>
                      <dt>Days of cover</dt>
                      <dd>
                        {warehouse.days_of_cover === null
                          ? "N/A"
                          : formatNumber(warehouse.days_of_cover)}
                      </dd>
                    </div>

                    <div>
                      <dt>Transferable surplus</dt>
                      <dd>{formatNumber(warehouse.transferable_surplus)}</dd>
                    </div>

                    <div>
                      <dt>Recipient shortage</dt>
                      <dd>{formatNumber(warehouse.recipient_shortage)}</dd>
                    </div>

                    <div>
                      <dt>Dependable incoming</dt>
                      <dd>
                        {formatNumber(warehouse.dependable_incoming_stock)}
                      </dd>
                    </div>
                  </dl>
                </article>
              ))}
            </div>
          </div>

          <p className="inventory-network-map__disclaimer">
            This visualization displays decision-support recommendations.
            It does not execute warehouse transfers or change inventory
            records. Confirm stock availability, transportation capacity,
            and operational feasibility before approving a transfer.
          </p>
        </>
      )}
    </section>
  );
}

export default InventoryNetworkVisualization;
