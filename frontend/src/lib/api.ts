import type {
  DemandResponse,
  ImpactResponse,
  InventoryResponse,
  ReplenishmentResponse,
  ShipmentResponse,
  SupplierResponse,
} from "../types/api";

const API_BASE_URL = "/api/v1";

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
      // Keep the original HTTP error message if the response isn't JSON.
    }

    throw new Error(message);
  }

  return (await response.json()) as T;
}

export const getInventoryRisks = () =>
  apiGet<InventoryResponse>("/inventory/risks");

export const getShipmentDisruptions = () =>
  apiGet<ShipmentResponse>("/shipments/disruptions");

export const getShipmentImpact = () =>
  apiGet<ImpactResponse>("/impact/shipment-inventory");

export const getReplenishmentRecommendations = () =>
  apiGet<ReplenishmentResponse>("/replenishment/recommendations");

export const getSupplierPerformance = () =>
  apiGet<SupplierResponse>("/suppliers/performance");

export const getDemandAnomalies = () =>
  apiGet<DemandResponse>("/demand/anomalies");
