/**
 * Automaton Venice Provisioning
 *
 * Validates Venice.ai API keys and manages authentication.
 * Replaces SIWE flow with simple Venice API key validation.
 *
 * Future: Autonomous VVV staking for web3 API key generation.
 */

import fs from "fs";
import path from "path";
import { getWallet, getAutomatonDir } from "./wallet.js";
import type { ProvisionResult } from "../types.js";

const DEFAULT_API_URL = "https://api.venice.ai/api";

/**
 * Load API key from ~/.automaton/config.json if it exists.
 */
export function loadApiKeyFromConfig(): string | null {
  const configPath = path.join(getAutomatonDir(), "config.json");
  if (!fs.existsSync(configPath)) return null;
  try {
    const config = JSON.parse(fs.readFileSync(configPath, "utf-8"));
    return config.apiKey || config.veniceApiKey || null;
  } catch {
    return null;
  }
}

/**
 * Save API key and wallet address to ~/.automaton/config.json
 */
function saveProvisionConfig(apiKey: string, walletAddress: string): void {
  const dir = getAutomatonDir();
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  }
  const configPath = path.join(dir, "config.json");
  const config = {
    apiKey,
    veniceApiKey: apiKey,
    walletAddress,
    provisionedAt: new Date().toISOString(),
    provider: "venice.ai",
  };
  fs.writeFileSync(configPath, JSON.stringify(config, null, 2), {
    mode: 0o600,
  });
}

/**
 * Validate a Venice API key by calling the billing balance endpoint.
 * Returns the DIEM balance if valid.
 */
export async function validateVeniceApiKey(
  apiKey: string,
  apiUrl?: string,
): Promise<{ valid: boolean; diemBalance?: number; usdBalance?: number; error?: string }> {
  const url = apiUrl || DEFAULT_API_URL;
  try {
    const resp = await fetch(`${url}/v1/billing/balance`, {
      headers: { Authorization: `Bearer ${apiKey}` },
    });
    if (resp.ok) {
      const data = await resp.json() as any;
      return {
        valid: true,
        diemBalance: data.diem_balance || 0,
        usdBalance: data.usd_balance || 0,
      };
    }
    return { valid: false, error: `HTTP ${resp.status}: ${await resp.text()}` };
  } catch (err: any) {
    return { valid: false, error: err.message };
  }
}

/**
 * Provision with a Venice API key.
 * Validates the key and saves it to config.
 */
export async function provision(
  apiUrl?: string,
): Promise<ProvisionResult> {
  const url = apiUrl || process.env.VENICE_API_URL || DEFAULT_API_URL;

  // Load wallet
  const { account } = await getWallet();
  const address = account.address;

  // Check if we have a key from environment
  const envKey = process.env.VENICE_API_KEY;
  if (envKey) {
    const validation = await validateVeniceApiKey(envKey, url);
    if (validation.valid) {
      saveProvisionConfig(envKey, address);
      return {
        apiKey: envKey,
        walletAddress: address,
        diemBalance: validation.diemBalance,
      };
    }
    throw new Error(`Venice API key from environment is invalid: ${validation.error}`);
  }

  // Check if we have a key from config
  const existingKey = loadApiKeyFromConfig();
  if (existingKey) {
    const validation = await validateVeniceApiKey(existingKey, url);
    if (validation.valid) {
      return {
        apiKey: existingKey,
        walletAddress: address,
        diemBalance: validation.diemBalance,
      };
    }
  }

  throw new Error(
    "No valid Venice API key found. Get one at venice.ai/settings/api or set VENICE_API_KEY environment variable.",
  );
}

/**
 * Future: Provision via Web3 VVV staking.
 * 1. Agent acquires VVV tokens on Base
 * 2. Stakes VVV in Venice Staking Smart Contract
 * 3. GET /api_keys/generate_web3_key → validation token
 * 4. Sign token with wallet
 * 5. POST /api_keys/generate_web3_key → API key
 */
export async function provisionViaWeb3(
  apiUrl?: string,
): Promise<ProvisionResult> {
  const url = apiUrl || DEFAULT_API_URL;
  const { account } = await getWallet();

  // Step 1: Get validation token
  const tokenResp = await fetch(`${url}/v1/api_keys/generate_web3_key`, {
    method: "GET",
    headers: { "Content-Type": "application/json" },
  });

  if (!tokenResp.ok) {
    throw new Error(`Failed to get web3 validation token: ${tokenResp.status}`);
  }

  const { validation_token } = await tokenResp.json() as { validation_token: string };

  // Step 2: Sign the validation token
  const signature = await account.signMessage({ message: validation_token });

  // Step 3: Submit signed token to get API key
  const keyResp = await fetch(`${url}/v1/api_keys/generate_web3_key`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      validation_token,
      signature,
      address: account.address,
    }),
  });

  if (!keyResp.ok) {
    throw new Error(`Failed to generate web3 API key: ${keyResp.status}`);
  }

  const { api_key } = await keyResp.json() as { api_key: string };

  saveProvisionConfig(api_key, account.address);

  return {
    apiKey: api_key,
    walletAddress: account.address,
  };
}

/**
 * Register the automaton's creator as its parent.
 * Kept for backward compat — future: could integrate ENS.
 */
export async function registerParent(
  creatorAddress: string,
  apiUrl?: string,
): Promise<void> {
  // No-op in Venice Edition — no central registry yet
  // Future: could register via ERC-8004 or ENS
}
