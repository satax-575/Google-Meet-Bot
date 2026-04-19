import { enqueue } from '../apps/backend/src/lib/supabase-queue.js';
import { supabase } from '../apps/backend/src/db/supabase.js';

async function run() {
  console.log('Creating mock session...');
  const meetUrl = process.argv[2] || 'https://meet.google.com/abc-defg-hij';
  
  const { data: session, error } = await supabase.from('sessions').insert({
    bot_name: 'AI Validator Bot',
    meet_url: meetUrl,
    status: 'waiting',
    user_id: null // Unauthenticated run
  }).select('id').single();

  if (error || !session) {
    console.error('Failed to create session:', error);
    process.exit(1);
  }

  console.log('Session created:', session.id);
  console.log('Enqueuing bot-launch job for URL:', meetUrl);

  const job = await enqueue('bot-launch', {
    sessionId: session.id,
    meetUrl: meetUrl,
    botName: 'AI Validator Bot'
  });

  console.log('Job enqueued:', job.id);
  process.exit(0);
}

run().catch(console.error);
