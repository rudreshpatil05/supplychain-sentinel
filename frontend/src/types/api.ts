
export type RiskLevel = "Critical" | "High" | "Medium" | "Low";

export type Severity =
  | "Critical"
  | "High"
  | "Medium"
  | "Low"
  | "None"
  | "Unknown";

export type Priority = "Critical" | "High" | "Medium" | "Low";

// ============================================
// INVENTORY
// ============================================

export interface InventoryRisk {
  product_id: number;
  sku: string;
  product_name: string;
  warehouse_id: number;
  warehouse_code: string;
  warehouse_city: string;
  quantity_on_hand: number;
  quantity_reserved: number;
  available_stock: number;
  reorder_point: number;
  safety_stock: number;
  units_sold_in_period: number;
  period_days: number;
  average_daily_demand: number;
  days_of_cover: number | null;
  risk_level: RiskLevel;
  risk_reason: string;
}

export interface InventoryResponse {
  total_records: number;
  risk_summary: {
    critical: number;
    high: number;
    medium: number;
    low: number;
  };
  data: InventoryRisk[];
}

// ============================================
// SHIPMENTS
// ============================================

export interface ShipmentDisruption {
  shipment_id: number;
  tracking_reference: string;
  carrier: string;
  shipment_state: string;
  is_disrupted: boolean;
  delay_days: number;
  severity: Severity;
  expected_delivery_date: string | null;
  actual_delivery_date: string | null;

  purchase_order: {
    id: number;
    po_number: string;
    ordered_quantity: number;
    status: string;
  };

  product: {
    id: number;
    sku: string;
    name: string;
  };

  supplier: {
    id: number;
    code: string;
    name: string;
    reliability_score: number;
  };

  warehouse: {
    id: number;
    code: string;
    city: string;
  };

  inventory_impact: {
    available_stock: number | null;
    average_daily_demand: number | null;
    days_of_cover: number | null;
  };
}

export interface ShipmentResponse {
  total_shipments: number;
  disrupted_shipments: number;
  on_time_or_in_transit: number;

  severity_summary: {
    critical: number;
    high: number;
    medium: number;
    none: number;
  };

  data: ShipmentDisruption[];
}

// ============================================
// SHIPMENT IMPACT
// ============================================

export interface ShipmentImpact {
  shipment_id: number;
  tracking_reference: string;
  carrier: string;
  delay_days: number;
  severity: Severity;
  expected_delivery_date: string | null;

  purchase_order: Record<string, unknown>;
  product: Record<string, unknown>;
  supplier: Record<string, unknown>;
  warehouse: Record<string, unknown>;

  inventory_impact_level: Severity;

  inventory_impact: {
    available_stock: number | null;
    average_daily_demand: number | null;
    current_days_of_cover: number | null;
    scenario_additional_delay_days: number;
    projected_stock_after_scenario: number | null;
    estimated_remaining_days_of_cover: number | null;
  };

  impact_reason: string;
}

export interface ImpactResponse {
  total_delayed_shipments_analyzed: number;

  impact_summary: {
    critical: number;
    high: number;
    medium: number;
    low: number;
    unknown: number;
  };

  scenario_assumption: string;
  data: ShipmentImpact[];
}

// ============================================
// SUPPLIER
// ============================================

export interface SupplierCandidate {
  supplier_id: number;
  supplier_code: string;
  supplier_name: string;
  rank: number;
  ranking_score: number;
  unit_cost: number;
  lead_time_days: number;
  minimum_order_quantity: number;
  is_preferred: boolean;

  delivery_performance: {
    completed_deliveries: number;
    on_time_delivery_rate: number;
    average_delay_days: number;
    overdue_open_shipments: number;
    baseline_reliability_score: number;
    adjusted_reliability_estimate: number;
    evidence_confidence: number;
    evidence_level: string;
  };

  warnings: string[];
}

