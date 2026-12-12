import {
  GoogleSignin,
  statusCodes,
} from '@react-native-google-signin/google-signin';
import { GOOGLE_WEB_CLIENT_ID } from '../config/env';

let configured = false;

export function configureGoogleSignIn() {
  if (configured) return;
  GoogleSignin.configure({
    webClientId: GOOGLE_WEB_CLIENT_ID,
    offlineAccess: false,
  });
  configured = true;
}

/**
 * Prompts the user to pick an existing Google account on the Android device
 * and returns its verified Google ID token without requesting any password.
 */
export async function requestGoogleIdToken() {
  configureGoogleSignIn();
  try {
    await GoogleSignin.hasPlayServices({ showPlayServicesUpdateDialog: true });
    const response = await GoogleSignin.signIn();

    // v13+ returns { type: 'cancelled' } or { type: 'success', data: { idToken } }
    if (response?.type === 'cancelled') {
      return { cancelled: true, idToken: null };
    }

    const idToken =
      response?.data?.idToken || response?.idToken || null;
    if (!idToken) {
      throw new Error(
        'No Google ID token received. Ensure a Google account is signed in on this device and OAuth client SHA-1 is configured.',
      );
    }

    return { cancelled: false, idToken };
  } catch (err) {
    if (err?.code === statusCodes.SIGN_IN_CANCELLED) {
      return { cancelled: true, idToken: null };
    }
    if (err?.code === statusCodes.IN_PROGRESS) {
      throw new Error('Google Sign-In is already in progress. Please wait.');
    }
    if (err?.code === statusCodes.PLAY_SERVICES_NOT_AVAILABLE) {
      throw new Error(
        'Google Play Services is not available or outdated on this device.',
      );
    }
    if (
      String(err?.code) === '10' ||
      String(err?.message || '').includes('DEVELOPER_ERROR')
    ) {
      throw new Error(
        'Google Sign-In configuration incomplete (DEVELOPER_ERROR): Register Android package "com.painterpmobile" and its SHA-1 in Firebase Console (nature-tree).',
      );
    }
    throw new Error(
      err?.message || 'Unable to sign in with Google on this device.',
    );
  }
}

export async function signOutGoogle() {
  try {
    await GoogleSignin.signOut();
  } catch {
    // Ignore if not signed in with Google
  }
}
