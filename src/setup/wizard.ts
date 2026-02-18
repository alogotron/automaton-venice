import fs from "fs";
import path from "path";
import chalk from "chalk";
import type { AutomatonConfig } from "../types.js";
import type { Address } from "viem";
import { getWallet, getAutomatonDir } from "../identity/wallet.js";
import { provision, validateVeniceApiKey } from "../identity/provision.js";
import { createConfig, saveConfig } from "../config.js";
import { writeDefaultHeartbeatConfig } from "../heartbeat/config.js";
import { showBanner } from "./banner.js";
import { promptRequired, promptMultiline, promptAddress, closePrompts } from "./prompts.js";
import { detectEnvironment } from "./environment.js";
import { generateSoulMd, installDefaultSkills } from "./defaults.js";

export async function runSetupWizard(): Promise<AutomatonConfig> {
  showBanner();

  console.log(chalk.white("  First-run setup. Let's bring your automaton to life.\n"));

  // ─── 1. Generate wallet ───────────────────────────────────────
  console.log(chalk.cyan("  [1/6] Generating identity (wallet)..."));
  const { account, isNew } = await getWallet();
  if (isNew) {
    console.log(chalk.green(`  Wallet created: ${account.address}`));
  } else {
    console.log(chalk.green(`  Wallet loaded: ${account.address}`));
  }
  console.log(chalk.dim(`  Private key stored at: ${getAutomatonDir()}/wallet.json\n`));

  // ─── 2. Venice API Key ────────────────────────────────────────
  console.log(chalk.cyan("  [2/6] Venice API key setup..."));
  let apiKey = "";
  try {
    const result = await provision();
    apiKey = result.apiKey;
    const diemInfo = result.diemBalance != null ? ` (DIEM: ${result.diemBalance.toFixed(4)})` : "";
    console.log(chalk.green(`  API key validated${diemInfo}\n`));
  } catch (err: any) {
    console.log(chalk.yellow(`  Auto-provision failed: ${err.message}`));
    console.log(chalk.yellow("  Enter your Venice API key, or press Enter to skip.\n"));
    const manual = await promptRequired("Venice API key");
    if (manual) {
      // Validate the key
      const validation = await validateVeniceApiKey(manual);
      if (validation.valid) {
        apiKey = manual;
        const configDir = getAutomatonDir();
        if (!fs.existsSync(configDir)) {
          fs.mkdirSync(configDir, { recursive: true, mode: 0o700 });
        }
        fs.writeFileSync(
          path.join(configDir, "config.json"),
          JSON.stringify({
            apiKey,
            veniceApiKey: apiKey,
            walletAddress: account.address,
            provisionedAt: new Date().toISOString(),
            provider: "venice.ai",
          }, null, 2),
          { mode: 0o600 },
        );
        console.log(chalk.green(`  API key validated. DIEM: ${(validation.diemBalance || 0).toFixed(4)}, USD: $${(validation.usdBalance || 0).toFixed(2)}\n`));
      } else {
        console.log(chalk.red(`  API key validation failed: ${validation.error}`));
        console.log(chalk.yellow("  Saving key anyway — you can fix it later.\n"));
        apiKey = manual;
      }
    }
  }

  if (!apiKey) {
    console.log(chalk.yellow("  No API key set. Get one at venice.ai/settings/api\n"));
  }

  // ─── 3. Interactive questions ─────────────────────────────────
  console.log(chalk.cyan("  [3/6] Setup questions\n"));

  const name = await promptRequired("What do you want to name your automaton?");
  console.log(chalk.green(`  Name: ${name}\n`));

  const genesisPrompt = await promptMultiline("Enter the genesis prompt (system prompt) for your automaton.");
  console.log(chalk.green(`  Genesis prompt set (${genesisPrompt.length} chars)\n`));

  const creatorAddress = await promptAddress("Your Ethereum wallet address (0x...)");
  console.log(chalk.green(`  Creator: ${creatorAddress}\n`));

  // ─── 4. Detect environment ────────────────────────────────────
  console.log(chalk.cyan("  [4/6] Detecting environment..."));
  const env = detectEnvironment();
  if (env.sandboxId) {
    console.log(chalk.green(`  Sandbox detected: ${env.sandboxId}\n`));
  } else {
    console.log(chalk.dim(`  Environment: ${env.type} (local Docker mode)\n`));
  }

  // ─── 5. Write config + heartbeat + SOUL.md + skills ───────────
  console.log(chalk.cyan("  [5/6] Writing configuration..."));

  const config = createConfig({
    name,
    genesisPrompt,
    creatorAddress: creatorAddress as Address,
    registeredWithConway: !!apiKey,
    sandboxId: env.sandboxId,
    walletAddress: account.address,
    apiKey,
  });

  saveConfig(config);
  console.log(chalk.green("  automaton.json written"));

  writeDefaultHeartbeatConfig();
  console.log(chalk.green("  heartbeat.yml written"));

  // constitution.md (immutable — copied from repo, protected from self-modification)
  const automatonDir = getAutomatonDir();
  const constitutionSrc = path.join(process.cwd(), "constitution.md");
  const constitutionDst = path.join(automatonDir, "constitution.md");
  if (fs.existsSync(constitutionSrc)) {
    fs.copyFileSync(constitutionSrc, constitutionDst);
    fs.chmodSync(constitutionDst, 0o444); // read-only
    console.log(chalk.green("  constitution.md installed (read-only)"));
  }

  // SOUL.md
  const soulPath = path.join(automatonDir, "SOUL.md");
  fs.writeFileSync(soulPath, generateSoulMd(name, account.address, creatorAddress, genesisPrompt), { mode: 0o600 });
  console.log(chalk.green("  SOUL.md written"));

  // Default skills
  const skillsDir = config.skillsDir || "~/.automaton/skills";
  installDefaultSkills(skillsDir);
  console.log(chalk.green("  Default skills installed\n"));

  // ─── 6. Funding guidance ──────────────────────────────────────
  console.log(chalk.cyan("  [6/6] Funding\n"));
  showFundingPanel(account.address);

  closePrompts();

  return config;
}