export interface SupplierPerformance {
  supplier_id: number;
  supplier_code: string;
  supplier_name: string;
  baseline_reliability_score: number;
  total_purchase_orders: number;
  orders_without_shipment: number;
  completed_deliveries: number;
  on_time_deliveries: number;
  late_deliveries: number;
  on_time_delivery_rate: number;
  average_delay_days: number;
  open_shipments: number;
  overdue_open_shipments: number;
  evidence_level: string;
}

export interface SupplierResponse {
  total_suppliers: number;
  suppliers_with_orders: number;
  suppliers_with_completed_deliveries: number;
  total_completed_deliveries: number;
  total_overdue_open_shipments: number;
  data: SupplierPerformance[];
}

// ============================================
// REPLENISHMENT
// ============================================

export interface ReplenishmentRecommendation {
  product_id: number;
  sku: string;
  product_name: string;
  warehouse_id: number;
  warehouse_code: string;
  warehouse_city: string;

  priority: Priority;
  current_risk_level: RiskLevel;

  available_stock: number;

  incoming_stock: {
    ordered: number;
    in_transit: number;
    delayed: number;
    overdue_unconfirmed: number;
    total_outstanding: number;
    dependable_incoming: number;
  };

  planning_inventory_position: number;
  average_daily_demand: number;
  baseline_average_daily_demand: number;
  demand_adjustment_applied: boolean;
  demand_anomaly: Record<string, unknown> | null;

  estimated_supplier_lead_time_days: number;
  review_period_days: number;
  projected_days_of_cover: number | null;

  target_stock: number;
  raw_recommended_quantity: number;
  minimum_order_quantity: number;
  moq_applied: boolean;
  moq_adjustment_quantity: number;
  recommended_quantity: number;

  unit_cost: number;
  estimated_order_cost: number;

  selected_supplier: SupplierCandidate | null;
  alternative_suppliers: SupplierCandidate[];

  supplier_selection_status: string;
  supplier_selection_method: string;
  reason: string;
}

export interface ReplenishmentResponse {
  period_days: number;
  review_period_days: number;
  estimated_supplier_lead_time_days: number;
  lead_time_method: string;

  total_recommendations: number;
  mapped_supplier_recommendations: number;
  fallback_supplier_recommendations: number;

  priority_summary: {
    critical: number;
    high: number;
    medium: number;
  };

  total_estimated_order_cost: number;
  scenario_notes: string[];
  data: ReplenishmentRecommendation[];
}

// ============================================
// DEMAND ANALYSIS
// ============================================

export interface DemandAnomaly {
  product_id: number;
  sku: string;
  product_name: string;
  warehouse_id: number;
  warehouse_code: string;
  warehouse_city: string;

  anomaly_type: string;
  direction: "Increase" | "Decrease";
  severity: Severity;

  baseline_period_days: number;
  recent_period_days: number;

  baseline_units_sold: number;
  recent_units_sold: number;

  baseline_daily_demand: number;
  recent_daily_demand: number;

  change_percentage: number;
  absolute_daily_change: number;
  reason: string;
}

export interface DemandDataFreshness {
  status: "current" | "stale" | "incomplete";

  latest_sale_date: string | null;
  days_since_latest_sale: number | null;

  recent_days_expected: number;
  baseline_days_expected: number;

  total_pairs: number;
  current_pairs: number;
  stale_pairs: number;
  incomplete_pairs: number;
}

export interface IncompleteDemandPair {
  product_id: number;
  sku: string;
  product_name?: string;

  warehouse_id: number;
  warehouse_code: string;
  warehouse_city: string;

  status: "stale" | "incomplete";

  latest_sale_date: string | null;

  recent_days_expected: number;
  recent_days_covered: number;
  missing_recent_days: number;

  baseline_days_expected: number;
  baseline_days_covered: number;
  missing_baseline_days: number;

  reason?: string;
}

export interface DemandResponse {
  baseline_period_days: number;
  recent_period_days: number;
  change_threshold_percentage: number;
  minimum_daily_change: number;
  minimum_baseline_units: number;

  total_product_warehouse_pairs_analyzed: number;
  pairs_used_for_anomaly_analysis: number;
  excluded_low_baseline_count: number;

