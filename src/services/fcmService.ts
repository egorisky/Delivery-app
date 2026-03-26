import { Platform, PermissionsAndroid } from 'react-native';
import messaging from '@react-native-firebase/messaging';
import firestore from '@react-native-firebase/firestore';

async function requestAndroid13Permission(): Promise<boolean> {
  if (Platform.OS !== 'android' || Platform.Version < 33) {
    return true;
  }

  const result = await PermissionsAndroid.request(
    PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS
  );

  return result === PermissionsAndroid.RESULTS.GRANTED;
}

export async function requestNotificationPermission(): Promise<boolean> {
  const androidGranted = await requestAndroid13Permission();
  if (!androidGranted) return false;

  const authStatus = await messaging().requestPermission();
  return (
    authStatus === messaging.AuthorizationStatus.AUTHORIZED ||
    authStatus === messaging.AuthorizationStatus.PROVISIONAL
  );
}

export async function saveTokenToProfile(uid: string): Promise<void> {
  const hasPermission = await requestNotificationPermission();
  if (!hasPermission) return;

  const token = await messaging().getToken();
  if (!token) return;

  await firestore().collection('profiles').doc(uid).set(
    {
      fcmToken: token,
      fcmUpdatedAt: firestore.Timestamp.now(),
    },
    { merge: true }
  );
}

export function setupFCMTokenForUser(uid: string): () => void {
  saveTokenToProfile(uid).catch((e) => {
    console.log('FCM initial token save failed:', e);
  });

  const unsubscribe = messaging().onTokenRefresh(async (newToken) => {
    try {
      await firestore().collection('profiles').doc(uid).set(
        {
          fcmToken: newToken,
          fcmUpdatedAt: firestore.Timestamp.now(),
        },
        { merge: true }
      );
    } catch (e) {
      console.log('FCM token refresh save failed:', e);
    }
  });

  return unsubscribe;
}
