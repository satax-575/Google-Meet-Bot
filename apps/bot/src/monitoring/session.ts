import { Page } from 'playwright';
import { logger } from '../utils/logger.js';

export class SessionMonitor {
  private isMonitoring = false;
  private watchdogTimer: NodeJS.Timeout | null = null;
  private lastActivityTime: number = Date.now();
  private readonly INACTIVITY_TIMEOUT = 5 * 60 * 1000; // 5 minutes

  constructor(
    private page: Page,
    private onSessionEnd: () => void
  ) {}

  async start() {
    if (this.isMonitoring) {
      logger.warn('Session monitoring already started');
      return;
    }

    logger.info('🔍 Starting session monitoring...');
    this.isMonitoring = true;
    this.lastActivityTime = Date.now();

    // Monitor for meeting end signals
    this.monitorMeetingEnd();
    
    // Start watchdog timer
    this.startWatchdog();
    
    logger.info('✅ Session monitoring started');
  }

  private monitorMeetingEnd() {
    // Check for "You left the meeting" or similar messages
    const checkInterval = setInterval(async () => {
      if (!this.isMonitoring) {
        clearInterval(checkInterval);
        return;
      }

      try {
        const meetingEnded = await this.page.evaluate(() => {
          // Check for various end-of-meeting indicators
          const indicators = [
            'You left the meeting',
            'Meeting ended',
            'Return to home screen',
            'Rejoin',
          ];
          
          const bodyText = document.body.innerText;
          return indicators.some(indicator => bodyText.includes(indicator));
        });

        if (meetingEnded) {
          logger.info('🏁 Meeting end detected');
          this.isMonitoring = false;
          clearInterval(checkInterval);
          this.onSessionEnd();
        } else {
          // Update activity time if meeting is still active
          this.lastActivityTime = Date.now();
        }
      } catch (error) {
        logger.error({ error }, 'Error checking meeting status');
      }
    }, 10000); // Check every 10 seconds
  }

  private startWatchdog() {
    this.watchdogTimer = setInterval(() => {
      const inactiveTime = Date.now() - this.lastActivityTime;
      
      if (inactiveTime > this.INACTIVITY_TIMEOUT) {
        logger.warn({ 
          inactiveMinutes: Math.floor(inactiveTime / 60000) 
        }, '⏰ Inactivity timeout reached');
        
        this.isMonitoring = false;
        this.onSessionEnd();
      }
    }, 30000); // Check every 30 seconds
  }

  async stop() {
    if (!this.isMonitoring) return;

    logger.info('🛑 Stopping session monitoring...');
    
    if (this.watchdogTimer) {
      clearInterval(this.watchdogTimer);
      this.watchdogTimer = null;
    }
    
    this.isMonitoring = false;
    logger.info('✅ Session monitoring stopped');
  }
}
