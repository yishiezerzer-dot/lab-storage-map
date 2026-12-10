import type { FirebaseOptions } from 'firebase/app'

// The lab's Firebase project (Firebase console → Project settings → Your apps → Web app → config).
// The values come from .env.local on this computer (see .env.example) and from repository variables when
// GitHub builds the site. They are not secret: the security rules protect the data.
// Without them (and always in unit tests) the app runs on an in-browser stand-in that keeps its data in this
// browser only. (The old Google Sheet backend is retired; the Sheet stays as an archive.)
const env = import.meta.env

export const FIREBASE_CONFIG: FirebaseOptions | null =
  env.MODE !== 'test' && env.VITE_FIREBASE_API_KEY && env.VITE_FIREBASE_PROJECT_ID
    ? {
        apiKey: env.VITE_FIREBASE_API_KEY,
        authDomain: env.VITE_FIREBASE_AUTH_DOMAIN,
        projectId: env.VITE_FIREBASE_PROJECT_ID,
        storageBucket: env.VITE_FIREBASE_STORAGE_BUCKET,
        messagingSenderId: env.VITE_FIREBASE_MESSAGING_SENDER_ID,
        appId: env.VITE_FIREBASE_APP_ID,
      }
    : null
