// src/screens/DeliveryDetailsScreen.tsx
import React, { useEffect, useState, useCallback } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  ScrollView,
  Alert,
  Linking,
  Dimensions,
  Image,
  ActivityIndicator,
  NativeSyntheticEvent,
  NativeScrollEvent,
  Modal,
  TextInput,
} from 'react-native';
import { StackNavigationProp } from '@react-navigation/stack';
import { RouteProp } from '@react-navigation/native';
import { RootStackParamList } from '../types/navigation';
import { COLORS, SPACING, RADIUS } from '../constants/Colors';
import firebase from '@react-native-firebase/app';
import firestore from '@react-native-firebase/firestore';
import { httpsCallableNamed } from '../services/cloudCallables';
import auth from '@react-native-firebase/auth';
import AsyncStorage from '@react-native-async-storage/async-storage';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import { sendPushNotification } from '../services/sendPushNotification';
import { buildWhatsAppMeUrl } from '../utils/whatsappLink';

const FAVORITE_DELIVERY_IDS_KEY = 'favoriteDeliveryIds';

const { width: SCREEN_WIDTH } = Dimensions.get('window');

const parseDmy = (value?: string): { day: number; month: number; year: number } | null => {
  if (!value || typeof value !== 'string') return null;
  const m = value.trim().match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (!m) return null;
  const day = Number(m[1]);
  const month = Number(m[2]);
  const year = Number(m[3]);
  if (!day || !month || !year) return null;
  return { day, month, year };
};

const parseHm = (value?: string): { hour: number; minute: number } | null => {
  if (!value || typeof value !== 'string') return null;
  const m = value.trim().match(/^(\d{1,2}):(\d{2})$/);
  if (!m) return null;
  const hour = Number(m[1]);
  const minute = Number(m[2]);
  if (Number.isNaN(hour) || Number.isNaN(minute) || hour < 0 || hour > 23 || minute < 0 || minute > 59) {
    return null;
  }
  return { hour, minute };
};

const getScheduledStartMs = (delivery: any): number | null => {
  if (!delivery) return null;
  const dmy = parseDmy(delivery.date);
  const hm = parseHm(delivery.tripDepartureTime || delivery.departureTime);
  if (!dmy || !hm) return null;
  return new Date(dmy.year, dmy.month - 1, dmy.day, hm.hour, hm.minute, 0, 0).getTime();
};

type DeliveryDetailsScreenProps = {
  navigation: StackNavigationProp<RootStackParamList, 'DeliveryDetails'>;
  route: RouteProp<RootStackParamList, 'DeliveryDetails'>;
};

