import { FastifyRequest, FastifyReply } from 'fastify';
import admin from 'firebase-admin';
import { config } from '../config/index.js';
import { supabase } from '../db/supabase.js';

// Initialize Firebase Admin
if (!admin.apps.length) {
  admin.initializeApp({
    credential: admin.credential.cert({
      projectId: config.firebase.projectId,
      clientEmail: config.firebase.clientEmail,
      privateKey: config.firebase.privateKey,
    }),
  });
}

declare module 'fastify' {
  interface FastifyRequest {
    user?: {
      id: string;
      firebaseUid: string;
      email: string;
      name: string;
    };
  }
}

export async function authMiddleware(
  request: FastifyRequest,
  reply: FastifyReply
) {
  try {
    const authHeader = request.headers.authorization;
    
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return reply.code(401).send({
        error: 'Unauthorized',
        message: 'Missing or invalid authorization header',
      });
    }

    const token = authHeader.substring(7);
    
    // Verify Firebase ID token
    const decodedToken = await admin.auth().verifyIdToken(token);
    
    // Get or create user in database
    const { data: user } = await supabase
      .from('users')
      .select('*')
      .eq('firebase_uid', decodedToken.uid)
      .maybeSingle();

    let finalUser = user;

    if (!finalUser) {
      // Create user on first login
      const { data: newUser, error: createError } = await supabase
        .from('users')
        .insert({
          firebase_uid: decodedToken.uid,
          email: decodedToken.email || '',
          name: decodedToken.name || decodedToken.email || 'User',
        } as any)
        .select()
        .single();
      
      if (createError || !newUser) {
        throw new Error('Failed to create user');
      }
      finalUser = newUser;
    }
    
    if (!finalUser) {
      throw new Error('User not found and could not be created');
    }
    
    // Attach user to request
    request.user = {
      id: (finalUser as any).id,
      firebaseUid: (finalUser as any).firebase_uid,
      email: (finalUser as any).email,
      name: (finalUser as any).name || '',
    };
  } catch (error) {
    request.log.error({ error }, 'Authentication failed');
    return reply.code(401).send({
      error: 'Unauthorized',
      message: 'Invalid or expired token',
    });
  }
}
