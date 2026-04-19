import { Page } from 'playwright';
import { logger } from '../utils/logger.js';

export class ParticipantTracker {
  private participants: Set<string> = new Set();
  private isTracking = false;
  private pollInterval: NodeJS.Timeout | null = null;

  constructor(private page: Page) {}

  async start() {
    if (this.isTracking) {
      logger.warn('Participant tracking already started');
      return;
    }

    logger.info('👥 Starting participant tracking...');
    this.isTracking = true;

    // Poll for participants every 10 seconds
    this.pollInterval = setInterval(async () => {
      await this.updateParticipants();
    }, 10000);

    // Initial update
    await this.updateParticipants();
    
    logger.info('✅ Participant tracking started');
  }

  private async updateParticipants() {
    try {
      // Extract participant names from the DOM
      const currentParticipants = await this.page.evaluate(() => {
        const participants: string[] = [];
        
        // Try multiple selectors for participant names
        const selectors = [
          '[data-participant-id]',
          '[data-self-name]',
          '.participant-name',
          '[aria-label*="participant"]',
        ];
        
        for (const selector of selectors) {
          const elements = document.querySelectorAll(selector);
          elements.forEach((el) => {
            const name = el.textContent?.trim();
            if (name && name.length > 0 && name !== 'You') {
              participants.push(name);
            }
          });
          
          if (participants.length > 0) break;
        }
        
        return [...new Set(participants)]; // Remove duplicates
      });

      // Check for new participants
      const newParticipants = currentParticipants.filter(p => !this.participants.has(p));
      const leftParticipants = Array.from(this.participants).filter(p => !currentParticipants.includes(p));

      if (newParticipants.length > 0) {
        logger.info({ participants: newParticipants }, '➕ New participants joined');
        newParticipants.forEach(p => this.participants.add(p));
      }

      if (leftParticipants.length > 0) {
        logger.info({ participants: leftParticipants }, '➖ Participants left');
        leftParticipants.forEach(p => this.participants.delete(p));
      }

      if (newParticipants.length > 0 || leftParticipants.length > 0) {
        logger.info({ 
          total: this.participants.size, 
          participants: Array.from(this.participants) 
        }, 'Current participants');
      }
    } catch (error) {
      logger.error({ error }, 'Error updating participants');
    }
  }

  getParticipants(): string[] {
    return Array.from(this.participants);
  }

  async stop() {
    if (!this.isTracking) return;

    logger.info('🛑 Stopping participant tracking...');
    
    if (this.pollInterval) {
      clearInterval(this.pollInterval);
      this.pollInterval = null;
    }
    
    this.isTracking = false;
    logger.info('✅ Participant tracking stopped');
  }
}
