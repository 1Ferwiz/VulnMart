import { chromium } from 'playwright';
// On a normal machine, `npx playwright install chromium` provides the browser and no path is
// needed. VM_CHROME can point at an already-installed Chrome/Chromium binary if preferred.
export function launchChromium() {
  const executablePath = process.env.VM_CHROME || undefined;
  return chromium.launch({ executablePath, args: ['--no-sandbox'] });
}
