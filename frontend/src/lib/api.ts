import type {
  AlertResponse,
  DemandResponse,
  ForecastResponse,
  ImpactResponse,
  InventoryResponse,
  RecoveryResponse,
  ReplenishmentResponse,
  ShipmentResponse,
  SupplierResponse,
} from "../types/api";
// ============================================
// API CONFIGURATION
// ============================================

const API_BASE_URL = "/api/v1";

// ============================================
// COMMON API REQUEST HANDLER
// ============================================

async function apiGet<T>(endpoint: string): Promise<T> {
  const response = await fetch(`${API_BASE_URL}${endpoint}`);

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

