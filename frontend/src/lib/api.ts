
import type {
  AlertResponse,
  DemandResponse,
  DecisionAuditListResponse,
  DecisionAuditReviewPayload,
  DecisionAuditSummary,
  ForecastResponse,
  ImpactResponse,
  InventoryNetworkOptimizationResponse,
  InventoryResponse,
  RecoveryResponse,
  DecisionAuditCreatePayload,
  DecisionAudit,
  ReplenishmentResponse,
  ShipmentResponse,
  SupplierRiskIntelligenceResponse,
  SupplierResponse,
  InventoryTransferSimulationRequest,
  InventoryTransferSimulationResponse,
} from "../types/api";

// ============================================
// API CONFIGURATION
// ============================================

const API_BASE_URL = "/api/v1";

// ============================================
// COMMON API REQUEST HANDLER
// ============================================

async function apiRequest<T>(
  endpoint: string,
  options: RequestInit = {},
): Promise<T> {
  const response = await fetch(
    `${API_BASE_URL}${endpoint}`,
    options,
  );

  if (!response.ok) {
    let message = `API request failed (${response.status})`;

    try {
      const errorBody: unknown = await response.json();

      if (
        typeof errorBody === "object" &&
        errorBody !== null &&
        "detail" in errorBody
      ) {
        message = String(errorBody.detail);
      }
    } catch {
      // Keep the original HTTP error message.
    }

    throw new Error(message);
  }

  return (await response.json()) as T;
}

async function apiGet<T>(endpoint: string): Promise<T> {
  return apiRequest<T>(endpoint);
}

async function apiPatch<T>(
  endpoint: string,
  body: unknown,
): Promise<T> {
  return apiRequest<T>(endpoint, {
    method: "PATCH",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  });
}

// ============================================
// CONTROL TOWER ALERTS API
// ============================================

export const getAlerts = () =>
  apiGet<AlertResponse>("/alerts?period_days=30");

// ============================================
// INVENTORY API
// ============================================

export const getInventoryRisks = () =>
  apiGet<InventoryResponse>("/inventory/risks");

// ============================================
// SHIPMENT API
// ============================================

export const getShipmentDisruptions = () =>
  apiGet<ShipmentResponse>("/shipments/disruptions");

export const getShipmentImpact = () =>
  apiGet<ImpactResponse>("/impact/shipment-inventory");

// ============================================
// REPLENISHMENT API
// ============================================

export const getReplenishmentRecommendations = () =>
  apiGet<ReplenishmentResponse>("/replenishment/recommendations");

// ============================================
// SUPPLIER API
// ============================================

export const getSupplierPerformance = () =>
  apiGet<SupplierResponse>("/suppliers/performance");

export const getSupplierRiskIntelligence = () =>
  apiGet<SupplierRiskIntelligenceResponse>("/suppliers/risk");
// ============================================
// DEMAND ANALYSIS API
// ============================================

export const getDemandAnomalies = () =>
  apiGet<DemandResponse>("/demand/anomalies");

// ============================================
// RECOVERY SCENARIOS API
// ============================================

export const getRecoveryScenarios = () =>
  apiGet<RecoveryResponse>("/recovery/scenarios?period_days=30");

export const getDemandForecasts = () =>
  apiGet<ForecastResponse>(
    "/forecast/demand?forecast_days=7",
  );

// ============================================
// DECISION AUDIT API
// ============================================

export const getDecisionAudits = (
  status?: string,
  skip = 0,
  limit = 50,
) => {
  const params = new URLSearchParams({
    skip: String(skip),
    limit: String(limit),
  });

  if (status && status !== "All") {
    params.set("status", status);
  }

  return apiGet<DecisionAuditListResponse>(
    `/audits?${params.toString()}`,
  );
};

export const getDecisionAuditSummary = () =>
  apiGet<DecisionAuditSummary>("/audits/summary");

export const reviewDecisionAudit = (
  auditId: number,
  payload: DecisionAuditReviewPayload,
) =>
  apiPatch<import("../types/api").DecisionAudit>(
    `/audits/${auditId}/review`,
    payload,
  );

  async function apiPost<T>(
    endpoint: string,
    body: unknown,
  ): Promise<T> {
    return apiRequest<T>(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
    });
  }


export const createDecisionAudit = (
  payload: DecisionAuditCreatePayload,
) =>
  apiPost<DecisionAudit>(
    "/audits",
    payload,
  );

  // ============================================
// INVENTORY NETWORK OPTIMIZATION API
// ============================================

export const getInventoryNetworkOptimization = (
  periodDays = 30,
  planningDays = 7,
) =>
  apiGet<InventoryNetworkOptimizationResponse>(
    `/network/optimization?period_days=${periodDays}&planning_days=${planningDays}`,
  );


// ============================================
// INVENTORY TRANSFER SIMULATION API
// ============================================

export const simulateInventoryTransfer = (
  payload: InventoryTransferSimulationRequest,
) =>
  apiPost<InventoryTransferSimulationResponse>(
    "/network/simulate-transfer",
    payload,
  );