function DeliveryDetailsScreen({ navigation, route }: DeliveryDetailsScreenProps): React.JSX.Element {
  const { deliveryId } = route.params;
  const [delivery, setDelivery] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [currentImageIndex, setCurrentImageIndex] = useState(0);
  /** ID of the current user's pending INTEREST_REQUEST notification, if any */
  const [pendingInterestId, setPendingInterestId] = useState<string | null>(null);
  const [isLiked, setIsLiked] = useState(false);

  // Rating modal (two-way: sender rates driver, driver rates sender)
  const [showRatingModal, setShowRatingModal] = useState(false);
  const [ratingScore, setRatingScore] = useState(0);
  const [ratingComment, setRatingComment] = useState('');
  const [ratingLoading, setRatingLoading] = useState(false);
  /** When showing modal: whose profile to update and which delivery flag to set */
  const [ratingTarget, setRatingTarget] = useState<{ userId: string; role: 'driver' | 'sender' } | null>(null);
  /** So we don't re-show the rating modal after user skipped (no flag is set on delivery) */
  const [ratingModalAlreadyShown, setRatingModalAlreadyShown] = useState(false);
  const [startingNow, setStartingNow] = useState(false);
  const [deleteListingBusy, setDeleteListingBusy] = useState(false);
  const [assignedDriverProfile, setAssignedDriverProfile] = useState<{
    fullNameOrCompany?: string;
    profileImageUrl?: string;
  } | null>(null);

  useEffect(() => {
    const unsubscribe = firestore()
      .collection('deliveries')
      .doc(deliveryId)
      .onSnapshot(
        (doc) => {
          if (!doc.exists) {
            Alert.alert('שגיאה', 'המשלוח לא נמצא');
            navigation.goBack();
            return;
          }
          setDelivery({ id: doc.id, ...doc.data() });
        },
        (_err) => {
          Alert.alert('שגיאה', 'נכשל לטעון משלוח');
          navigation.goBack();
        }
      );
    setLoading(false);
    return () => unsubscribe();
  }, [deliveryId, navigation]);

  /** Load liked state from AsyncStorage */
  useEffect(() => {
    const loadLiked = async () => {
      try {
        const raw = await AsyncStorage.getItem(FAVORITE_DELIVERY_IDS_KEY);
        const ids: string[] = raw ? JSON.parse(raw) : [];
        setIsLiked(ids.includes(deliveryId));
      } catch {
        setIsLiked(false);
      }
    };
    loadLiked();
  }, [deliveryId]);

  const toggleLike = async () => {
    try {
      const raw = await AsyncStorage.getItem(FAVORITE_DELIVERY_IDS_KEY);
      const ids: string[] = raw ? JSON.parse(raw) : [];
      const next = isLiked ? ids.filter((id) => id !== deliveryId) : [...ids, deliveryId];
      await AsyncStorage.setItem(FAVORITE_DELIVERY_IDS_KEY, JSON.stringify(next));
      setIsLiked(!isLiked);
    } catch (e) {
      console.error('Error toggling like:', e);
    }
  };

  /** On mount: verify interest state from server so "Request Sent" / "Cancel Interest" persists (no reset to blue button) */
  useEffect(() => {
    const uid = auth().currentUser?.uid;
    if (!uid) {
      setPendingInterestId(null);
      return;
    }
    let cancelled = false;
    firestore()
      .collection('notifications')
      .where('deliveryId', '==', deliveryId)
      .get()
      .then((snapshot) => {
        if (cancelled) return;
        const pending = snapshot.docs.find((d) => {
          const data = d.data();
          return (
            data.driverId === uid &&
            data.type === 'INTEREST_REQUEST' &&
            data.status === 'pending'
          );
        });
        setPendingInterestId(pending?.id ?? null);
      })
      .catch((err) => {
        if (!cancelled) {
          console.error('Error fetching interest state on mount:', err);
          setPendingInterestId(null);
        }
      });
    return () => { cancelled = true; };
  }, [deliveryId]);

  /** Listen for existing interest request by current user for this delivery (real-time sync after initial load) */
  useEffect(() => {
    const uid = auth().currentUser?.uid;
    if (!uid) {
      setPendingInterestId(null);
      return;
    }
    const unsubscribe = firestore()
      .collection('notifications')
      .where('deliveryId', '==', deliveryId)
      .onSnapshot(
        (snapshot) => {
          const pending = snapshot.docs.find(
            (d) => {
              const data = d.data();
              return (
                data.driverId === uid &&
                data.type === 'INTEREST_REQUEST' &&
                data.status === 'pending'
              );
            }
          );
          setPendingInterestId(pending?.id ?? null);
        },
        (err) => {
          console.error('Error listening to interest request:', err);
          setPendingInterestId(null);
        }
      );
    return () => unsubscribe();
  }, [deliveryId]);

  /** Reset "already shown" when navigating to a different delivery */
  useEffect(() => {
    setRatingModalAlreadyShown(false);
  }, [deliveryId]);

  /** When delivery is completed: if current user is sender and has not rated driver, or is driver and has not rated sender, show rating modal once */
  useEffect(() => {
    const uid = auth().currentUser?.uid;
    if (!delivery || !uid || showRatingModal || ratingModalAlreadyShown) return;
    if (delivery.status !== 'completed') return;

    const isSender = delivery.createdBy === uid;
    const isDriver = delivery.assignedDriverId === uid;

    if (isSender && !delivery.senderRatedDriver && delivery.assignedDriverId) {
      setRatingTarget({ userId: delivery.assignedDriverId, role: 'driver' });
      setShowRatingModal(true);
      setRatingModalAlreadyShown(true);
      return;
    }
    if (isDriver && !delivery.driverRatedSender && delivery.createdBy) {
      setRatingTarget({ userId: delivery.createdBy, role: 'sender' });
      setShowRatingModal(true);
      setRatingModalAlreadyShown(true);
    }
  }, [delivery, deliveryId, showRatingModal, ratingModalAlreadyShown]);

  /** Sender view: live name/photo of assigned driver */
  useEffect(() => {
    const uid = auth().currentUser?.uid;
    if (!delivery?.assignedDriverId || delivery.createdBy !== uid) {
      setAssignedDriverProfile(null);
      return;
    }
    const unsub = firestore()
      .collection('profiles')
      .doc(delivery.assignedDriverId)
      .onSnapshot(
        (doc) => {
          if (!doc.exists) {
            setAssignedDriverProfile(null);
            return;
          }
          const d = doc.data() as Record<string, unknown>;
          setAssignedDriverProfile({
            fullNameOrCompany: d.fullNameOrCompany as string | undefined,
            profileImageUrl: d.profileImageUrl as string | undefined,
          });
        },
        () => setAssignedDriverProfile(null),
      );
    return () => unsub();
  }, [delivery?.assignedDriverId, delivery?.createdBy]);

  const submitRating = async () => {
    if (!ratingScore || ratingScore < 1 || ratingScore > 5) {
      Alert.alert('נדרש', 'אנא בחר דירוג (1-5 כוכבים)');
      return;
    }
    const uid = auth().currentUser?.uid;
    if (!uid || !ratingTarget || !delivery?.id) return;

    setRatingLoading(true);
    try {
      const deliveryRef = firestore().collection('deliveries').doc(deliveryId);
      const update: Record<string, unknown> =
        ratingTarget.role === 'driver'
          ? {
              senderRatedDriver: true,
              senderRatingScore: ratingScore,
              senderRatingComment: ratingComment.trim() || '',
              senderRatedAt: firebase.firestore.FieldValue.serverTimestamp(),
              senderRatedDriverId: ratingTarget.userId,
            }
          : {
              driverRatedSender: true,
              driverRatingScore: ratingScore,
              driverRatingComment: ratingComment.trim() || '',
              driverRatedAt: firebase.firestore.FieldValue.serverTimestamp(),
              driverRatedSenderId: ratingTarget.userId,
            };

      await firestore().runTransaction(async (tx) => {
        const deliverySnap = await tx.get(deliveryRef);
        if (!deliverySnap.exists) throw new Error('המשלוח לא נמצא.');
        tx.update(deliveryRef, update);
      });

      setRatingTarget(null);
      setShowRatingModal(false);
      setRatingScore(0);
      setRatingComment('');
      Alert.alert('תודה!', 'הדירוג נשמר בהצלחה.');
    } catch (e: any) {
      Alert.alert('שגיאה', e?.message || 'לא הצלחנו לשמור את הדירוג.');
    } finally {
      setRatingLoading(false);
    }
  };

  const handleCall = () => {
    const name = delivery?.createdByName || 'השולח';
    const phone = delivery?.createdByPhone;

    if (!phone) {
      Alert.alert('שגיאה', 'אין מספר טלפון זמין למשלוח הזה');
      return;
    }

    Alert.alert('התקשרות', `האם ברצונך להתקשר ל${name}?`, [
      { text: 'ביטול', style: 'cancel' },
      { text: 'התקשר', onPress: () => Linking.openURL(`tel:${phone}`) },
    ]);
  };

  const shareToWhatsApp = (phone: string, code: string) => {
    if (!phone || !code) {
      Alert.alert('שגיאה', 'חסר מספר טלפון של מקבל או קוד אימות למשלוח הזה.');
      return;
    }

    const message = `היי! שלחתי לך משלוח. כדי לאשר את קבלת החבילה מהנהג, הקוד שלך הוא: ${code}`;
    const url = buildWhatsAppMeUrl(phone, message);
    if (!url) {
      Alert.alert(
        'מספר לא תקין',
        'מספר הטלפון של המקבל אינו בפורמט בינלאומי תקין. ודא מספר ישראלי (למשל 05XXXXXXXX).',
      );
      return;
    }

    Linking.openURL(url).catch(() => {
      Alert.alert('שגיאה', 'לא ניתן לפתוח את WhatsApp. ודא שהאפליקציה מותקנת.');
    });
  };

  const handleInterested = async () => {
    const currentUser = auth().currentUser;

    if (!currentUser || !delivery) {
      Alert.alert('שגיאה', 'עליך להיות מחובר כדי להביע עניין.');
      return;
    }

    try {
      setLoading(true);

      const senderId = delivery.createdBy;
      const driverId = currentUser.uid;
      
      // וודא ששני ה-IDs קיימים
      if (!senderId || !driverId) {
        Alert.alert('שגיאה', `נתונים חסרים: senderId=${senderId}, driverId=${driverId}`);
        setLoading(false);
        return;
      }

      const payload = {
        type: 'INTEREST_REQUEST',
        deliveryId: deliveryId,
        deliveryTitle: delivery.title || '',
        senderId: senderId,
        driverId: driverId,
        driverName: currentUser.displayName || 'נהג',
        status: 'pending',
        // Avoid static FieldValue API mismatch on some RNFirebase builds.
        createdAt: new Date(),
      };

      console.log('Sending payload:', payload);
      await firestore().collection('notifications').add(payload);

      if (delivery.isRescue) {
        try {
          const myProfile = await firestore().collection('profiles').doc(driverId).get();
          const myToken = myProfile.exists ? myProfile.data()?.fcmToken : undefined;
          if (!myToken) {
            console.warn('[PUSH] New driver has no fcmToken for rescue confirmation:', driverId);
          } else {
            await sendPushNotification(
              String(myToken),
              'Rescue Mission confirmed',
              'Please coordinate the hand-off via phone with the stuck driver.',
              {
                type: 'RESCUE_INTEREST_CONFIRMED',
                deliveryId: String(deliveryId),
              },
            );
          }
        } catch (pushErr) {
          console.warn('[PUSH] Failed sending rescue-interest confirmation:', pushErr);
        }
      }

      Alert.alert('הצלחה!', 'הבקשה נשלחה בהצלחה.');
    } catch (error: any) {
      console.error('CRITICAL FIREBASE ERROR:', error);
      // זה יציג לך את הקוד של גוגל (כמו PERMISSION_DENIED)
      Alert.alert('FIREBASE_ERROR', error.code || error.message || 'Unknown Error');
    } finally {
      setLoading(false);
    }
  };

  const handleCancelInterest = async () => {
    if (!pendingInterestId) return;

    try {
      setLoading(true);
      await firestore().collection('notifications').doc(pendingInterestId).delete();
      setPendingInterestId(null);
      Alert.alert('בוטל', 'בקשת העניין בוטלה ולא תופיע עוד אצל מפרסם המשלוח.');
    } catch (error) {
      console.error('Error cancelling interest:', error);
      Alert.alert('שגיאה', 'לא הצלחנו לבטל את הבקשה. נסה שוב.');
    } finally {
      setLoading(false);
    }
  };

  const onHeroScroll = useCallback((e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const offset = e.nativeEvent.contentOffset.x;
    const index = Math.round(offset / SCREEN_WIDTH);
    setCurrentImageIndex(index);
  }, []);

  if (loading && !delivery) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color={COLORS.primary} />
      </View>
    );
  }

  if (!delivery) return null;

  const currentUid = auth().currentUser?.uid;
  const isDeliveryOwner = delivery.createdBy === currentUid;
  const isAssignedDriver = delivery.assignedDriverId === currentUid;
  /** מפרסם המשלוח רואה מוצא/יעד תמיד; אחרים רק אחרי ששויך נהג */
  const showRouteLocations = isDeliveryOwner || !!delivery.assignedDriverId;
  const scheduledStartMs = getScheduledStartMs(delivery);
  /** Approved driver: show bottom coordination bar instead of “interest” (same as in_progress + not started). */
  const showDriverStartBar =
    !isDeliveryOwner &&
    isAssignedDriver &&
    delivery.status === 'in_progress' &&
    !delivery.driverStartedAt;
  const scheduledStartLabel =
    scheduledStartMs !== null
      ? new Date(scheduledStartMs).toLocaleString('he-IL', {
          day: '2-digit',
          month: '2-digit',
          hour: '2-digit',
          minute: '2-digit',
        })
      : null;

  const images = Array.isArray(delivery.images) ? delivery.images : [];
  const hasImages = images.length > 0;

  const terminalDeliveryStatus = ['completed', 'cancelled', 'expired', 'picked_up'].includes(
    delivery.status || '',
  );
  const canSenderDeleteListing =
    isDeliveryOwner &&
    !terminalDeliveryStatus &&
    !(delivery.status === 'in_progress' && !!delivery.driverStartedAt);

  const handleMarkStartedNow = async () => {
    if (!delivery?.id || !isAssignedDriver || startingNow) return;
    try {
      setStartingNow(true);
      const callable = httpsCallableNamed('deliveryMarkDriverStarted');
      await callable({ deliveryId: String(delivery.id) });
      Alert.alert('עודכן', 'סימנו שהתחלת את הפעילות. המשך תיאום ידני מול השולח.');
    } catch (e: any) {
      const code = String(e?.code ?? '');
      if (code.includes('failed-precondition')) {
        Alert.alert('מוקדם מדי', `עדיין לא הגיע זמן היציאה המתוכנן: ${scheduledStartLabel ?? ''}`);
      } else {
        Alert.alert('שגיאה', e?.message || 'לא הצלחנו לעדכן התחלה.');
      }
    } finally {
      setStartingNow(false);
    }
  };

  const stackNav = (navigation as any).getParent?.() ?? navigation;

  const hasDriverDeparted = !!delivery.driverStartedAt;
  const assignedDriverDisplayName =
    assignedDriverProfile?.fullNameOrCompany?.trim() || 'נהג משובץ';

  const openAssignedDriverProfile = () => {
    if (!delivery.assignedDriverId) return;
    stackNav.navigate('UserProfile', {
      userId: delivery.assignedDriverId,
      deliveryId: delivery.id,
    });
  };

  const callAssignedDriver = () => {
    const raw = delivery.assignedDriverPhone;
    const phone = typeof raw === 'string' ? raw.replace(/\D/g, '') : '';
    if (!phone) {
      Alert.alert('אין מספר', 'מספר הטלפון של הנהג לא זמין. ניתן לפתוח את הפרופיל שלו.');
      return;
    }
    Linking.openURL(`tel:${phone}`);
  };

  const handleDeleteDeliveryListing = () => {
    if (!isDeliveryOwner || deleteListingBusy) return;
    Alert.alert(
      'מחיקת פרסום',
      'האם למחוק את פרסום המשלוח? המודעה תוסר לכל המשתמשים. אם כבר אישרת נהג — הוא יקבל התראה.',
      [
        { text: 'ביטול', style: 'cancel' },
        {
          text: 'מחק',
          style: 'destructive',
          onPress: async () => {
            try {
              setDeleteListingBusy(true);
              const callable = httpsCallableNamed('deleteDeliveryListing');
              await callable({ deliveryId: String(delivery.id) });
              Alert.alert('נמחק', 'פרסום המשלוח הוסר.');
              navigation.goBack();
            } catch (e: any) {
              const code = String(e?.code ?? '');
              const msg = String(e?.message ?? '');
              if (code.includes('not-found') || msg.includes('NOT_FOUND')) {
                Alert.alert(
                  'שירות מחיקה לא זמין',
                  'לא נמצאה פונקציית deleteDeliveryListing בשרת. פרוס Cloud Functions (us-central1), למשל: firebase deploy --only functions',
                );
              } else if (code.includes('failed-precondition')) {
                Alert.alert(
                  'לא ניתן למחוק',
                  msg || 'אפשר למחוק רק לפני המועד המתוכנן, ולפני תחילת ביצוע המשלוח.',
                );
              } else {
                Alert.alert('שגיאה', msg || 'לא ניתן למחוק את הפרסום.');
              }
            } finally {
              setDeleteListingBusy(false);
            }
          },
        },
      ],
    );
  };

  const showPickupSafetyTips = () => {
    Alert.alert(
      'ביטחון לפני האיסוף',
      '• ודאו שפרטי האיסוף והמיקום מדויקים לפני המפגש.\n' +
        '• שתפו את קוד המסירה רק עם המקבל הרשמי.\n' +
        '• במקרה של חשד או אי־נוחות — עצרו והתקשרו לעזרה.',
      [{ text: 'הבנתי', style: 'default' }],
    );
  };

  return (
    <View style={styles.container}>
      <ScrollView
        style={styles.scrollView}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        {/* Hero image slider - full width */}
        {hasImages ? (
          <View style={styles.heroWrap}>
            <ScrollView
              horizontal
              pagingEnabled
              onMomentumScrollEnd={onHeroScroll}
              showsHorizontalScrollIndicator={false}
              style={styles.heroSlider}
              contentContainerStyle={styles.heroSliderContent}
            >
              {images.map((uri: string, index: number) => (
                <View key={index} style={styles.heroSlide}>
                  <Image source={{ uri }} style={styles.heroImage} resizeMode="cover" />
                </View>
              ))}
            </ScrollView>
            {/* Price overlay - bottom left */}
            <View style={styles.heroPricePill}>
              <Text style={styles.heroPriceValue}>₪{delivery.price}</Text>
            </View>
            {/* Pagination dots - bottom center */}
            {images.length > 1 && (
              <View style={styles.pagination}>
                {images.map((_, i) => (
                  <View
                    key={i}
                    style={[styles.dot, i === currentImageIndex && styles.dotActive]}
                  />
                ))}
              </View>
            )}
          </View>
        ) : null}
        {!hasImages && (
          <View style={styles.heroPlaceholder}>
            <Icon name="image-outline" size={64} color={COLORS.textSecondary} />
            <Text style={styles.heroPlaceholderText}>אין תמונות</Text>
          </View>
        )}

        {/* Content - padded */}
        <View style={styles.content}>
          {delivery.source === 'trip_interest' && delivery.linkedTripId ? (
            <View style={styles.tripInterestBanner}>
              <Text style={styles.tripInterestBannerText}>
                רשומה זו נוצרה מבקשת עניין בנסיעה של נהג. תאריך ושעות הנסיעה נקבעו בפרסום הנהג; כאן מופיעים
                פרטי החבילה שמילאת.
              </Text>
              <TouchableOpacity
                onPress={() =>
                  navigation.navigate('TripDetails', { tripId: String(delivery.linkedTripId) })
                }
                activeOpacity={0.85}
              >
                <Text style={styles.tripInterestBannerLink}>מעבר לפרטי הנסיעה</Text>
              </TouchableOpacity>
            </View>
          ) : null}

          {/* Sender: assigned driver status — pending vs approved (green) + profile + safety before departure */}
          {isDeliveryOwner ? (
            <View
              style={
                delivery.assignedDriverId ? styles.senderDriverCardApproved : styles.senderDriverCardPending
              }
            >
              <Text style={styles.senderDriverSectionTitle}>נהג למשלוח</Text>
              {!delivery.assignedDriverId ? (
                <View style={styles.senderDriverRow}>
                  <Icon name="account-clock-outline" size={32} color={COLORS.textSecondary} />
                  <View style={styles.senderDriverTextCol}>
                    <Text style={styles.senderDriverPendingTitle}>עדיין לא אישרת נהג</Text>
                    <Text style={styles.senderDriverPendingHint}>
                      כשמישהו יבקש לבצע את המשלוח — תוכל לאשר אותו ממסך ההודעות.
                    </Text>
                  </View>
                </View>
              ) : (
                <>
                  <TouchableOpacity
                    style={styles.senderDriverProfileRow}
                    onPress={openAssignedDriverProfile}
                    activeOpacity={0.85}
                    accessibilityRole="button"
                    accessibilityLabel="מעבר לפרופיל הנהג"
                  >
                    {assignedDriverProfile?.profileImageUrl ? (
                      <Image
                        source={{ uri: assignedDriverProfile.profileImageUrl }}
                        style={styles.senderDriverAvatar}
                      />
                    ) : (
                      <View style={[styles.senderDriverAvatar, styles.senderDriverAvatarPh]}>
                        <Icon name="account" size={28} color={COLORS.textSecondary} />
                      </View>
                    )}
                    <View style={styles.senderDriverTextCol}>
                      <Text style={styles.senderDriverName}>{assignedDriverDisplayName}</Text>
                    </View>
                    <Icon name="chevron-left" size={22} color={COLORS.primary} />
                  </TouchableOpacity>

                  <Text style={styles.senderDriverStatus}>
                    {hasDriverDeparted
                      ? 'הנהג סימן שיצא לדרך'
                      : 'ממתין ליציאה לדרך מהנהג'}
                  </Text>

                  {!hasDriverDeparted && scheduledStartMs !== null ? (
                    <View style={styles.senderDriverTimeRow}>
                      <Icon name="clock-outline" size={18} color={COLORS.textSecondary} />
                      <Text style={styles.senderDriverTimeHint}>
                        {`זמן מתוכנן: ${scheduledStartLabel ?? ''}`}
                      </Text>
                    </View>
                  ) : null}

                  {!hasDriverDeparted ? (
                    <TouchableOpacity
                      style={styles.senderSafetyOutlineBtn}
                      onPress={showPickupSafetyTips}
                      activeOpacity={0.85}
                    >
                      <Icon name="shield-check-outline" size={20} color={COLORS.primary} />
                      <Text style={styles.senderSafetyOutlineBtnText}>ביטחון לפני האיסוף</Text>
                    </TouchableOpacity>
                  ) : null}

                  {!hasDriverDeparted && !!delivery.assignedDriverPhone ? (
                    <TouchableOpacity
                      style={styles.senderCallDriverBtn}
                      onPress={callAssignedDriver}
                      activeOpacity={0.9}
                    >
                      <Icon name="phone" size={20} color="#fff" />
                      <Text style={styles.senderCallDriverBtnText}>התקשר לנהג</Text>
                    </TouchableOpacity>
                  ) : null}
                </>
              )}
            </View>
          ) : null}

          {/* Title + route: owner always sees addresses; other users only after a driver is assigned */}
          <Text style={styles.title}>{delivery.title}</Text>
          {showRouteLocations ? (
            <View style={styles.locationRow}>
              <Icon name="map-marker-outline" size={18} color={COLORS.textSecondary} />
              <Text style={styles.locationText} numberOfLines={2}>
                {delivery.origin}
                <Icon name="arrow-left" size={14} color={COLORS.textSecondary} />
                {delivery.destination}
              </Text>
            </View>
          ) : (
            <View style={styles.locationRow}>
              <Icon name="map-marker-off-outline" size={18} color={COLORS.textSecondary} />
              <Text style={styles.locationPlaceholder}>המיקום יוצג לאחר אישור נהג למשלוח</Text>
            </View>
          )}

                    {/* Description */}
                    {delivery.description ? (
            <View style={styles.section}>
              <Text style={styles.descriptionText}>{delivery.description}</Text>
            </View>
          ) : null}



          {/* Property details - icon grid */}
          <View style={styles.section}>
            <View style={styles.detailsGrid}>
              <View style={styles.detailItem}>
                <View style={styles.detailIconWrap}>
                  <Icon name="weight-kilogram" size={22} color={COLORS.primary} />
                </View>
                <Text style={styles.detailItemText}>{delivery.weight} ק"ג</Text>
              </View>
              <View style={styles.detailItem}>
                <View style={styles.detailIconWrap}>
                  <Icon name="package-variant" size={22} color={COLORS.primary} />
                </View>
                <Text style={styles.detailItemText}>{delivery.packageType}</Text>
              </View>
              <View style={styles.detailItem}>
                <View style={styles.detailIconWrap}>
                  <Icon name="calendar" size={22} color={COLORS.primary} />
                </View>
                <Text style={styles.detailItemText}>{delivery.date}</Text>
              </View>
              {showRouteLocations && (
                <>
                  <View style={styles.detailItem}>
                    <View style={styles.detailIconWrap}>
                      <Icon name="map-marker" size={22} color={COLORS.primary} />
                    </View>
                    <Text style={styles.detailItemText} numberOfLines={2}>
                      מוצא: {delivery.origin}
                    </Text>
                  </View>
                  <View style={styles.detailItem}>
                    <View style={styles.detailIconWrap}>
                      <Icon name="map-marker-check" size={22} color={COLORS.primary} />
                    </View>
                    <Text style={styles.detailItemText} numberOfLines={2}>
                      יעד: {delivery.destination}
                    </Text>
                  </View>
                </>
              )}
            </View>
          </View>



          {delivery.isRescue === true && (
            <View style={styles.rescueInfoCard}>
              <Text style={styles.rescueInfoTitle}>
                שים לב: זו משימת חילוץ. יש לאסוף את החבילה מהנהג הקודם.
              </Text>
              {!!delivery.originalDriverPhone && (
                <TouchableOpacity
                  style={styles.rescueCallBtn}
                  onPress={() => Linking.openURL(`tel:${delivery.originalDriverPhone}`)}
                >
                  <Icon name="phone" size={18} color="#fff" />
                  <Text style={styles.rescueCallBtnText}>התקשר למחזיק הנוכחי</Text>
                </TouchableOpacity>
              )}
            </View>
          )}

          {/* Verification code & share (sender side, active deliveries only; trip-interest: only after driver approved → code exists) */}
          {delivery.createdBy === auth().currentUser?.uid &&
            delivery.status !== 'completed' &&
            delivery.source === 'trip_interest' &&
            !delivery.deliveryCode && (
              <View style={styles.section}>
                <View style={styles.verificationPendingCard}>
                  <Icon name="clock-outline" size={22} color={COLORS.textSecondary} />
                  <Text style={styles.verificationPendingText}>
                    קוד האימות למסירה ייווצר רק לאחר שהנהג יאשר את בקשת העניין בנסיעה. עד אז לא ניתן לשלוח את
                    ה־PIN למקבל ב־WhatsApp.
                  </Text>
                </View>
              </View>
            )}

          {delivery.createdBy === auth().currentUser?.uid &&
            delivery.status !== 'completed' &&
            !!delivery.deliveryCode && (
              <View style={styles.section}>
                <View style={styles.verificationCard}>
                  <View style={styles.verificationHeader}>
                    <Text style={styles.verificationTitle}>קוד אימות למסירה</Text>
                    <Icon name="shield-check-outline" size={20} color={COLORS.primary} />
                  </View>
                  <Text style={styles.verificationCode}>{delivery.deliveryCode}</Text>
                  <Text style={styles.verificationHint}>
                    שתף את הקוד הזה עם המקבל. הנהג יבקש אותו בעת המסירה כדי לאשר קבלה.
                  </Text>
                  <View style={styles.verificationActions}>
                    <TouchableOpacity
                      style={styles.verificationShareBtn}
                      onPress={() =>
                        shareToWhatsApp(delivery.receiverPhone, delivery.deliveryCode)
                      }
                    >
                      <Icon name="whatsapp" size={22} color="#fff" />
                      <Text style={styles.verificationShareText}>שלח ב־WhatsApp</Text>
                    </TouchableOpacity>
                  </View>
                </View>
              </View>
            )}

          {/* Contact - only visible when owner has approved this driver (assignedDriverId) */}
          {delivery.assignedDriverId === auth().currentUser?.uid && (
            <View style={styles.contactCard}>
              <View style={styles.contactRow}>
                <View style={styles.avatarWrap}>
                  <Icon name="account" size={32} color={COLORS.textSecondary} />
                </View>
                <View style={styles.contactInfo}>
                  <Text style={styles.contactName}>{delivery.createdByName}</Text>
                  <Text style={styles.contactRole}>מפרסם המשלוח</Text>
                </View>
                <View style={styles.contactActions}>
                  <TouchableOpacity style={styles.contactIconBtn} onPress={handleCall}>
                    <Icon name="phone-outline" size={22} color={COLORS.textPrimary} />
                  </TouchableOpacity>
                  <TouchableOpacity style={styles.contactIconBtn}>
                    <Icon name="message-outline" size={22} color={COLORS.textPrimary} />
                  </TouchableOpacity>
                </View>
              </View>
              {delivery.createdByPhone ? (
                <TouchableOpacity style={styles.phoneButton} onPress={handleCall}>
                  <Icon name="phone" size={20} color="#fff" />
                  <Text style={styles.phoneButtonText}>{delivery.createdByPhone}</Text>
                </TouchableOpacity>
              ) : null}
            </View>
          )}

          {/* Sender explicit rating CTA for completed deliveries */}
          {delivery.createdBy === auth().currentUser?.uid &&
            delivery.status === 'completed' &&
            !delivery.senderRatedDriver &&
            delivery.assignedDriverId && (
              <TouchableOpacity
                style={styles.rateDriverButton}
                onPress={() => {
                  setRatingTarget({ userId: delivery.assignedDriverId, role: 'driver' });
                  setShowRatingModal(true);
                }}
              >
                <Icon name="star-circle" size={20} color="#fff" />
                <Text style={styles.rateDriverButtonText}>דרג נהג</Text>
              </TouchableOpacity>
            )}

          {/* Driver explicit rating CTA for completed deliveries */}
          {delivery.assignedDriverId === auth().currentUser?.uid &&
            delivery.status === 'completed' &&
            !delivery.driverRatedSender &&
            delivery.createdBy && (
              <TouchableOpacity
                style={styles.rateDriverButton}
                onPress={() => {
                  setRatingTarget({ userId: delivery.createdBy, role: 'sender' });
                  setShowRatingModal(true);
                }}
              >
                <Icon name="star-circle" size={20} color="#fff" />
                <Text style={styles.rateDriverButtonText}>דרג שולח</Text>
              </TouchableOpacity>
            )}

          {canSenderDeleteListing ? (
            <View style={styles.deleteListingSection}>
              <Text style={styles.deleteListingHint}>
                מחיקת פרסום זמינה רק לפני המועד המתוכנן (נבדק בשרת). אם יש נהג מאושר — יישלח לו עדכון.
              </Text>
              <TouchableOpacity
                style={[styles.deleteListingBtn, deleteListingBusy && styles.deleteListingBtnDisabled]}
                onPress={handleDeleteDeliveryListing}
                activeOpacity={0.85}
                disabled={deleteListingBusy}
              >
                {deleteListingBusy ? (
                  <ActivityIndicator size="small" color={COLORS.error} />
                ) : (
                  <>
                    <Icon name="trash-can-outline" size={22} color={COLORS.error} />
                    <Text style={styles.deleteListingLabel}>מחק פרסום משלוח</Text>
                  </>
                )}
              </TouchableOpacity>
            </View>
          ) : null}

          <View style={styles.bottomSpacer} />
        </View>
      </ScrollView>

      {/* Transparent overlay header - image shows through */}
      <View style={styles.header} pointerEvents="box-none">
        {delivery.createdBy === auth().currentUser?.uid ? (
          <View style={styles.headerButton} />
        ) : (
          <TouchableOpacity onPress={toggleLike} style={styles.headerButton}>
            <Icon
              name={isLiked ? 'heart' : 'heart-outline'}
              size={26}
              color={isLiked ? COLORS.error : COLORS.textPrimary}
            />
          </TouchableOpacity>
        )}
        <TouchableOpacity onPress={() => navigation.goBack()} style={styles.headerButton}>
          <Icon name="arrow-right" size={24} color={COLORS.textPrimary} />
        </TouchableOpacity>
      </View>

      {/* Approved driver: manual start (replaces interest after sender approves) */}
      {showDriverStartBar ? (
        <View style={[styles.bottomBar, styles.bottomBarWithHint]}>
          <Text style={styles.bottomBarCoordHint}>
            {scheduledStartMs
              ? `זמן יציאה מתוכנן: ${scheduledStartLabel ?? ''} — האישור נבדק לפי זמן שרת`
              : 'אין שעה שמורה במשלוח — אשר כשאתה יוצא בפועל (תאם עם השולח).'}
          </Text>
          <TouchableOpacity
            style={[
              styles.ctaButton,
              startingNow && styles.ctaButtonDisabled,
            ]}
            onPress={handleMarkStartedNow}
            activeOpacity={startingNow ? 1 : 0.9}
            disabled={startingNow}
          >
            {startingNow ? (
              <ActivityIndicator size="small" color="#fff" />
            ) : (
              <Text style={styles.ctaButtonText}>
                יצאתי לדרך
              </Text>
            )}
          </TouchableOpacity>
        </View>
      ) : null}

      {/* Interest: only while no driver is assigned yet (after sender approves, assignedDriverId is set) */}
      {!showDriverStartBar &&
        !delivery.assignedDriverId &&
        delivery.createdBy !== auth().currentUser?.uid &&
        delivery.source !== 'trip_interest' &&
        delivery.status !== 'trip_interest_pending' && (
        <View style={styles.bottomBar}>
          {pendingInterestId ? (
            <TouchableOpacity
              style={styles.ctaButtonCancel}
              onPress={handleCancelInterest}
              activeOpacity={0.9}
              disabled={loading}
            >
              <Text style={styles.ctaButtonTextCancel}>ביטול עניין</Text>
            </TouchableOpacity>
          ) : (
            <TouchableOpacity
              style={styles.ctaButton}
              onPress={handleInterested}
              activeOpacity={0.9}
              disabled={loading}
            >
              <Text style={styles.ctaButtonText}>אני מעוניין במשלוח הזה</Text>
            </TouchableOpacity>
          )}
        </View>
      )}

      {/* Rating modal (two-way: sender rates driver, driver rates sender) */}
      <Modal visible={showRatingModal} transparent animationType="fade">
        <View style={styles.ratingModalOverlay}>
          <View style={styles.ratingModalContent}>
            <Text style={styles.ratingModalTitle}>
              {ratingTarget?.role === 'driver' ? 'דרג את הנהג' : 'דרג את השולח'}
            </Text>
            <Text style={styles.ratingModalHint}>
              {ratingTarget?.role === 'driver'
                ? 'איך הייתה החוויה עם הנהג במשלוח זה?'
                : 'איך הייתה החוויה עם השולח במשלוח זה?'}
            </Text>
            <View style={styles.starsRow}>
              {[1, 2, 3, 4, 5].map((s) => (
                <TouchableOpacity
                  key={s}
                  onPress={() => setRatingScore(s)}
                  style={styles.starBtn}
                  disabled={ratingLoading}
                >
                  <Icon
                    name={ratingScore >= s ? 'star' : 'star-outline'}
                    size={40}
                    color={ratingScore >= s ? '#FFB800' : COLORS.textSecondary}
                  />
                </TouchableOpacity>
              ))}
            </View>
            <TextInput
              style={styles.ratingCommentInput}
              value={ratingComment}
              onChangeText={setRatingComment}
              placeholder="הערה (אופציונלי)"
              placeholderTextColor={COLORS.textSecondary}
              multiline
              numberOfLines={3}
              textAlign="right"
              editable={!ratingLoading}
            />
            <TouchableOpacity
              style={[styles.ratingSubmitBtn, ratingLoading && styles.ratingSubmitDisabled]}
              onPress={submitRating}
              disabled={ratingLoading}
            >
              {ratingLoading ? (
                <ActivityIndicator size="small" color="#fff" />
              ) : (
                <Text style={styles.ratingSubmitText}>שלח דירוג</Text>
              )}
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.ratingSkipBtn}
              onPress={() => {
                setRatingTarget(null);
                setShowRatingModal(false);
                setRatingScore(0);
                setRatingComment('');
              }}
              disabled={ratingLoading}
            >
              <Text style={styles.ratingSkipText}>דלג</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  center: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: COLORS.background,
  },
  container: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  header: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    zIndex: 10,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: SPACING.lg,
    paddingTop: SPACING.xl + 8,
    paddingBottom: SPACING.md,
    backgroundColor: 'transparent',
  },
  headerButton: {
    width: 44,
    height: 44,
    justifyContent: 'center',
    alignItems: 'center',
  },
  headerTitle: {
    fontSize: 18,
    fontWeight: '800',
    color: COLORS.textPrimary,
    textShadowColor: 'rgba(0,0,0,0.75)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 3,
  },
  scrollView: {
    flex: 1,
  },
  scrollContent: {
    paddingBottom: 24,
  },
  tripInterestBanner: {
    backgroundColor: COLORS.primary + '18',
    borderRadius: RADIUS.lg,
    padding: SPACING.md,
    marginBottom: SPACING.lg,
    borderWidth: 1,
    borderColor: COLORS.primary,
  },
  tripInterestBannerText: {
    fontSize: 13,
    color: COLORS.textPrimary,
    textAlign: 'right',
    lineHeight: 20,
  },
  tripInterestBannerLink: {
    marginTop: SPACING.sm,
    fontSize: 14,
    fontWeight: '800',
    color: COLORS.primary,
    textAlign: 'right',
    textDecorationLine: 'underline',
  },
  heroWrap: {
    width: SCREEN_WIDTH,
    aspectRatio: 4 / 3,
    backgroundColor: COLORS.cardBackground,
  },
  heroSlider: {
    flex: 1,
  },
  heroSliderContent: {},
  heroSlide: {
    width: SCREEN_WIDTH,
    aspectRatio: 4 / 3,
  },
  heroImage: {
    width: '100%',
    height: '100%',
    
  },
  heroPricePill: {
    position: 'absolute',
    bottom: SPACING.lg,
    right: SPACING.xl,
    backgroundColor: 'rgba(0,0,0,0.6)',
    paddingHorizontal: SPACING.lg,
    paddingVertical: SPACING.sm,
    borderRadius: RADIUS.pill,
  },
  heroPriceLabel: {
    fontSize: 11,
    color: 'rgba(255,255,255,0.9)',
    fontWeight: '600',
  },
  heroPriceValue: {
    fontSize: 16,
    fontWeight: '800',
    color: '#fff',
  },
  pagination: {
    position: 'absolute',
    bottom: SPACING.lg,
    left: 0,
    right: 0,
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 6,
  },
  dot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: 'rgba(255,255,255,0.4)',
  },
  dotActive: {
    backgroundColor: '#fff',
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  heroPlaceholder: {
    width: SCREEN_WIDTH,
    aspectRatio: 4 / 3,
    backgroundColor: COLORS.cardBackground,
    justifyContent: 'center',
    alignItems: 'center',
  },
  heroPlaceholderText: {
    fontSize: 14,
    color: COLORS.textSecondary,
    marginTop: SPACING.sm,
  },
  content: {
    paddingHorizontal: SPACING.xl,
    paddingTop: SPACING.xl,
  },
  title: {
    fontSize: 22,
    fontWeight: '800',
    color: COLORS.textPrimary,
    marginBottom: SPACING.sm,
    textAlign: 'right',
  },
  locationRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: 6,
    marginBottom: SPACING.xl,
  },
  locationText: {
    fontSize: 14,
    color: COLORS.textSecondary,
    textAlign: 'right',
    flex: 1,
  },
  locationPlaceholder: {
    fontSize: 14,
    color: COLORS.textSecondary,
    textAlign: 'right',
    flex: 1,
    fontStyle: 'italic',
  },
  section: {
    marginBottom: SPACING.xxl,
  },
  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: SPACING.md,
  },
  sectionTitle: {
    fontSize: 18,
    fontWeight: '800',
    color: COLORS.textPrimary,
    textAlign: 'right',
  },
  seeAll: {
    fontSize: 14,
    color: COLORS.primary,
    fontWeight: '600',
  },
  photosScroll: {
    flexDirection: 'row',
    gap: SPACING.md,
    paddingVertical: 4,
  },
  photoThumb: {
    width: 88,
    height: 88,
    borderRadius: RADIUS.lg,
    overflow: 'hidden',
    backgroundColor: COLORS.cardBackground,
  },
  photoThumbImage: {
    width: '100%',
    height: '100%',
  },
  detailsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SPACING.md,
  },
  detailItem: {
    width: (SCREEN_WIDTH - SPACING.xl * 2 - SPACING.md * 2) / 2,
    backgroundColor: COLORS.cardBackground,
    borderRadius: RADIUS.lg,
    padding: SPACING.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  detailIconWrap: {
    width: 40,
    height: 40,
    borderRadius: RADIUS.md,
    backgroundColor: 'rgba(0,179,179,0.15)',
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: SPACING.sm,
  },
  detailItemText: {
    fontSize: 13,
    fontWeight: '600',
    color: COLORS.textPrimary,
    textAlign: 'right',
  },
  descriptionText: {
    fontSize: 15,
    lineHeight: 24,
    color: COLORS.textSecondary,
    textAlign: 'right',
  },
  rescueInfoCard: {
    backgroundColor: '#FFF4E5',
    borderWidth: 1,
    borderColor: '#F0B35A',
    borderRadius: RADIUS.lg,
    padding: SPACING.lg,
    marginBottom: SPACING.xl,
  },
  rescueInfoTitle: {
    color: '#8A4B00',
    fontWeight: '800',
    fontSize: 14,
    textAlign: 'right',
    lineHeight: 22,
  },
  rescueCallBtn: {
    marginTop: SPACING.md,
    backgroundColor: '#D9534F',
    borderRadius: RADIUS.md,
    paddingVertical: 10,
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row-reverse',
    gap: 8,
  },
  rescueCallBtnText: { color: '#fff', fontWeight: '800', fontSize: 14 },
  contactCard: {
    backgroundColor: COLORS.cardBackground,
    borderRadius: RADIUS.xl,
    padding: SPACING.xl,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  contactRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  avatarWrap: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: COLORS.background,
    justifyContent: 'center',
    alignItems: 'center',
    marginLeft: SPACING.lg,
  },
  contactInfo: {
    flex: 1,
    alignItems: 'flex-end',
  },
  contactName: {
    fontSize: 17,
    fontWeight: '800',
    color: COLORS.textPrimary,
  },
  contactRole: {
    fontSize: 13,
    color: COLORS.textSecondary,
    marginTop: 2,
  },
  contactActions: {
    flexDirection: 'row',
    gap: SPACING.sm,
  },
  contactIconBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: COLORS.background,
    justifyContent: 'center',
    alignItems: 'center',
  },
  phoneButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: COLORS.primary,
    borderRadius: RADIUS.lg,
    paddingVertical: SPACING.md,
    marginTop: SPACING.lg,
  },
  phoneButtonText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '700',
  },
  rateDriverButton: {
    marginTop: SPACING.xl,
    backgroundColor: '#FFB800',
    borderRadius: RADIUS.lg,
    paddingVertical: 14,
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row-reverse',
    gap: 8,
  },
  rateDriverButtonText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '800',
  },
  senderDriverCardPending: {
    marginBottom: SPACING.lg,
    backgroundColor: COLORS.background,
    borderRadius: RADIUS.xl,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: SPACING.lg,
  },
  senderDriverCardApproved: {
    marginBottom: SPACING.lg,
    backgroundColor: 'rgba(76, 175, 80, 0.12)',
    borderRadius: RADIUS.xl,
    borderWidth: 1,
    borderColor: 'rgba(76, 175, 80, 0.35)',
    padding: SPACING.lg,
  },
  senderDriverSectionTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.textSecondary,
    textAlign: 'right',
    marginBottom: SPACING.md,
  },
  senderDriverRow: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: SPACING.md,
  },
  senderDriverTextCol: {
    flex: 1,
    alignItems: 'flex-end',
  },
  senderDriverPendingTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: COLORS.textPrimary,
    textAlign: 'right',
  },
  senderDriverPendingHint: {
    fontSize: 13,
    color: COLORS.textSecondary,
    textAlign: 'right',
    marginTop: 4,
    lineHeight: 20,
  },
  senderDriverProfileRow: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: SPACING.md,
    paddingVertical: SPACING.xs,
  },
  senderDriverAvatar: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: COLORS.cardBackground,
  },
  senderDriverAvatarPh: {
    justifyContent: 'center',
    alignItems: 'center',
  },
  senderDriverName: {
    fontSize: 17,
    fontWeight: '800',
    color: COLORS.textPrimary,
    textAlign: 'right',
  },
  senderDriverLinkHint: {
    fontSize: 12,
    color: COLORS.primary,
    textAlign: 'right',
    marginTop: 2,
  },
  senderDriverStatus: {
    fontSize: 13,
    color: COLORS.textSecondary,
    textAlign: 'right',
    marginTop: SPACING.sm,
  },
  senderDriverTimeRow: {
    flexDirection: 'row-reverse',
    alignItems: 'flex-start',
    gap: 8,
    marginTop: SPACING.sm,
  },
  senderDriverTimeHint: {
    flex: 1,
    fontSize: 12,
    color: COLORS.textSecondary,
    textAlign: 'right',
    lineHeight: 18,
  },
  senderSafetyOutlineBtn: {
    marginTop: SPACING.md,
    flexDirection: 'row-reverse',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: SPACING.sm,
    paddingHorizontal: SPACING.md,
    borderRadius: RADIUS.lg,
    borderWidth: 1,
    borderColor: COLORS.primary,
    backgroundColor: 'rgba(255,255,255,0.5)',
  },
  senderSafetyOutlineBtnText: {
    fontSize: 15,
    fontWeight: '700',
    color: COLORS.primary,
  },
  senderCallDriverBtn: {
    marginTop: SPACING.sm,
    flexDirection: 'row-reverse',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: COLORS.primary,
    borderRadius: RADIUS.lg,
    paddingVertical: SPACING.sm,
  },
  senderCallDriverBtnText: {
    color: '#fff',
    fontSize: 15,
    fontWeight: '700',
  },
  verificationPendingCard: {
    flexDirection: 'row-reverse',
    alignItems: 'flex-start',
    gap: SPACING.md,
    backgroundColor: COLORS.background,
    borderRadius: RADIUS.xl,
    padding: SPACING.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  verificationPendingText: {
    flex: 1,
    fontSize: 14,
    color: COLORS.textSecondary,
    textAlign: 'right',
    lineHeight: 22,
  },
  verificationCard: {
    backgroundColor: COLORS.cardBackground,
    borderRadius: RADIUS.xl,
    padding: SPACING.xl,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  verificationHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: SPACING.md,
  },
  verificationTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: COLORS.textPrimary,
  },
  verificationCode: {
    fontSize: 28,
    fontWeight: '900',
    letterSpacing: 6,
    color: COLORS.primary,
    textAlign: 'center',
    marginVertical: SPACING.sm,
  },
  verificationHint: {
    fontSize: 13,
    color: COLORS.textSecondary,
    textAlign: 'right',
    marginTop: SPACING.sm,
  },
  verificationActions: {
    marginTop: SPACING.lg,
    flexDirection: 'row',
    justifyContent: 'flex-end',
  },
  verificationShareBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#25D366',
    borderRadius: RADIUS.lg,
    paddingHorizontal: SPACING.lg,
    paddingVertical: SPACING.sm,
  },
  verificationShareText: {
    color: '#fff',
    fontSize: 14,
    fontWeight: '700',
  },
  deleteListingSection: {
    marginHorizontal: SPACING.xl,
    marginTop: 8,
    padding: SPACING.lg,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.cardBackground,
  },
  deleteListingHint: {
    fontSize: 12,
    color: COLORS.textSecondary,
    textAlign: 'right',
    lineHeight: 18,
    marginBottom: SPACING.md,
  },
  deleteListingBtn: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 14,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: COLORS.error,
    backgroundColor: 'rgba(255,79,79,0.06)',
  },
  deleteListingBtnDisabled: { opacity: 0.6 },
  deleteListingLabel: { fontSize: 16, fontWeight: '700', color: COLORS.error },

  bottomSpacer: {
    height: 100,
  },
  bottomBar: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    paddingHorizontal: SPACING.xl,
    paddingTop: SPACING.lg,
    paddingBottom: SPACING.xl + 24,
    backgroundColor: COLORS.background,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
  },
  bottomBarWithHint: {
    paddingTop: SPACING.md,
  },
  bottomBarCoordHint: {
    fontSize: 13,
    color: COLORS.textSecondary,
    textAlign: 'right',
    marginBottom: SPACING.md,
    lineHeight: 20,
  },
  ctaButton: {
    backgroundColor: COLORS.primary,
    borderRadius: RADIUS.xl,
    paddingVertical: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ctaButtonDisabled: {
    backgroundColor: COLORS.textSecondary,
    opacity: 0.55,
  },
  ctaButtonText: {
    color: '#fff',
    fontSize: 18,
    fontWeight: '800',
  },
  ctaButtonTextDisabled: {
    color: 'rgba(255,255,255,0.9)',
  },
  ctaButtonCancel: {
    backgroundColor: 'transparent',
    borderRadius: RADIUS.xl,
    paddingVertical: 16,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: COLORS.error,
  },
  ctaButtonTextCancel: {
    color: COLORS.error,
    fontSize: 18,
    fontWeight: '800',
  },
  ratingModalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: SPACING.xl,
  },
  ratingModalContent: {
    backgroundColor: COLORS.cardBackground,
    borderRadius: RADIUS.xl,
    padding: SPACING.xxl,
    width: '100%',
    maxWidth: 340,
  },
  ratingModalTitle: {
    fontSize: 20,
    fontWeight: '800',
    color: COLORS.textPrimary,
    textAlign: 'center',
    marginBottom: SPACING.sm,
  },
  ratingModalHint: {
    fontSize: 14,
    color: COLORS.textSecondary,
    textAlign: 'center',
    marginBottom: SPACING.lg,
  },
  starsRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 8,
    marginBottom: SPACING.xl,
  },
  starBtn: {
    padding: 4,
  },
  ratingCommentInput: {
    backgroundColor: COLORS.background,
    borderRadius: RADIUS.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    paddingHorizontal: SPACING.lg,
    paddingVertical: SPACING.md,
    fontSize: 15,
    color: COLORS.textPrimary,
    marginBottom: SPACING.lg,
    minHeight: 72,
    textAlignVertical: 'top',
  },
  ratingSubmitBtn: {
    backgroundColor: COLORS.primary,
    borderRadius: RADIUS.lg,
    paddingVertical: 14,
    alignItems: 'center',
    marginBottom: SPACING.sm,
  },
  ratingSubmitDisabled: {
    opacity: 0.6,
  },
  ratingSubmitText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '800',
  },
  ratingSkipBtn: {
    alignItems: 'center',
    paddingVertical: SPACING.sm,
  },
  ratingSkipText: {
    fontSize: 15,
    color: COLORS.textSecondary,
    fontWeight: '600',
  },
});

export default DeliveryDetailsScreen;
