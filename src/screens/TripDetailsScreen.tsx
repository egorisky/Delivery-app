// Trip detail: driver (owner) vs sender — favorites, interest flow (parallel to DeliveryDetails)
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  ActivityIndicator,
  Linking,
  Alert,
} from 'react-native';
import { RouteProp } from '@react-navigation/native';
import { StackNavigationProp } from '@react-navigation/stack';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import auth from '@react-native-firebase/auth';
import firebase from '@react-native-firebase/app';
import firestore from '@react-native-firebase/firestore';
import { httpsCallableNamed } from '../services/cloudCallables';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { RootStackParamList } from '../types/navigation';
import { COLORS, SPACING, RADIUS } from '../constants/Colors';
import TripInterestForm, { TripInterestFormRef } from '../components/TripInterestForm';
import CounterpartyRoomHeader, { interestRoomStyles } from '../components/CounterpartyRoomHeader';

const FAVORITE_TRIP_IDS_KEY = 'favoriteTripIds';

type Props = {
  navigation: StackNavigationProp<RootStackParamList, 'TripDetails'>;
  route: RouteProp<RootStackParamList, 'TripDetails'>;
};

interface TripDoc {
  id: string;
  origin: string;
  destination: string;
  departureDate?: string;
  departureTime?: string;
  arrivalTime?: string;
  vehicleType?: string;
  availableSpace?: string;
  maxWeight?: string;
  notes?: string;
  status?: string;
  driverId?: string;
  driverName?: string;
  driverPhone?: string;
  driverEmail?: string;
  interestedCustomers?: unknown[];
  interestedSenderIds?: string[];
  approvedSenderId?: string;
  [key: string]: any;
}

const STATUS_LABELS: Record<string, string> = {
  active: 'פעיל',
  completed: 'הושלם',
  cancelled: 'בוטל',
  expired: 'פג תוקף',
};

type DriverProfileSnippet = {
  fullNameOrCompany?: string;
  profileImageUrl?: string;
  ratingAverage?: number;
  role?: string;
  vehicleType?: string;
};

function tripHasBlockingInterest(trip: TripDoc): boolean {
  if (trip.approvedSenderId) return true;
  const ids = trip.interestedSenderIds;
  if (Array.isArray(ids) && ids.length > 0) return true;
  const ic = trip.interestedCustomers;
  return Array.isArray(ic) && ic.length > 0;
}

