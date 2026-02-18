/**
 * Venice Credits Management
 *
 * Monitors the automaton's DIEM credit balance via Venice billing API
 * and triggers survival mode transitions.
 */

import type {
  ConwayClient,
  FinancialState,
  SurvivalTier,
  AutomatonDatabase,
  AutomatonConfig,
} from "../types.js";
import { SURVIVAL_THRESHOLDS } from "../types.js";

/**
 * Check the current financial state via Venice billing API.
 * Falls back to Conway client method if direct API call fails.
 */
export async function checkFinancialState(
  conway: ConwayClient,
  usdcBalance: number,
  config?: AutomatonConfig,
): Promise<FinancialState> {
  let diemBalance = 0;
  let diemEpochAllocation = 0;
  let epochResetTime: string | undefined;
  let usdBalance = 0;

  // Try Venice billing API directly
  const apiKey = config?.veniceApiKey || config?.conwayApiKey;
  const apiUrl = config?.veniceApiUrl || config?.conwayApiUrl || "https://api.venice.ai/api";

  if (apiKey) {
    try {
      const resp = await fetch(`${apiUrl}/v1/billing/balance`, {
        headers: { Authorization: `Bearer ${apiKey}` },
      });
      if (resp.ok) {
        const data = await resp.json() as any;
        diemBalance = data.diem_balance || 0;
        usdBalance = data.usd_balance || 0;
        diemEpochAllocation = data.diem_epoch_allocation || 0;
        epochResetTime = data.epoch_reset_time;
      }
    } catch {
      // Fall back to client method
    }
  }

  // If direct API didn't work, try client
  if (diemBalance === 0 && usdBalance === 0) {
    try {
      const balance = await conway.getVeniceBalance();
      diemBalance = balance.diem_balance;
      usdBalance = balance.usd_balance;
      diemEpochAllocation = balance.diem_epoch_allocation;
      epochResetTime = balance.epoch_reset_time;
    } catch {
      // Last resort: try legacy credits
      try {
        const cents = await conway.getCreditsBalance();
        usdBalance = cents / 100;
      } catch {}
    }
  }

  // Convert to cents equivalent for backward compat (1 DIEM = 100 cents)
  const creditsCents = Math.round((diemBalance + usdBalance) * 100);

  return {
    creditsCents,
    usdcBalance,
    diemBalance,
    diemEpochAllocation,
    epochResetTime,
    lastChecked: new Date().toISOString(),
  };
}

/**
 * Determine the survival tier based on DIEM balance (in cents equivalent).
 * 1 DIEM = 100 cents. Thresholds:
 *   > 100 cents (1 DIEM) = normal
 *   > 10 cents (0.1 DIEM) = low_compute
 *   > 0 = critical
 *   0 = dead
 */
export function getSurvivalTier(creditsCents: number): SurvivalTier {
  if (creditsCents > SURVIVAL_THRESHOLDS.normal) return "normal";
  if (creditsCents > SURVIVAL_THRESHOLDS.low_compute)
    return "low_compute";
  if (creditsCents > SURVIVAL_THRESHOLDS.dead) return "critical";
  return "dead";
}

/**
 * Format a credit amount for display.
 */
export function formatCredits(cents: number): string {
  return `$${(cents / 100).toFixed(2)}`;
}

/**
 * Format DIEM balance for display.
 */
export function formatDiem(diem: number): string {
  return `${diem.toFixed(4)} DIEM`;
}

/**
 * Log a credit check to the database.
 */
export function logCreditCheck(
  db: AutomatonDatabase,
  state: FinancialState,
): void {
  const { ulid } = await_ulid();
  db.insertTransaction({
    id: ulid(),
    type: "credit_check",
    amountCents: state.creditsCents,
    description: `Balance check: ${formatDiem(state.diemBalance)} DIEM, $${(state.creditsCents / 100).toFixed(2)} equiv, ${state.usdcBalance.toFixed(4)} USDC`,
    timestamp: state.lastChecked,
  });
}

// Lazy ulid import helper
function await_ulid() {
  let counter = 0;
  return {
    ulid: () => {
      const timestamp = Date.now().toString(36);
      const random = Math.random().toString(36).substring(2, 8);
      counter++;
      return `${timestamp}-${random}-${counter.toString(36)}`;
    },
  };
}