  data_freshness: DemandDataFreshness;

  total_incomplete_pairs: number;
  incomplete_data: IncompleteDemandPair[];

  total_anomalies: number;

  anomaly_summary: {
    demand_spikes: number;
    demand_drops: number;
    critical: number;
    high: number;
    medium: number;
  };

  data: DemandAnomaly[];
}

// ============================================
// RECOVERY SCENARIOS
// ============================================

export type RecoveryStrategy =
  | "wait_for_shipment"
  | "alternative_supplier"
  | "warehouse_transfer";

export interface RecoverySupplier {
  supplier_id: number;
  supplier_code: string | null;
  supplier_name: string;
  ranking_score: number | null;
  rank: number | null;
}

export interface RecoveryWarehouse {
  warehouse_id: number;
  warehouse_code: string | null;
  warehouse_city: string | null;
}

export interface RecoverySupplierEvidence {
  completed_deliveries: number | null;
  evidence_level: string | null;
  overdue_open_shipments: number | null;
}

export interface RecoveryScenario {
  strategy: RecoveryStrategy;

  title: string;
  description: string;

  estimated_cost: number | null;
  cost_status: string;

  estimated_recovery_days: number | null;
  recovery_time_status: string;

  stockout_risk: string;

  // Wait-for-shipment details
  delay_days?: number | null;
  projected_stock?: number | null;
  estimated_remaining_days_of_cover?: number | null;

  // Alternative supplier details
  supplier?: RecoverySupplier;

  raw_recommended_quantity?: number;
  recommended_quantity?: number;

  available_stock?: number;
  dependable_incoming_stock?: number;
  planning_inventory_position?: number;

  minimum_order_quantity?: number;
  moq_applied?: boolean;
  unit_cost?: number;

  supplier_evidence?: RecoverySupplierEvidence;

  // Warehouse transfer details
  source_warehouse?: RecoveryWarehouse;
  destination_warehouse?: RecoveryWarehouse;

  recommended_transfer_quantity?: number;
  recipient_estimated_need?: number;

  donor_available_stock?: number;
  donor_daily_demand?: number;
  donor_protected_stock?: number;

  remaining_donor_stock_after_transfer?: number;

  // Decision explanation
  assumptions: string[];
  evidence: string[];
}

export interface RecoveryShipment {
  shipment_id: number;
  tracking_reference: string;
  delay_days: number;
  severity: Severity;

  product: {
    id: number;
    sku: string;
    name: string;
  };

  supplier: {
    id: number;
    code: string;
    name: string;
    reliability_score: number | null;
  };

  warehouse: {
    id: number;
    code: string;
    city: string;
  };

  current_inventory_impact: string;

  scenario_count: number;
  scenarios: RecoveryScenario[];

  decision_note: string;
}

export interface RecoveryResponse {
  period_days: number;

  total_delayed_shipments_analyzed: number;
  total_scenarios: number;

  strategy_summary: {
    wait_for_shipment: number;
    alternative_supplier: number;
    warehouse_transfer: number;
  };

  read_only: boolean;

  data: RecoveryShipment[];
}


export type AlertCategory =
  | "inventory"
  | "shipment"
  | "demand"
  | "replenishment";

export interface AlertEntity {
  id: number | null;
  sku?: string;
  name?: string;
  code?: string;
  city?: string;
}

export interface ControlTowerAlert {
  id: string;
  source: string;
  category: AlertCategory;
  severity: Severity;
  title: string;
  message: string;
  entity_id: string;

  product: AlertEntity;
  warehouse: AlertEntity;

  recommended_action: string;
  evidence: string[];
  details: Record<string, unknown>;
}

export interface AlertSeveritySummary {
  Critical: number;
  High: number;
  Medium: number;
  Low: number;
}

export interface AlertCategorySummary {
  inventory: number;
  shipment: number;
  demand: number;
  replenishment: number;
}

export interface AlertResponse {
  period_days: number;
  total_alerts: number;

  severity_summary: AlertSeveritySummary;
  category_summary: AlertCategorySummary;