export default function TripDetailsScreen({ navigation, route }: Props): React.JSX.Element {
  const { tripId } = route.params;
  const uid = auth().currentUser?.uid;
  const [trip, setTrip] = useState<TripDoc | null>(null);
  const [loading, setLoading] = useState(true);
  const [isFavorite, setIsFavorite] = useState(false);
  const [profileRole, setProfileRole] = useState<string | undefined>(undefined);
  const [pendingTripInterestId, setPendingTripInterestId] = useState<string | null>(null);
  const [actionBusy, setActionBusy] = useState(false);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [driverProfile, setDriverProfile] = useState<DriverProfileSnippet | null>(null);
  const interestFormRef = useRef<TripInterestFormRef>(null);

  useEffect(() => {
    const unsub = firestore()
      .collection('trips')
      .doc(tripId)
      .onSnapshot(
        (doc) => {
          if (!doc.exists) {
            Alert.alert('שגיאה', 'הנסיעה לא נמצאה');
            navigation.goBack();
            return;
          }
          setTrip({ id: doc.id, ...doc.data() } as TripDoc);
          setLoading(false);
        },
        () => {
          Alert.alert('שגיאה', 'לא ניתן לטעון את הנסיעה');
          navigation.goBack();
        },
      );
    return () => unsub();
  }, [tripId, navigation]);

  useEffect(() => {
    if (!uid) {
      setProfileRole(undefined);
      return;
    }
    const unsub = firestore()
      .collection('profiles')
      .doc(uid)
      .onSnapshot(
        (doc) => {
          setProfileRole(doc.exists ? (doc.data()?.role as string | undefined) : undefined);
        },
        () => setProfileRole(undefined),
      );
    return () => unsub();
  }, [uid]);

  useEffect(() => {
    (async () => {
      try {
        const raw = await AsyncStorage.getItem(FAVORITE_TRIP_IDS_KEY);
        const ids: string[] = raw ? JSON.parse(raw) : [];
        setIsFavorite(ids.includes(tripId));
      } catch {
        setIsFavorite(false);
      }
    })();
  }, [tripId]);

  useEffect(() => {
    if (!uid) {
      setPendingTripInterestId(null);
      return;
    }
    const unsubscribe = firestore()
      .collection('notifications')
      .where('tripId', '==', tripId)
      .onSnapshot(
        (snapshot) => {
          const pending = snapshot.docs.find((d) => {
            const data = d.data();
            return (
              data.senderId === uid &&
              data.type === 'TRIP_INTEREST_REQUEST' &&
              data.status === 'pending'
            );
          });
          setPendingTripInterestId(pending?.id ?? null);
        },
        (err) => {
          console.error('Trip interest listener:', err);
          setPendingTripInterestId(null);
        },
      );
    return () => unsubscribe();
  }, [tripId, uid]);

  useEffect(() => {
    if (!trip?.driverId) {
      setDriverProfile(null);
      return;
    }
    if (uid && trip.driverId === uid) {
      setDriverProfile(null);
      return;
    }
    const unsub = firestore()
      .collection('profiles')
      .doc(trip.driverId)
      .onSnapshot(
        (doc) => {
          if (!doc.exists) {
            setDriverProfile(null);
            return;
          }
          const data = doc.data() as Record<string, unknown>;
          const avg = data.ratingAverage;
          setDriverProfile({
            fullNameOrCompany: data.fullNameOrCompany as string | undefined,
            profileImageUrl: data.profileImageUrl as string | undefined,
            ratingAverage: typeof avg === 'number' && !Number.isNaN(avg) ? avg : undefined,
            role: data.role as string | undefined,
            vehicleType: data.vehicleType as string | undefined,
          });
        },
        () => setDriverProfile(null),
      );
    return () => unsub();
  }, [trip?.driverId, uid]);

  const toggleFavorite = async () => {
    try {
      const raw = await AsyncStorage.getItem(FAVORITE_TRIP_IDS_KEY);
      const ids: string[] = raw ? JSON.parse(raw) : [];
      const next = isFavorite ? ids.filter((id) => id !== tripId) : [...ids, tripId];
      await AsyncStorage.setItem(FAVORITE_TRIP_IDS_KEY, JSON.stringify(next));
      setIsFavorite(!isFavorite);
    } catch (e) {
      console.error('TripDetails toggleFavorite', e);
    }
  };

  const isOwnerDriver = !!(trip && uid && trip.driverId === uid);
  const showFavoriteControls = profileRole === 'sender' && !isOwnerDriver;
  const canEdit =
    isOwnerDriver && trip?.status === 'active' && !tripHasBlockingInterest(trip);

  const onEdit = () => {
    if (!canEdit) return;
    navigation.navigate('CreateTrip', { editTripId: tripId });
  };

  const onCallDriver = () => {
    const phone = trip?.driverPhone?.replace(/\D/g, '');
    if (!phone) {
      Alert.alert('אין מספר', 'לא הוגדר מספר טלפון לנהג');
      return;
    }
    Linking.openURL(`tel:${phone}`);
  };

  const handleCancelTripInterest = async () => {
    if (!pendingTripInterestId || !uid) return;
    try {
      setActionBusy(true);
      const notifRef = firestore().collection('notifications').doc(pendingTripInterestId);
      const notifSnap = await notifRef.get();
      const deliveryId = notifSnap.exists ? (notifSnap.data()?.deliveryId as string | undefined) : undefined;

      const batch = firestore().batch();
      batch.delete(notifRef);
      if (deliveryId) {
        batch.delete(firestore().collection('deliveries').doc(deliveryId));
      }
      batch.update(firestore().collection('trips').doc(tripId), {
        interestedSenderIds: firebase.firestore.FieldValue.arrayRemove(uid),
      });
      await batch.commit();

      setPendingTripInterestId(null);
      Alert.alert('בוטל', 'בקשת העניין בוטלה.');
    } catch (e) {
      console.error(e);
      Alert.alert('שגיאה', 'לא ניתן לבטל את הבקשה.');
    } finally {
      setActionBusy(false);
    }
  };

  const onInterestSuccess = useCallback(() => {
    /* Real-time listener on notifications will set pendingTripInterestId */
  }, []);

  const handleDeleteTripListing = () => {
    if (!isOwnerDriver || deleteBusy) return;
    Alert.alert(
      'מחיקת פרסום',
      'האם למחוק את פרסום הנסיעה? פעולה זו תסיר את המודעה לכל המשתמשים. אם יש שולח מאושר — יישלח לו עדכון.',
      [
        { text: 'ביטול', style: 'cancel' },
        {
          text: 'מחק',
          style: 'destructive',
          onPress: async () => {
            try {
              setDeleteBusy(true);
              const callable = httpsCallableNamed('deleteTripListing');
              await callable({ tripId: String(tripId) });
              Alert.alert('נמחק', 'פרסום הנסיעה הוסר.');
              navigation.goBack();
            } catch (e: any) {
              const code = String(e?.code ?? '');
              const msg = String(e?.message ?? '');
              if (code.includes('not-found') || msg.includes('NOT_FOUND')) {
                Alert.alert(
                  'שירות מחיקה לא זמין',
                  'לא נמצאה פונקציית deleteTripListing בשרת. פרוס Cloud Functions (us-central1), למשל: firebase deploy --only functions',
                );
              } else if (code.includes('failed-precondition')) {
                Alert.alert('לא ניתן למחוק', msg || 'אפשר למחוק רק לפני זמן היציאה המתוכנן, ורק כשהנסיעה פעילה.');
              } else {
                Alert.alert('שגיאה', msg || 'לא ניתן למחוק את הפרסום.');
              }
            } finally {
              setDeleteBusy(false);
            }
          },
        },
      ],
    );
  };

  if (loading || !trip) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color={COLORS.primary} />
      </View>
    );
  }

  const terminalTripStatus = ['completed', 'cancelled', 'expired'].includes(trip.status || '');
  const canOwnerDeleteListing = isOwnerDriver && trip.status === 'active' && !terminalTripStatus;

  const isSender = profileRole === 'sender';
  const anotherSenderApproved = !!(trip.approvedSenderId && trip.approvedSenderId !== uid);
  const showInterestUi =
    isSender && !isOwnerDriver && trip.status === 'active' && !trip.approvedSenderId && !anotherSenderApproved;
  const iAmApprovedSender = !!(uid && trip.approvedSenderId === uid);
  const canSeeDriverPhone = iAmApprovedSender && !!trip.driverPhone;

  const showTripInterestForm = showInterestUi && !anotherSenderApproved && !pendingTripInterestId;

  const stackNav = (navigation as any).getParent?.() ?? navigation;
  const showDriverHeader = !!(trip.driverId && !isOwnerDriver);
  /** Same fallback chain as Notifications interest counterparty name (driver side of trip). */
  const cpName =
    driverProfile?.fullNameOrCompany?.trim() || trip.driverName?.trim() || 'משתמש';

  const openDriverProfile = () => {
    if (!trip.driverId) return;
    stackNav.navigate('UserProfile', {
      userId: trip.driverId,
      tripId,
      ...(pendingTripInterestId ? { notificationId: pendingTripInterestId } : {}),
    });
  };

  const tripDetailsBody = (
    <>
      <Text style={styles.route}>
        {trip.origin} ← {trip.destination}
      </Text>

      <View style={styles.row}>
        <Text style={styles.lbl}>תאריך</Text>
        <Text style={styles.val}>{trip.departureDate ?? '—'}</Text>
      </View>
      <View style={styles.row}>
        <Text style={styles.lbl}>שעות</Text>
        <Text style={styles.val}>
          {trip.departureTime ?? '—'} · הגעה: {trip.arrivalTime ?? '—'}
        </Text>
      </View>
      <View style={styles.row}>
        <Text style={styles.lbl}>רכב</Text>
        <Text style={styles.val}>{trip.vehicleType ?? '—'}</Text>
      </View>
      <View style={styles.row}>
        <Text style={styles.lbl}>מקום פנוי</Text>
        <Text style={styles.val}>{trip.availableSpace ?? '—'}</Text>
      </View>
      <View style={styles.row}>
        <Text style={styles.lbl}>משקל</Text>
        <Text style={styles.val}>{trip.maxWeight ?? '—'}</Text>
      </View>
      {trip.notes ? (
        <View style={styles.notes}>
          <Text style={styles.lbl}>הערות</Text>
          <Text style={styles.notesText}>{trip.notes}</Text>
        </View>
      ) : null}
      <View style={[styles.badge, trip.status === 'completed' && styles.badgeDone]}>
        <Text style={styles.badgeText}>{STATUS_LABELS[trip.status || 'active'] || trip.status}</Text>
      </View>
    </>
  );

  return (
    <View style={styles.root}>
      <View style={styles.headerBar}>

      {showFavoriteControls ? (
          <TouchableOpacity onPress={toggleFavorite} style={styles.headerIconBtn}>
            <Icon
              name={isFavorite ? 'heart' : 'heart-outline'}
              size={26}
              color={isFavorite ? COLORS.error : COLORS.textPrimary}
            />
          </TouchableOpacity>
        ) : (
          <View style={styles.headerIconBtn} />
        )}
        <Text style={styles.headerTitle} numberOfLines={1}>
          פרטי נסיעה
        </Text>
        <TouchableOpacity onPress={() => navigation.goBack()} style={styles.headerIconBtn}>
          <Icon name="arrow-right" size={24} color={COLORS.textPrimary} />
        </TouchableOpacity>

      </View>

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={[styles.scrollContent, showInterestUi && styles.scrollWithBar]}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        {showDriverHeader ? (
          <View style={interestRoomStyles.room}>
            <CounterpartyRoomHeader
              displayName={cpName}
              profile={driverProfile}
              onPress={openDriverProfile}
            />
            <View style={interestRoomStyles.roomCard}>{tripDetailsBody}</View>
          </View>
        ) : (
          <View style={styles.card}>{tripDetailsBody}</View>
        )}

        {anotherSenderApproved ? (
          <Text style={styles.hint}>כבר נבחר שולח לנסיעה זו. לא ניתן לשלוח בקשת עניין נוספת.</Text>
        ) : null}

        {isSender && !isOwnerDriver && !iAmApprovedSender && !anotherSenderApproved && (
          <Text style={styles.phoneHint}>
            מספר הטלפון של הנהג יוצג כאן לאחר שיאשר את בקשתך (דרך מסך ההודעות).
          </Text>
        )}

        {canSeeDriverPhone ? (
          <TouchableOpacity style={styles.callBtn} onPress={onCallDriver} activeOpacity={0.9}>
            <Icon name="phone" size={20} color="#fff" />
            <Text style={styles.callBtnText}>התקשר לנהג</Text>
          </TouchableOpacity>
        ) : null}

        {isOwnerDriver && tripHasBlockingInterest(trip) ? (
          <Text style={styles.hint}>יש בקשות עניין בנסיעה — עריכה מהמסך הזה אינה זמינה.</Text>
        ) : null}

        {isOwnerDriver && canEdit ? (
          <View style={styles.ownerActionsBlock}>
            <TouchableOpacity style={styles.editRowStandalone} onPress={onEdit} activeOpacity={0.85}>
              <Icon name="pencil" size={22} color={COLORS.primary} />
              <Text style={styles.editLabel}>עדכן פרטי נסיעה</Text>
            </TouchableOpacity>
          </View>
        ) : null}

        {canOwnerDeleteListing ? (
          <View style={styles.ownerActionsBlock}>
            <Text style={styles.deleteHint}>
              מחיקה זמינה רק לפני זמן היציאה המתוכנן (נבדק בשרת). אם יש שולח מאושר — יקבל התראה.
            </Text>
            <TouchableOpacity
              style={[styles.deleteListingBtn, deleteBusy && styles.deleteListingBtnDisabled]}
              onPress={handleDeleteTripListing}
              activeOpacity={0.85}
              disabled={deleteBusy}
            >
              {deleteBusy ? (
                <ActivityIndicator size="small" color={COLORS.error} />
              ) : (
                <>
                  <Icon name="trash-can-outline" size={22} color={COLORS.error} />
                  <Text style={styles.deleteListingLabel}>מחק פרסום נסיעה</Text>
                </>
              )}
            </TouchableOpacity>
          </View>
        ) : null}

        {trip.driverId ? (
          <TripInterestForm
            ref={interestFormRef}
            tripId={tripId}
            tripOrigin={trip.origin}
            tripDestination={trip.destination}
            driverId={trip.driverId}
            tripDepartureDate={trip.departureDate}
            tripDepartureTime={trip.departureTime}
            tripArrivalTime={trip.arrivalTime}
            tripVehicleType={trip.vehicleType}
            tripMaxWeight={trip.maxWeight}
            onSuccess={onInterestSuccess}
            disabled={!showTripInterestForm}
          />
        ) : null}
      </ScrollView>

      {showInterestUi && !anotherSenderApproved ? (
        <View style={styles.bottomBar}>
          {pendingTripInterestId ? (
            <TouchableOpacity
              style={styles.ctaButtonCancel}
              onPress={handleCancelTripInterest}
              activeOpacity={0.9}
              disabled={actionBusy}
            >
              <Text style={styles.ctaButtonTextCancel}>ביטול עניין</Text>
            </TouchableOpacity>
          ) : (
            <TouchableOpacity
              style={styles.ctaButton}
              onPress={() => interestFormRef.current?.submit()}
              activeOpacity={0.9}
              disabled={actionBusy}
            >
              <Text style={styles.ctaButtonText}>שלח בקשת עניין בנסיעה</Text>
            </TouchableOpacity>
          )}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: COLORS.background },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: COLORS.background },
  headerBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: SPACING.md,
    paddingTop: SPACING.xl + 8,
    paddingBottom: SPACING.md,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
    backgroundColor: COLORS.background,
  },
  headerIconBtn: {
    width: 44,
    height: 44,
    justifyContent: 'center',
    alignItems: 'center',
  },
  headerTitle: {
    flex: 1,
    fontSize: 18,
    fontWeight: '800',
    color: COLORS.textPrimary,
    textAlign: 'center',
  },
  scroll: { flex: 1 },
  scrollContent: { padding: SPACING.lg, paddingBottom: SPACING.xxl },
  scrollWithBar: { paddingBottom: 100 },
  card: {
    backgroundColor: COLORS.cardBackground,
    borderRadius: RADIUS.xl,
    padding: SPACING.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  route: {
    fontSize: 18,
    fontWeight: '800',
    color: COLORS.textPrimary,
    textAlign: 'right',
    marginBottom: SPACING.sm,
  },
  row: {
    flexDirection: 'row-reverse',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: SPACING.sm,
    gap: SPACING.md,
  },
  lbl: {
    fontSize: 12,
    color: COLORS.textSecondary,
    textAlign: 'right',
    flexShrink: 0,
  },
  val: {
    fontSize: 15,
    color: COLORS.textPrimary,
    textAlign: 'right',
    flex: 1,
    minWidth: 0,
  },
  notes: { marginTop: SPACING.sm, marginBottom: SPACING.md },
  notesText: { fontSize: 14, color: COLORS.textPrimary, textAlign: 'right', lineHeight: 22, marginTop: 4 },
  badge: {
    alignSelf: 'flex-end',
    marginTop: SPACING.sm,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: RADIUS.sm,
    backgroundColor: 'rgba(0,179,179,0.2)',
  },
  badgeDone: { backgroundColor: 'rgba(76,175,80,0.25)' },
  badgeText: { fontSize: 12, fontWeight: '600', color: COLORS.textPrimary },
  callBtn: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: COLORS.primary,
    paddingVertical: 14,
    borderRadius: RADIUS.lg,
    marginTop: SPACING.lg,
  },
  callBtnText: { color: '#fff', fontWeight: '700', fontSize: 16 },
  phoneHint: {
    fontSize: 13,
    color: COLORS.textSecondary,
    textAlign: 'right',
    marginTop: SPACING.md,
    lineHeight: 20,
  },
  hint: {
    marginTop: SPACING.md,
    fontSize: 13,
    color: COLORS.warning,
    textAlign: 'right',
    lineHeight: 20,
  },
  ownerActionsBlock: {
    marginTop: SPACING.xl,
    backgroundColor: COLORS.cardBackground,
    borderRadius: RADIUS.xl,
    padding: SPACING.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  editRowStandalone: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: 10,
  },
  editLabel: { fontSize: 16, fontWeight: '600', color: COLORS.primary },
  deleteHint: {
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
    borderRadius: RADIUS.lg,
    borderWidth: 1,
    borderColor: COLORS.error,
    backgroundColor: 'rgba(244,67,54,0.06)',
  },
  deleteListingBtnDisabled: { opacity: 0.6 },
  deleteListingLabel: { fontSize: 16, fontWeight: '700', color: COLORS.error },
  bottomBar: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: SPACING.lg,
    paddingVertical: SPACING.md,
    paddingBottom: SPACING.lg + 8,
    backgroundColor: COLORS.background,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
  },
  ctaButton: {
    backgroundColor: COLORS.primary,
    paddingVertical: 16,
    borderRadius: RADIUS.lg,
    alignItems: 'center',
  },
  ctaButtonText: { color: '#fff', fontWeight: '800', fontSize: 16 },
  ctaButtonCancel: {
    backgroundColor: COLORS.cardBackground,
    paddingVertical: 16,
    borderRadius: RADIUS.lg,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  ctaButtonTextCancel: { color: COLORS.textPrimary, fontWeight: '800', fontSize: 16 },
});
