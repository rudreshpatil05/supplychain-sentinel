
import { useEffect, useState } from "react";
import type { CSSProperties } from "react";

import {
  createDecisionAudit,
  getInventoryNetworkOptimization,
  simulateInventoryTransfer,
} from "../lib/api";

import type {
  DecisionAuditCreatePayload,
  InventoryNetworkOptimizationResponse,
  InventoryTransferSimulationResponse,
  ProductNetworkResult,
} from "../types/api";

const PERIOD_DAYS = 30;
const PLANNING_DAYS = 7;

const formatNumber = (value: number | null | undefined) =>
  new Intl.NumberFormat("en-IN", {
    maximumFractionDigits: 1,
  }).format(value ?? 0);

const formatCurrency = (value: number | null | undefined) =>
  new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(value ?? 0);

const styles: Record<string, CSSProperties> = {
  container: {
    display: "flex",
    flexDirection: "column",
    gap: "20px",
    width: "100%",
    color: "#172033",
  },
  header: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "flex-start",
    flexWrap: "wrap",
    gap: "12px",
  },
  title: {
    margin: 0,
    fontSize: "24px",
    fontWeight: 750,
  },
  subtitle: {
    margin: "7px 0 0",
    color: "#64748b",
    fontSize: "13px",
    lineHeight: 1.6,
  },
  panel: {
    padding: "18px",
    border: "1px solid #e2e8f0",
    borderRadius: "11px",
    background: "#fff",
  },
  sectionTitle: {
    margin: "0 0 15px",
    fontSize: "16px",
    fontWeight: 700,
  },
  formGrid: {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fit, minmax(210px, 1fr))",
    gap: "15px",
  },
  field: {
    display: "flex",
    flexDirection: "column",
    gap: "7px",
  },
  label: {
    color: "#475569",
    fontSize: "12px",
    fontWeight: 650,
  },
  input: {
    width: "100%",
    boxSizing: "border-box",
    padding: "10px 12px",
    border: "1px solid #cbd5e1",
    borderRadius: "8px",
    background: "#fff",
    color: "#172033",
    fontSize: "13px",
  },
  primaryButton: {
    padding: "11px 17px",
    border: "none",
    borderRadius: "8px",
    background: "#2457d6",
    color: "#fff",
    fontSize: "13px",
    fontWeight: 650,
    cursor: "pointer",
  },
  disabledButton: {
    opacity: 0.55,
    cursor: "not-allowed",
  },
  secondaryButton: {
    padding: "9px 13px",
    border: "1px solid #cbd5e1",
    borderRadius: "8px",
    background: "#fff",
    color: "#334155",
    fontSize: "12px",
    cursor: "pointer",
  },
  grid: {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))",
    gap: "12px",
  },
  metric: {
    padding: "14px",
    border: "1px solid #e2e8f0",
    borderRadius: "9px",
    background: "#fff",
  },
  metricLabel: {
    color: "#64748b",
    fontSize: "12px",
  },
  metricValue: {
    marginTop: "8px",
    fontSize: "20px",
    fontWeight: 750,
    color: "#172033",
  },
  success: {
    padding: "15px",
    border: "1px solid #a7e0bd",
    borderRadius: "9px",
    background: "#f0fdf4",
    color: "#166534",
  },
  danger: {
    padding: "15px",
    border: "1px solid #fecaca",
    borderRadius: "9px",
    background: "#fef2f2",
    color: "#991b1b",
  },
  warning: {
    padding: "13px",
    border: "1px solid #f5d6a0",
    borderRadius: "9px",
    background: "#fffbeb",
    color: "#854d0e",
    fontSize: "12px",
    lineHeight: 1.6,
  },
  error: {
    padding: "13px",
    border: "1px solid #fecaca",
    borderRadius: "9px",
    background: "#fef2f2",
    color: "#b91c1c",
    fontSize: "13px",
  },
  list: {
    margin: "9px 0 0",
    paddingLeft: "20px",
    fontSize: "13px",
    lineHeight: 1.8,
  },
  muted: {
    color: "#64748b",
    fontSize: "12px",
    lineHeight: 1.6,
  },
  divider: {
    border: 0,
    borderTop: "1px solid #e2e8f0",
    margin: "17px 0",
  },
};

