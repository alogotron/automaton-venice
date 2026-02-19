# Security Policy

## Sensitive Files

### ⚠️ wallet.json
The file `.automaton/wallet.json` contains **private keys** that control on-chain funds. 
**NEVER** commit this file to version control. It is already listed in `.gitignore`, but always verify before pushing.

### ⚠️ .automaton/ directory
The `.automaton/` directory contains runtime state including:
- `wallet.json` – private keys
- `config.json` – may contain API keys
- `automaton.json` – agent identity and configuration
- `state.db` – operational state database

This entire directory **must never** be committed to a repository.

## API Keys

- **Never** hardcode API keys in source code
- Use environment variables for API keys in production (see `.env.example`)
- The Venice API key should be set via `VENICE_API_KEY` environment variable
- Rotate keys immediately if you suspect exposure

## Environment Variables

Copy `.env.example` to `.env` and fill in your values:
```bash
cp .env.example .env
# Edit .env with your actual keys
```

Never commit `.env` files (they are gitignored).

## Reporting Security Issues

If you discover a security vulnerability in this project:

1. **Do NOT** open a public GitHub issue
2. Email the maintainers directly with details of the vulnerability
3. Include steps to reproduce if possible
4. Allow reasonable time for a fix before public disclosure

We take security seriously and will respond promptly to verified reports.
