# Meeting Intelligence Bot - Frontend

Next.js 15 frontend application for the AI-powered meeting intelligence platform.

## Features

- **Authentication**: Firebase Google Sign-In
- **Dashboard**: View all meeting sessions with status indicators
- **Session Detail**: Real-time transcript viewing, AI summaries, and RAG chat
- **Real-time Updates**: Supabase Realtime for live transcript streaming
- **Responsive Design**: Tailwind CSS with modern UI components

## Tech Stack

- Next.js 15 (App Router)
- TypeScript
- Tailwind CSS
- Firebase Authentication
- Supabase Client (Realtime)
- Lucide Icons
- date-fns

## Getting Started

1. Install dependencies:
```bash
npm install
```

2. Configure environment variables in `.env.local`:
```env
NEXT_PUBLIC_API_URL=http://localhost:3001
NEXT_PUBLIC_SUPABASE_URL=your-supabase-url
NEXT_PUBLIC_SUPABASE_ANON_KEY=your-supabase-anon-key
NEXT_PUBLIC_FIREBASE_API_KEY=your-firebase-api-key
NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN=your-project.firebaseapp.com
NEXT_PUBLIC_FIREBASE_PROJECT_ID=your-project-id
```

3. Run the development server:
```bash
npm run dev
```

4. Open [http://localhost:3000](http://localhost:3000)

## Pages

### Landing Page (`/`)
- Hero section with feature highlights
- Google Sign-In button
- Auto-redirects to dashboard if authenticated

### Dashboard (`/dashboard`)
- List of all user sessions
- Create new session modal
- Session status indicators (pending, recording, processing, completed, failed)
- Quick navigation to session details

### Session Detail (`/dashboard/sessions/[id]`)
- **Transcript Tab**: Live transcript with real-time updates via Supabase Realtime
- **Summary Tab**: AI-generated executive summary, key topics, action items, decisions
- **Chat Tab**: RAG-powered Q&A about the meeting content
- Session controls (stop session)
- Session statistics (duration, transcript count, summary status)

## Real-time Features

The app subscribes to Supabase Realtime channels for:
- New transcript chunks (`transcript_chunks` table)
- Session status updates (`sessions` table)
- Summary generation (`summaries` table)

## API Integration

All API calls go through the `lib/api.ts` client which:
- Handles authentication tokens
- Provides type-safe methods for all endpoints
- Manages error handling

## Authentication Flow

1. User clicks "Sign in with Google"
2. Firebase handles OAuth flow
3. Frontend gets Firebase ID token
4. Token is sent to backend in `Authorization` header
5. Backend validates token and returns user data

## Build & Deploy

```bash
# Build for production
npm run build

# Start production server
npm start
```

Deploy to Vercel, Netlify, or any Node.js hosting platform.
