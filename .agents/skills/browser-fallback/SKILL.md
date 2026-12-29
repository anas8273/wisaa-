---
name: browser-fallback
description: Automatic non-blocking browser fallback policy for Wisaa agents and Chrome CDP verification scripts across local machines (Antigravity App, CLI, IDE, Remote Control) and cloud Remote Agents. Use whenever a browser tool fails, cannot launch headless Chrome, or needs to reuse the user's running Chrome/Edge browser.
---

# Wisaa Browser Fallback Policy (عدم توقف الوكلاء عند تعذر المتصفح)

Use this ordered fallback chain whenever a task needs a browser so agents keep working smoothly without getting stuck on hardcoded OS paths or a single browser backend.

## 1. Local Machine Sessions (Antigravity App / CLI / IDE / Remote Control)

1. **Primary (Antigravity App):** Use the App's built-in side-panel browser first (supports parallel tabs, persistent cookies per account, and interactive Take Control / Hand Back).
2. **Fallback 1 (User's Local Chrome via `/browser`):** If the built-in browser is unavailable or the task requires the user's already-signed-in local Chrome session:
   - Ensure Google Chrome (v144+) has `chrome://inspect/#remote-debugging` enabled (**Allow remote debugging for this browser instance**).
   - Delegate through `/browser` (Chrome DevTools MCP) and run **one Chrome browser subagent at a time** so tabs do not conflict.
   - If login, MFA, CAPTCHA, or payment appears, pause and ask the user to take over directly, then resume.
3. **Fallback 2 (Wisaa CDP Verification Scripts):** All Wisaa browser scripts use `project/scripts/lib/wisaa-browser-cdp.mjs`:
   - Auto-discovers Chrome, Edge, Chromium, or Brave on Windows, macOS, and Linux (honoring `WISAA_BROWSER_BIN`, `CHROME_BIN`, or `NAFES_CHROME_PATH` if set).
   - Default mode spawns an isolated headless instance; if spawn fails for any reason, it **automatically falls back** to an already-running local browser via CDP (`WISAA_CDP_URL`, `CHROME_CDP_URL`, `http://127.0.0.1:9222`, or `http://127.0.0.1:9223`), opens a **dedicated tab**, and closes **only that tab** on cleanup (never terminating the user's browser).
   - To prefer the user's already-running browser **first**, set `WISAA_USE_USER_BROWSER=1` (or `WISAA_CDP_URL=http://127.0.0.1:9222`).
   - On Windows, the user can run `powershell -ExecutionPolicy Bypass -File project/scripts/enable-user-browser.ps1` once to launch a persistent local Chrome/Edge CDP browser on `127.0.0.1:9222`.

## 2. Cloud Remote Agent Sessions (Isolated Linux VM)

Cloud Remote Agents run in an isolated Linux VM and **cannot** attach to Chrome on the user's personal computer or share another conversation's browser. To avoid stalling:

1. **Public pages & local VM dev servers (`localhost`):** Use the `browser` subagent, `chrome-devtools-plugin` MCP, or Wisaa CDP scripts (`node scripts/check-wisaa-browser-e2e.mjs`, `node scripts/capture-wisaa-visual.mjs`) — `wisaa-browser-cdp.mjs` automatically discovers `/usr/bin/google-chrome` and retries with `--no-sandbox --disable-dev-shm-usage` if the container sandbox blocks default launch.
2. **Authenticated external services:** Prefer connected OAuth plugins (`github`, `gdrive`), CLI tools (`gh`, `wrangler`), or API tokens rather than browser sign-in.
3. **Hard interactive-login / CAPTCHA walls:** Never stall in a loop and never try to bypass sandbox boundaries or CAPTCHAs. Clearly report the block and guide the user to run that specific browser step in a local **Antigravity App (`This Computer`)** session with **Remote Control** enabled.
