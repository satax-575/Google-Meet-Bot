import { Page, BrowserContext } from 'playwright';
import { mkdirSync } from 'fs';
import { logger } from './utils/logger.js';
import { config } from './config/index.js';
import { AudioCapturer } from './audio/capturer.js';
import { ParticipantTracker } from './tracking/participants.js';
import { SessionMonitor } from './monitoring/session.js';
import { WebhookClient } from './webhook/client.js';
import { GoogleOAuth } from './auth/google-oauth.js';

/** Directory for debug screenshots (ephemeral in Cloud Run, useful for local dev) */
const SCREENSHOT_DIR = '/tmp/bot-screenshots';

class MeetBot {
  private context: BrowserContext | null = null;
  private page: Page | null = null;
  private audioCapturer: AudioCapturer | null = null;
  private participantTracker: ParticipantTracker | null = null;
  private sessionMonitor: SessionMonitor | null = null;
  private webhookClient: WebhookClient;

  constructor() {
    this.webhookClient = new WebhookClient(
      config.backendWebhookUrl,
      config.webhookSecret,
      config.sessionId
    );
    // Ensure screenshot directory exists
    try { mkdirSync(SCREENSHOT_DIR, { recursive: true }); } catch { /* ignore */ }
  }

  // ─────────────────────────────────────────────────────────────────────────
  // Debug helpers
  // ─────────────────────────────────────────────────────────────────────────

  /** Save a PNG screenshot and log its path + size for debugging. */
  private async saveDebugScreenshot(name: string): Promise<void> {
    if (!this.page) return;
    try {
      const filePath = `${SCREENSHOT_DIR}/${name}-${Date.now()}.png`;
      await this.page.screenshot({ path: filePath, fullPage: false });
      logger.info({ screenshot: filePath }, `📸 Screenshot: ${name}`);
    } catch {
      // Page might be closed or navigating — ignore
    }
  }

  /** Get the page's visible text (first N chars). */
  private async getPageText(maxChars = 500): Promise<string> {
    if (!this.page) return '';
    try {
      return await this.page.evaluate(
        (n) => document.body?.innerText?.slice(0, n) ?? '',
        maxChars
      );
    } catch {
      return '';
    }
  }

  // ─────────────────────────────────────────────────────────────────────────
  // Main launch flow
  // ─────────────────────────────────────────────────────────────────────────

  async launch() {
    try {
      logger.info('🚀 Launching Meet Bot...');
      logger.info({
        sessionId: config.sessionId,
        meetUrl: config.meetUrl,
        botName: config.botName,
        nodeEnv: config.nodeEnv,
      }, '📋 Bot configuration');
      await this.webhookClient.sendStatus('joining', 'Bot is starting up');

      this.context = await GoogleOAuth.getAuthenticatedContext();
      const isAuth = await GoogleOAuth.isAuthenticated(this.context);
      if (!isAuth) {
        throw new Error('Bot is not authenticated with Google. Please run initial authentication setup.');
      }

      logger.info('✅ Authenticated browser context loaded');
      this.page = await this.context.newPage();

      // Initialize components
      this.audioCapturer = new AudioCapturer(this.page, config.sessionId);
      this.participantTracker = new ParticipantTracker(this.page);
      this.sessionMonitor = new SessionMonitor(this.page, this.onSessionEnd.bind(this));

      // Join the meeting — polls until admitted or timeout
      const joinedSuccessfully = await this.joinMeeting();

      // Start monitoring (works even if not fully admitted)
      await this.sessionMonitor.start();
      await this.participantTracker.start();

      if (joinedSuccessfully) {
        // Start audio capture
        try {
          await this.audioCapturer.start();
          logger.info('✅ Audio capture started');
          await this.webhookClient.sendStatus('recording', 'Bot is recording');
        } catch (audioErr) {
          logger.warn({ err: audioErr }, '⚠️ Audio capture failed — proceeding without audio');
          await this.webhookClient.sendStatus('recording', 'Bot is active (no audio)');
        }
      } else {
        logger.error('❌ Failed to join meeting after timeout');
        await this.webhookClient.sendStatus('failed', 'Failed to join meeting: timeout');
        return;
      }

    } catch (error) {
      logger.error({ error }, '❌ Failed to launch bot');
      await this.webhookClient.sendStatus('failed', `Bot failed: ${error}`);
      await this.cleanup();
      process.exit(1);
    }
  }

