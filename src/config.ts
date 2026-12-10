import type { FirebaseOptions } from 'firebase/app'

// The lab's Firebase project (Firebase console → Project settings → Your apps → Web app → config).
// This config is not secret: it is meant to be in the website; the security rules protect the data.
// While it is null the app runs on an in-browser stand-in that keeps its data in this browser only.
// (The old Google Sheet backend is retired; the Sheet stays as an archive.)
export const FIREBASE_CONFIG: FirebaseOptions | null = null
