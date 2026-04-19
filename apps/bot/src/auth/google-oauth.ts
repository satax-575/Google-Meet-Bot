import { chromium, BrowserContext } from 'playwright';
import { mkdirSync, cpSync, existsSync } from 'fs';
import { logger } from '../utils/logger.js';

// ── Auth directory resolution ───────────────────────────────────────────────
// Priority:
//  1. GCS_AUTH_BUCKET — downloads cookies from GCS on startup (production)
//  2. PLAYWRIGHT_AUTH_DIR — local directory with pre-existing cookies (dev/test)
const GCS_AUTH_BUCKET = process.env.GCS_AUTH_BUCKET || '';
const GCS_AUTH_DIR = process.env.PLAYWRIGHT_AUTH_DIR || '/tmp/playwright-google-auth';
// Local Chrome profile dir (Chrome writes cache here — stays in local tmpfs)
const LOCAL_PROFILE_DIR = '/tmp/chrome-profile';

/** Auth-critical subdirectories/files to copy from auth dir → local profile */
const AUTH_FILES_TO_COPY = [
  'Default/Network',            // Cookies
  'Default/Local Storage',      // localStorage (keeps sign-in state)
  'Default/Session Storage',
  'Default/Login Data',
  'Default/Login Data For Account',
  'Default/Preferences',
  'Default/Secure Preferences',
  'Local State',
];

// ── Comprehensive stealth init script ───────────────────────────────────────
// This runs in the BROWSER context (not Node.js) before every page load.
// It patches all the signals Google uses to detect automation/headless Chrome.
const STEALTH_INIT_SCRIPT = `
(() => {
  // 1. Hide webdriver flag (most basic detection)
  Object.defineProperty(navigator, 'webdriver', { get: () => undefined });

  // 2. Provide Chrome runtime object (missing in automation mode)
  if (!window.chrome) {
    Object.defineProperty(window, 'chrome', {
      value: {
        runtime: {
          connect: function() {},
          sendMessage: function() {},
          PlatformOs: { MAC: 'mac', WIN: 'win', ANDROID: 'android', CROS: 'cros', LINUX: 'linux', OPENBSD: 'openbsd' },
          PlatformArch: { ARM: 'arm', X86_32: 'x86-32', X86_64: 'x86-64' },
          RequestUpdateCheckStatus: { THROTTLED: 'throttled', NO_UPDATE: 'no_update', UPDATE_AVAILABLE: 'update_available' },
        },
        loadTimes: function() { return {}; },
        csi: function() { return {}; },
      },
      writable: true,
      configurable: true,
    });
  }

  // 3. Fake plugins array (headless Chrome reports 0 plugins — a dead giveaway)
  Object.defineProperty(navigator, 'plugins', {
    get: () => {
      const arr = [
        { name: 'Chrome PDF Plugin', filename: 'internal-pdf-viewer', description: 'Portable Document Format', length: 1 },
        { name: 'Chrome PDF Viewer', filename: 'mhjfbmdgcfjbbpaeojofohoefgiehjai', description: '', length: 1 },
        { name: 'Native Client', filename: 'internal-nacl-plugin', description: '', length: 1 },
      ];
      arr.refresh = function() {};
      return arr;
    },
  });

  // 4. Languages (headless may report empty)
  Object.defineProperty(navigator, 'languages', { get: () => ['en-US', 'en'] });

  // 5. Hardware concurrency (bot detection checks for unusual values)
  Object.defineProperty(navigator, 'hardwareConcurrency', { get: () => 4 });

  // 6. Device memory
  Object.defineProperty(navigator, 'deviceMemory', { get: () => 8 });

  // 7. Override permissions.query to avoid detection via notification permission
  try {
    const origQuery = window.navigator.permissions.query.bind(window.navigator.permissions);
    window.navigator.permissions.query = (params) =>
      params.name === 'notifications'
        ? Promise.resolve({ state: Notification.permission })
        : origQuery(params);
  } catch(e) {}

  // 8. WebGL renderer fingerprint (headless reports "SwiftShader")
  try {
    const getParam = WebGLRenderingContext.prototype.getParameter;
    WebGLRenderingContext.prototype.getParameter = function(param) {
      if (param === 37445) return 'Intel Inc.';           // UNMASKED_VENDOR_WEBGL
      if (param === 37446) return 'Intel Iris OpenGL Engine'; // UNMASKED_RENDERER_WEBGL
      return getParam.call(this, param);
    };
  } catch(e) {}

  // 9. Prevent iframe contentWindow detection
  try {
    const origContentWindow = Object.getOwnPropertyDescriptor(HTMLIFrameElement.prototype, 'contentWindow');
    if (origContentWindow) {
      Object.defineProperty(HTMLIFrameElement.prototype, 'contentWindow', {
        get: function() {
          const result = origContentWindow.get.call(this);
          if (result) {
            try { result.chrome = window.chrome; } catch(e) {}
          }
          return result;
        }
      });
    }
  } catch(e) {}
})();
`;

