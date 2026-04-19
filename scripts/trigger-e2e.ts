import { createClient } from '@supabase/supabase-js';

const supabaseUrl = process.env.SUPABASE_URL;
const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!supabaseUrl || !supabaseKey) {
  console.error("Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY environment variables.");
  process.exit(1);
}

const supabase = createClient(supabaseUrl, supabaseKey);

async function testE2E() {
  console.log('Fetching a user ID...');
  const { data: users, error: userErr } = await supabase.from('sessions').select('user_id').limit(1);
  const userId = users?.[0]?.user_id || 'test-user-id';

  console.log(`Creating session for user: ${userId}`);
  const { data: session, error } = await supabase
    .from('sessions')
    .insert({
      user_id: userId,
      meet_url: 'https://meet.google.com/test-test-test',
      bot_name: 'Test Setup Bot',
      language: 'en',
      status: 'pending',
    })
    .select()
    .single();

  if (error) {
    console.error('Failed to create session in Supabase:', error);
    return;
  }

  console.log('Session created:', session);

  console.log('Injecting job into job_queue to trigger bot launch...');
  const { error: jobErr } = await supabase.from('job_queue').insert({
    type: 'bot-launch',
    data: {
      sessionId: session.id,
      meetUrl: session.meet_url,
      userId: session.user_id,
      botName: session.bot_name,
    },
    status: 'pending',
  });

  if (jobErr) {
    console.error('Failed to queue job:', jobErr);
    return;
  }
  console.log(`✅ E2E test triggered! Monitor this session on your dashboard: ${session.id}`);
  console.log(`Alternatively, you can view the Cloud Run logs on GCP for meet-bot-job execution.`);
}

testE2E();