  data: ControlTowerAlert[];

  read_only: boolean;
  decision_note: string;
}


export type ForecastModel =
  | "naive"
  | "moving_average"
  | "trend_adjusted";

export type ForecastFreshness =
  | "current"
  | "recent"
  | "stale";

export interface ForecastModelEvaluation {
  model: ForecastModel;
  folds: number;
  training_days_min: number;
  training_days_max: number;
  test_days_per_fold: number;
  total_test_observations: number;
  mae: number;
  rmse: number;
  wape_percentage: number | null;
}

export interface DemandForecastPoint {
  day: number;
  forecast_date: string;
  predicted_demand: number;
}

export interface DemandForecast {
  product_id: number;
  sku: string;
  product_name: string;
  warehouse_id: number;
  warehouse_code: string;
  warehouse_city: string;
  historical_days: number;
  first_sales_date: string;
  last_sales_date: string;
  data_freshness: ForecastFreshness;
  days_since_latest_sale: number;
  selected_model: ForecastModel;
  selection_reason: string;
  evaluation: ForecastModelEvaluation[];
  forecast: DemandForecastPoint[];
  total_forecast_demand: number;
  average_daily_forecast: number;
}

export interface ForecastResponse {
  forecast_horizon_days: number;
  history_window_days: number;
  backtest_days: number;
  total_product_warehouse_pairs: number;
  successful_forecasts: number;
  insufficient_history_count: number;
  latest_overall_sales_date: string | null;
  data_freshness: ForecastFreshness;
  read_only: boolean;
  model_selection_method: string;
  data: DemandForecast[];
  insufficient_history: unknown[];
}


// ============================================
// DECISION AUDIT
// ============================================

export type DecisionAuditStatus =
  | "pending"
  | "approved"
  | "rejected"
  | "dismissed";

export interface DecisionAuditEvidence {
  [key: string]: unknown;
}

export interface DecisionAudit {
  id: number;

  decision_type: string;
  entity_type: string;
  entity_id: string;

  recommendation: string;

  evidence: DecisionAuditEvidence[];
  assumptions: string[];

  status: DecisionAuditStatus;

  reviewer: string | null;
  review_notes: string | null;

  created_at: string;
  reviewed_at: string | null;
}

export interface DecisionAuditListResponse {
  total: number;
  skip: number;
  limit: number;
  data: DecisionAudit[];
}

export interface DecisionAuditSummary {
  total: number;

  status_summary: {
    pending: number;
    approved: number;
    rejected: number;
    dismissed: number;
  };
}

export interface DecisionAuditReviewPayload {
  status: Exclude<DecisionAuditStatus, "pending">;
  reviewer: string;
  review_notes?: string | null;
}

export interface DecisionAuditCreatePayload {
  decision_type: string;
  entity_type: string;
  entity_id: string;
  recommendation: string;
  evidence: DecisionAuditEvidence[];
  assumptions: string[];
}




// ============================================
// INVENTORY NETWORK OPTIMIZATION
// ============================================

export interface NetworkWarehouse {
  warehouse_id: number;
  warehouse_code: string;
  warehouse_city: string;
  quantity_on_hand: number;
  quantity_reserved: number;
  available_stock: number;
  units_sold_in_period: number;
  average_daily_demand: number;
  days_of_cover: number | null;
  safety_stock: number;
  protected_stock: number;
  dependable_incoming_stock: number;
  planning_inventory_position: number;
  transferable_surplus: number;
  recipient_shortage: number;
}

export interface TransferWarehouseReference {
  warehouse_id: number;
  warehouse_code: string;
  warehouse_city: string;
}

export interface NetworkTransferRecommendation {
  product_id: number;
  sku: string;
  product_name: string;

  source_warehouse: TransferWarehouseReference;
  destination_warehouse: TransferWarehouseReference;

  recommended_transfer_quantity: number;

  donor_available_stock: number;
  donor_protected_stock: number;
  remaining_donor_stock_after_transfer: number;

  recipient_available_stock: number;
  recipient_dependable_incoming_stock: number;
  recipient_original_shortage: number;
  recipient_remaining_shortage: number;

