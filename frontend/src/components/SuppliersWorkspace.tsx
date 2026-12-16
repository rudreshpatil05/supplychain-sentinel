
import { useMemo, useState } from "react";
import {
  AlertTriangle,
  Building2,
  CheckCircle2,
  Clock3,
  Search,
  ShieldAlert,
  Truck,
  X,
} from "lucide-react";

import type {
  SupplierPerformance,
  SupplierResponse,
} from "../types/api";

interface SuppliersWorkspaceProps {
  suppliers: SupplierResponse;
}

type EvidenceFilter = "All" | "High" | "Medium" | "Low";
type SortOption =
  | "reliability"
  | "on_time"
  | "delay"
  | "overdue"
  | "name";

function formatNumber(value: number, digits = 1): string {
  return Number.isFinite(value)
    ? value.toLocaleString("en-IN", {
        maximumFractionDigits: digits,
      })
    : "—";
}

function formatPercent(value: number): string {
  return `${formatNumber(value, 1)}%`;
}

function formatEvidence(value: string): string {
  if (!value) return "Unknown";

  return value
    .toLowerCase()
    .replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function evidenceClass(value: string): string {
  const normalized = value.toLowerCase();

  if (normalized.includes("high")) return "supplier-evidence-high";
  if (normalized.includes("medium")) return "supplier-evidence-medium";
  if (normalized.includes("low")) return "supplier-evidence-low";

  return "supplier-evidence-unknown";
}

function getSupplierStatus(
  supplier: SupplierPerformance,
): { label: string; className: string } {
  if (supplier.overdue_open_shipments > 0) {
    return {
      label: "Overdue shipments",
      className: "supplier-status-warning",
    };
  }

  if (
    supplier.completed_deliveries > 0 &&
    supplier.on_time_delivery_rate >= 90
  ) {
    return {
      label: "Strong delivery record",
      className: "supplier-status-good",
    };
  }

  if (supplier.completed_deliveries === 0) {
    return {
      label: "No delivery history",
      className: "supplier-status-neutral",
    };
  }

  return {
    label: "Needs monitoring",
    className: "supplier-status-neutral",
  };
}

function SupplierDetails({
  supplier,
}: {
  supplier: SupplierPerformance;
}) {
  const status = getSupplierStatus(supplier);

  return (
    <div className="supplier-detail-panel">
      <div className="supplier-detail-heading">
        <div>
          <span className="workspace-eyebrow">SUPPLIER PROFILE</span>
          <h3>{supplier.supplier_name}</h3>
          <p>{supplier.supplier_code}</p>
        </div>

        <span className={`supplier-status ${status.className}`}>
          {status.label}
        </span>
      </div>

      <div className="supplier-detail-grid">
        <div>
          <span>Baseline reliability</span>
          <strong>
            {formatPercent(supplier.baseline_reliability_score)}
          </strong>
        </div>

        <div>
          <span>On-time delivery rate</span>
          <strong>
            {formatPercent(supplier.on_time_delivery_rate)}
          </strong>
        </div>

        <div>
          <span>Average delay</span>
          <strong>{formatNumber(supplier.average_delay_days)} days</strong>
        </div>

        <div>
          <span>Completed deliveries</span>
          <strong>{supplier.completed_deliveries}</strong>
        </div>

        <div>
          <span>On-time deliveries</span>
          <strong>{supplier.on_time_deliveries}</strong>
        </div>

        <div>
          <span>Late deliveries</span>
          <strong>{supplier.late_deliveries}</strong>
        </div>

        <div>
          <span>Open shipments</span>
          <strong>{supplier.open_shipments}</strong>
        </div>

        <div>
          <span>Overdue open shipments</span>
          <strong>{supplier.overdue_open_shipments}</strong>
        </div>

        <div>
          <span>Orders without shipment</span>
          <strong>{supplier.orders_without_shipment}</strong>
        </div>

        <div>
          <span>Total purchase orders</span>
          <strong>{supplier.total_purchase_orders}</strong>
        </div>
      </div>

      <div className="supplier-evidence-note">
        <ShieldAlert size={17} />
        <p>
          Evidence level: <strong>{formatEvidence(supplier.evidence_level)}</strong>.
          Reliability should be interpreted alongside the number of completed
          deliveries. A small sample is not enough to establish long-term
          supplier performance.
        </p>
      </div>
    </div>
  );
}

function SupplierRow({
  supplier,
  selected,
  onSelect,
}: {
  supplier: SupplierPerformance;
  selected: boolean;
  onSelect: () => void;
}) {
  const status = getSupplierStatus(supplier);

  return (
    <tr className={selected ? "supplier-row-selected" : ""}>
      <td>
        <div className="supplier-identity">
          <div className="supplier-avatar">
            {supplier.supplier_code.slice(-2)}
          </div>
          <div>
            <strong>{supplier.supplier_name}</strong>
            <span>{supplier.supplier_code}</span>
          </div>
        </div>
      </td>

      <td>
        <strong>{formatPercent(supplier.on_time_delivery_rate)}</strong>
        <span className="supplier-cell-subtext">
          {supplier.on_time_deliveries} of {supplier.completed_deliveries} on time
        </span>
      </td>

      <td>{formatNumber(supplier.average_delay_days)} days</td>

      <td>
        <strong>{supplier.completed_deliveries}</strong>
        <span className="supplier-cell-subtext">
          {supplier.total_purchase_orders} purchase orders
        </span>
      </td>

      <td>
        <span
          className={
            supplier.overdue_open_shipments > 0
              ? "supplier-overdue-value"
              : "supplier-normal-value"
          }
        >
          {supplier.overdue_open_shipments}
        </span>
        <span className="supplier-cell-subtext">
          {supplier.open_shipments} open shipments
        </span>
      </td>

      <td>
        <span className={`supplier-evidence ${evidenceClass(supplier.evidence_level)}`}>
          {formatEvidence(supplier.evidence_level)}
        </span>
      </td>

      <td>
        <span className={`supplier-status ${status.className}`}>
          {status.label}
        </span>
      </td>

      <td>
        <button
          type="button"
          className="supplier-view-button"
          onClick={onSelect}
          aria-expanded={selected}
        >
          {selected ? "Close" : "Details"}
        </button>
      </td>
    </tr>
  );
}

export default function SuppliersWorkspace({
  suppliers,
}: SuppliersWorkspaceProps) {
  const [search, setSearch] = useState("");
  const [evidenceFilter, setEvidenceFilter] =
    useState<EvidenceFilter>("All");
  const [sortBy, setSortBy] = useState<SortOption>("reliability");
  const [selectedSupplierId, setSelectedSupplierId] =
    useState<number | null>(null);

  const filteredSuppliers = useMemo(() => {
    const query = search.trim().toLowerCase();

    const result = suppliers.data.filter((supplier) => {
      const matchesSearch =
        !query ||
        supplier.supplier_name.toLowerCase().includes(query) ||
        supplier.supplier_code.toLowerCase().includes(query);

      const matchesEvidence =
        evidenceFilter === "All" ||
        supplier.evidence_level.toLowerCase() ===
          evidenceFilter.toLowerCase();

      return matchesSearch && matchesEvidence;
    });

    return [...result].sort((a, b) => {
      switch (sortBy) {
        case "on_time":
          return b.on_time_delivery_rate - a.on_time_delivery_rate;
        case "delay":
          return a.average_delay_days - b.average_delay_days;
        case "overdue":
          return b.overdue_open_shipments - a.overdue_open_shipments;
        case "name":
          return a.supplier_name.localeCompare(b.supplier_name);
        case "reliability":
        default:
          return (
            b.baseline_reliability_score -
            a.baseline_reliability_score
          );
      }
    });
  }, [suppliers.data, search, evidenceFilter, sortBy]);

  const selectedSupplier =
    suppliers.data.find(
      (supplier) => supplier.supplier_id === selectedSupplierId,
    ) ?? null;

  const suppliersWithOverdue = suppliers.data.filter(
    (supplier) => supplier.overdue_open_shipments > 0,
  ).length;

  const averageOnTimeRate =
    suppliers.data.length > 0
      ? suppliers.data.reduce(
          (total, supplier) =>
            total + supplier.on_time_delivery_rate,
          0,
        ) / suppliers.data.length
      : 0;

  const clearFilters = () => {
    setSearch("");
    setEvidenceFilter("All");
    setSortBy("reliability");
    setSelectedSupplierId(null);
  };

  return (
    <div className="suppliers-workspace">
      <section className="suppliers-intro">
        <div>
          <span className="workspace-eyebrow">SUPPLIER NETWORK</span>
          <h2>Supplier intelligence</h2>
          <p>
            Evaluate delivery performance, monitor overdue shipments, and
            understand the evidence behind supplier reliability.
          </p>
        </div>

        <div className="suppliers-intro-tag">
          <Building2 size={17} />
          <span>{suppliers.total_suppliers} suppliers tracked</span>
        </div>
      </section>

      <section className="supplier-kpi-grid">
        <article className="supplier-kpi-card">
          <div className="supplier-kpi-icon">
            <Building2 size={19} />
          </div>
          <span>Total suppliers</span>
          <strong>{suppliers.total_suppliers}</strong>
          <small>{suppliers.suppliers_with_orders} with purchase orders</small>
        </article>

        <article className="supplier-kpi-card">
          <div className="supplier-kpi-icon">
            <CheckCircle2 size={19} />
          </div>
          <span>Completed deliveries</span>
          <strong>{suppliers.total_completed_deliveries}</strong>
          <small>
            {suppliers.suppliers_with_completed_deliveries} suppliers with
            delivery history
          </small>
        </article>

        <article className="supplier-kpi-card">
          <div className="supplier-kpi-icon">
            <Clock3 size={19} />
          </div>
          <span>Average on-time rate</span>
          <strong>{formatPercent(averageOnTimeRate)}</strong>
          <small>Average across tracked suppliers</small>
        </article>

        <article className="supplier-kpi-card supplier-kpi-warning">
          <div className="supplier-kpi-icon">
            <AlertTriangle size={19} />
          </div>
          <span>Overdue open shipments</span>
          <strong>{suppliers.total_overdue_open_shipments}</strong>
          <small>{suppliersWithOverdue} suppliers affected</small>
        </article>
      </section>

      <section className="supplier-monitor-banner">
        <div className="supplier-monitor-icon">
          <Truck size={20} />
        </div>
        <div>
          <strong>Supplier delivery monitoring</strong>
          <p>
            {suppliers.total_overdue_open_shipments > 0
              ? `${suppliers.total_overdue_open_shipments} overdue open shipments require planner attention.`
              : "No overdue open shipments are currently reported by this API response."}
          </p>
        </div>
      </section>

      <section className="panel supplier-register-panel">
        <div className="supplier-register-heading">
          <div>
            <span className="workspace-eyebrow">NETWORK DIRECTORY</span>
            <h3>Supplier performance register</h3>
            <p>
              Compare delivery records and inspect the evidence available for
              each supplier.
            </p>
          </div>

          <span className="supplier-result-count">
            {filteredSuppliers.length} of {suppliers.data.length} suppliers
          </span>
        </div>

        <div className="supplier-toolbar">
          <div className="supplier-search">
            <Search size={17} />
            <input
              type="search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search supplier name or code..."
              aria-label="Search suppliers"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch("")}
                aria-label="Clear search"
              >
                <X size={15} />
              </button>
            )}
          </div>

          <select
            value={evidenceFilter}
            onChange={(event) =>
              setEvidenceFilter(event.target.value as EvidenceFilter)
            }
            aria-label="Filter by evidence level"
          >
            <option value="All">All evidence levels</option>
            <option value="High">High evidence</option>
            <option value="Medium">Medium evidence</option>
            <option value="Low">Low evidence</option>
          </select>

          <select
            value={sortBy}
            onChange={(event) =>
              setSortBy(event.target.value as SortOption)
            }
            aria-label="Sort suppliers"
          >
            <option value="reliability">Sort: Baseline reliability</option>
            <option value="on_time">Sort: On-time rate</option>
            <option value="delay">Sort: Lowest average delay</option>
            <option value="overdue">Sort: Most overdue shipments</option>
            <option value="name">Sort: Supplier name</option>
          </select>

          <button
            type="button"
            className="supplier-clear-button"
            onClick={clearFilters}
          >
            Clear filters
          </button>
        </div>

        <div className="supplier-table-wrap">
          <table className="supplier-table">
            <thead>
              <tr>
                <th>Supplier</th>
                <th>On-time rate</th>
                <th>Avg. delay</th>
                <th>Deliveries</th>
                <th>Overdue</th>
                <th>Evidence</th>
                <th>Status</th>
                <th>Action</th>
              </tr>
            </thead>

            <tbody>
              {filteredSuppliers.map((supplier) => (
                <SupplierRow
                  key={supplier.supplier_id}
                  supplier={supplier}
                  selected={selectedSupplierId === supplier.supplier_id}
                  onSelect={() =>
                    setSelectedSupplierId((current) =>
                      current === supplier.supplier_id
                        ? null
                        : supplier.supplier_id,
                    )
                  }
                />
              ))}
            </tbody>
          </table>

          {filteredSuppliers.length === 0 && (
            <div className="supplier-empty-state">
              <Search size={24} />
              <strong>No suppliers match these filters</strong>
              <p>Try a different search term or clear the filters.</p>
              <button type="button" onClick={clearFilters}>
                Clear filters
              </button>
            </div>
          )}
        </div>

        {selectedSupplier && (
          <SupplierDetails supplier={selectedSupplier} />
        )}
      </section>

      <section className="supplier-planning-note">
        <ShieldAlert size={18} />
        <div>
          <strong>How to interpret supplier reliability</strong>
          <p>
            Baseline reliability and observed on-time delivery rate are
            different measures. Delivery percentages are based on recorded
            completed deliveries, while evidence level indicates how much
            delivery history is available. Treat small samples cautiously;
            this workspace does not claim to predict future supplier
            performance.
          </p>
        </div>
      </section>
    </div>
  );
}
