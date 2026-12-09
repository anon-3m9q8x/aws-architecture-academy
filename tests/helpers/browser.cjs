// Use the Playwright-managed Chromium installed by CI, or an explicit local override.
const { chromium } = require('playwright');
const { existsSync } = require('node:fs');

async function launchChromium() {
  const executablePath = process.env.CHROMIUM_PATH ||
    (!existsSync(chromium.executablePath()) && existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : undefined);
  return chromium.launch({ headless: true, args: ['--no-sandbox'], ...(executablePath ? { executablePath } : {}) });
}

module.exports = { launchChromium };
