'use client';

// Firebase lazy initialization - env vars injected at build time by Vercel
import { initializeApp, getApps, type FirebaseApp } from 'firebase/app';
import { getAuth, type Auth } from 'firebase/auth';

let _app: FirebaseApp | null = null;
let _auth: Auth | null = null;

export function getFirebaseAuth(): Auth {
  if (_auth) return _auth;

  const apiKey = process.env.NEXT_PUBLIC_FIREBASE_API_KEY;
  const authDomain = process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN;
  const projectId = process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID;

  if (!apiKey || !authDomain || !projectId) {
    throw new Error(
      'Missing Firebase configuration. Ensure NEXT_PUBLIC_FIREBASE_API_KEY, ' +
      'NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN, and NEXT_PUBLIC_FIREBASE_PROJECT_ID are set.'
    );
  }

  if (!_app) {
    _app = getApps().length > 0 ? getApps()[0] : initializeApp({ apiKey, authDomain, projectId });
  }

  _auth = getAuth(_app);
  return _auth;
}