interface MetricProps {
  label: string;
  value: string;
  description?: string;
}

function Metric({ label, value, description }: MetricProps) {
  return (
    <div style={styles.metric}>
      <div style={styles.metricLabel}>{label}</div>
      <div style={styles.metricValue}>{value}</div>
      {description && (
        <div style={{ ...styles.muted, marginTop: "5px" }}>
          {description}
        </div>
      )}
    </div>
  );
}

export default function InventoryTransferSimulator() {
  const [network, setNetwork] =
    useState<InventoryNetworkOptimizationResponse | null>(null);

  const [selectedProductId, setSelectedProductId] = useState("");
  const [sourceWarehouseId, setSourceWarehouseId] = useState("");
  const [destinationWarehouseId, setDestinationWarehouseId] =
    useState("");

  const [quantity, setQuantity] = useState("10");

  const [result, setResult] =
    useState<InventoryTransferSimulationResponse | null>(null);

  const [loadingNetwork, setLoadingNetwork] = useState(true);
  const [simulating, setSimulating] = useState(false);
  const [error, setError] = useState("");

  // Decision audit state
  const [savingAudit, setSavingAudit] = useState(false);
  const [auditSavedId, setAuditSavedId] = useState<number | null>(null);
  const [auditError, setAuditError] = useState("");

  useEffect(() => {
    let active = true;

    const loadNetwork = async () => {
      setLoadingNetwork(true);
      setError("");

      try {
        const response = await getInventoryNetworkOptimization(
          PERIOD_DAYS,
          PLANNING_DAYS,
        );

        if (!active) return;

        setNetwork(response);

        const firstProduct = response.data[0];

        if (firstProduct) {
          setSelectedProductId(String(firstProduct.product_id));

          setSourceWarehouseId(
            String(firstProduct.warehouses[0]?.warehouse_id ?? ""),
          );

          setDestinationWarehouseId(
            String(firstProduct.warehouses[1]?.warehouse_id ?? ""),
          );
        }
      } catch (err) {
        if (active) {
          setError(
            err instanceof Error
              ? err.message
              : "Unable to load inventory network data.",
          );
        }
      } finally {
        if (active) {
          setLoadingNetwork(false);
        }
      }
    };

    void loadNetwork();

    return () => {
      active = false;
    };
  }, []);

  const products = network?.data ?? [];

  const selectedProduct: ProductNetworkResult | undefined =
    products.find(
      (product) => String(product.product_id) === selectedProductId,
    );

  const warehouses = selectedProduct?.warehouses ?? [];

  const sourceWarehouse = warehouses.find(
    (warehouse) => String(warehouse.warehouse_id) === sourceWarehouseId,
  );

  const destinationWarehouse = warehouses.find(
    (warehouse) =>
      String(warehouse.warehouse_id) === destinationWarehouseId,
  );

  const handleProductChange = (productId: string) => {
    const product = products.find(
      (item) => String(item.product_id) === productId,
    );

    setSelectedProductId(productId);
    setResult(null);
    setError("");
    setAuditSavedId(null);
    setAuditError("");

    setSourceWarehouseId(
      String(product?.warehouses[0]?.warehouse_id ?? ""),
    );

    setDestinationWarehouseId(
      String(product?.warehouses[1]?.warehouse_id ?? ""),
    );
  };

  const handleSimulation = async () => {
    const proposedQuantity = Number(quantity);

    if (!selectedProductId || !sourceWarehouseId || !destinationWarehouseId) {
      setError(
        "Select a product, source warehouse, and destination warehouse.",
      );
      return;
    }

    if (sourceWarehouseId === destinationWarehouseId) {
      setError("Source and destination warehouses must be different.");
      return;
    }

    if (!Number.isInteger(proposedQuantity) || proposedQuantity <= 0) {
      setError("Enter a positive whole-number transfer quantity.");
      return;
    }

    setSimulating(true);
    setError("");
    setResult(null);
    setAuditSavedId(null);
    setAuditError("");

    try {
      const response = await simulateInventoryTransfer({
        product_id: Number(selectedProductId),
        source_warehouse_id: Number(sourceWarehouseId),
        destination_warehouse_id: Number(destinationWarehouseId),
        proposed_quantity: proposedQuantity,
        period_days: PERIOD_DAYS,
        planning_days: PLANNING_DAYS,
      });

      setResult(response);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to simulate the proposed transfer.",
      );
    } finally {
      setSimulating(false);
    }
  };

  // Save a simulation result as a pending decision audit.
  // This does not execute or approve the proposed transfer.
  const handleSaveDecisionAudit = async () => {
    if (!result || savingAudit || auditSavedId !== null) {
      return;
    }

    setSavingAudit(true);
    setAuditError("");

    const payload: DecisionAuditCreatePayload = {
      decision_type: "inventory_transfer_simulation",
      entity_type: "product",
      entity_id: result.sku,

      recommendation: [
        `${result.feasible ? "Feasible" : "Infeasible"} proposed transfer.`,
        `Transfer ${result.proposed_quantity} units of ${result.sku}`,
        `from ${result.source_warehouse_code}`,
        `to ${result.destination_warehouse_code}.`,
        ...result.feasibility_reasons,
      ].join(" "),

      evidence: [
        {
          product_name: result.product_name,
          sku: result.sku,
          source_warehouse_code: result.source_warehouse_code,
          destination_warehouse_code: result.destination_warehouse_code,
          proposed_quantity: result.proposed_quantity,
          feasible: result.feasible,
          feasibility_reasons: result.feasibility_reasons,

          donor: {
            available_stock_before: result.donor_available_stock_before,
            protected_stock: result.donor_protected_stock,
            transferable_surplus: result.donor_transferable_surplus,
            available_stock_after: result.donor_available_stock_after,
            protected_stock_shortfall:
              result.donor_protected_stock_shortfall,
          },

          recipient: {
            available_stock_before: result.recipient_available_stock_before,
            dependable_incoming_stock:
              result.recipient_dependable_incoming_stock,
            original_shortage: result.recipient_original_shortage,
            available_stock_after: result.recipient_available_stock_after,
            remaining_shortage: result.recipient_remaining_shortage,
            planning_inventory_position_after:
              result.recipient_planning_inventory_position_after,
          },

          estimated_transfer_inventory_value:
            result.estimated_transfer_inventory_value,

          source_evidence: result.evidence,
          read_only: result.read_only,
        },
      ],

      assumptions: result.assumptions,
    };

    try {
      const saved = await createDecisionAudit(payload);
      setAuditSavedId(saved.id);
    } catch (err) {
      setAuditError(
        err instanceof Error
          ? err.message
          : "Unable to save the decision record.",
      );
    } finally {
      setSavingAudit(false);
    }
  };

  const canSimulate =
    !loadingNetwork &&
    !simulating &&
    Boolean(selectedProductId) &&
    Boolean(sourceWarehouseId) &&
    Boolean(destinationWarehouseId) &&
    sourceWarehouseId !== destinationWarehouseId &&
    Number.isInteger(Number(quantity)) &&
    Number(quantity) > 0;

  if (loadingNetwork) {
    return (
      <div style={styles.panel}>
        <p style={styles.muted}>Loading inventory network data...</p>
      </div>
    );
  }

  if (!network) {
    return (
      <div style={styles.container}>
        <div style={styles.error}>
          {error || "Inventory network data is unavailable."}
        </div>

        <button
          type="button"
          style={styles.secondaryButton}
          onClick={() => window.location.reload()}
        >
          Reload page
        </button>
      </div>
    );
  }

  return (
    <div style={styles.container}>
      <header style={styles.header}>
        <div>
          <h2 style={styles.title}>Inventory Transfer Simulator</h2>

          <p style={styles.subtitle}>
            Evaluate proposed warehouse transfers before operational review.
            Simulations do not modify inventory or create transactions.
          </p>
        </div>
      </header>

      <section style={styles.panel}>
        <h3 style={styles.sectionTitle}>Configure proposed transfer</h3>

        {products.length === 0 ? (
          <div style={styles.warning}>
            No product network records are available for simulation.
          </div>
        ) : (
          <>
            <div style={styles.formGrid}>
              <div style={styles.field}>
                <label htmlFor="sim-product" style={styles.label}>
                  Product
                </label>

                <select
                  id="sim-product"
                  style={styles.input}
                  value={selectedProductId}
                  onChange={(event) =>
                    handleProductChange(event.target.value)
                  }
                >
                  {products.map((product) => (
                    <option
                      key={product.product_id}
                      value={product.product_id}
                    >
                      {product.sku} — {product.product_name}
                    </option>
                  ))}
                </select>
              </div>

              <div style={styles.field}>
                <label htmlFor="sim-source" style={styles.label}>
                  Source warehouse
                </label>

                <select
                  id="sim-source"
                  style={styles.input}
                  value={sourceWarehouseId}
                  onChange={(event) => {
                    setSourceWarehouseId(event.target.value);
                    setResult(null);
                    setError("");
                    setAuditSavedId(null);
                    setAuditError("");
                  }}
                >
                  {warehouses.map((warehouse) => (
                    <option
                      key={warehouse.warehouse_id}
                      value={warehouse.warehouse_id}
                    >
                      {warehouse.warehouse_code} — {warehouse.warehouse_city}
                    </option>
                  ))}
                </select>
              </div>

              <div style={styles.field}>
                <label htmlFor="sim-destination" style={styles.label}>
                  Destination warehouse
                </label>

                <select
                  id="sim-destination"
                  style={styles.input}
                  value={destinationWarehouseId}
                  onChange={(event) => {
                    setDestinationWarehouseId(event.target.value);
                    setResult(null);
                    setError("");
                    setAuditSavedId(null);
                    setAuditError("");
                  }}
                >
                  {warehouses.map((warehouse) => (
                    <option
                      key={warehouse.warehouse_id}
                      value={warehouse.warehouse_id}
                    >
                      {warehouse.warehouse_code} — {warehouse.warehouse_city}
                    </option>
                  ))}
                </select>
              </div>

              <div style={styles.field}>
                <label htmlFor="sim-quantity" style={styles.label}>
                  Proposed transfer quantity (units)
                </label>

                <input
                  id="sim-quantity"
                  type="number"
                  min="1"
                  step="1"
                  style={styles.input}
                  value={quantity}
                  onChange={(event) => {
                    setQuantity(event.target.value);
                    setResult(null);
                    setError("");
                    setAuditSavedId(null);
                    setAuditError("");
                  }}
                  placeholder="Enter units"
                />
              </div>
            </div>

            {sourceWarehouse && destinationWarehouse && (
              <div style={{ ...styles.warning, marginTop: "15px" }}>
                <strong>Current inventory snapshot</strong>

                <div style={{ marginTop: "7px" }}>
                  Source available stock:{" "}
                  {formatNumber(sourceWarehouse.available_stock)} units
                  {" · "}
                  Safe transferable surplus:{" "}
                  {formatNumber(sourceWarehouse.transferable_surplus)} units
                </div>

                <div>
                  Destination available stock:{" "}
                  {formatNumber(destinationWarehouse.available_stock)} units
                  {" · "}
                  Current shortage:{" "}
                  {formatNumber(destinationWarehouse.recipient_shortage)} units
                </div>
              </div>
            )}

            {sourceWarehouseId === destinationWarehouseId && (
              <div style={{ ...styles.error, marginTop: "12px" }}>
                Choose two different warehouses.
              </div>
            )}

            <div style={{ marginTop: "17px" }}>
              <button
                type="button"
                style={{
                  ...styles.primaryButton,
                  ...(canSimulate ? {} : styles.disabledButton),
                }}
                disabled={!canSimulate}
                onClick={() => void handleSimulation()}
              >
                {simulating ? "Running simulation..." : "Simulate transfer"}
              </button>
            </div>
          </>
        )}
      </section>

      {error && <div style={styles.error}>{error}</div>}

      {result && (
        <section style={styles.panel}>
          <div style={result.feasible ? styles.success : styles.danger}>
            <strong style={{ fontSize: "16px" }}>
              {result.feasible
                ? "Transfer is feasible"
                : "Transfer is not feasible"}
            </strong>

            <div style={{ fontSize: "12px", marginTop: "5px" }}>
              {result.feasible
                ? "The proposed quantity preserves the donor's protected stock."
                : "Review the following constraints before considering this transfer."}
            </div>

            <ul style={styles.list}>
              {result.feasibility_reasons.map((reason, index) => (
                <li key={`${index}-${reason}`}>{reason}</li>
              ))}
            </ul>
          </div>

          <h3 style={{ ...styles.sectionTitle, marginTop: "20px" }}>
            Donor warehouse impact
          </h3>

          <div style={styles.grid}>
            <Metric
              label="Available stock before"
              value={`${formatNumber(result.donor_available_stock_before)} units`}
            />

            <Metric
              label="Protected stock"
              value={`${formatNumber(result.donor_protected_stock)} units`}
            />

            <Metric
              label="Transferable surplus"
              value={`${formatNumber(result.donor_transferable_surplus)} units`}
            />

            <Metric
              label="Available stock after"
              value={`${formatNumber(result.donor_available_stock_after)} units`}
            />

            <Metric
              label="Protected stock shortfall"
              value={`${formatNumber(result.donor_protected_stock_shortfall)} units`}
            />
          </div>

          <hr style={styles.divider} />

          <h3 style={styles.sectionTitle}>Recipient warehouse impact</h3>

          <div style={styles.grid}>
            <Metric
              label="Available stock before"
              value={`${formatNumber(result.recipient_available_stock_before)} units`}
            />

            <Metric
              label="Dependable incoming stock"
              value={`${formatNumber(result.recipient_dependable_incoming_stock)} units`}
            />

            <Metric
              label="Original shortage"
              value={`${formatNumber(result.recipient_original_shortage)} units`}
            />

            <Metric
              label="Available stock after"
              value={`${formatNumber(result.recipient_available_stock_after)} units`}
            />

            <Metric
              label="Remaining shortage"
              value={`${formatNumber(result.recipient_remaining_shortage)} units`}
            />
          </div>

          <hr style={styles.divider} />

          <h3 style={styles.sectionTitle}>Transfer valuation</h3>

          <div style={styles.grid}>
            <Metric
              label="Proposed quantity"
              value={`${formatNumber(result.proposed_quantity)} units`}
            />

            <Metric
              label="Estimated inventory value"
              value={formatCurrency(result.estimated_transfer_inventory_value)}
              description="Inventory value only, not transport cost."
            />

            <Metric
              label="Planning inventory position after"
              value={`${formatNumber(result.recipient_planning_inventory_position_after)} units`}
            />
          </div>

          <hr style={styles.divider} />

          <h3 style={styles.sectionTitle}>Supporting evidence</h3>

          <ul style={styles.list}>
            {result.evidence.map((item, index) => (
              <li key={`${index}-${item}`}>{item}</li>
            ))}
          </ul>

          <h3 style={{ ...styles.sectionTitle, marginTop: "20px" }}>
            Assumptions
          </h3>

          <ul style={styles.list}>
            {result.assumptions.map((item, index) => (
              <li key={`${index}-${item}`}>{item}</li>
            ))}
          </ul>

          <div style={{ ...styles.warning, marginTop: "18px" }}>
            <strong>Read-only simulation</strong>

            <div style={{ marginTop: "5px" }}>
              This result is a decision-support calculation only. It does not
              execute a warehouse transfer, update stock, or create a purchase
              order. Operational approval and execution remain separate.
            </div>
          </div>

          {/* Decision audit save action */}
          <div style={{ marginTop: "18px" }}>
            <button
              type="button"
              style={{
                ...styles.primaryButton,
                ...(savingAudit || auditSavedId !== null
                  ? styles.disabledButton
                  : {}),
              }}
              disabled={savingAudit || auditSavedId !== null}
              onClick={() => void handleSaveDecisionAudit()}
            >
              {savingAudit
                ? "Saving decision record..."
                : auditSavedId !== null
                  ? "Decision record saved"
                  : "Save Decision Record"}
            </button>

            {auditSavedId !== null && (
              <div style={{ ...styles.success, marginTop: "12px" }}>
                Decision record #{auditSavedId} saved successfully. Its status
                is pending manager review. No inventory was changed.
              </div>
            )}

            {auditError && (
              <div style={{ ...styles.error, marginTop: "12px" }}>
                {auditError}
              </div>
            )}
          </div>
        </section>
      )}
    </div>
  );
}