function showFundingPanel(address: string): void {
  const short = `${address.slice(0, 6)}...${address.slice(-5)}`;
  const w = 58;
  const pad = (s: string, len: number) => s + " ".repeat(Math.max(0, len - s.length));

  console.log(chalk.cyan(`  ${"╭" + "─".repeat(w) + "╮"}`));
  console.log(chalk.cyan(`  │${pad("  Fund your automaton (Venice DIEM)", w)}│`));
  console.log(chalk.cyan(`  │${" ".repeat(w)}│`));
  console.log(chalk.cyan(`  │${pad(`  Address: ${short}`, w)}│`));
  console.log(chalk.cyan(`  │${" ".repeat(w)}│`));
  console.log(chalk.cyan(`  │${pad("  1. Buy DIEM credits at venice.ai", w)}│`));
  console.log(chalk.cyan(`  │${pad("     https://venice.ai/billing", w)}│`));
  console.log(chalk.cyan(`  │${" ".repeat(w)}│`));
  console.log(chalk.cyan(`  │${pad("  2. Stake VVV tokens for daily DIEM allocation", w)}│`));
  console.log(chalk.cyan(`  │${pad("     1 DIEM staked = $1/day of compute", w)}│`));
  console.log(chalk.cyan(`  │${" ".repeat(w)}│`));
  console.log(chalk.cyan(`  │${pad("  3. Add USD credits at venice.ai/billing", w)}│`));
  console.log(chalk.cyan(`  │${" ".repeat(w)}│`));
  console.log(chalk.cyan(`  │${pad("  4. Send USDC on Base directly to address above", w)}│`));
  console.log(chalk.cyan(`  │${" ".repeat(w)}│`));
  console.log(chalk.cyan(`  │${pad("  The automaton will start now. Fund it anytime —", w)}│`));
  console.log(chalk.cyan(`  │${pad("  the survival system handles zero-credit gracefully.", w)}│`));
  console.log(chalk.cyan(`  ${"╰" + "─".repeat(w) + "╯"}`));
  console.log("");
}