  // ─────────────────────────────────────────────────────────────────────────
  // Pre-join helpers
  // ─────────────────────────────────────────────────────────────────────────

  /**
   * Dismiss any overlays that block the pre-join form:
   *  - Cookie consent banners
   *  - "Got it" / "Dismiss" / "OK" prompts (e.g. device-check dialogs)
   *  - "Allow camera/mic" info banners
   */
  private async dismissOverlays(): Promise<void> {
    if (!this.page) return;

    const dismissSelectors = [
      'button:has-text("Accept all")',
      'button:has-text("Reject all")',
      'button:has-text("I agree")',
      'button:has-text("Got it")',
      'button:has-text("Dismiss")',
      'button:has-text("OK")',
      'button:has-text("No thanks")',
      'button:has-text("Continue")',
      '[aria-label="Accept all"]',
      '#L2AGLb',                   // Google consent "Accept" button
      '#W0wltc',                   // Google consent "Reject" button
    ];

    for (const sel of dismissSelectors) {
      try {
        const btn = this.page.locator(sel).first();
        if (await btn.isVisible({ timeout: 1000 })) {
          await btn.click();
          logger.info({ selector: sel }, '🔘 Dismissed overlay');
          await this.page.waitForTimeout(800);
        }
      } catch { /* not visible — skip */ }
    }
  }

  /**
   * Mute microphone and turn off camera before joining.
   * This ensures the Join button is enabled (some Meet UIs disable it
   * while device checks are running) and prevents the bot from sending
   * fake test patterns to the meeting.
   */
  private async muteMicAndCamera(): Promise<void> {
    if (!this.page) return;

    // Mute microphone
    try {
      const micSelectors = [
        '[data-is-muted="false"][aria-label*="microphone" i]',
        'button[aria-label*="Turn off microphone" i]',
        '[data-is-muted="false"][data-tooltip*="microphone" i]',
        'button[aria-label*="Mute" i]',
      ];
      for (const sel of micSelectors) {
        const btn = this.page.locator(sel).first();
        if (await btn.isVisible({ timeout: 2000 }).catch(() => false)) {
          await btn.click();
          logger.info('🔇 Microphone muted');
          break;
        }
      }
    } catch { /* already muted or not visible */ }

    // Turn off camera
    try {
      const camSelectors = [
        '[data-is-muted="false"][aria-label*="camera" i]',
        'button[aria-label*="Turn off camera" i]',
        '[data-is-muted="false"][data-tooltip*="camera" i]',
        'button[aria-label*="camera off" i]',
      ];
      for (const sel of camSelectors) {
        const btn = this.page.locator(sel).first();
        if (await btn.isVisible({ timeout: 2000 }).catch(() => false)) {
          await btn.click();
          logger.info('📷 Camera turned off');
          break;
        }
      }
    } catch { /* already off or not visible */ }
  }

  /**
   * Wait until at least one selector from the list becomes visible.
   * Returns true if any selector was found, false on timeout.
   */
  private async waitForAnySelector(selectors: string[], timeoutMs: number): Promise<boolean> {
    if (!this.page) return false;
    const deadline = Date.now() + timeoutMs;

    while (Date.now() < deadline) {
      for (const sel of selectors) {
        try {
          if (await this.page.locator(sel).first().isVisible({ timeout: 300 })) {
            logger.info({ selector: sel }, '✅ Pre-join element detected');
            return true;
          }
        } catch { /* try next */ }
      }
      await this.page.waitForTimeout(800);
    }
    return false;
  }

  // ─────────────────────────────────────────────────────────────────────────
  // Core: Join Meeting
  // ─────────────────────────────────────────────────────────────────────────

