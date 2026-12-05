import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Keychain from 'react-native-keychain';

const KEYCHAIN_SERVICE = 'com.painterpmobile.auth';
const PROFILE_KEY = '@painterp/profile';

export async function readToken() {
  const credentials = await Keychain.getGenericPassword({
    service: KEYCHAIN_SERVICE,
  });
  return credentials ? credentials.password : null;
}

export async function saveSession(token, profile) {
  await Keychain.setGenericPassword('painterp-session', token, {
    service: KEYCHAIN_SERVICE,
    accessible: Keychain.ACCESSIBLE.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
  });
  await AsyncStorage.setItem(PROFILE_KEY, JSON.stringify(profile));
}

export async function readCachedProfile() {
  const profile = await AsyncStorage.getItem(PROFILE_KEY);
  return profile ? JSON.parse(profile) : null;
}

export async function clearSession() {
  await Promise.all([
    Keychain.resetGenericPassword({ service: KEYCHAIN_SERVICE }),
    AsyncStorage.removeItem(PROFILE_KEY),
  ]);
}
