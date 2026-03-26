import React, { useEffect, useState } from 'react';
import { Alert, Platform } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { NavigationContainer, createNavigationContainerRef } from '@react-navigation/native';
import auth, { FirebaseAuthTypes } from '@react-native-firebase/auth';
import firestore from '@react-native-firebase/firestore';
import messaging from '@react-native-firebase/messaging';
import AppNavigator from './src/navigation/AppNavigator';
import { setupFCMTokenForUser } from './src/services/fcmService';
import { RootStackParamList } from './src/types/navigation';
import SplashScreen from './src/screens/SplashScreen';

const navigationRef = createNavigationContainerRef<RootStackParamList>();

type PendingNotificationNav =
  | { name: 'UserProfile'; params: { userId: string; deliveryId: string } }
  | { name: 'ActiveDelivery'; params: { deliveryId: string } }
  | { name: 'DeliveryDetails'; params: { deliveryId: string } };

const AppNavigatorWithProfileGate = AppNavigator as React.ComponentType<{
  user: FirebaseAuthTypes.User | null;
  isProfileComplete: boolean;
}>;

function App(): React.JSX.Element {
  const initialUser = auth().currentUser;
  const [user, setUser] = useState<FirebaseAuthTypes.User | null>(initialUser ?? null);
  const [initializing, setInitializing] = useState(true);
  const [isProfileComplete, setIsProfileComplete] = useState<boolean>(false);
  /** Branding: show Splash for at least this long, independent of auth resolution */
  const [minSplashTimeElapsed, setMinSplashTimeElapsed] = useState(false);
  /** Mirrors NavigationContainer onReady — drives flush when nav is mounted */
  const [navReady, setNavReady] = useState(false);

  const [pendingNotificationNav, setPendingNotificationNav] =
    useState<PendingNotificationNav | null>(null);

  useEffect(() => {
    if (!pendingNotificationNav || !navReady || !navigationRef.isReady() || !user) return;

    console.log('[PUSH] Flush successful. Navigating to:', pendingNotificationNav.name);
    try {
      navigationRef.navigate(pendingNotificationNav.name, pendingNotificationNav.params as never);
      setPendingNotificationNav(null);
    } catch (e) {
      console.warn('Notification deep link navigation failed:', e);
    }
  }, [pendingNotificationNav, navReady, user]);

  useEffect(() => {
    const timer = setTimeout(() => {
      console.log('[LIFECYCLE] Splash timer finished.');
      setMinSplashTimeElapsed(true);
    }, 1500);
    return () => clearTimeout(timer);
  }, []);

  useEffect(() => {
    async function createChannel() {
      await messaging().registerDeviceForRemoteMessages();
      if (Platform.OS === 'android') {
        return;
      }
    }

    createChannel().catch((e) => console.warn('FCM registerDeviceForRemoteMessages failed:', e));

    const navigateFromNotificationData = (remoteMessage: any) => {
      const data = remoteMessage?.data ?? {};
      const type = data.type;

      if (type === 'INTEREST_REQUEST') {
        const driverId = remoteMessage?.data?.driverId;
        const deliveryId = remoteMessage?.data?.deliveryId;
        console.log('Navigating to UserProfile with ID: ' + driverId);
        if (driverId && deliveryId) {
          setPendingNotificationNav({
            name: 'UserProfile',
            params: { userId: String(driverId), deliveryId: String(deliveryId) },
          });
        }
        return;
      }

      if (type === 'PROPOSAL_ACCEPTED' || type === 'DELIVERY_APPROVED') {
        const deliveryId = remoteMessage?.data?.deliveryId;
        if (deliveryId) {
          setPendingNotificationNav({
            name: 'ActiveDelivery',
            params: { deliveryId: String(deliveryId) },
          });
        }
        return;
      }

      if (type === 'DELIVERY_ASSIGNED') {
        const deliveryId = remoteMessage?.data?.deliveryId;
        if (deliveryId) {
          setPendingNotificationNav({
            name: 'ActiveDelivery',
            params: { deliveryId: String(deliveryId) },
          });
        }
        return;
      }

      if (type === 'DELIVERY_COMPLETED') {
        const deliveryId = remoteMessage?.data?.deliveryId;
        if (deliveryId) {
          setPendingNotificationNav({
            name: 'DeliveryDetails',
            params: { deliveryId: String(deliveryId) },
          });
        }
      }
    };

    let unsubscribeTokenRefresh: (() => void) | null = null;
    let unsubscribeProfileSnapshot: (() => void) | null = null;

    const unsubscribeAuth = auth().onAuthStateChanged((nextUser) => {
      console.log('[AUTH] Firebase onAuthStateChanged fired. User:', nextUser?.uid ?? '(null)');
      setUser(nextUser);

      if (unsubscribeProfileSnapshot) {
        unsubscribeProfileSnapshot();
        unsubscribeProfileSnapshot = null;
      }

      if (unsubscribeTokenRefresh) {
        unsubscribeTokenRefresh();
        unsubscribeTokenRefresh = null;
      }

      if (nextUser?.uid) {
        unsubscribeProfileSnapshot = firestore()
          .collection('profiles')
          .doc(nextUser.uid)
          .onSnapshot(
            (doc) => {
              const data = doc.data();
              const complete = !!(data && data.role && data.fullNameOrCompany);
              setIsProfileComplete(complete);
              setInitializing((prev) => (prev ? false : prev));
            },
            (error) => {
              console.warn('[AUTH] Profile snapshot error:', error);
              setIsProfileComplete(false);
              setInitializing((prev) => (prev ? false : prev));
            },
          );
        unsubscribeTokenRefresh = setupFCMTokenForUser(nextUser.uid);
      } else {
        setIsProfileComplete(false);
        setInitializing((prev) => (prev ? false : prev));
      }
    });

    const unsubscribeForeground = messaging().onMessage(async (remoteMessage) => {
      const title = remoteMessage.notification?.title ?? 'התראה חדשה';
      const body = remoteMessage.notification?.body ?? '';
      Alert.alert(title, body);
    });

    const unsubscribeOpenedApp = messaging().onNotificationOpenedApp((remoteMessage) => {
      if (remoteMessage) navigateFromNotificationData(remoteMessage);
    });

    messaging()
      .getInitialNotification()
      .then((remoteMessage) => {
        console.log('[PUSH] getInitialNotification captured:', remoteMessage ?? null);
        if (remoteMessage) navigateFromNotificationData(remoteMessage);
      })
      .catch(() => {});

    return () => {
      unsubscribeAuth();
      if (unsubscribeProfileSnapshot) unsubscribeProfileSnapshot();
      unsubscribeForeground();
      unsubscribeOpenedApp();
      if (unsubscribeTokenRefresh) unsubscribeTokenRefresh();
    };
  }, []);

  if (initializing || !minSplashTimeElapsed) {
    return <SplashScreen />;
  }

  console.log(
    '[LIFECYCLE] Rendering NavigationContainer. initializing: false, user exists:',
    !!user,
  );

  return (
    <SafeAreaProvider>
      <NavigationContainer
        ref={navigationRef}
        onReady={() => {
          console.log('[NAV] NavigationContainer onReady fired.');
          setNavReady(true);
        }}
      >
        <AppNavigatorWithProfileGate user={user} isProfileComplete={isProfileComplete} />
      </NavigationContainer>
    </SafeAreaProvider>
  );
}

export default App;