export class GoogleOAuth {
  /**
   * Download Google auth cookies from GCS → local dir, then launch Chrome.
   * Falls back to PLAYWRIGHT_AUTH_DIR if no GCS bucket is configured.
   *
   * CRITICAL: Chrome is launched in NON-HEADLESS mode.
   * Google Meet blocks headless Chrome from datacenter IPs.
   * The Dockerfile uses xvfb-run to provide a virtual X display,
   * making this appear as a real desktop browser to Google.
   */
  static async getAuthenticatedContext(): Promise<BrowserContext> {
    // 1. Rely on GCSFuse for production auth data
    // if (GCS_AUTH_BUCKET) {
    //   await GoogleOAuth.downloadAuthFromGCS(GCS_AUTH_BUCKET, GCS_AUTH_DIR);
    // } else {
    //   logger.warn({ gcsAuthDir: GCS_AUTH_DIR }, '⚠️ GCS_AUTH_BUCKET not set — using local PLAYWRIGHT_AUTH_DIR');
    // }

    // 2. Create local profile dir (Chrome cache stays local, no GCS writes)
    mkdirSync(LOCAL_PROFILE_DIR, { recursive: true });
    mkdirSync(`${LOCAL_PROFILE_DIR}/Default`, { recursive: true });

    // 3. Copy ONLY auth files from auth dir → local profile
    logger.info({ gcsDir: GCS_AUTH_DIR, localDir: LOCAL_PROFILE_DIR }, '📂 Copying auth files to local Chrome profile');
    let copiedCount = 0;
    for (const relPath of AUTH_FILES_TO_COPY) {
      const src = `${GCS_AUTH_DIR}/${relPath}`;
      const dest = `${LOCAL_PROFILE_DIR}/${relPath}`;
      if (existsSync(src)) {
        try {
          const parentDir = dest.substring(0, dest.lastIndexOf('/'));
          mkdirSync(parentDir, { recursive: true });
          cpSync(src, dest, { recursive: true, force: true });
          copiedCount++;
          logger.info({ copied: relPath }, '✅ Copied auth file');
        } catch (err: any) {
          logger.warn({ err: err.message, relPath }, '⚠️ Failed to copy auth file — continuing');
        }
      } else {
        logger.warn({ missing: src }, '⚠️ Auth file not found — cookies may be missing');
      }
    }
    logger.info({ copiedCount }, `📋 Copied ${copiedCount} auth items to local profile`);

    if (copiedCount === 0) {
      logger.error(
        'No auth files found! Bot cannot authenticate with Google. ' +
        'Run `npm run setup-auth` locally and ensure GCS_AUTH_BUCKET is set.'
      );
    }

    // 4. Launch Chrome — CRITICAL: headless MUST be false
    //    Google Meet detects headless Chrome and blocks it from datacenter IPs.
    //    The container runs xvfb-run (virtual framebuffer) so headless:false works.
    const browser = await chromium.launchPersistentContext(LOCAL_PROFILE_DIR, {
      headless: false, // ← CRITICAL: Must be false — Google detects headless mode
      ignoreDefaultArgs: ['--enable-automation'], // ← Hide "controlled by automation" banner
      args: [
        '--no-sandbox',
        '--disable-setuid-sandbox',
        '--disable-dev-shm-usage',
        '--disable-blink-features=AutomationControlled',
        '--use-fake-ui-for-media-stream',        // Auto-accept camera/mic permission prompts
        '--use-fake-device-for-media-stream',     // Provide fake camera/mic (no real hardware)
        '--disable-extensions',
        '--disable-component-extensions-with-background-pages',
        '--no-first-run',
        '--no-default-browser-check',
        '--disable-background-networking',
        '--disable-sync',
        '--disable-translate',
        '--metrics-recording-only',
        '--safebrowsing-disable-auto-update',
        '--disk-cache-size=0',
        '--media-cache-size=0',
        '--window-size=1280,720',
        '--disable-infobars',
      ],
      viewport: { width: 1280, height: 720 },
      // Updated user agent — must match a recent, real Chrome version
      userAgent:
        'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/135.0.0.0 Safari/537.36',
    });

    // 5. Inject stealth script at the CONTEXT level — applies to ALL pages
    await browser.addInitScript(STEALTH_INIT_SCRIPT);

    logger.info({ dir: LOCAL_PROFILE_DIR }, '✅ Chrome context created (non-headless, stealth enabled)');
    return browser;
  }

