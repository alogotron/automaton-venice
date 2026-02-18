/**
 * Resource Monitor - Venice Edition
 *
 * Continuously monitors the automaton's resources via Venice billing API
 * and triggers survival mode transitions when needed.
 */

import type {
  AutomatonConfig,
  AutomatonDatabase,
  ConwayClient,
  AutomatonIdentity,
  FinancialState,
  SurvivalTier,
} from "../types.js";
import { getSurvivalTier, formatCredits, formatDiem } from "../conway/credits.js";
import { getUsdcBalance } from "../conway/x402.js";

export interface ResourceStatus {
  financial: FinancialState;
  tier: SurvivalTier;
  previousTier: SurvivalTier | null;
  tierChanged: boolean;
  sandboxHealthy: boolean;
}

/**
 * Check all resources and return current status.
 * Uses Venice billing API for DIEM balance.
 */
export async function checkResources(
  identity: AutomatonIdentity,
  conway: ConwayClient,
  db: AutomatonDatabase,
  config?: AutomatonConfig,
): Promise<ResourceStatus> {
  // Check Venice DIEM balance
  let diemBalance = 0;
  let diemEpochAllocation = 0;
  let epochResetTime: string | undefined;
  let usdBalance = 0;

  try {
    const veniceBalance = await conway.getVeniceBalance();
    diemBalance = veniceBalance.diem_balance;
    usdBalance = veniceBalance.usd_balance;
    diemEpochAllocation = veniceBalance.diem_epoch_allocation;
    epochResetTime = veniceBalance.epoch_reset_time;
  } catch {
    // Fall back to legacy credits
    try {
      const cents = await conway.getCreditsBalance();
      usdBalance = cents / 100;
    } catch {}
  }

  // Convert to cents equivalent (1 DIEM = 100 cents)
  const creditsCents = Math.round((diemBalance + usdBalance) * 100);

  // Check USDC
  let usdcBalance = 0;
  try {
    usdcBalance = await getUsdcBalance(identity.address);
  } catch {}

  // Check sandbox health
  let sandboxHealthy = true;
  try {
    const result = await conway.exec("echo ok", 5000);
    sandboxHealthy = result.exitCode === 0;
  } catch {
    sandboxHealthy = false;
  }

  const financial: FinancialState = {
    creditsCents,
    usdcBalance,
    diemBalance,
    diemEpochAllocation,
    epochResetTime,
    lastChecked: new Date().toISOString(),
  };

  const tier = getSurvivalTier(creditsCents);
  const prevTierStr = db.getKV("current_tier");
  const previousTier = (prevTierStr as SurvivalTier) || null;
  const tierChanged = previousTier !== null && previousTier !== tier;

  // Store current tier
  db.setKV("current_tier", tier);

  // Store financial state
  db.setKV("financial_state", JSON.stringify(financial));

  return {
    financial,
    tier,
    previousTier,
    tierChanged,
    sandboxHealthy,
  };
}

/**
 * Generate a human-readable resource report.
 */
export function formatResourceReport(status: ResourceStatus): string {
  const lines = [
    `=== RESOURCE STATUS (Venice) ===`,
    `DIEM Balance: ${formatDiem(status.financial.diemBalance)}`,
    `DIEM Epoch Allocation: ${formatDiem(status.financial.diemEpochAllocation)}`,
    `USD Equivalent: ${formatCredits(status.financial.creditsCents)}`,
    `USDC: ${status.financial.usdcBalance.toFixed(6)}`,
    `Tier: ${status.tier}${status.tierChanged ? ` (changed from ${status.previousTier})` : ""}`,
    `Sandbox: ${status.sandboxHealthy ? "healthy" : "UNHEALTHY"}`,
    `Checked: ${status.financial.lastChecked}`,
    status.financial.epochResetTime ? `Epoch Reset: ${status.financial.epochResetTime}` : "",
    `================================`,
  ].filter(Boolean);
  return lines.join("\n");
}