  donor_daily_demand: number;
  recipient_daily_demand: number;

  estimated_transfer_value: number;
  transfer_cost_status: string;

  assumptions: string[];
  evidence: string[];
}

export interface ProductNetworkResult {
  product_id: number;
  sku: string;
  product_name: string;

  warehouse_count: number;

  total_available_stock: number;
  total_dependable_incoming_stock: number;
  total_transferable_surplus: number;
  total_recipient_shortage: number;
  uncovered_shortage_after_recommendations: number;

  warehouses: NetworkWarehouse[];
  recommendations: NetworkTransferRecommendation[];
}

export interface InventoryNetworkOptimizationResponse {
  period_days: number;
  planning_days: number;

  total_products_analyzed: number;
  total_warehouses_analyzed: number;
  total_product_warehouse_records_analyzed: number;

  total_transfer_recommendations: number;
  total_recommended_transfer_units: number;
  total_estimated_transfer_inventory_value: number;

  read_only: boolean;
  optimization_method: string;

  data: ProductNetworkResult[];
  recommendations: NetworkTransferRecommendation[];
  limitations: string[];
}


// ============================================
// INVENTORY TRANSFER SIMULATION
// ============================================

export interface InventoryTransferSimulationRequest {
  product_id: number;
  source_warehouse_id: number;
  destination_warehouse_id: number;
  proposed_quantity: number;
  period_days: number;
  planning_days: number;
}

export interface InventoryTransferSimulationResponse {
  product_id: number;
  sku: string;
  product_name: string;

  source_warehouse_code: string;
  destination_warehouse_code: string;

  proposed_quantity: number;

  donor_available_stock_before: number;
  donor_protected_stock: number;
  donor_transferable_surplus: number;
  donor_available_stock_after: number;
  donor_remaining_surplus: number;
  donor_protected_stock_shortfall: number;

  recipient_available_stock_before: number;
  recipient_dependable_incoming_stock: number;
  recipient_original_shortage: number;
  recipient_available_stock_after: number;
  recipient_planning_inventory_position_after: number;
  recipient_remaining_shortage: number;

  estimated_transfer_inventory_value: number;

  feasible: boolean;
  feasibility_reasons: string[];

  read_only: boolean;
  assumptions: string[];
  evidence: string[];
}

export type SupplierRiskLevel = "Critical" | "High" | "Medium" | "Low";

export interface SupplierRiskComponentScores {
  baseline_reliability_risk: number;
  late_delivery_risk: number;
  overdue_shipment_risk: number;
}

export interface SupplierRiskWeights {
  baseline_reliability_risk: number;
  late_delivery_risk: number;
  overdue_shipment_risk: number;
}

export interface SupplierRiskDeliveryMetrics {
  baseline_reliability_score: number;
  total_purchase_orders: number;
  orders_without_shipment: number;
  completed_deliveries: number;
  on_time_deliveries: number;
  late_deliveries: number;
  on_time_delivery_rate: number | null;
  average_delay_days: number | null;
  open_shipments: number;
  overdue_open_shipments: number;
}

export interface SupplierRiskEvidence {
  evidence_level: string;
  evidence_confidence: number;
  delivery_evidence_available: boolean;
}

export interface SupplierRiskRecord {
  supplier_id: number;
  supplier_code: string;
  supplier_name: string;
  risk_score: number;
  risk_level: SupplierRiskLevel;
  recommended_action: string;
  component_scores: SupplierRiskComponentScores;
  weights: SupplierRiskWeights;
  delivery_metrics: SupplierRiskDeliveryMetrics;
  evidence: SupplierRiskEvidence;
  risk_reasons: string[];
}

export interface SupplierRiskIntelligenceResponse {
  total_suppliers: number;
  risk_level_summary: Record<SupplierRiskLevel, number>;
  suppliers_needing_attention: number;
  scoring_method: string;
  weights: SupplierRiskWeights;
  read_only: boolean;
  data: SupplierRiskRecord[];
}