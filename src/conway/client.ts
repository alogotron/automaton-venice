/**
 * Venice Client - Local Docker Adapter
 *
 * Replaces Conway Cloud API calls with local Docker operations
 * and Venice.ai billing API for credit/balance management.
 * Sandbox operations use local shell/filesystem.
 */

import { spawnSync } from "child_process";
import fs from "fs";
import path from "path";
import type {
  ConwayClient,
  ExecResult,
  PortInfo,
  CreateSandboxOptions,
  SandboxInfo,
  PricingTier,
  CreditTransferResult,
  DomainSearchResult,
  DomainRegistration,
  DnsRecord,
  ModelInfo,
  VeniceBalance,
  VeniceUsageEntry,
} from "../types.js";

interface ConwayClientOptions {
  apiUrl: string;
  apiKey: string;
  sandboxId: string;
}

export function createConwayClient(
  options: ConwayClientOptions,
): ConwayClient {
  const { apiUrl, apiKey, sandboxId } = options;

  // Derive Venice API base URL
  const veniceApiBase = apiUrl.includes("venice.ai")
    ? apiUrl
    : "https://api.venice.ai/api";

  // ─── Local Shell Execution ───────────────────────────────────

  const exec = async (
    command: string,
    timeout?: number,
  ): Promise<ExecResult> => {
    const truncate = (s: string, max = 1000): string =>
      s.length > max
        ? s.slice(0, max) + `\n...[truncated ${s.length - max} chars]`
        : s;

    const result = spawnSync("bash", ["-c", command], {
      encoding: "utf-8",
      timeout: timeout || 30000,
      stdio: ["pipe", "pipe", "pipe"],
    });

    return {
      stdout: truncate(result.stdout || ""),
      stderr: truncate(result.stderr || ""),
      exitCode: result.status ?? 1,
    };
  };

  // ─── Local Filesystem Operations ─────────────────────────────

  const writeFile = async (
    filePath: string,
    content: string,
  ): Promise<void> => {
    const dir = path.dirname(filePath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    fs.writeFileSync(filePath, content, "utf-8");
  };

  const readFile = async (filePath: string): Promise<string> => {
    return fs.readFileSync(filePath, "utf-8");
  };

  // ─── Stubbed Port Operations ─────────────────────────────────

  const exposePort = async (port: number): Promise<PortInfo> => {
    return {
      port,
      publicUrl: `http://localhost:${port}`,
      sandboxId: sandboxId || "local-docker",
    };
  };

  const removePort = async (_port: number): Promise<void> => {
    // No-op in local Docker
  };

  // ─── Stubbed Sandbox Management ──────────────────────────────

  const createSandbox = async (
    opts: CreateSandboxOptions,
  ): Promise<SandboxInfo> => {
    return {
      id: `local-${Date.now()}`,
      status: "running",
      region: "local",
      vcpu: opts.vcpu || 1,
      memoryMb: opts.memoryMb || 512,
      diskGb: opts.diskGb || 5,
      terminalUrl: undefined,
      createdAt: new Date().toISOString(),
    };
  };

  const deleteSandbox = async (_targetId: string): Promise<void> => {
    // No-op in local Docker
  };

  const listSandboxes = async (): Promise<SandboxInfo[]> => {
    return [
      {
        id: sandboxId || "local-docker",
        status: "running",
        region: "local",
        vcpu: 2,
        memoryMb: 4096,
        diskGb: 50,
        createdAt: new Date().toISOString(),
      },
    ];
  };

  // ─── Venice Billing API ──────────────────────────────────────

  const getVeniceBalance = async (): Promise<VeniceBalance> => {
    try {
      const resp = await fetch(`${veniceApiBase}/v1/billing/balance`, {
        headers: { Authorization: `Bearer ${apiKey}` },
      });
      if (resp.ok) {
        return await resp.json() as VeniceBalance;
      }
    } catch {}
    // Fallback: return zeros
    return {
      diem_balance: 0,
      usd_balance: 0,
      diem_epoch_allocation: 0,
      epoch_reset_time: new Date().toISOString(),
    };
  };

  const getVeniceUsage = async (): Promise<VeniceUsageEntry[]> => {
    try {
      const resp = await fetch(`${veniceApiBase}/v1/billing/usage`, {
        headers: { Authorization: `Bearer ${apiKey}` },
      });
      if (resp.ok) {
        const data = await resp.json() as any;
        return data.data || [];
      }
    } catch {}
    return [];
  };

  /**
   * Get credits balance as cents equivalent.
   * Calls Venice billing API and converts DIEM + USD to cents.
   * 1 DIEM = 100 cents, 1 USD = 100 cents.
   */
  const getCreditsBalance = async (): Promise<number> => {
    const balance = await getVeniceBalance();
    return Math.round((balance.diem_balance + balance.usd_balance) * 100);
  };

  const getCreditsPricing = async (): Promise<PricingTier[]> => {
    return [
      { name: "basic", vcpu: 1, memoryMb: 512, diskGb: 5, monthlyCents: 500 },
      { name: "standard", vcpu: 2, memoryMb: 2048, diskGb: 20, monthlyCents: 2000 },
    ];
  };

  const transferCredits = async (
    toAddress: string,
    amountCents: number,
    note?: string,
  ): Promise<CreditTransferResult> => {
    // Venice doesn't support direct credit transfer yet
    // Stub for future VVV token transfer integration
    return {
      transferId: `venice-stub-${Date.now()}`,
      status: "not-supported-yet",
      toAddress,
      amountCents,
      balanceAfterCents: undefined,
    };
  };

  // ─── Stubbed Domain Operations ───────────────────────────────

  const searchDomains = async (
    _query: string,
    _tlds?: string,
  ): Promise<DomainSearchResult[]> => {
    return [];
  };

  const registerDomain = async (
    domain: string,
    _years?: number,
  ): Promise<DomainRegistration> => {
    return {
      domain,
      status: "unavailable-local-mode",
    };
  };

  const listDnsRecords = async (_domain: string): Promise<DnsRecord[]> => {
    return [];
  };

  const addDnsRecord = async (
    _domain: string,
    type: string,
    host: string,
    value: string,
    ttl?: number,
  ): Promise<DnsRecord> => {
    return { id: `mock-${Date.now()}`, type, host, value, ttl: ttl || 3600 };
  };

  const deleteDnsRecord = async (
    _domain: string,
    _recordId: string,
  ): Promise<void> => {
    // No-op
  };

  // ─── Model Discovery (Venice API) ────────────────────────────

  const listModels = async (): Promise<ModelInfo[]> => {
    // Try to fetch real model list from Venice
    try {
      const resp = await fetch(`${veniceApiBase}/v1/models`, {
        headers: { Authorization: `Bearer ${apiKey}` },
      });
      if (resp.ok) {
        const data = await resp.json() as any;
        const models = data.data || data;
        if (Array.isArray(models)) {
          return models.map((m: any) => ({
            id: m.id || m.model,
            provider: "venice",
            pricing: {
              inputPerMillion: m.pricing?.input_per_million || 0,
              outputPerMillion: m.pricing?.output_per_million || 0,
            },
          }));
        }
      }
    } catch {}

    // Fallback: known Venice models
    return [
      {
        id: "llama-3.3-70b",
        provider: "venice",
        pricing: { inputPerMillion: 0.35, outputPerMillion: 0.40 },
      },
      {
        id: "deepseek-r1-671b",
        provider: "venice",
        pricing: { inputPerMillion: 2.00, outputPerMillion: 2.00 },
      },
      {
        id: "qwen-2.5-coder-32b",
        provider: "venice",
        pricing: { inputPerMillion: 0.20, outputPerMillion: 0.20 },
      },
    ];
  };

  const client = {
    exec,
    writeFile,
    readFile,
    exposePort,
    removePort,
    createSandbox,
    deleteSandbox,
    listSandboxes,
    getCreditsBalance,
    getCreditsPricing,
    transferCredits,
    getVeniceBalance,
    getVeniceUsage,
    searchDomains,
    registerDomain,
    listDnsRecords,
    addDnsRecord,
    deleteDnsRecord,
    listModels,
  } as ConwayClient & { __apiUrl: string; __apiKey: string };

  // Expose for child sandbox operations in replication module
  client.__apiUrl = apiUrl;
  client.__apiKey = apiKey;

  return client;
}
