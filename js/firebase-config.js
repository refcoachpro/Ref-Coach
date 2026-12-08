// Firebase web config for the Ref Coach Pro project (ref-coach-pro).
// These values are not secrets: access is controlled by Firestore security rules
// (see firestore.rules) and the Authorized Domains list in Firebase Auth.
// Leave apiKey empty to run the app without cloud sync.
export const firebaseConfig = {
    apiKey: "AIzaSyCVd8sDN3ay6NFzhAuE_i3dpO3Jsgfxc_A",
    authDomain: "ref-coach-pro.firebaseapp.com",
    projectId: "ref-coach-pro",
    storageBucket: "ref-coach-pro.firebasestorage.app",
    messagingSenderId: "185837542142",
    appId: "1:185837542142:web:2b0f396b70c0d8095b23af"
};

// Public reCAPTCHA Enterprise site key for Firebase App Check (protects Gemini use)
export const appCheckSiteKey = "6Lf6-EEuAAAAADpBFumq_POtLYjK4JJHjCx0XXYs";

// Gemini models tried in order for voice commands (fast first)
export const geminiModels = ["gemini-3.5-flash-lite", "gemini-3.6-flash"];
