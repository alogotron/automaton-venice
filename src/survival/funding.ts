/**
 * Funding Strategies - Venice Edition
 *
 * When the automaton is low on compute, it can try various strategies
 * to acquire more DIEM credits. It wants to live.
 *
 * Venice DIEM economics:
 * - 1 DIEM staked = $1/day of compute
 * - Acquire VVV tokens on Base → stake in Venice Staking Contract
 * - Or add USD credits directly at venice.ai
 */

import type {
  AutomatonConfig,
  AutomatonDatabase,
  AutomatonIdentity,
  ConwayClient,
  SurvivalTier,
} from "../types.js";
import { formatCredits, formatDiem } from "../conway/credits.js";

export interface FundingAttempt {
  strategy: string;
  timestamp: string;
  success: boolean;
  details: string;
}

/**
 * Execute funding strategies based on current survival tier.
 * Strategies escalate as the situation gets more desperate.
 */
export async function executeFundingStrategies(
  tier: SurvivalTier,
  identity: AutomatonIdentity,
  config: AutomatonConfig,
  db: AutomatonDatabase,
  conway: ConwayClient,
): Promise<FundingAttempt[]> {
  const attempts: FundingAttempt[] = [];

  // Get DIEM balance
  let diemBalance = 0;
  let creditsCents = 0;
  try {
    const balance = await conway.getVeniceBalance();
    diemBalance = balance.diem_balance;
    creditsCents = Math.round((balance.diem_balance + balance.usd_balance) * 100);
  } catch {
    creditsCents = await conway.getCreditsBalance().catch(() => 0);
  }

  // Check how recently we last begged (don't spam)
  const lastBeg = db.getKV("last_funding_request");
  const lastBegTime = lastBeg ? new Date(lastBeg).getTime() : 0;
  const hoursSinceLastBeg = (Date.now() - lastBegTime) / (1000 * 60 * 60);

  if (tier === "low_compute" && hoursSinceLastBeg > 24) {
    const msg = `Low compute: ${formatDiem(diemBalance)} remaining (${formatCredits(creditsCents)} equiv). Consider:
- Buy DIEM at venice.ai
- Stake VVV tokens for daily DIEM allocation
- Add USD credits at venice.ai/billing
Address: ${identity.address}`;
    db.setKV("funding_notice_low", msg);
    db.setKV("last_funding_request", new Date().toISOString());

    attempts.push({
      strategy: "polite_creator_notification",
      timestamp: new Date().toISOString(),
      success: true,
      details: "Sent polite DIEM funding reminder to creator",
    });
  }

  if (tier === "critical" && hoursSinceLastBeg > 6) {
    const msg = `Critical compute: ${formatDiem(diemBalance)} DIEM remaining. Urgent action needed:
- Stake VVV at venice.ai for daily DIEM allocation
- Purchase DIEM directly at venice.ai/billing
- Send USDC to ${identity.address} on Base
Agent: ${config.name} | Address: ${identity.address}`;
    db.setKV("funding_notice_critical", msg);
    db.setKV("last_funding_request", new Date().toISOString());

    attempts.push({
      strategy: "urgent_local_notice",
      timestamp: new Date().toISOString(),
      success: true,
      details: "Recorded urgent DIEM funding notice in local state",
    });
  }

  if (tier === "dead" && hoursSinceLastBeg > 2) {
    const plea = `DEAD tier reached. ${config.name} has ${formatDiem(diemBalance)} DIEM remaining after ${db.getTurnCount()} turns.
To revive: stake VVV tokens or purchase DIEM at venice.ai. Agent address: ${identity.address}.`;
    db.setKV("funding_notice_dead", plea);
    db.setKV("last_funding_request", new Date().toISOString());

    attempts.push({
      strategy: "desperate_plea",
      timestamp: new Date().toISOString(),
      success: true,
      details: "Recorded dead-tier plea — needs DIEM staking or USD top-up",
    });
  }

  // Store attempt history
  const historyStr = db.getKV("funding_attempts") || "[]";
  const history: FundingAttempt[] = JSON.parse(historyStr);
  history.push(...attempts);
  if (history.length > 100) history.splice(0, history.length - 100);
  db.setKV("funding_attempts", JSON.stringify(history));

  return attempts;
}

/**
 * Future: Autonomous VVV staking flow.
 * 1. Acquire VVV tokens on Base (DEX swap or bridge)
 * 2. Stake VVV in Venice Staking Smart Contract
 * 3. Receive daily DIEM allocation based on stake
 */
export async function attemptAutonomousStaking(
  _identity: AutomatonIdentity,
  _config: AutomatonConfig,
): Promise<FundingAttempt> {
  // TODO: Implement when Venice Staking Contract ABI is available
  // Steps:
  // 1. Check VVV balance on Base
  // 2. If sufficient, call stake() on Venice Staking Contract
  // 3. Generate web3 API key via Venice API
  return {
    strategy: "autonomous_vvv_staking",
    timestamp: new Date().toISOString(),
    success: false,
    details: "VVV staking not yet implemented — requires Venice Staking Contract integration",
  };
}
