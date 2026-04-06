import React, { useEffect, useMemo, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  ActivityIndicator,
  Image,
  TouchableOpacity,
  Alert,
  FlatList,
  Linking,
} from 'react-native';
import firestore from '@react-native-firebase/firestore';
import firebase from '@react-native-firebase/app';
import auth from '@react-native-firebase/auth';
import { RouteProp } from '@react-navigation/native';
import { StackNavigationProp } from '@react-navigation/stack';
import { RootStackParamList } from '../types/navigation';
import { COLORS, SPACING, RADIUS } from '../constants/Colors';
import { generateDeliveryPinCode } from '../utils/deliveryCode';
import { sendPushNotification } from '../services/sendPushNotification';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';

type Props = {
  navigation: StackNavigationProp<RootStackParamList, 'UserProfile'>;
  route: RouteProp<RootStackParamList, 'UserProfile'>;
};

type NotifData = Record<string, unknown> & {
  type?: string;
  status?: string;
  senderId?: string;
  driverId?: string;
  tripId?: string;
  deliveryId?: string;
  tripTitle?: string;
  deliveryTitle?: string;
  senderName?: string;
  driverPhone?: string;
  interestPayload?: Record<string, unknown>;
};

type ProfileDeliveryItem = {
  id: string;
  title: string;
  origin: string;
  destination: string;
  price: number;
  status?: string;
  images?: string[];
  createdAt?: { toMillis: () => number };
};

type ProfileTripItem = {
  id: string;
  origin: string;
  destination: string;
  departureDate?: string;
  departureTime?: string;
  status?: string;
  createdAt?: { toMillis: () => number };
};

type RatingReviewItem = {
  id: string;
  reviewerId: string;
  reviewerName: string;
  reviewerPhotoUrl?: string;
  score: number;
  comment: string;
  ratedAtMillis: number;
};