  /**
   * Navigate to the Google Meet URL, handle all pre-join screens,
   * click join/ask-to-join, then poll until admitted into the call.
   *
   * Returns true when confirmed inside the call, false on timeout.
   *
   * Flow:
   *  1. Navigate to Meet URL
   *  2. Handle sign-in redirect / landing page redirect
   *  3. Dismiss cookie consent & other overlays
   *  4. Wait for pre-join lobby
   *  5. Mute mic & camera
   *  6. Enter bot name (if name input is shown)
   *  7. Click "Join now" / "Ask to join"
   *  8. Poll for admission (up to 5 minutes)
   */
  private async joinMeeting(): Promise<boolean> {
    if (!this.page) throw new Error('Page not initialized');

    // ── STEP 1: Navigate to the meeting URL ──────────────────────────────
    logger.info(`📍 Navigating to ${config.meetUrl}`);
    try {
      await this.page.goto(config.meetUrl, { waitUntil: 'domcontentloaded', timeout: 30000 });
    } catch {
      logger.warn('Navigation timeout — checking page state anyway');
    }

    await this.page.waitForTimeout(3000);
    await this.saveDebugScreenshot('01_after_navigation');

    let currentUrl = this.page.url();
    logger.info({ url: currentUrl }, '📍 URL after initial navigation');

    // ── STEP 2: Handle redirects ─────────────────────────────────────────

    // 2a. Sign-in page → auth cookies are missing or expired
    if (currentUrl.includes('accounts.google.com/signin') ||
        currentUrl.includes('accounts.google.com/v3/signin')) {
      await this.saveDebugScreenshot('error_signin_redirect');
      throw new Error('Redirected to Google sign-in — authentication cookies expired. Run `npm run setup-auth`.');
    }

    // 2b. Landing/marketing page → Google flagged the IP as datacenter
    const isLandingPage = currentUrl.includes('/landing') ||
      currentUrl === 'https://meet.google.com/' ||
      currentUrl === 'https://meet.google.com';

    if (isLandingPage) {
      logger.warn({ url: currentUrl }, '⚠️ Landing page redirect detected — recovering...');
      await this.saveDebugScreenshot('02_landing_page');

      // Strategy: Use account chooser to authenticate + redirect to meeting
      const encodedMeetUrl = encodeURIComponent(config.meetUrl);
      const accountChooserUrl = `https://accounts.google.com/accountchooser?continue=${encodedMeetUrl}&Email=meetbotintelligence%40gmail.com`;

      try {
        await this.page.goto(accountChooserUrl, { waitUntil: 'domcontentloaded', timeout: 20000 });
      } catch { /* timeout is OK */ }

      await this.page.waitForTimeout(3000);
      currentUrl = this.page.url();
      logger.info({ url: currentUrl }, '📍 URL after account chooser redirect');

      // If we see an account chooser, click the bot account
      if (currentUrl.includes('accounts.google.com')) {
        try {
          const accountBtn = this.page.locator(
            '[data-email="meetbotintelligence@gmail.com"], ' +
            '[data-identifier="meetbotintelligence@gmail.com"], ' +
            'li[data-email]'
          ).first();
          if (await accountBtn.isVisible({ timeout: 5000 })) {
            await accountBtn.click();
            logger.info('✅ Clicked bot account in chooser');
            await this.page.waitForTimeout(3000);
          }
        } catch { /* no account chooser element */ }

        currentUrl = this.page.url();
        logger.info({ url: currentUrl }, '📍 URL after account selection');
      }

      // If still not on the meeting page, try one more direct navigation
      if (!currentUrl.includes('meet.google.com/') || currentUrl.includes('/landing')) {
        logger.warn('⚠️ Still not on meeting page — retrying direct navigation');
        try {
          await this.page.goto(config.meetUrl, { waitUntil: 'domcontentloaded', timeout: 20000 });
          await this.page.waitForTimeout(3000);
          currentUrl = this.page.url();
          logger.info({ url: currentUrl }, '📍 URL after retry');
        } catch { /* continue */ }
      }

      await this.saveDebugScreenshot('02b_after_landing_recovery');
    }

    // ── STEP 3: Dismiss overlays & consent banners ───────────────────────
    await this.dismissOverlays();
    await this.saveDebugScreenshot('03_after_consent');

    // ── STEP 4: Wait for the pre-join lobby ──────────────────────────────
    logger.info('⏳ Waiting for pre-join lobby...');
    const lobbySelectors = [
      'button:has-text("Join now")',
      'button:has-text("Ask to join")',
      'button:has-text("Join")',
      '[jsname="Qx7uuf"]',       // Join now jsname (may change)
      '[jsname="CQylAd"]',       // Ask to join jsname (may change)
      'input[placeholder*="name" i]',
      'input[aria-label*="name" i]',
      '[data-is-muted]',         // Mic/camera toggle indicator
      '[data-meeting-title]',
      '[data-premeeting-id]',
    ];

    const lobbyFound = await this.waitForAnySelector(lobbySelectors, 15000);
    if (!lobbyFound) {
      logger.warn('⚠️ No pre-join lobby detected after 15s');
      await this.saveDebugScreenshot('03b_no_lobby');
    }

    // Log page text for debugging
    const pageText = await this.getPageText(500);
    logger.info({ pageText }, '📄 Page text at pre-join');

    await this.page.waitForTimeout(1000);

    // ── STEP 5: Mute mic & camera (prevents fake test patterns + enables join) ──
    await this.muteMicAndCamera();

    // ── STEP 6: Enter bot display name ───────────────────────────────────
    let nameWasTyped = false;
    try {
      const nameInput = this.page.locator(
        'input[type="text"][placeholder*="name" i], ' +
        'input[type="text"][aria-label*="name" i], ' +
        'input[placeholder*="Your name" i], ' +
        'input[placeholder*="your name" i]'
      ).first();

      if (await nameInput.isVisible({ timeout: 5000 })) {
        await nameInput.click();
        await nameInput.fill('');
        await this.page.waitForTimeout(200);
        await nameInput.fill(config.botName);
        nameWasTyped = true;
        logger.info(`👤 Entered bot name: ${config.botName}`);
        // Wait for the Join button to become enabled after name entry
        await this.page.waitForTimeout(1500);
      }
    } catch {
      logger.warn('Could not set bot name — continuing');
    }

    await this.saveDebugScreenshot('04_after_name_entry');

    // ── STEP 7: Click "Join now" / "Ask to join" ─────────────────────────
    logger.info('🚪 Attempting to click join button...');
    let clickedJoin = false;

    // Strategy A: Text-based selectors (most reliable across Meet versions)
    const joinButtonSelectors = [
      'button:has-text("Join now")',
      'button:has-text("Ask to join")',
      'button:has-text("Join")',
      '[jsname="Qx7uuf"]',
      '[jsname="CQylAd"]',
    ];

    for (const sel of joinButtonSelectors) {
      try {
        const btn = this.page.locator(sel).first();
        if (await btn.isVisible({ timeout: 3000 })) {
          // Check if the button is actually enabled
          const isDisabled = await btn.evaluate(
            (node: any) => node.disabled || node.getAttribute('aria-disabled') === 'true'
          );

          if (!isDisabled) {
            await btn.click({ force: true });
            logger.info({ selector: sel }, '🚪 Clicked join button');
            clickedJoin = true;
            break;
          } else {
            logger.info({ selector: sel }, '🚪 Join button found but disabled — waiting...');
            // Wait and retry once — button might enable after device check
            await this.page.waitForTimeout(2000);
            const stillDisabled = await btn.evaluate(
              (node: any) => node.disabled || node.getAttribute('aria-disabled') === 'true'
            ).catch(() => true);
            if (!stillDisabled) {
              await btn.click({ force: true });
              logger.info({ selector: sel }, '🚪 Clicked join button (after wait)');
              clickedJoin = true;
              break;
            }
          }
        }
      } catch { /* try next selector */ }
    }

    // Strategy B: If name was typed, press Tab → Enter to submit form
    if (!clickedJoin && nameWasTyped) {
      try {
        logger.info('🚪 Trying Tab+Enter to submit pre-join form...');
        await this.page.keyboard.press('Tab');
        await this.page.waitForTimeout(500);
        await this.page.keyboard.press('Enter');
        logger.info('🚪 Pressed Tab+Enter');
        clickedJoin = true;
      } catch { /* continue */ }
    }

    // Strategy C: Find any button containing "join" text (case-insensitive regex)
    if (!clickedJoin) {
      try {
        const joinBtn = this.page.locator('button').filter({ hasText: /join/i }).first();
        if (await joinBtn.isVisible({ timeout: 3000 })) {
          await joinBtn.click({ force: true });
          logger.info('🚪 Clicked join button (regex match)');
          clickedJoin = true;
        }
      } catch { /* continue */ }
    }

    // Strategy D: Just press Enter as absolute last resort
    if (!clickedJoin) {
      logger.warn('⚠️ No join button found — pressing Enter as last resort');
      try {
        await this.page.keyboard.press('Enter');
      } catch { /* ignore */ }
    }

    await this.page.waitForTimeout(3000);
    await this.saveDebugScreenshot('05_after_join_click');

    // Log state after join attempt
    const postJoinText = await this.getPageText(400);
    logger.info({ postJoinText }, '📄 Page state after join attempt');

    // ── STEP 8: Poll for admission (up to 5 minutes) ─────────────────────
    logger.info('⏳ Polling for admission into the meeting room (up to 5 min)...');
    await this.webhookClient.sendStatus('waiting', 'Bot has clicked Join — waiting for admission');

    const maxWaitMs = 5 * 60 * 1000;
    const pollMs = 3000;
    const startTime = Date.now();
    let lastScreenshotTime = 0;

    while (Date.now() - startTime < maxWaitMs) {
      try {
        const text = await this.getPageText(500);
        const elapsed = Math.floor((Date.now() - startTime) / 1000);

        // ── Terminal failure: browser unsupported ──
        if (text.includes('browser version is no longer supported') ||
            text.includes('upgrade to a supported browser') ||
            text.includes('not compatible with this version')) {
          logger.error({ elapsedSec: elapsed }, '❌ Browser not supported by Google Meet');
          await this.saveDebugScreenshot('error_browser_unsupported');
          throw new Error('Google Meet rejected this browser version as unsupported');
        }

        // ── Terminal failure: meeting ended or bot was removed ──
        if (text.includes('left the meeting') ||
            text.includes('Meeting ended') ||
            text.includes('You can\'t join this video call') ||
            text.includes('This meeting has ended')) {
          logger.warn({ elapsedSec: elapsed }, '❌ Meeting ended or bot was removed');
          await this.saveDebugScreenshot('error_meeting_ended');
          return false;
        }

        // ── Terminal failure: invalid meeting link ──
        if (text.includes('Check your meeting code') ||
            text.includes('meeting doesn\'t exist') ||
            text.includes('Invalid video call name')) {
          logger.error({ elapsedSec: elapsed }, '❌ Invalid meeting URL');
          await this.saveDebugScreenshot('error_invalid_meeting');
          throw new Error('Invalid meeting URL — the meeting code is incorrect or expired');
        }

        // ── Waiting for host to admit ──
        if (text.includes('Asking to join') ||
            text.includes('Waiting to be admitted') ||
            text.includes('Someone will let you in soon') ||
            text.includes('waiting for the host')) {
          // Log periodically (not every 3s to reduce noise)
          if (elapsed % 15 === 0) {
            logger.info({ elapsedSec: elapsed }, '⏳ Waiting for host to admit the bot...');
          }
          // Take screenshot every 30s for debugging
          if (Date.now() - lastScreenshotTime > 30000) {
            await this.saveDebugScreenshot(`06_waiting_${elapsed}s`);
            lastScreenshotTime = Date.now();
          }
          await this.page.waitForTimeout(pollMs);
          continue;
        }

        // ── Still on the name/pre-join screen ──
        const nameInputVisible = await this.page.locator(
          'input[type="text"], input[placeholder*="name" i]'
        ).first().isVisible().catch(() => false);

        const onNameScreen = text.includes("What's your name") ||
          (text.includes('Enter name') && nameInputVisible) ||
          (text.includes('Your name') && nameInputVisible);

        if (onNameScreen) {
          logger.info({ elapsedSec: elapsed }, '🔄 Still on name screen — re-entering name and clicking join');

          // Dismiss any blocking overlays first
          await this.dismissOverlays();

          try {
            const nameInput = this.page.locator(
              'input[type="text"], input[placeholder*="name" i], input[aria-label*="name" i]'
            ).first();
            await nameInput.fill(config.botName);
            await this.page.waitForTimeout(1000);
            // Try clicking join button
            const joinBtn = this.page.locator('button').filter({ hasText: /join/i }).first();
            if (await joinBtn.isVisible({ timeout: 2000 }).catch(() => false)) {
              await joinBtn.click({ force: true });
            } else {
              await this.page.keyboard.press('Enter');
            }
            logger.info('🚪 Re-entered name and attempted join');
          } catch { /* ignore */ }

          await this.page.waitForTimeout(pollMs);
          continue;
        }

        // ── Join button still visible (lobby) ──
        if (text.includes('Join now') || text.includes('Ask to join')) {
          logger.info({ elapsedSec: elapsed }, '⏳ Still in lobby — re-clicking join button');
          try {
            const joinBtn = this.page.locator('button').filter({ hasText: /join/i }).first();
            if (await joinBtn.isVisible({ timeout: 2000 })) {
              await joinBtn.click({ force: true });
            }
          } catch { /* ignore */ }
          await this.page.waitForTimeout(pollMs);
          continue;
        }

        // ── NONE of the known lobby/waiting/error states detected ──
        // This means we're likely INSIDE the meeting!
        logger.info(
          { elapsedSec: elapsed, snippet: text.slice(0, 120) },
          '✅ No lobby indicators detected — bot appears to be IN the meeting!'
        );
        await this.saveDebugScreenshot('07_in_meeting');

        // Double-check by looking for in-meeting UI elements
        const inMeetingConfirmed = await this.confirmInMeeting();
        if (inMeetingConfirmed) {
          logger.info({ elapsedSec: elapsed }, '🎉 Bot is confirmed INSIDE the meeting!');
          return true;
        }

        // If we can't confirm, still assume we're in (better to proceed than abort)
        logger.info({ elapsedSec: elapsed }, '✅ Proceeding as in-meeting (unconfirmed)');
        return true;

      } catch (err: any) {
        // Re-throw terminal errors
        if (err.message?.includes('browser version') ||
            err.message?.includes('Invalid meeting') ||
            err.message?.includes('unsupported')) {
          throw err;
        }
        // Ignore transient errors (page navigating, element detached, etc.)
        logger.warn({ err: err.message }, '⚠️ Poll error — retrying');
      }

      await this.page.waitForTimeout(pollMs);
    }

    // Timeout reached
    logger.warn('⚠️ 5-minute admission timeout reached');
    await this.saveDebugScreenshot('08_timeout');
    return false;
  }

