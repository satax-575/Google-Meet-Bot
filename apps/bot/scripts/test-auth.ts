/**
 * Test if Google authentication is working
 */

import { GoogleOAuth } from '../src/auth/google-oauth.js';

async function main() {
  console.log('🔍 Testing Google authentication...\n');

  try {
    const context = await GoogleOAuth.getAuthenticatedContext();
    const isAuth = await GoogleOAuth.isAuthenticated(context);
    
    await context.close();

    if (isAuth) {
      console.log('✅ Authentication is working!');
      console.log('The bot can join Google Meet meetings.');
      process.exit(0);
    } else {
      console.log('❌ Authentication failed!');
      console.log('Please run: npm run setup-auth');
      process.exit(1);
    }
  } catch (error) {
    console.error('❌ Error testing authentication:', error);
    process.exit(1);
  }
}

main();
