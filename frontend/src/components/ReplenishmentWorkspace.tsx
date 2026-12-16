import { useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowDownToLine,
  CheckCircle2,
  PackageCheck,
  Search,
  ShieldAlert,
  Truck,
  X,
} from "lucide-react";

import type {
  Priority,
  ReplenishmentResponse,
  ReplenishmentRecommendation,
} from "../types/api";

interface Props {
  replenishment: ReplenishmentResponse;
}

type PriorityFilter = "All" | Priority;

const priorityOrder: Record<Priority, number> = {
  Critical: 0,
  High: 1,
  Medium: 2,
  Low: 3,
};

function formatNumber(value: number): string {
  return new Intl.NumberFormat("en-IN", {
    maximumFractionDigits: 1,
  }).format(value);
}

function formatCurrency(value: number): string {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(value);
}

function formatDays(value: number | null): string {
  if (value === null || !Number.isFinite(value)) {
    return "—";
  }

  return `${value.toFixed(1)} days`;
}

function PriorityBadge({ priority }: { priority: Priority }) {
  return (
    <span
      className={`replenishment-priority priority-${priority.toLowerCase()}`}
    >
      <span />
      {priority}
    </span>
  );
}

function SupplierDetails({
  item,
}: {
  item: ReplenishmentRecommendation;
}) {
  const supplier = item.selected_supplier;

  if (!supplier) {
    return (
      <div className="replenishment-no-supplier">
        <AlertTriangle size={14} />
        No mapped supplier available
      </div>
    );
  }

  return (
    <div className="replenishment-supplier">
      <div className="replenishment-supplier-main">
        <strong>{supplier.supplier_name}</strong>
        <span>
          {supplier.supplier_code}
          {supplier.is_preferred ? " · Preferred" : ""}
        </span>
      </div>

      <div className="replenishment-supplier-meta">
        <span>{supplier.lead_time_days}d lead time</span>
        <span>{formatCurrency(supplier.unit_cost)} / unit</span>
      </div>

      {supplier.delivery_performance.evidence_level && (
        <span className="replenishment-evidence">
          {supplier.delivery_performance.evidence_level} evidence
        </span>
      )}

      {item.alternative_suppliers.length > 0 && (
        <details className="replenishment-alternatives">
          <summary>
            {item.alternative_suppliers.length} alternative supplier(s)
          </summary>

          <div className="replenishment-alternative-list">
            {item.alternative_suppliers.map((alternative) => (
              <div key={alternative.supplier_id}>
                <strong>{alternative.supplier_name}</strong>
                <span>
                  {alternative.lead_time_days}d ·{" "}
                  {formatCurrency(alternative.unit_cost)} / unit
                </span>
              </div>
            ))}
          </div>
        </details>
      )}
    </div>
  );
}

function RecommendationRow({
  item,
}: {
  item: ReplenishmentRecommendation;
}) {
  return (
    <tr>
      <td>
        <div className="replenishment-product-cell">
          <strong>{item.sku}</strong>
          <span>{item.product_name}</span>
        </div>
      </td>

      <td>
        <div className="replenishment-warehouse-cell">
          <strong>{item.warehouse_code}</strong>
          <span>{item.warehouse_city}</span>
        </div>
      </td>

      <td>
        <div className="replenishment-stock-cell">
          <strong>{formatNumber(item.available_stock)}</strong>
          <span>
            {formatNumber(item.incoming_stock.dependable_incoming)} dependable
            incoming
          </span>
          <span>
            {formatNumber(item.incoming_stock.delayed)} delayed units excluded
          </span>
        </div>
      </td>

      <td>
        <div className="replenishment-quantity-cell">
          <strong>{formatNumber(item.recommended_quantity)} units</strong>
          <span>
            Target: {formatNumber(item.target_stock)}
          </span>

          {item.moq_applied && (
            <small className="replenishment-adjustment">
              MOQ applied (+{formatNumber(item.moq_adjustment_quantity)})
            </small>
          )}

          {item.demand_adjustment_applied && (
            <small className="replenishment-adjustment">
              Demand increase applied
            </small>
          )}
        </div>
      </td>

      <td>
        <div className="replenishment-cover-cell">
          <strong>{formatDays(item.projected_days_of_cover)}</strong>
          <span>
            {formatNumber(item.average_daily_demand)} units/day
          </span>
        </div>
      </td>

      <td>
        <SupplierDetails item={item} />
      </td>

      <td>
        <div className="replenishment-cost-cell">
          <strong>{formatCurrency(item.estimated_order_cost)}</strong>
          <span>{formatCurrency(item.unit_cost)} / unit</span>
        </div>
      </td>

      <td>
        <PriorityBadge priority={item.priority} />
      </td>
    </tr>
  );
}