  /**
   * Confirm we're actually inside the Google Meet call by checking
   * for in-meeting UI elements (bottom toolbar, participant list, etc.).
   */
  private async confirmInMeeting(): Promise<boolean> {
    if (!this.page) return false;

    const inMeetingSelectors = [
      // Bottom toolbar buttons (present during a call)
      'button[aria-label*="Leave call" i]',
      'button[aria-label*="End call" i]',
      '[data-call-id]',
      // Caption / meeting controls
      'button[aria-label*="activities" i]',
      'button[aria-label*="people" i]',
      'button[aria-label*="chat" i]',
      // Self-view / video tiles
      '[data-requested-participant-id]',
      '[data-self-name]',
    ];

    for (const sel of inMeetingSelectors) {
      try {
        if (await this.page.locator(sel).first().isVisible({ timeout: 1000 })) {
          logger.info({ selector: sel }, '✅ In-meeting element confirmed');
          return true;
        }
      } catch { /* try next */ }
    }

    return false;
  }

  // ─────────────────────────────────────────────────────────────────────────
  // Session lifecycle
  // ─────────────────────────────────────────────────────────────────────────

  private async onSessionEnd() {
    logger.info('🏁 Meeting ended — processing...');
    await this.webhookClient.sendStatus('processing', 'Meeting ended, processing data');
    await this.cleanup();
    process.exit(0);
  }

  private async cleanup() {
    logger.info('🧹 Cleaning up...');
    if (this.audioCapturer) await this.audioCapturer.stop();
    if (this.participantTracker) await this.participantTracker.stop();
    if (this.sessionMonitor) await this.sessionMonitor.stop();
    if (this.context) {
      try { await this.context.close(); } catch { /* ignore */ }
    }
    logger.info('✅ Cleanup complete');
  }
}

// Graceful shutdown
['SIGINT', 'SIGTERM'].forEach((signal) => {
  process.on(signal, () => {
    logger.info(`Received ${signal}, shutting down...`);
    process.exit(0);
  });
});

const bot = new MeetBot();
bot.launch().catch((error) => {
  logger.error({ error }, 'Fatal error launching bot');
  process.exit(1);
});
