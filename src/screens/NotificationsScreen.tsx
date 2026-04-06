import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  View,
  Text,
  FlatList,
  StyleSheet,
  TouchableOpacity,
  Alert,
  ActivityIndicator,
  Image,
} from 'react-native';
import firestore from '@react-native-firebase/firestore';
import firebase from '@react-native-firebase/app';
import auth from '@react-native-firebase/auth';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { COLORS } from '../constants/Colors';
import { generateDeliveryPinCode } from '../utils/deliveryCode';
import { setNotificationsRouteFocused } from '../services/notificationsRouteFocus';
import CounterpartyRoomHeader, { interestRoomStyles } from '../components/CounterpartyRoomHeader';

export default function NotificationsScreen() {
  const navigation = useNavigation();
  const [senderNotifs, setSenderNotifs] = useState<any[]>([]);
  const [driverNotifs, setDriverNotifs] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [profileByUid, setProfileByUid] = useState<
    Record<
      string,
      {
        fullNameOrCompany?: string;
        profileImageUrl?: string;
        ratingAverage?: number;
        role?: string;
        vehicleType?: string;
      }
    >
  >({});
  const [approvingId, setApprovingId] = useState<string | null>(null);
  const [approvedRemovedIds, setApprovedRemovedIds] = useState<string[]>([]);
  /** Inline request details (no separate screen) */
  const [expandedInterestId, setExpandedInterestId] = useState<string | null>(null);
  const [deliveryExpandCache, setDeliveryExpandCache] = useState<Record<string, Record<string, unknown>>>({});

  const user = auth().currentUser;
  const stackNav = (navigation as any).getParent?.() ?? navigation;

  useFocusEffect(
    useCallback(() => {
      setNotificationsRouteFocused(true);
      return () => setNotificationsRouteFocused(false);
    }, []),
  );

  useEffect(() => {
    if (!user?.uid) return;

    const transform = (snapshot: { docs: { id: string; data: () => Record<string, unknown> }[] }) =>
      snapshot.docs.map((doc) => ({ id: doc.id, ...doc.data() }));

    const unsubSender = firestore()
      .collection('notifications')
      .where('senderId', '==', user.uid)
      .onSnapshot(
        (snap) => {
          setSenderNotifs(transform(snap) as any[]);
          setLoading(false);
        },
        (err) => console.error('Sender Query Error:', err),
      );

    const unsubDriver = firestore()
      .collection('notifications')
      .where('driverId', '==', user.uid)
      .onSnapshot(
        (snap) => {
          setDriverNotifs(transform(snap) as any[]);
          setLoading(false);
        },
        (err) => console.error('Driver Query Error:', err),
      );

    return () => {
      unsubSender();
      unsubDriver();
    };
  }, [user?.uid]);

  const allNotificationsRaw = [...senderNotifs, ...driverNotifs].sort((a: any, b: any) => {
    const timeA = a.createdAt?.seconds || 0;
    const timeB = b.createdAt?.seconds || 0;
    return timeB - timeA;
  });

  const seen = new Set<string>();
  const allNotifications = allNotificationsRaw
    .filter((n: any) => {
      if (seen.has(n.id)) return false;
      seen.add(n.id);
      return !approvedRemovedIds.includes(n.id);
    });

  const allNotificationsRef = useRef(allNotifications);
  allNotificationsRef.current = allNotifications;

  useEffect(() => {
    const list = [...senderNotifs, ...driverNotifs];
    const ids = new Set<string>();
    list.forEach((n: any) => {
      const isTrip = n.type === 'TRIP_INTEREST_REQUEST';
      const isDel =
        n.type === 'INTEREST_REQUEST' || (!n.type && n.deliveryId && !n.tripId);
      if (!isTrip && !isDel) return;
      if (n.senderId) ids.add(String(n.senderId));
      if (n.driverId) ids.add(String(n.driverId));
    });
    if (ids.size === 0) {
      setProfileByUid({});
      return;
    }
    const load = async () => {
      const next: Record<string, (typeof profileByUid)[string]> = {};
      await Promise.all(
        [...ids].map(async (id) => {
          try {
            const doc = await firestore().collection('profiles').doc(id).get();
            if (!doc.exists) return;
            const data = doc.data() as any;
            const avg = data?.ratingAverage;
            next[id] = {
              fullNameOrCompany: data?.fullNameOrCompany,
              profileImageUrl: data?.profileImageUrl,
              ratingAverage: typeof avg === 'number' && !Number.isNaN(avg) ? avg : undefined,
              role: data?.role,
              vehicleType: data?.vehicleType,
            };
          } catch (_) {}
        }),
      );
      setProfileByUid((prev) => ({ ...prev, ...next }));
    };
    load();
  }, [senderNotifs, driverNotifs]);

  useEffect(() => {
    if (!expandedInterestId) return;
    const item: any = allNotificationsRef.current.find((n) => n.id === expandedInterestId);
    if (!item?.deliveryId) return;
    const isDel =
      item.type === 'INTEREST_REQUEST' || (!item.type && item.deliveryId && !item.tripId);
    if (!isDel) return;

    let cancelled = false;
    (async () => {
      try {
        const snap = await firestore().collection('deliveries').doc(String(item.deliveryId)).get();
        if (cancelled || !snap.exists) return;
        setDeliveryExpandCache((prev) => {
          if (prev[expandedInterestId]) return prev;
          return { ...prev, [expandedInterestId]: { id: snap.id, ...(snap.data() as Record<string, unknown>) } };
        });
      } catch (_) {}
    })();
    return () => {
      cancelled = true;
    };
  }, [expandedInterestId]);

  const counterpartyId = (item: any): string | null => {
    if (!user?.uid) return item.senderId || item.driverId || null;
    if (item.driverId === user.uid) return item.senderId ?? null;
    if (item.senderId === user.uid) return item.driverId ?? null;
    return item.senderId || item.driverId || null;
  };

  const handleApproveDelivery = async (item: any) => {
    setApprovingId(item.id);
    try {
      await firestore().runTransaction(async (tx) => {
        const notifRef = firestore().collection('notifications').doc(item.id);
        const deliveryRef = firestore().collection('deliveries').doc(item.deliveryId);
        const deliverySnap = await tx.get(deliveryRef);

        if (!deliverySnap.exists) {
          throw new Error('המשלוח לא נמצא.');
        }

        const deliveryData: any = deliverySnap.data();

        if (deliveryData.assignedDriverId && deliveryData.assignedDriverId !== item.driverId) {
          throw new Error('המשלוח כבר שויך לנהג אחר.');
        }
        if (['in_progress', 'picked_up', 'completed', 'cancelled'].includes(deliveryData.status)) {
          throw new Error('לא ניתן לאשר משלוח שכבר יצא לדרך, הושלם או בוטל.');
        }

        const driverProfileRef = firestore().collection('profiles').doc(item.driverId);
        const driverSnap = await tx.get(driverProfileRef);
        const driverProfile: any = driverSnap.exists ? driverSnap.data() : null;
        const driverPhone = driverProfile?.phone || item.driverPhone || null;

        tx.update(notifRef, { status: 'approved' });
        tx.update(deliveryRef, {
          status: 'in_progress',
          assignedDriverId: item.driverId,
          assignedDriverPhone: driverPhone,
          driverStartedAt: null,
          updatedAt: firebase.firestore.FieldValue.serverTimestamp(),
        });
      });

      setApprovedRemovedIds((prev) => [...prev, item.id]);
      stackNav.navigate('DeliveryDetails', { deliveryId: item.deliveryId });
    } catch (e: any) {
      Alert.alert('שגיאה', e?.message || 'לא הצלחנו לעדכן את המערכת.');
    } finally {
      setApprovingId(null);
    }
  };

  const handleRejectTrip = async (item: any) => {
    setApprovingId(item.id);
    try {
      await firestore().collection('notifications').doc(item.id).update({
        status: 'rejected',
        rejectedAt: firebase.firestore.FieldValue.serverTimestamp(),
      });
      const did = item.deliveryId;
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
      setApprovingId(null);
    }
  };

  const renderTripPayloadDetails = (
    payload: Record<string, unknown> | undefined,
    routeFallback: string,
  ) => {
    if (!payload) {
      return (
        <View style={styles.detailsPanel}>
          <Text style={styles.detailsHint}>{routeFallback || 'אין פרטי חבילה שמורים בהתראה.'}</Text>
        </View>
      );
    }
    const rows: { label: string; value: string }[] = [
      { label: 'כותרת', value: String(payload.title ?? '') },
      { label: 'סוג', value: String(payload.packageType ?? '') },
      { label: 'מוצא', value: String(payload.origin ?? '') },
      { label: 'יעד', value: String(payload.destination ?? '') },
      { label: 'מחיר', value: String(payload.price ?? '') },
      { label: 'טלפון נמען', value: String(payload.receiverPhone ?? '') },
      { label: 'תיאור', value: String(payload.description ?? '') },
    ].filter((r) => r.value);
    const imgs = Array.isArray(payload.images) ? (payload.images as string[]) : [];
    return (
      <View style={styles.detailsPanel}>
        {!!payload.tripRouteHint && (
          <Text style={styles.detailsHint}>{String(payload.tripRouteHint)}</Text>
        )}
        {rows.map((r) => (
          <View key={r.label} style={styles.detailRow}>
            <Text style={styles.detailLabel}>{r.label}</Text>
            <Text style={styles.detailValue}>{r.value}</Text>
          </View>
        ))}
        {imgs.length > 0 && (
          <View style={styles.detailsImagesRow}>
            {imgs.slice(0, 6).map((uri, i) => (
              <Image key={i} source={{ uri }} style={styles.detailsThumb} />
            ))}
          </View>
        )}
      </View>
    );
  };

  const renderDeliveryCachedDetails = (cached: Record<string, unknown> | undefined, fallbackTitle: string) => {
    if (!cached) {
      return (
        <View style={styles.detailsPanel}>
          <ActivityIndicator size="small" color={COLORS.primary} style={styles.detailsLoading} />
          <Text style={styles.detailsHint}>טוען פרטי משלוח…</Text>
        </View>
      );
    }
    return (
      <View style={styles.detailsPanel}>
        <View style={styles.detailRow}>
          <Text style={styles.detailLabel}>כותרת</Text>
          <Text style={styles.detailValue}>{String(cached.title ?? fallbackTitle ?? '-')}</Text>
        </View>
        <View style={styles.detailRow}>
          <Text style={styles.detailLabel}>מוצא</Text>
          <Text style={styles.detailValue}>{String(cached.origin ?? '-')}</Text>
        </View>
        <View style={styles.detailRow}>
          <Text style={styles.detailLabel}>יעד</Text>
          <Text style={styles.detailValue}>{String(cached.destination ?? '-')}</Text>
        </View>
        <View style={styles.detailRow}>
          <Text style={styles.detailLabel}>סטטוס</Text>
          <Text style={styles.detailValue}>{String(cached.status ?? '-')}</Text>
        </View>
        {!!cached.description && (
          <View style={styles.detailRow}>
            <Text style={styles.detailValue}>{String(cached.description)}</Text>
          </View>
        )}
      </View>
    );
  };

  const handleApproveTrip = async (item: any) => {
    setApprovingId(item.id);
    try {
      await firestore().runTransaction(async (tx) => {
        const notifRef = firestore().collection('notifications').doc(item.id);
        const tripRef = firestore().collection('trips').doc(item.tripId);
        const tripSnap = await tx.get(tripRef);
        if (!tripSnap.exists) throw new Error('הנסיעה לא נמצאה.');
        const tripData: any = tripSnap.data();
        if (tripData.approvedSenderId && tripData.approvedSenderId !== item.senderId) {
          throw new Error('כבר נבחר שולח אחר לנסיעה זו.');
        }

        const senderProfileRef = firestore().collection('profiles').doc(item.senderId);
        const senderSnap = await tx.get(senderProfileRef);
        const sp: any = senderSnap.exists ? senderSnap.data() : null;
        const senderPhone = sp?.phone || null;
        const senderName = sp?.fullNameOrCompany || item.senderName || 'שולח';

        tx.update(notifRef, { status: 'approved' });
        tx.update(tripRef, {
          approvedSenderId: item.senderId,
          approvedSenderPhone: senderPhone,
          approvedSenderName: senderName,
          interestedSenderIds: [],
          interestedCustomers: firebase.firestore.FieldValue.arrayUnion(item.senderId),
        });
      });

      const related = await firestore().collection('notifications').where('tripId', '==', item.tripId).get();
      const driverProf = await firestore().collection('profiles').doc(String(item.driverId)).get();
      const driverPhone = driverProf.exists ? (driverProf.data()?.phone as string | undefined) ?? null : null;

      const batch = firestore().batch();
      related.docs.forEach((d) => {
        const data = d.data();
        if (
          d.id !== item.id &&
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

      if (item.deliveryId) {
        batch.update(firestore().collection('deliveries').doc(String(item.deliveryId)), {
          status: 'in_progress',
          assignedDriverId: item.driverId,
          assignedDriverPhone: driverPhone,
          driverStartedAt: null,
          deliveryCode: generateDeliveryPinCode(),
          updatedAt: firebase.firestore.FieldValue.serverTimestamp(),
        });
      }

      await batch.commit();

      setApprovedRemovedIds((prev) => [...prev, item.id]);
      stackNav.navigate('TripDetails', { tripId: item.tripId });
    } catch (e: any) {
      Alert.alert('שגיאה', e?.message || 'לא הצלחנו לאשר את השולח.');
    } finally {
      setApprovingId(null);
    }
  };

  const renderItem = ({ item }: { item: any }) => {
    const isTrip = item.type === 'TRIP_INTEREST_REQUEST';
    const isDeliveryInterest = item.type === 'INTEREST_REQUEST' || (!item.type && item.deliveryId && !item.tripId);
    const isInterestRoom = isTrip || isDeliveryInterest;

    const cp = counterpartyId(item);
    const cpProfile = cp ? profileByUid[cp] : undefined;
    const cpName =
      cpProfile?.fullNameOrCompany ||
      (isTrip && user?.uid === item.driverId ? item.senderName : null) ||
      (isDeliveryInterest ? item.driverName : null) ||
      'משתמש';
    const cpRating =
      typeof cpProfile?.ratingAverage === 'number' ? cpProfile.ratingAverage.toFixed(1) : null;

    const titleText = item.deliveryTitle || item.tripTitle || 'התראה';

    let bodyText = '';
    if (isTrip) {
      if (item.status === 'rejected') {
        bodyText =
          user?.uid === item.senderId
            ? 'הנהג דחה את בקשתך לנסיעה זו.'
            : 'דחית את בקשת השולח.';
      } else if (user?.uid === item.driverId) {
        bodyText = `${item.senderName || 'שולח'} מעוניין להצטרף לנסיעה: ${item.tripTitle || ''}`;
      } else {
        bodyText = `שלחת בקשה לנסיעה. סטטוס: ${
          item.status === 'pending' ? 'ממתין לאישור נהג' : item.status === 'approved' ? 'אושר' : item.status ?? ''
        }`;
      }
    } else if (isDeliveryInterest) {
      const isOwner = user?.uid === item.senderId;
      const driverDisplay =
        cpProfile?.fullNameOrCompany || item.driverName || 'נהג';
      bodyText = isOwner
        ? `הנהג ${driverDisplay}${
            cpRating != null ? ` (${cpRating} ★) ` : ' '
          }מעוניין במשלוח שלך`
        : `שלחת בקשה להובלה. סטטוס: ${item.status === 'pending' ? 'ממתין' : 'אושר'}`;
    } else {
      bodyText = item.status || '';
    }

    const showApproveDelivery =
      isDeliveryInterest && user?.uid === item.senderId && item.status === 'pending';
    const showApproveTrip = isTrip && user?.uid === item.driverId && item.status === 'pending';

    const expanded = expandedInterestId === item.id;
    const toggleMessageDetails = () => {
      if (!isInterestRoom) return;
      setExpandedInterestId((prev) => (prev === item.id ? null : item.id));
    };

    const openCounterpartyProfile = () => {
      if (!cp) return;
      stackNav.navigate('UserProfile', {
        userId: cp,
        deliveryId: item.deliveryId || undefined,
        tripId: item.tripId || undefined,
        notificationId: item.id,
      });
    };

    const interestPayload = item.interestPayload as Record<string, unknown> | undefined;
    const deliveryCached = deliveryExpandCache[item.id];

    const cardInner = (
      <>
        {isInterestRoom ? (
          <TouchableOpacity
            style={styles.messageTapArea}
            onPress={toggleMessageDetails}
            activeOpacity={0.75}
            accessibilityRole="button"
            accessibilityLabel={expanded ? 'סגור פרטי בקשה' : 'הצג פרטי בקשה'}
          >
            <Text style={styles.titleInterest}>{titleText}</Text>
            <Text style={styles.body}>{bodyText}</Text>
            <Text style={styles.tapHint}>{expanded ? 'הקשה לסגירה' : 'הקשה להצגת פרטי הבקשה'}</Text>
          </TouchableOpacity>
        ) : (
          <>
            <Text style={styles.title}>{titleText}</Text>
            <Text style={styles.body}>{bodyText}</Text>
          </>
        )}

        {isInterestRoom && expanded && (
          <>
            {isTrip
              ? renderTripPayloadDetails(interestPayload, item.tripTitle || titleText)
              : renderDeliveryCachedDetails(deliveryCached, item.deliveryTitle || titleText)}

          </>
        )}

        {showApproveDelivery && (
          <TouchableOpacity
            style={[styles.btn, approvingId === item.id && styles.btnDisabled]}
            onPress={() => handleApproveDelivery(item)}
            disabled={approvingId !== null}
          >
            {approvingId === item.id ? (
              <ActivityIndicator size="small" color="white" />
            ) : (
              <Text style={styles.btnText}>אשר נהג</Text>
            )}
          </TouchableOpacity>
        )}

        {showApproveTrip && (
          <View style={styles.tripActionsRow}>
            <TouchableOpacity
              style={[styles.btn, styles.btnFlex, approvingId === item.id && styles.btnDisabled]}
              onPress={() => handleApproveTrip(item)}
              disabled={approvingId !== null}
            >
              {approvingId === item.id ? (
                <ActivityIndicator size="small" color="white" />
              ) : (
                <Text style={styles.btnText}>אשר שולח</Text>
              )}
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.btnReject, styles.btnFlex, approvingId === item.id && styles.btnDisabled]}
              onPress={() => handleRejectTrip(item)}
              disabled={approvingId !== null}
            >
              <Text style={styles.btnTextReject}>דחה</Text>
            </TouchableOpacity>
          </View>
        )}

        {!isTrip &&
          isDeliveryInterest &&
          user?.uid === item.driverId &&
          item.status === 'approved' &&
          item.deliveryId && (
            <TouchableOpacity
              style={[styles.btn, { backgroundColor: COLORS.secondary, marginTop: 10 }]}
              onPress={() =>
                stackNav.navigate('MainTabs', {
                  screen: 'HomeTab',
                  params: { focusDeliveryId: String(item.deliveryId) },
                })
              }
            >
              <Text style={styles.btnText}>פתח במפה — ניהול משלוח</Text>
            </TouchableOpacity>
          )}

        {isTrip && user?.uid === item.senderId && item.status === 'approved' && item.tripId && (
          <TouchableOpacity
            style={[styles.btn, { backgroundColor: COLORS.secondary, marginTop: 10 }]}
            onPress={() => stackNav.navigate('TripDetails', { tripId: item.tripId })}
          >
            <Text style={styles.btnText}>פתח פרטי נסיעה</Text>
          </TouchableOpacity>
        )}
      </>
    );

    if (!isInterestRoom) {
      return <View style={styles.card}>{cardInner}</View>;
    }

    return (
      <View style={interestRoomStyles.room}>
        <CounterpartyRoomHeader
          displayName={cpName}
          profile={cpProfile}
          onPress={cp ? openCounterpartyProfile : undefined}
        />
        <View style={interestRoomStyles.roomCard}>{cardInner}</View>
      </View>
    );
  };

  if (loading) return <ActivityIndicator style={{ marginTop: 50 }} />;

  return (
    <View style={styles.container}>
      <Text style={styles.header}>הודעות ופעילות</Text>
      <FlatList
        data={allNotifications}
        renderItem={renderItem}
        keyExtractor={(item) => item.id}
        ListEmptyComponent={<Text style={styles.empty}>אין הודעות חדשות</Text>}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.background, padding: 20 },
  header: {
    fontSize: 22,
    fontWeight: 'bold',
    color: COLORS.textPrimary,
    marginBottom: 20,
    textAlign: 'right',
    marginTop: '10%',

  },
  messageTapArea: {
    paddingVertical: 4,
    paddingHorizontal: 2,
    marginBottom: 4,
  },
  tapHint: {
    fontSize: 11,
    color: COLORS.textSecondary,
    textAlign: 'right',
    marginTop: 6,
    fontWeight: '600',
  },
  detailsPanel: {
    marginTop: 8,
    paddingTop: 12,
    paddingHorizontal: 10,
    paddingBottom: 8,
    backgroundColor: COLORS.background,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  detailsLoading: { alignSelf: 'center', marginVertical: 12 },
  detailsHint: { fontSize: 12, color: COLORS.textSecondary, textAlign: 'right', marginBottom: 8 },
  detailRow: { marginTop: 8, alignItems: 'flex-end' },
  detailLabel: { fontSize: 11, color: COLORS.textSecondary, textAlign: 'right' },
  detailValue: { fontSize: 14, color: COLORS.textPrimary, textAlign: 'right', fontWeight: '600' },
  detailsImagesRow: { flexDirection: 'row-reverse', flexWrap: 'wrap', gap: 8, marginTop: 10 },
  detailsThumb: { width: 56, height: 56, borderRadius: 8 },
  closeDetailsBtn: {
    marginTop: 10,
    alignSelf: 'flex-end',
    paddingVertical: 8,
    paddingHorizontal: 14,
    borderRadius: 8,
    backgroundColor: COLORS.cardBackground,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  closeDetailsBtnText: { color: COLORS.textPrimary, fontWeight: '700', fontSize: 14 },
  card: {
    backgroundColor: COLORS.cardBackground,
    padding: 15,
    borderRadius: 12,
    marginBottom: 12,
    elevation: 3,
  },
  title: { fontWeight: 'bold', fontSize: 16, textAlign: 'right', color: COLORS.textPrimary },
  titleInterest: { fontWeight: 'bold', fontSize: 15, textAlign: 'right', color: COLORS.textPrimary, textTransform: 'lowercase' },
  body: { textAlign: 'right', marginVertical: 8, color: COLORS.textSecondary },
  btn: { backgroundColor: COLORS.primary, padding: 10, borderRadius: 8, alignItems: 'center', marginTop: 5 },
  tripActionsRow: { flexDirection: 'row-reverse', gap: 8, marginTop: 5, alignItems: 'stretch' },
  btnFlex: { flex: 1, marginTop: 0 },
  btnReject: {
    backgroundColor: COLORS.cardBackground,
    padding: 10,
    borderRadius: 8,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  btnTextReject: { color: COLORS.textPrimary, fontWeight: 'bold' },
  btnDisabled: { opacity: 0.7 },
  btnText: { color: 'white', fontWeight: 'bold' },
  empty: { textAlign: 'center', marginTop: 50, color: COLORS.textSecondary },
});
