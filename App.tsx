import React, { useEffect, useState } from 'react';
import { Alert, Platform } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import {
  NavigationContainer,
  createNavigationContainerRef,
  type NavigatorScreenParams,
} from '@react-navigation/native';
import auth, { FirebaseAuthTypes } from '@react-native-firebase/auth';
import firestore from '@react-native-firebase/firestore';
import messaging from '@react-native-firebase/messaging';
import notifee, { AndroidImportance, EventType } from '@notifee/react-native';
import AppNavigator from './src/navigation/AppNavigator';
import { setupFCMTokenForUser } from './src/services/fcmService';
import { isNotificationsRouteFocused } from './src/services/notificationsRouteFocus';
import { RootStackParamList, TabParamList } from './src/types/navigation';
import SplashScreen from './src/screens/SplashScreen';

const navigationRef = createNavigationContainerRef<RootStackParamList>();

type PendingNotificationNav =
  | {
      name: 'UserProfile';
      params: { userId: string; deliveryId?: string; notificationId?: string; tripId?: string };
    }
  | { name: 'MainTabs'; params: NavigatorScreenParams<TabParamList> }
  | { name: 'DeliveryDetails'; params: { deliveryId: string } }
  | { name: 'TripDetails'; params: { tripId: string } };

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
    async function registerFcmAndChannels() {
      await messaging().registerDeviceForRemoteMessages();
      if (Platform.OS === 'android') {
        await notifee.createChannel({
          id: 'delivery_app_default',
          name: 'DeliveryApp',
          importance: AndroidImportance.HIGH,
          sound: 'default',
          vibration: true,
        });
      }
    }

    registerFcmAndChannels().catch((e) => console.warn('FCM / Notifee channel setup failed:', e));

    const navigateFromNotificationData = (remoteMessage: { data?: Record<string, string> } | null | undefined) => {
      const data = remoteMessage?.data ?? {};
      const type = data.type;

      if (
        type === 'TRIP_INTEREST_REQUEST' ||
        type === 'TRIP_APPROVED_BY_DRIVER' ||
        type === 'TRIP_INTEREST_SUPERSEDED' ||
        type === 'TRIP_INTEREST_CANCELLED_BY_SENDER' ||
        type === 'TRIP_INTEREST_REJECTED_BY_DRIVER'
      ) {
        const tid = data.tripId;
        if (tid) {
          setPendingNotificationNav({
            name: 'TripDetails',
            params: { tripId: String(tid) },
          });
        }
        return;
      }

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
            name: 'MainTabs',
            params: {
              screen: 'HomeTab',
              params: { focusDeliveryId: String(deliveryId) },
            },
          });
        }
        return;
      }

      if (type === 'DELIVERY_ASSIGNED') {
        const deliveryId = remoteMessage?.data?.deliveryId;
        if (deliveryId) {
          setPendingNotificationNav({
            name: 'MainTabs',
            params: {
              screen: 'HomeTab',
              params: { focusDeliveryId: String(deliveryId) },
            },
          });
        }
        return;
      }

      if (type === 'DRIVER_STARTED' || type === 'DELIVERY_START_REMINDER') {
        const deliveryId = remoteMessage?.data?.deliveryId;
        if (deliveryId) {
          setPendingNotificationNav({
            name: 'DeliveryDetails',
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
        return;
      }

      if (type === 'RATING_RECEIVED') {
        setPendingNotificationNav({
          name: 'MainTabs',
          params: {
            screen: 'Profile',
            params: { focusReviews: true },
          },
        });
        return;
      }

      if (type === 'DELIVERY_LISTING_DELETED' || type === 'TRIP_LISTING_DELETED') {
        setPendingNotificationNav({
          name: 'MainTabs',
          params: { screen: 'HomeTab', params: undefined },
        });
        return;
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
      if (isNotificationsRouteFocused()) {
        return;
      }
      const d = remoteMessage.data ?? {};
      const title =
        remoteMessage.notification?.title?.trim() ||
        (typeof d.pushTitle === 'string' ? d.pushTitle.trim() : '') ||
        'התראה חדשה';
      const body =
        remoteMessage.notification?.body?.trim() ||
        (typeof d.pushBody === 'string' ? d.pushBody : '') ||
        '';

      const dataForLocal: Record<string, string> = {};
      for (const key of Object.keys(d)) {
        const v = d[key as keyof typeof d];
        dataForLocal[key] = v != null ? String(v) : '';
      }

      try {
        await notifee.displayNotification({
          title: String(title),
          body: String(body),
          data: dataForLocal,
          android: {
            channelId: 'delivery_app_default',
            pressAction: { id: 'default' },
          },
          ios: {
            sound: 'default',
            foregroundPresentationOptions: {
              alert: true,
              badge: true,
              sound: true,
              banner: true,
              list: true,
            },
          },
        });
      } catch (e) {
        console.warn('[PUSH] notifee.displayNotification failed, fallback Alert:', e);
        Alert.alert(String(title), String(body));
      }
    });

    const unsubscribeNotifeeForeground = notifee.onForegroundEvent(({ type, detail }) => {
      if (type !== EventType.PRESS) return;
      const raw = detail.notification?.data;
      if (!raw) return;
      const data: Record<string, string> = {};
      for (const key of Object.keys(raw)) {
        const v = raw[key];
        data[key] = v != null ? String(v) : '';
      }
      navigateFromNotificationData({ data });
    });

    const unsubscribeOpenedApp = messaging().onNotificationOpenedApp((remoteMessage) => {
      if (remoteMessage) navigateFromNotificationData(remoteMessage as { data?: Record<string, string> });
    });

    messaging()
      .getInitialNotification()
      .then((remoteMessage) => {
        console.log('[PUSH] getInitialNotification captured:', remoteMessage ?? null);
        if (remoteMessage) navigateFromNotificationData(remoteMessage as { data?: Record<string, string> });
      })
      .catch(() => {});

    return () => {
      unsubscribeAuth();
      if (unsubscribeProfileSnapshot) unsubscribeProfileSnapshot();
      unsubscribeForeground();
      unsubscribeNotifeeForeground();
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