export default function ReplenishmentWorkspace({
  replenishment,
}: Props) {
  const [search, setSearch] = useState("");
  const [priorityFilter, setPriorityFilter] =
    useState<PriorityFilter>("All");

  const recommendations = useMemo(() => {
    const query = search.trim().toLowerCase();

    return replenishment.data
      .filter((item) => {
        const matchesPriority =
          priorityFilter === "All" ||
          item.priority === priorityFilter;

        const supplierName =
          item.selected_supplier?.supplier_name ?? "";

        const matchesSearch =
          query.length === 0 ||
          [
            item.sku,
            item.product_name,
            item.warehouse_code,
            item.warehouse_city,
            supplierName,
            item.selected_supplier?.supplier_code ?? "",
          ].some((value) => value.toLowerCase().includes(query));

        return matchesPriority && matchesSearch;
      })
      .sort(
        (a, b) =>
          priorityOrder[a.priority] - priorityOrder[b.priority],
      );
  }, [replenishment.data, search, priorityFilter]);

  const hasFilters = search.length > 0 || priorityFilter !== "All";

  function clearFilters() {
    setSearch("");
    setPriorityFilter("All");
  }

  return (
    <div className="replenishment-workspace">
      <section className="replenishment-kpi-grid">
        <article className="replenishment-kpi">
          <span className="replenishment-kpi-icon blue">
            <PackageCheck size={19} />
          </span>
          <span className="replenishment-kpi-label">
            Total recommendations
          </span>
          <strong>{replenishment.total_recommendations}</strong>
          <small>Product and warehouse combinations</small>
        </article>

        <article className="replenishment-kpi">
          <span className="replenishment-kpi-icon red">
            <ShieldAlert size={19} />
          </span>
          <span className="replenishment-kpi-label">
            Critical priorities
          </span>
          <strong>{replenishment.priority_summary.critical}</strong>
          <small>Require immediate planner review</small>
        </article>

        <article className="replenishment-kpi">
          <span className="replenishment-kpi-icon orange">
            <Truck size={19} />
          </span>
          <span className="replenishment-kpi-label">
            Mapped suppliers
          </span>
          <strong>{replenishment.mapped_supplier_recommendations}</strong>
          <small>
            {replenishment.fallback_supplier_recommendations} fallback
            selections
          </small>
        </article>

        <article className="replenishment-kpi">
          <span className="replenishment-kpi-icon green">
            <ArrowDownToLine size={19} />
          </span>
          <span className="replenishment-kpi-label">
            Estimated order value
          </span>
          <strong className="replenishment-kpi-currency">
            {formatCurrency(replenishment.total_estimated_order_cost)}
          </strong>
          <small>Planning estimate, not an approved purchase</small>
        </article>
      </section>

      <section className="replenishment-priority-strip">
        <div>
          <span className="priority-dot critical" />
          <span>Critical</span>
          <strong>{replenishment.priority_summary.critical}</strong>
        </div>

        <div>
          <span className="priority-dot high" />
          <span>High</span>
          <strong>{replenishment.priority_summary.high}</strong>
        </div>

        <div>
          <span className="priority-dot medium" />
          <span>Medium</span>
          <strong>{replenishment.priority_summary.medium}</strong>
        </div>
      </section>

      <section className="panel replenishment-register">
        <div className="replenishment-register-heading">
          <div>
            <div className="eyebrow">PLANNER WORKSPACE</div>
            <h2>Replenishment recommendations</h2>
            <p>
              Review suggested quantities, supplier choices, and estimated
              purchasing costs.
            </p>
          </div>

          <span className="replenishment-result-count">
            {recommendations.length} of {replenishment.data.length} records
          </span>
        </div>

        <div className="replenishment-toolbar">
          <div className="replenishment-search">
            <Search size={17} />
            <input
              type="search"
              placeholder="Search SKU, product, warehouse or supplier..."
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              aria-label="Search replenishment recommendations"
            />
          </div>

          <select
            value={priorityFilter}
            onChange={(event) =>
              setPriorityFilter(event.target.value as PriorityFilter)
            }
            aria-label="Filter by priority"
          >
            <option value="All">All priorities</option>
            <option value="Critical">Critical</option>
            <option value="High">High</option>
            <option value="Medium">Medium</option>
            <option value="Low">Low</option>
          </select>

          {hasFilters && (
            <button
              className="replenishment-clear-button"
              onClick={clearFilters}
            >
              <X size={14} />
              Clear filters
            </button>
          )}
        </div>

        {recommendations.length > 0 ? (
          <div className="table-scroll replenishment-table-scroll">
            <table className="replenishment-table">
              <thead>
                <tr>
                  <th>PRODUCT</th>
                  <th>WAREHOUSE</th>
                  <th>STOCK POSITION</th>
                  <th>RECOMMENDED ORDER</th>
                  <th>PROJECTED COVER</th>
                  <th>SELECTED SUPPLIER</th>
                  <th>ESTIMATED COST</th>
                  <th>PRIORITY</th>
                </tr>
              </thead>

              <tbody>
                {recommendations.map((item) => (
                  <RecommendationRow
                    key={`${item.product_id}-${item.warehouse_id}`}
                    item={item}
                  />
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="replenishment-empty-state">
            {replenishment.data.length === 0 ? (
              <>
                <CheckCircle2 size={25} />
                <strong>No replenishment recommendations</strong>
                <span>
                  The API returned no products requiring replenishment.
                </span>
              </>
            ) : (
              <>
                <Search size={25} />
                <strong>No matching recommendations</strong>
                <span>Try changing your search or priority filter.</span>
                <button onClick={clearFilters}>Clear filters</button>
              </>
            )}
          </div>
        )}
      </section>

      <section className="replenishment-notes-grid">
        <article className="panel replenishment-note-panel">
          <h3>
            <AlertTriangle size={17} />
            Planning assumptions
          </h3>

          <p>
            Recommendations use demand, supplier lead time, safety stock,
            review period, and dependable incoming inventory.
          </p>

          <div className="replenishment-assumption">
            <span>Demand history</span>
            <strong>{replenishment.period_days} days</strong>
          </div>

          <div className="replenishment-assumption">
            <span>Review period</span>
            <strong>{replenishment.review_period_days} days</strong>
          </div>

          <div className="replenishment-assumption">
            <span>Estimated supplier lead time</span>
            <strong>
              {replenishment.estimated_supplier_lead_time_days} days
            </strong>
          </div>

          <div className="replenishment-assumption">
            <span>Lead-time method</span>
            <strong>{replenishment.lead_time_method}</strong>
          </div>
        </article>

        <article className="panel replenishment-note-panel">
          <h3>
            <CheckCircle2 size={17} />
            Recommendation notes
          </h3>

          {replenishment.scenario_notes.length > 0 ? (
            <ul>
              {replenishment.scenario_notes.map((note, index) => (
                <li key={`${index}-${note}`}>{note}</li>
              ))}
            </ul>
          ) : (
            <p>No additional scenario notes were returned by the API.</p>
          )}

          <p className="replenishment-readonly-notice">
            These are decision-support recommendations. Review the evidence
            and approve purchasing decisions through your normal business
            process.
          </p>
        </article>
      </section>
    </div>
  );
}