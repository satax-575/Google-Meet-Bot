/**
 * One-time authentication setup for the bot — MANUAL BROWSER MODE
 *
 * This opens a real visible Chrome window.
 * YOU sign in to Google manually (handles 2FA, phone prompts, etc.)
 * Then press ENTER in this terminal when done.
 * The session is automatically uploaded to GCS for the Cloud Run bot to use.
 *
 * Usage:
 *   cd apps/bot
 *   npx tsx scripts/setup-auth.ts
 */

import { chromium } from 'playwright';
import { execSync } from 'child_process';
import { existsSync, mkdirSync } from 'fs';
import * as path from 'path';
import * as readline from 'readline';
import * as os from 'os';

// Use a Windows-friendly temp path for the auth profile
const AUTH_DIR = process.env.PLAYWRIGHT_AUTH_DIR
  || path.join(os.tmpdir(), 'playwright-google-auth');

const GCS_BUCKET = 'meet-bot-auth-data';
const GCP_PROJECT = 'meet-bot-app';

const rl = readline.createInterface({ input: process.stdin, output: process.stdout });

function waitForEnter(prompt: string): Promise<void> {
  return new Promise((resolve) => {
    rl.question(prompt, () => resolve());
  });
}

async function syncToGCS() {
  console.log(`\n📤 Uploading auth profile to GCS (gs://${GCS_BUCKET})...`);
  try {
    // rsync-style upload: delete remote files not present locally
    execSync(
      `gcloud storage rsync "${AUTH_DIR}" gs://${GCS_BUCKET} --recursive --delete-unmatched-destination-objects --project=${GCP_PROJECT}`,
      { stdio: 'inherit' }
    );
    console.log('✅ Auth profile uploaded to GCS successfully!');
  } catch (err) {
    console.error('❌ Failed to sync to GCS:', err);
    console.log(`\nYou can try manually running:\n  gcloud storage rsync "${AUTH_DIR}" gs://${GCS_BUCKET} --recursive --project=${GCP_PROJECT}`);
  }
}

async function main() {
  console.log('═══════════════════════════════════════════════════════');
  console.log('   🤖  Meet Bot — Google Authentication Setup           ');
  console.log('═══════════════════════════════════════════════════════\n');

  // Ensure auth directory exists
  if (!existsSync(AUTH_DIR)) {
    mkdirSync(AUTH_DIR, { recursive: true });
    console.log(`📁 Created auth directory: ${AUTH_DIR}`);
  } else {
    console.log(`📁 Auth directory: ${AUTH_DIR}`);
  }

  console.log('\n📋 INSTRUCTIONS:');
  console.log('1. A Chrome browser window will open in VISIBLE mode');
  console.log('2. Google Meet will load — sign in with: meetbotintelligence@gmail.com');
  console.log('3. Complete any 2FA or phone verification prompts');
  console.log('4. Once you are ON the Google Meet homepage (signed in), come back HERE');
  console.log('5. Press ENTER in this terminal to save the session\n');

  await waitForEnter('Press ENTER to open the browser...');

  console.log('\n🚀 Opening Chrome browser — SIGN IN MANUALLY...\n');

  // Launch a VISIBLE (headful) browser with persistent profile
  const browser = await chromium.launchPersistentContext(AUTH_DIR, {
    headless: false, // MUST be visible for manual sign-in
    args: [
      '--no-sandbox',
      '--disable-blink-features=AutomationControlled',
      '--disable-dev-shm-usage',
    ],
    viewport: { width: 1280, height: 800 },
    userAgent:
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/135.0.0.0 Safari/537.36',
    ignoreDefaultArgs: ['--enable-automation'],
  });

  // Navigate to Google Meet
  const page = await browser.newPage();
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'webdriver', { get: () => false });
  });

  try {
    await page.goto('https://meet.google.com', { waitUntil: 'domcontentloaded', timeout: 30000 });
  } catch {
    // If navigation times out thats fine — browser is open
  }

  console.log(
    '👆 Chrome is open! Sign in with meetbotintelligence@gmail.com\n' +
    '   Complete any phone/2FA verification as needed.\n' +
    '   When you see the Google Meet homepage (the green "New meeting" button), come back here.\n'
  );

  await waitForEnter('✅ Signed in? Press ENTER here to save the session and close the browser...');

  // Check if authenticated by looking at current URL
  try {
    const url = page.url();
    const isSignInPage = await page.locator('input[type="email"]').isVisible().catch(() => false);
    if (isSignInPage) {
      console.log('\n⚠️  Warning: Looks like you may still be on the sign-in page.');
      console.log('   The session will still be saved — you can re-run if needed.\n');
    } else {
      console.log(`\n✅ Looks good! Current page: ${url}`);
    }
  } catch { /* ignore */ }

  await browser.close();
  console.log('\n🔒 Browser closed. Saving session...');

  // Sync profile to GCS
  await syncToGCS();

  console.log('\n═══════════════════════════════════════════════════════');
  console.log('✅ SETUP COMPLETE!');
  console.log('   The bot can now join Google Meet meetings.');
  console.log('   Go to https://meet-bot-app.web.app and create a session!');
  console.log('═══════════════════════════════════════════════════════\n');

  rl.close();
}

main().catch((err) => {
  console.error('Fatal error:', err);
  rl.close();
  process.exit(1);
});