export default function UserProfileScreen({ route, navigation }: Props): React.JSX.Element {
  const { userId, deliveryId, notificationId: routeNotificationId } = route.params;
  const currentUid = auth().currentUser?.uid;

  const [profile, setProfile] = useState<any>(null);
  const [delivery, setDelivery] = useState<any>(null);
  const [notifData, setNotifData] = useState<NotifData | null>(null);
  const [resolvedNotificationId, setResolvedNotificationId] = useState<string | null>(null);
  const [loadingProfile, setLoadingProfile] = useState(true);
  const [loadingDelivery, setLoadingDelivery] = useState(!!deliveryId);
  const [loadingResolvedNotif, setLoadingResolvedNotif] = useState(!!deliveryId && !routeNotificationId);
  const [loadingNotif, setLoadingNotif] = useState(!!routeNotificationId);
  const [actionLoading, setActionLoading] = useState(false);
  const [activeDeliveriesForSender, setActiveDeliveriesForSender] = useState<ProfileDeliveryItem[]>([]);
  const [activeTripsForDriver, setActiveTripsForDriver] = useState<ProfileTripItem[]>([]);
  const [ratingReviews, setRatingReviews] = useState<RatingReviewItem[]>([]);

  const effectiveNotificationId = routeNotificationId || resolvedNotificationId || null;

  useEffect(() => {
    setLoadingProfile(true);
    const unsubscribeProfile = firestore()
      .collection('profiles')
      .doc(userId)
      .onSnapshot(
        (doc) => {
          setProfile(doc.exists ? doc.data() : null);
          setLoadingProfile(false);
        },
        () => {
          setProfile(null);
          setLoadingProfile(false);
        },
      );

    return () => {
      unsubscribeProfile();
      setLoadingProfile(false);
    };
  }, [userId]);

  useEffect(() => {
    if (!deliveryId) {
      setDelivery(null);
      setLoadingDelivery(false);
      return;
    }
    const unsubscribeDelivery = firestore()
      .collection('deliveries')
      .doc(deliveryId)
      .onSnapshot(
        (doc) => {
          setDelivery(doc.exists ? { id: doc.id, ...doc.data() } : null);
          setLoadingDelivery(false);
        },
        () => {
          setDelivery(null);
          setLoadingDelivery(false);
        },
      );

    return () => {
      unsubscribeDelivery();
      setLoadingDelivery(false);
    };
  }, [deliveryId]);

  useEffect(() => {
    if (!deliveryId || routeNotificationId) {
      setLoadingResolvedNotif(false);
      return;
    }
    let cancelled = false;
    setLoadingResolvedNotif(true);
    (async () => {
      try {
        const snap = await firestore()
          .collection('notifications')
          .where('deliveryId', '==', deliveryId)
          .where('driverId', '==', userId)
          .where('type', '==', 'INTEREST_REQUEST')
          .get();
        if (cancelled) return;
        const pending = snap.docs.find((d) => (d.data() as { status?: string }).status === 'pending');
        setResolvedNotificationId(pending?.id ?? null);
      } finally {
        setLoadingResolvedNotif(false);
      }
    })();
    return () => {
      cancelled = true;
      setLoadingResolvedNotif(false);
    };
  }, [deliveryId, userId, routeNotificationId]);

  useEffect(() => {
    if (!effectiveNotificationId) {
      setNotifData(null);
      setLoadingNotif(false);
      return;
    }
    setLoadingNotif(true);
    const unsub = firestore()
      .collection('notifications')
      .doc(effectiveNotificationId)
      .onSnapshot(
        (doc) => {
          setNotifData(doc.exists ? ({ id: doc.id, ...doc.data() } as NotifData) : null);
          setLoadingNotif(false);
        },
        () => {
          setNotifData(null);
          setLoadingNotif(false);
        },
      );
    return () => {
      unsub();
      setLoadingNotif(false);
    };
  }, [effectiveNotificationId]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const [createdSnap, tripsSnap, senderRatedSnap, driverRatedSnap] = await Promise.all([
          firestore().collection('deliveries').where('createdBy', '==', userId).get(),
          firestore().collection('trips').where('driverId', '==', userId).get(),
          firestore().collection('deliveries').where('senderRatedDriverId', '==', userId).get(),
          firestore().collection('deliveries').where('driverRatedSenderId', '==', userId).get(),
        ]);
        if (cancelled) return;

        const activeSenderStatuses = new Set(['pending', 'rescue_pending', 'active', 'trip_interest_pending']);
        const senderDeliveries = createdSnap.docs
          .map((doc) => {
            const d = doc.data() as any;
            return {
              id: doc.id,
              title: String(d.title || ''),
              origin: String(d.origin || ''),
              destination: String(d.destination || ''),
              price: Number(d.price || 0),
              status: d.status,
              images: Array.isArray(d.images) ? d.images : [],
              createdAt: d.createdAt,
            } as ProfileDeliveryItem;
          })
          .filter((d) => activeSenderStatuses.has(String(d.status || '').toLowerCase()))
          .filter((d) => d.id !== deliveryId)
          .sort((a, b) => (b.createdAt?.toMillis?.() ?? 0) - (a.createdAt?.toMillis?.() ?? 0))
          .slice(0, 8);
        setActiveDeliveriesForSender(senderDeliveries);

        const driverTrips = tripsSnap.docs
          .map((doc) => {
            const d = doc.data() as any;
            return {
              id: doc.id,
              origin: String(d.origin || ''),
              destination: String(d.destination || ''),
              departureDate: d.departureDate,
              departureTime: d.departureTime,
              status: d.status,
              createdAt: d.createdAt,
            } as ProfileTripItem;
          })
          .filter((t) => String(t.status || '').toLowerCase() === 'active')
          .sort((a, b) => (b.createdAt?.toMillis?.() ?? 0) - (a.createdAt?.toMillis?.() ?? 0))
          .slice(0, 8);
        setActiveTripsForDriver(driverTrips);

        const fromSender = senderRatedSnap.docs
          .map((doc) => {
            const d = doc.data() as any;
            const reviewerId = String(d.createdBy || '');
            const score = Number(d.senderRatingScore ?? 0);
            if (!reviewerId || !Number.isFinite(score) || score < 1 || score > 5) return null;
            return {
              id: `${doc.id}-sender`,
              reviewerId,
              reviewerName: 'משתמש',
              score,
              comment: String(d.senderRatingComment ?? '').trim(),
              ratedAtMillis: d.senderRatedAt?.toMillis?.() ?? 0,
            } as RatingReviewItem;
          })
          .filter((r): r is RatingReviewItem => Boolean(r));

        const fromDriver = driverRatedSnap.docs
          .map((doc) => {
            const d = doc.data() as any;
            const reviewerId = String(d.assignedDriverId || '');
            const score = Number(d.driverRatingScore ?? 0);
            if (!reviewerId || !Number.isFinite(score) || score < 1 || score > 5) return null;
            return {
              id: `${doc.id}-driver`,
              reviewerId,
              reviewerName: 'משתמש',
              score,
              comment: String(d.driverRatingComment ?? '').trim(),
              ratedAtMillis: d.driverRatedAt?.toMillis?.() ?? 0,
            } as RatingReviewItem;
          })
          .filter((r): r is RatingReviewItem => Boolean(r));

        const mergedReviews = [...fromSender, ...fromDriver].sort(
          (a, b) => b.ratedAtMillis - a.ratedAtMillis,
        );
        const reviewerIds = Array.from(new Set(mergedReviews.map((r) => r.reviewerId)));
        const profileById: Record<string, { fullNameOrCompany?: string; profileImageUrl?: string }> = {};
        for (let i = 0; i < reviewerIds.length; i += 10) {
          const chunk = reviewerIds.slice(i, i + 10);
          const profilesSnap = await firestore()
            .collection('profiles')
            .where(firestore.FieldPath.documentId(), 'in', chunk)
            .get();
          profilesSnap.docs.forEach((p) => {
            profileById[p.id] = p.data() as any;
          });
        }
        if (cancelled) return;
        setRatingReviews(
          mergedReviews.map((r) => ({
            ...r,
            reviewerName: String(profileById[r.reviewerId]?.fullNameOrCompany || 'משתמש'),
            reviewerPhotoUrl: profileById[r.reviewerId]?.profileImageUrl,
          })),
        );
      } catch {
        if (!cancelled) {
          setActiveDeliveriesForSender([]);
          setActiveTripsForDriver([]);
          setRatingReviews([]);
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [userId, deliveryId]);

  const averageRating = useMemo(() => {
    if (typeof profile?.averageRating === 'number') {
      return profile.averageRating.toFixed(1);
    }
    if (profile?.ratingCount != null && profile?.ratingCount > 0) {
      return (Number(profile.ratingSum) / Number(profile.ratingCount)).toFixed(1);
    }
    return '0.0';
  }, [profile]);

  const ratingCount = useMemo(() => Number(profile?.ratingCount ?? 0), [profile?.ratingCount]);

  const deliveryStatus = String(delivery?.status ?? '').toLowerCase();
  const isDeliveryAvailable =
    deliveryStatus === 'pending' || deliveryStatus === 'rescue_pending' || deliveryStatus === 'active';

  const tripInterestDecision =
    notifData?.type === 'TRIP_INTEREST_REQUEST' &&
    currentUid === notifData.driverId &&
    userId === notifData.senderId &&
    notifData.status === 'pending';

  const tripInterestReadOnly =
    notifData?.type === 'TRIP_INTEREST_REQUEST' &&
    currentUid === notifData.senderId &&
    userId === notifData.driverId;

  const deliveryInterestDecision =
    notifData?.type === 'INTEREST_REQUEST' &&
    currentUid === notifData.senderId &&
    userId === notifData.driverId &&
    notifData.status === 'pending';

  const showPinnedInterest =
    Boolean(notifData && effectiveNotificationId) &&
    (tripInterestDecision || tripInterestReadOnly || deliveryInterestDecision);

  const loading =
    loadingProfile ||
    (deliveryId ? loadingDelivery : false) ||
    loadingResolvedNotif ||
    (effectiveNotificationId ? loadingNotif : false);

  const handleRejectTrip = async () => {
    if (!effectiveNotificationId) return;
    setActionLoading(true);
    try {
      await firestore().collection('notifications').doc(effectiveNotificationId).update({
        status: 'rejected',
        rejectedAt: firebase.firestore.FieldValue.serverTimestamp(),
      });
      const did = notifData?.deliveryId;
      if (did) {
        await firestore()
          .collection('deliveries')
          .doc(String(did))
          .update({
            status: 'cancelled',
            updatedAt: firebase.firestore.FieldValue.serverTimestamp(),
          });
      }
      Alert.alert('בוצע', 'השולח יקבל התראה על דחיית הבקשה.');
    } catch (e: any) {
      Alert.alert('שגיאה', e?.message || 'לא ניתן לדחות.');
    } finally {
      setActionLoading(false);
    }
  };

  const handleApproveTrip = async () => {
    if (!effectiveNotificationId || !notifData?.tripId || !notifData?.senderId) return;
    setActionLoading(true);
    try {
      await firestore().runTransaction(async (tx) => {
        const notifRef = firestore().collection('notifications').doc(effectiveNotificationId);
        const tripRef = firestore().collection('trips').doc(String(notifData.tripId));
        const tripSnap = await tx.get(tripRef);
        if (!tripSnap.exists) throw new Error('הנסיעה לא נמצאה.');
        const tripData: any = tripSnap.data();
        if (tripData.approvedSenderId && tripData.approvedSenderId !== notifData.senderId) {
          throw new Error('כבר נבחר שולח אחר לנסיעה זו.');
        }

        const senderProfileRef = firestore().collection('profiles').doc(String(notifData.senderId));
        const senderSnap = await tx.get(senderProfileRef);
        const sp: any = senderSnap.exists ? senderSnap.data() : null;
        const senderPhone = sp?.phone || null;
        const senderName = sp?.fullNameOrCompany || String(notifData.senderName || 'שולח');

        tx.update(notifRef, { status: 'approved' });
        tx.update(tripRef, {
          approvedSenderId: notifData.senderId,
          approvedSenderPhone: senderPhone,
          approvedSenderName: senderName,
          interestedSenderIds: [],
          interestedCustomers: firebase.firestore.FieldValue.arrayUnion(notifData.senderId),
        });
      });

      const related = await firestore()
        .collection('notifications')
        .where('tripId', '==', notifData.tripId)
        .get();
      const driverIdStr = String(notifData.driverId ?? '');
      const driverProf = driverIdStr
        ? await firestore().collection('profiles').doc(driverIdStr).get()
        : null;
      const driverPhone = driverProf?.exists ? (driverProf.data()?.phone as string | undefined) ?? null : null;

      const batch = firestore().batch();
      related.docs.forEach((d) => {
        const data = d.data();
        if (
          d.id !== effectiveNotificationId &&
          data.type === 'TRIP_INTEREST_REQUEST' &&
          data.status === 'pending'
        ) {
          const otherDelId = data.deliveryId;
          if (otherDelId) {
            batch.update(firestore().collection('deliveries').doc(String(otherDelId)), {
              status: 'cancelled',
              updatedAt: firebase.firestore.FieldValue.serverTimestamp(),
            });
          }
          batch.delete(d.ref);
        }
      });

      if (notifData.deliveryId && driverIdStr) {
        batch.update(firestore().collection('deliveries').doc(String(notifData.deliveryId)), {
          status: 'in_progress',
          assignedDriverId: driverIdStr,
          assignedDriverPhone: driverPhone,
          deliveryCode: generateDeliveryPinCode(),
          updatedAt: firebase.firestore.FieldValue.serverTimestamp(),
        });
      }

      await batch.commit();

      navigation.replace('TripDetails', { tripId: String(notifData.tripId) });
    } catch (e: any) {
      Alert.alert('שגיאה', e?.message || 'לא הצלחנו לאשר את השולח.');
    } finally {
      setActionLoading(false);
    }
  };

  const handleApproveDeliveryInterest = async () => {
    if (!effectiveNotificationId || !notifData?.deliveryId || !notifData?.driverId) return;
    setActionLoading(true);
    try {
      await firestore().runTransaction(async (tx) => {
        const notifRef = firestore().collection('notifications').doc(effectiveNotificationId);
        const deliveryRef = firestore().collection('deliveries').doc(String(notifData.deliveryId));
        const deliverySnap = await tx.get(deliveryRef);

        if (!deliverySnap.exists) {
          throw new Error('המשלוח לא נמצא.');
        }

        const deliveryData: any = deliverySnap.data();

        if (deliveryData.assignedDriverId && deliveryData.assignedDriverId !== notifData.driverId) {
          throw new Error('המשלוח כבר שויך לנהג אחר.');
        }
        if (['in_progress', 'picked_up', 'completed', 'cancelled'].includes(deliveryData.status)) {
          throw new Error('לא ניתן לאשר משלוח שכבר יצא לדרך, הושלם או בוטל.');
        }

        const driverProfileRef = firestore().collection('profiles').doc(String(notifData.driverId));
        const driverSnap = await tx.get(driverProfileRef);
        const driverProfile: any = driverSnap.exists ? driverSnap.data() : null;
        const driverPhone = driverProfile?.phone || notifData.driverPhone || null;

        tx.update(notifRef, { status: 'approved' });
        tx.update(deliveryRef, {
          status: 'in_progress',
          assignedDriverId: notifData.driverId,
          assignedDriverPhone: driverPhone,
        });
      });

      navigation.replace('DeliveryDetails', { deliveryId: String(notifData.deliveryId) });
    } catch (e: any) {
      Alert.alert('שגיאה', e?.message || 'לא הצלחנו לעדכן את המערכת.');
    } finally {
      setActionLoading(false);
    }
  };

  const handleApproveDriverLegacy = async () => {
    if (!deliveryId || !userId) return;
    setActionLoading(true);
    try {
      const deliveryRef = firestore().collection('deliveries').doc(deliveryId);

      await firestore().runTransaction(async (tx) => {
        const snap = await tx.get(deliveryRef);
        if (!snap.exists) {
          throw new Error('משלוח לא נמצא');
        }

        const latest = snap.data() as any;
        const latestStatus = String(latest?.status ?? '').toLowerCase();
        if (latestStatus !== 'pending') {
          throw new Error('This delivery is no longer available.');
        }

        tx.update(deliveryRef, {
          status: 'active',
          assignedDriverId: userId,
          updatedAt: firestore.FieldValue.serverTimestamp(),
        });
      });

      const driverToken = profile?.fcmToken;
      if (!driverToken) {
        console.warn('[PUSH] Driver profile has no fcmToken:', userId);
      } else {
        await sendPushNotification(
          String(driverToken),
          'אישור משלוח! 🚀',
          'השולח אישר אותך למשלוח. פרטי האיסוף מחכים לך באפליקציה.',
          {
            type: 'DELIVERY_ASSIGNED',
            deliveryId: String(deliveryId),
          },
        );
      }

      Alert.alert('הצלחה', 'הנהג אושר בהצלחה.');
      navigation.replace('MainTabs', {
        screen: 'HomeTab',
        params: { focusDeliveryId: String(deliveryId) },
      });
    } catch (error: any) {
      const msg = error?.message ?? 'האישור נכשל, נסה שוב.';
      Alert.alert('שגיאה', msg);
    } finally {
      setActionLoading(false);
    }
  };

  const interestPayload = notifData?.interestPayload as Record<string, unknown> | undefined;
  const pinnedImages = Array.isArray(interestPayload?.images)
    ? (interestPayload!.images as string[])
    : [];

  const renderPinnedTripBody = () => {
    if (!interestPayload) {
      return <Text style={styles.pinnedLine}>{String(notifData?.tripTitle || '')}</Text>;
    }
    const lines: { label: string; value: string }[] = [
      { label: 'כותרת', value: String(interestPayload.title ?? '') },
      { label: 'סוג', value: String(interestPayload.packageType ?? '') },
      { label: 'מוצא', value: String(interestPayload.origin ?? '') },
      { label: 'יעד', value: String(interestPayload.destination ?? '') },
      { label: 'מחיר', value: String(interestPayload.price ?? '') },
      { label: 'טלפון נמען', value: String(interestPayload.receiverPhone ?? '') },
      { label: 'תיאור', value: String(interestPayload.description ?? '') },
    ].filter((l) => l.value);
    return (
      <>
        {lines.map((l) => (
          <View key={l.label} style={styles.pinnedRow}>
            <Text style={styles.pinnedLabel}>{l.label}</Text>
            <Text style={styles.pinnedValue}>{l.value}</Text>
          </View>
        ))}
        {!!interestPayload.tripRouteHint && (
          <Text style={styles.pinnedHint}>{String(interestPayload.tripRouteHint)}</Text>
        )}
        {pinnedImages.length > 0 && (
          <FlatList
            horizontal
            data={pinnedImages}
            keyExtractor={(uri, i) => `${i}-${uri}`}
            showsHorizontalScrollIndicator={false}
            style={styles.pinnedImagesList}
            renderItem={({ item: uri }) => (
              <Image source={{ uri }} style={styles.pinnedThumb} />
            )}
          />
        )}
      </>
    );
  };

  const renderPinnedDeliveryBody = () => (
    <>
      <Text style={styles.pinnedLine}>
        {String(notifData?.deliveryTitle || delivery?.title || '')}
      </Text>
      <Text style={styles.pinnedHint}>בקשת עניין של נהג במשלוח שלך — אשר או חזור למסך ההתראות.</Text>
    </>
  );

  if (loading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color={COLORS.primary} />
      </View>
    );
  }

  if (!profile) {
    return (
      <View style={styles.center}>
        <Text style={styles.title}>לא נמצאו נתונים להצגה</Text>
      </View>
    );
  }

  if (deliveryId && !delivery) {
    return (
      <View style={styles.center}>
        <Text style={styles.title}>לא נמצאו נתונים להצגה</Text>
      </View>
    );
  }

  const showLegacyDeliveryActions =
    Boolean(deliveryId && delivery) &&
    !deliveryInterestDecision &&
    isDeliveryAvailable;
  const isTargetDriver = profile?.role === 'driver';
  const roleBadgeLine = `${isTargetDriver ? 'נהג' : 'שולח'} · ${profile?.accountType === 'business' ? 'עסקי' : 'פרטי'}`;

  const handleReportAccount = () => {
    const subject = encodeURIComponent('Report account');
    const body = encodeURIComponent(
      `Reported account id: ${userId}\nName: ${String(profile?.fullNameOrCompany || 'unknown')}\nReason:\n`,
    );
    const mailto = `mailto:support@fillit.app?subject=${subject}&body=${body}`;
    Linking.openURL(mailto).catch(() =>
      Alert.alert('דיווח', 'לא ניתן לפתוח דוא״ל במכשיר זה.'),
    );
  };

  return (
    <View style={styles.root}>
      {showPinnedInterest && notifData && (
        <View style={styles.pinnedWrap}>
          <Text style={styles.pinnedTitle}>
            {tripInterestDecision || tripInterestReadOnly
              ? tripInterestReadOnly
                ? 'בקשת העניין שלך לנהג זה'
                : 'בקשת עניין בנסיעה'
              : 'בקשת עניין במשלוח'}
          </Text>
          {notifData.type === 'TRIP_INTEREST_REQUEST' ? renderPinnedTripBody() : renderPinnedDeliveryBody()}

          {tripInterestDecision && (
            <View style={styles.pinnedActions}>
              <TouchableOpacity
                style={[styles.primaryButton, actionLoading && styles.buttonDisabled]}
                onPress={handleApproveTrip}
                disabled={actionLoading}
              >
                <Text style={styles.primaryButtonText}>{actionLoading ? 'מעדכן...' : 'אשר שולח'}</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.secondaryButton, actionLoading && styles.buttonDisabled]}
                onPress={handleRejectTrip}
                disabled={actionLoading}
              >
                <Text style={styles.secondaryButtonText}>דחה</Text>
              </TouchableOpacity>
            </View>
          )}

          {deliveryInterestDecision && (
            <TouchableOpacity
              style={[styles.primaryButton, styles.pinnedApproveDelivery, actionLoading && styles.buttonDisabled]}
              onPress={handleApproveDeliveryInterest}
              disabled={actionLoading}
            >
              <Text style={styles.primaryButtonText}>{actionLoading ? 'מעדכן...' : 'אשר נהג'}</Text>
            </TouchableOpacity>
          )}
        </View>
      )}

      <ScrollView
        style={styles.container}
        bounces={false}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.contentContainer}
      >
        <View style={styles.header}>
          <View style={styles.profileInfo}>
            <View>
              <Text style={styles.name}>{profile.fullNameOrCompany || 'משתמש'}</Text>
              <View style={styles.badge}>
                <Text style={styles.badgeText}>{roleBadgeLine}</Text>
              </View>
            </View>
            {profile.profileImageUrl ? (
              <Image source={{ uri: profile.profileImageUrl }} style={styles.avatar} />
            ) : (
              <View style={[styles.avatar, styles.avatarPlaceholder]}>
                <Text style={styles.avatarPlaceholderText}>ללא תמונה</Text>
              </View>
            )}
          </View>
          <View style={styles.statsRow}>
            <View style={styles.statChip}>
              <Text style={styles.statChipValue}>★ {averageRating} ({ratingCount})</Text>
              <Text style={styles.statChipLabel}>דירוג</Text>
            </View>
            <View style={styles.statChip}>
              <Text style={styles.statChipValue}>{Number(profile.completedDeliveries ?? 0)}</Text>
              <Text style={styles.statChipLabel}>משלוחים</Text>
            </View>
            <View style={styles.statChip}>
              <Text style={styles.statChipValue}>{isTargetDriver ? profile.vehicleType || '—' : profile.accountType === 'business' ? 'עסקי' : 'פרטי'}</Text>
              <Text style={styles.statChipLabel}>{isTargetDriver ? 'רכב' : 'חשבון'}</Text>
            </View>
          </View>
        </View>



        {showLegacyDeliveryActions && (
          <View style={styles.actions}>
            <TouchableOpacity
              style={[styles.primaryButton, actionLoading && styles.buttonDisabled]}
              onPress={handleApproveDriverLegacy}
              disabled={actionLoading}
            >
              <Text style={styles.primaryButtonText}>
                {actionLoading ? 'מאשר...' : 'Approve Driver'}
              </Text>
            </TouchableOpacity>

            <TouchableOpacity style={styles.secondaryButton} onPress={() => navigation.navigate('MainTabs')}>
              <Text style={styles.secondaryButtonText}>Decline</Text>
            </TouchableOpacity>
          </View>
        )}

        <View style={styles.card}>
          <Text style={styles.sectionTitle}>ביקורות על החשבון</Text>
          <Text style={styles.pinnedHint}>תגובות ודירוגים ממשתמשים שעבדו עם חשבון זה</Text>
          {ratingReviews.length === 0 ? (
            <Text style={styles.value}>אין עדיין ביקורות להצגה.</Text>
          ) : (
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={[styles.reviewsRow, styles.reviewsRowRtl]}
            >
              {ratingReviews.map((review) => (
                <TouchableOpacity
                  key={review.id}
                  style={styles.reviewCard}
                  onPress={() => navigation.navigate('UserProfile', { userId: review.reviewerId })}
                  activeOpacity={0.9}
                >
                  <View style={styles.reviewHeader}>
                    <View>
                      <Text style={styles.reviewName} numberOfLines={1}>{review.reviewerName}</Text>
                      <Text style={styles.reviewStars}>★ {review.score.toFixed(1)}</Text>
                    </View>
                    {review.reviewerPhotoUrl ? (
                      <Image source={{ uri: review.reviewerPhotoUrl }} style={styles.reviewAvatar} />
                    ) : (
                      <View style={[styles.reviewAvatar, styles.reviewAvatarFallback]}>
                        <Icon name="account" size={18} color={COLORS.textSecondary} />
                      </View>
                    )}
                  </View>
                  <Text style={styles.reviewComment} numberOfLines={3}>
                    {review.comment || 'ללא תגובה נוספת.'}
                  </Text>
                </TouchableOpacity>
              ))}
            </ScrollView>
          )}
        </View>

        <View style={styles.card}>
          <Text style={styles.sectionTitle}>{isTargetDriver ? 'נסיעות פעילות' : 'משלוחים פעילים'}</Text>

          {isTargetDriver ? (
            activeTripsForDriver.length === 0 ? (
              <Text style={styles.value}>לא נמצאו נסיעות פעילות.</Text>
            ) : (
              activeTripsForDriver.map((item) => (
                <TouchableOpacity
                  key={item.id}
                  style={styles.extraDeliveryItem}
                  onPress={() => navigation.navigate('TripDetails', { tripId: item.id })}
                  activeOpacity={0.85}
                >
                  <View style={styles.extraDeliveryBody}>
                    <Text style={styles.extraDeliveryTitle} numberOfLines={1}>
                      {item.origin} ← {item.destination}
                    </Text>
                    <Text style={styles.extraDeliveryRoute} numberOfLines={1}>
                      {item.departureDate ?? ''} · {item.departureTime ?? ''}
                    </Text>
                  </View>
                  <Icon name="chevron-left" size={20} color={COLORS.textSecondary} />
                </TouchableOpacity>
              ))
            )
          ) : activeDeliveriesForSender.length === 0 ? (
            <Text style={styles.value}>לא נמצאו משלוחים פעילים.</Text>
          ) : (
            activeDeliveriesForSender.map((item) => (
              <TouchableOpacity
                key={item.id}
                style={styles.extraDeliveryItem}
                onPress={() => navigation.navigate('DeliveryDetails', { deliveryId: item.id })}
                activeOpacity={0.85}
              >
                <View style={styles.extraDeliveryBody}>
                  <Text style={styles.extraDeliveryTitle} numberOfLines={1}>{item.title || 'משלוח'}</Text>
                  <Text style={styles.extraDeliveryRoute} numberOfLines={1}>
                    {item.origin} ← {item.destination}
                  </Text>
                </View>
                <Icon name="chevron-left" size={20} color={COLORS.textSecondary} />
              </TouchableOpacity>
            ))
          )}
        </View>

        <View style={styles.actions}>
          <TouchableOpacity style={styles.reportButton} onPress={handleReportAccount}>
            <Icon name="alert-octagon-outline" size={18} color="#fff" />
            <Text style={styles.reportButtonText}>דווח על החשבון</Text>
          </TouchableOpacity>
        </View>

        <View style={styles.scrollBottomSpacer} />
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: COLORS.background },
  container: { flex: 1, backgroundColor: COLORS.background },
  contentContainer: { paddingBottom: 28 },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: COLORS.background },
  pinnedWrap: {
    backgroundColor: COLORS.cardBackground,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
    paddingHorizontal: SPACING.lg,
    paddingTop: 12,
    paddingBottom: 14,
  },
  pinnedTitle: {
    fontSize: 15,
    fontWeight: '800',
    color: COLORS.textPrimary,
    textAlign: 'right',
    marginBottom: 10,
    marginTop: '10%',
  },
  pinnedRow: { marginTop: 6, alignItems: 'flex-end' },
  pinnedLabel: { fontSize: 11, color: COLORS.textSecondary, textAlign: 'right' },
  pinnedValue: { fontSize: 14, color: COLORS.textPrimary, textAlign: 'right', fontWeight: '600' },
  pinnedLine: { fontSize: 14, color: COLORS.textPrimary, textAlign: 'right', fontWeight: '600' },
  pinnedHint: { fontSize: 12, color: COLORS.textSecondary, textAlign: 'right', marginTop: 8 },
  pinnedImagesList: { marginTop: 10, maxHeight: 72 },
  pinnedThumb: { width: 64, height: 64, borderRadius: 8, marginLeft: 8 },
  pinnedActions: { marginTop: 14, gap: 10 },
  pinnedApproveDelivery: { marginTop: 12 },
  scrollBottomSpacer: { height: 32 },
  header: {
    backgroundColor: COLORS.cardBackground,
    marginHorizontal: 16,
    marginTop: '10%',
    borderRadius: 20,
    paddingTop: 20,
    paddingHorizontal: 18,
    paddingBottom: 18,
    borderWidth: 1,
    borderColor: COLORS.border,
    alignItems: 'center',
  },
  profileInfo: {
    width: '100%',
    flexDirection: 'row-reverse',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  avatar: { width: 84, height: 84, borderRadius: 42 },
  avatarPlaceholder: {
    backgroundColor: COLORS.background,
    borderWidth: 1,
    borderColor: COLORS.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarPlaceholderText: { color: COLORS.textSecondary, fontSize: 12, fontWeight: '600' },
  name: { fontSize: 24, fontWeight: '800', color: COLORS.textPrimary, textAlign: 'right' },
  badge: {
    marginTop: 8,
    backgroundColor: 'rgba(0,179,179,0.17)',
    alignSelf: 'flex-end',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    color: COLORS.primary,
    fontWeight: '700',
    fontSize: 12,
  },
  badgeText: { color: COLORS.primary, fontSize: 12, fontWeight: '700' },
  card: {
    marginTop: 14,
    marginHorizontal: 16,
    backgroundColor: COLORS.cardBackground,
    borderRadius: 18,
    padding: 16,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  sectionTitle: { fontSize: 15, fontWeight: '800', color: COLORS.textPrimary, textAlign: 'right' },
  statsRow: { width: '100%', flexDirection: 'row', justifyContent: 'space-between', gap: 10, marginTop: 2 },
  statChip: {
    flex: 1,
    backgroundColor: COLORS.background,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADIUS.lg,
    paddingVertical: 10,
    alignItems: 'center',
  },
  statChipValue: { color: COLORS.textPrimary, fontWeight: '800', fontSize: 16 },
  statChipLabel: { color: COLORS.textSecondary, fontWeight: '600', fontSize: 12, marginTop: 4 },
  row: { flexDirection: 'row-reverse', justifyContent: 'space-between', marginTop: 12, alignItems: 'center' },
  label: { color: COLORS.textSecondary, fontSize: 14, fontWeight: '600', textAlign: 'right' },
  value: { color: COLORS.textSecondary, fontSize: 12, fontWeight: '600', textAlign: 'right' },
  title: { color: COLORS.textSecondary, fontWeight: '700' },
  actions: { marginHorizontal: 16, marginTop: 14, marginBottom: 8, gap: 10 },
  primaryButton: {
    backgroundColor: COLORS.primary,
    borderRadius: RADIUS.lg,
    paddingVertical: 14,
    alignItems: 'center',
  },
  primaryButtonText: { color: '#fff', fontWeight: '800', fontSize: 16 },
  secondaryButton: {
    backgroundColor: COLORS.background,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADIUS.lg,
    paddingVertical: 14,
    alignItems: 'center',
  },
  secondaryButtonText: { color: COLORS.textPrimary, fontWeight: '700', fontSize: 16 },
  buttonDisabled: { opacity: 0.5 },
  reviewsRow: { paddingVertical: 4, paddingHorizontal: 2 },
  reviewsRowRtl: { flexDirection: 'row-reverse' },
  reviewCard: {
    width: 238,
    backgroundColor: COLORS.background,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 16,
    padding: 12,
    marginLeft: 10,
  },
  reviewHeader: { flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'space-between' },
  reviewAvatar: { width: 42, height: 42, borderRadius: 21, backgroundColor: COLORS.border },
  reviewAvatarFallback: { alignItems: 'center', justifyContent: 'center' },
  reviewName: { fontSize: 13, fontWeight: '800', color: COLORS.textPrimary, textAlign: 'right', maxWidth: 160 },
  reviewStars: { marginTop: 2, fontSize: 12, fontWeight: '700', color: COLORS.primary, textAlign: 'right' },
  reviewComment: {
    marginTop: 10,
    fontSize: 12,
    lineHeight: 18,
    color: COLORS.textSecondary,
    textAlign: 'right',
    minHeight: 54,
  },
  extraDeliveryItem: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: COLORS.background,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADIUS.lg,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginTop: 10,
  },
  extraDeliveryBody: { flex: 1, alignItems: 'flex-end' },
  extraDeliveryTitle: { color: COLORS.textPrimary, fontWeight: '700', fontSize: 14, textAlign: 'right' },
  extraDeliveryRoute: { color: COLORS.textSecondary, fontSize: 12, textAlign: 'right', marginTop: 4 },
  reportButton: {
    backgroundColor: '#C62828',
    borderRadius: RADIUS.lg,
    paddingVertical: 14,
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row-reverse',
    gap: 8,
  },
  reportButtonText: { color: '#fff', fontWeight: '800', fontSize: 15 },
});