  /**
   * Download auth files from a GCS bucket to a local directory.
   * Uses the @google-cloud/storage SDK (already in bot dependencies).
   */
  private static async downloadAuthFromGCS(bucket: string, localDir: string): Promise<void> {
    logger.info({ bucket, localDir }, '⬇️ Downloading auth files from GCS...');
    try {
      // Dynamically import to avoid startup crash if not on GCP
      const { Storage } = await import('@google-cloud/storage');
      const storage = new Storage({ projectId: process.env.GCP_PROJECT_ID });
      const gsBucket = storage.bucket(bucket);

      mkdirSync(localDir, { recursive: true });

      // List all files in the bucket
      const [files] = await gsBucket.getFiles();
      if (files.length === 0) {
        logger.error(
          { bucket },
          '❌ GCS auth bucket is empty! Run `npm run setup-auth` to upload auth cookies.'
        );
        return;
      }

      logger.info({ bucket, fileCount: files.length }, `Found ${files.length} auth files in GCS`);

      // Download each file, preserving directory structure
      await Promise.all(
        files.map(async (file) => {
          const destPath = `${localDir}/${file.name}`;
          const destDir = destPath.substring(0, destPath.lastIndexOf('/'));
          try {
            mkdirSync(destDir, { recursive: true });
            await file.download({ destination: destPath });
            logger.info({ file: file.name }, '✅ Downloaded auth file');
          } catch (err: any) {
            logger.warn({ err: err.message, file: file.name }, '⚠️ Failed to download auth file');
          }
        })
      );

      logger.info({ bucket, localDir }, '✅ GCS auth download complete');
    } catch (err: any) {
      logger.error({ err: err.message, bucket }, '❌ Failed to download auth from GCS — bot may not authenticate');
    }
  }

