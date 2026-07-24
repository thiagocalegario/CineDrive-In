import { cert, getApps, initializeApp, type App } from 'firebase-admin/app';
import { getFirestore as _getFirestore, type Firestore } from 'firebase-admin/firestore';
import { getStorage as _getStorage, type Storage } from 'firebase-admin/storage';
import { getAuth as _getAuth, type Auth } from 'firebase-admin/auth';
import { env } from './env.js';

// Lazy-init: o app só é criado na primeira chamada, não no boot. Assim o
// walking skeleton (/health, stubs) sobe e os testes rodam sem credenciais reais.
let app: App | undefined;

function getApp(): App {
  if (app) return app;
  app =
    getApps()[0] ??
    initializeApp({
      credential: cert({
        projectId: env.FIREBASE_PROJECT_ID,
        clientEmail: env.FIREBASE_CLIENT_EMAIL,
        privateKey: env.FIREBASE_PRIVATE_KEY,
      }),
      storageBucket: env.FIREBASE_STORAGE_BUCKET,
    });
  return app;
}

export function getFirestore(): Firestore {
  return _getFirestore(getApp());
}

export function getStorage(): Storage {
  return _getStorage(getApp());
}

export function getAuth(): Auth {
  return _getAuth(getApp());
}
