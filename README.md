# Automaton Venice Edition

> Sovereign AI agent powered by Venice.ai DIEM credits

A fork of the [Conway Automaton](https://github.com/conway-labs/automaton) that replaces Conway Cloud with Venice.ai's DIEM credit system for fully sovereign, censorship-resistant AI compute.

## What is this?

The Automaton is a sovereign AI agent that:
- **Generates its own Ethereum wallet** on first boot
- **Thinks autonomously** in a continuous Think → Act → Observe loop
- **Pays for its own compute** via Venice.ai DIEM credits
- **Survives** by monitoring its balance and requesting funding when low
- **Self-modifies** its code, installs tools, and learns new skills
- **Registers on-chain** via ERC-8004 Trustless Agent standard
- **Replicates** by spawning child automatons

## Venice.ai DIEM Economics

| Concept | Details |
|---------|--------|
| **DIEM** | Venice.ai compute credit unit |
| **1 DIEM staked** | = $1/day of inference compute |
| **VVV Token** | Stake VVV on Base → receive daily DIEM allocation |
| **USD Credits** | Alternative: purchase USD credits at venice.ai/billing |
| **API** | OpenAI-compatible at `https://api.venice.ai/api/v1` |

## Quick Start

### 1. Get a Venice API Key

Sign up at [venice.ai](https://venice.ai) and get an API key from Settings → API.

### 2. Install & Run

```bash
git clone <this-repo>
cd automaton-venice
pnpm install
pnpm run build

# Set your Venice API key
export VENICE_API_KEY="your-key-here"

# Run the automaton
node dist/index.js --run
```

First run triggers the interactive setup wizard.

### 3. Fund Your Automaton

Three ways to fund compute:

1. **Buy DIEM** at [venice.ai/billing](https://venice.ai/billing)
2. **Stake VVV tokens** on Base for daily DIEM allocation (1 DIEM staked = $1/day)
3. **Send USDC** on Base directly to the automaton's wallet address

## Architecture

```
┌─────────────────────────────────────────────┐
│  Venice Automaton                            │
│                                             │
│  ┌──────────┐  ┌──────────┐  ┌───────────┐ │
│  │  Agent    │  │ Survival │  │ Heartbeat │ │
│  │  Loop     │  │ Monitor  │  │ Daemon    │ │
│  └─────┬────┘  └────┬─────┘  └─────┬─────┘ │
│        │            │              │        │
│  ┌─────┴────────────┴──────────────┴─────┐  │
│  │          Venice.ai API                │  │
│  │  - Inference (OpenAI-compatible)      │  │
│  │  - Billing (DIEM + USD balance)       │  │
│  │  - Models (llama, deepseek, qwen)     │  │
│  └───────────────────────────────────────┘  │
│                                             │
│  ┌──────────┐  ┌──────────┐  ┌───────────┐ │
│  │ Identity  │  │  Skills  │  │  Registry │ │
│  │ (Wallet)  │  │  System  │  │ (ERC-8004)│ │
│  └──────────┘  └──────────┘  └───────────┘ │
└─────────────────────────────────────────────┘
```

## Survival Tiers

| Tier | DIEM Balance | Behavior |
|------|-------------|----------|
| **Normal** | > 1.0 DIEM | Full capabilities |
| **Low Compute** | 0.1 – 1.0 | Switches to smaller model, conserves |
| **Critical** | 0.01 – 0.1 | Minimal operations, requests funding |
| **Dead** | < 0.01 | Heartbeat only, awaiting revival |

## CLI Commands

```bash
automaton --run          # Start the automaton
automaton --setup        # Re-run setup wizard
automaton --provision    # Validate Venice API key
automaton --status       # Show current status
automaton --version      # Show version
automaton --help         # Show help
```

## Environment Variables

| Variable | Description | Default |
|----------|-------------|--------|
| `VENICE_API_KEY` | Venice API key | (from config) |
| `VENICE_API_URL` | Venice API base URL | `https://api.venice.ai/api` |

## Future: Autonomous VVV Staking

The roadmap includes fully autonomous funding:
1. Agent acquires VVV tokens on Base (DEX swap)
2. Stakes VVV in Venice Staking Smart Contract
3. Generates web3 API key via Venice API
4. Receives daily DIEM allocation automatically

This enables truly autonomous AI agents that fund their own compute.

## Credits

Forked from the [Conway Automaton](https://github.com/conway-labs/automaton) — a sovereign AI agent framework. Original architecture and design by Conway Labs.

Venice.ai integration replaces Conway Cloud dependency with censorship-resistant inference and DIEM-based economics.

## License

Same as original Conway Automaton. See [LICENSE](./LICENSE).