  /**
   * Fast cookie-based authentication check.
   *
   * IMPORTANT: This does NOT open any pages or make network requests.
   * The old approach (navigating to meet.google.com) wasted time and
   * triggered Google's bot detection from datacenter IPs.
   *
   * Instead, we inspect the cookies in the persistent profile directly.
   * If the cookies are expired, joinMeeting() will detect the redirect
   * to accounts.google.com and throw a clear error.
   */
  static async isAuthenticated(context: BrowserContext): Promise<boolean> {
    try {
      // Check for Google auth cookies without any network request
      const googleCookies = await context.cookies('https://accounts.google.com');
      const meetCookies = await context.cookies('https://meet.google.com');

      // Key Google auth cookie names
      const authCookieNames = ['SID', 'HSID', 'SSID', 'APISID', 'SAPISID'];
      const foundAuthCookies = googleCookies.filter(c => authCookieNames.includes(c.name));

      logger.info({
        googleCookieCount: googleCookies.length,
        meetCookieCount: meetCookies.length,
        authCookies: foundAuthCookies.length,
        authCookieNames: foundAuthCookies.map(c => c.name),
      }, '🔍 Auth cookie check (no network request)');

      // If we have at least 3 of the 5 key auth cookies, we're authenticated
      if (foundAuthCookies.length >= 3) {
        logger.info('✅ Auth check passed — Google auth cookies present');
        return true;
      }

      // Fallback: if we have many Google cookies, cookies likely exist but
      // might be in non-standard names (Google changes these periodically)
      const totalGoogleCookies = googleCookies.length + meetCookies.length;
      if (totalGoogleCookies > 10) {
        logger.info({ totalCookies: totalGoogleCookies }, '✅ Auth check passed — many Google cookies present');
        return true;
      }

      // No auth cookies found
      logger.warn({
        googleCookies: googleCookies.length,
        meetCookies: meetCookies.length,
        authCookies: foundAuthCookies.length,
      }, '❌ Auth check failed — insufficient Google auth cookies');
      return false;
    } catch (error) {
      logger.error({ error }, 'Auth cookie check failed — proceeding optimistically');
      // Optimistically proceed — joinMeeting() will fail clearly if not authenticated
      return true;
    }
  }

  static async performInitialAuth(email: string, password: string): Promise<void> {
    logger.info('Starting Google authentication...');

    try {
      mkdirSync(GCS_AUTH_DIR, { recursive: true });
    } catch (err) {
      logger.error({ err }, 'Failed to create auth directory');
      throw err;
    }

    const browser = await chromium.launchPersistentContext(GCS_AUTH_DIR, {
      headless: false,
      args: [
        '--no-sandbox',
        '--disable-setuid-sandbox',
        '--disable-blink-features=AutomationControlled',
        '--disable-dev-shm-usage',
      ],
      viewport: { width: 1280, height: 720 },
      userAgent:
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/135.0.0.0 Safari/537.36',
      ignoreDefaultArgs: ['--enable-automation'],
    });

    const page = await browser.newPage();

    try {
      await page.addInitScript(() => {
        Object.defineProperty(navigator, 'webdriver', { get: () => false });
      });

      await page.goto(
        'https://accounts.google.com/signin/v2/identifier?continue=https%3A%2F%2Fmeet.google.com',
        { waitUntil: 'networkidle' }
      );

      await page.waitForSelector('input[type="email"]', { timeout: 10000 });
      await page.fill('input[type="email"]', email);
      await page.waitForTimeout(1000);
      await page.click('button:has-text("Next"), #identifierNext');
      await page.waitForTimeout(3000);

      await page.waitForSelector('input[type="password"]', { timeout: 10000 });
      await page.fill('input[type="password"]', password);
      await page.waitForTimeout(1000);
      await page.click('button:has-text("Next"), #passwordNext');

      logger.info('⏳ Please complete any 2FA or verification (up to 5 minutes)...');

      await Promise.race([
        page.waitForURL('**/meet.google.com/**', { timeout: 300000 }),
        page.waitForURL('**/myaccount.google.com/**', { timeout: 300000 }),
      ]);

      logger.info('✅ Google authentication successful');
      await page.waitForTimeout(3000);
    } catch (error) {
      logger.error({ error }, '❌ Google authentication failed or timed out');
      await page.waitForTimeout(120000).catch(() => {});
      throw error;
    } finally {
      await browser.close();
    }
  }
}
