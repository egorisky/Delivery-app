import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  Alert,
  ActivityIndicator,
  Image,
  RefreshControl,
} from 'react-native';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import auth from '@react-native-firebase/auth';
import firestore from '@react-native-firebase/firestore';
import { StackNavigationProp } from '@react-navigation/stack';
import { RouteProp, useFocusEffect, useRoute } from '@react-navigation/native';
import { RootStackParamList } from '../types/navigation';
import { COLORS, SPACING, RADIUS } from '../constants/Colors';

type Props = { navigation: StackNavigationProp<RootStackParamList, 'Account'> };

interface DeliveryItem {
  id: string;
  title: string;
  origin: string;
  destination: string;
  price: number;
  status?: string;
  images?: string[];
  createdAt?: { toMillis: () => number };
  [key: string]: any;
}

interface TripItem {
  id: string;
  origin: string;
  destination: string;
  departureDate?: string;
  departureTime?: string;
  arrivalTime?: string;
  vehicleType?: string;
  status?: string;
  notes?: string;
  createdAt?: { toMillis: () => number };
  [key: string]: any;
}

interface RatingReviewItem {
  id: string;
  reviewerId: string;
  reviewerName: string;
  reviewerPhotoUrl?: string;
  score: number;
  comment: string;
  ratedAtMillis: number;
}

const STATUS_LABELS: Record<string, string> = {
  pending: 'ממתין',
  active: 'פעיל',
  rescue_pending: 'חילוץ',
  trip_interest_pending: 'בקשה לנסיעה',
  in_progress: 'באיסוף',
  picked_up: 'במסירה',
  completed: 'הושלם',
  cancelled: 'בוטל',
  expired: 'פג תוקף',
};

function isHistoryStatus(status?: string): boolean {
  return status === 'completed' || status === 'cancelled' || status === 'expired';
}

export default function AccountScreen({ navigation }: Props) {
  const route = useRoute<RouteProp<RootStackParamList, 'Account'>>();
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [profile, setProfile] = useState<any>(null);
  const [rawDeliveries, setRawDeliveries] = useState<DeliveryItem[]>([]);
  const [rawTrips, setRawTrips] = useState<TripItem[]>([]);
  const [ratingReviews, setRatingReviews] = useState<RatingReviewItem[]>([]);
  const hasLoadedOnce = useRef(false);
  const scrollRef = useRef<ScrollView>(null);
  const [reviewsSectionY, setReviewsSectionY] = useState(0);

  const uid = auth().currentUser?.uid;
  const isDriver = profile?.role === 'driver';

  const activeDeliveries = useMemo(
    () => rawDeliveries.filter((d) => !isHistoryStatus(d.status)),
    [rawDeliveries],
  );
  const activeTrips = useMemo(
    () => rawTrips.filter((t) => !isHistoryStatus(t.status)),
    [rawTrips],
  );

  const loadData = useCallback(async () => {
    if (!uid) {
      setProfile(null);
      setRawDeliveries([]);
      setRawTrips([]);
      return;
    }
    try {
      const profileSnap = await firestore().collection('profiles').doc(uid).get();
      if (profileSnap.exists) {
        setProfile(profileSnap.data());
      }
      const role = profileSnap.exists ? (profileSnap.data()?.role as string | undefined) : undefined;
      const isDriverRole = role === 'driver';
      let items: DeliveryItem[] = [];
      if (isDriverRole) {
        const [assignedSnap, targetSnap] = await Promise.all([
          firestore().collection('deliveries').where('assignedDriverId', '==', uid).get(),
          firestore().collection('deliveries').where('targetDriverId', '==', uid).get(),
        ]);
        const seen = new Set<string>();
        const merged: DeliveryItem[] = [];
        for (const doc of assignedSnap.docs) {
          seen.add(doc.id);
          merged.push({ id: doc.id, ...doc.data() } as DeliveryItem);
        }
        for (const doc of targetSnap.docs) {
          if (seen.has(doc.id)) continue;
          const data = doc.data();
          if (data.status !== 'trip_interest_pending') continue;
          seen.add(doc.id);
          merged.push({ id: doc.id, ...data } as DeliveryItem);
        }
        items = merged;
      } else {
        const deliveriesSnap = await firestore().collection('deliveries').where('createdBy', '==', uid).get();
        items = deliveriesSnap.docs.map((doc) => ({
          id: doc.id,
          ...doc.data(),
        })) as DeliveryItem[];
      }
      items.sort((a, b) => {
        const aTime = a.createdAt?.toMillis?.() ?? 0;
        const bTime = b.createdAt?.toMillis?.() ?? 0;
        return bTime - aTime;
      });
      setRawDeliveries(items);

      if (isDriverRole) {
        const tripsSnap = await firestore().collection('trips').where('driverId', '==', uid).get();
        const trips: TripItem[] = tripsSnap.docs.map((doc) => ({
          id: doc.id,
          ...doc.data(),
        })) as TripItem[];
        trips.sort((a, b) => {
          const aTime = a.createdAt?.toMillis?.() ?? 0;
          const bTime = b.createdAt?.toMillis?.() ?? 0;
          return bTime - aTime;
        });
        setRawTrips(trips);
      } else {
        setRawTrips([]);
      }

      const [senderRatedSnap, driverRatedSnap] = await Promise.all([
        firestore()
          .collection('deliveries')
          .where('senderRatedDriverId', '==', uid)
          .get(),
        firestore()
          .collection('deliveries')
          .where('driverRatedSenderId', '==', uid)
          .get(),
      ]);

      const mappedFromSender = senderRatedSnap.docs
        .map((doc) => {
          const d = doc.data() as any;
          const reviewerId = String(d.createdBy || '');
          const score = Number(d.senderRatingScore ?? 0);
          if (!reviewerId || !Number.isFinite(score) || score < 1 || score > 5) return null;
          const ratedAtMillis = d.senderRatedAt?.toMillis?.() ?? 0;
          return {
            id: `${doc.id}-sender`,
            reviewerId,
            reviewerName: 'משתמש',
            score,
            comment: String(d.senderRatingComment ?? '').trim(),
            ratedAtMillis,
          } as RatingReviewItem;
        })
        .filter((r): r is RatingReviewItem => Boolean(r));

      const mappedFromDriver = driverRatedSnap.docs
        .map((doc) => {
          const d = doc.data() as any;
          const reviewerId = String(d.assignedDriverId || '');
          const score = Number(d.driverRatingScore ?? 0);
          if (!reviewerId || !Number.isFinite(score) || score < 1 || score > 5) return null;
          const ratedAtMillis = d.driverRatedAt?.toMillis?.() ?? 0;
          return {
            id: `${doc.id}-driver`,
            reviewerId,
            reviewerName: 'משתמש',
            score,
            comment: String(d.driverRatingComment ?? '').trim(),
            ratedAtMillis,
          } as RatingReviewItem;
        })
        .filter((r): r is RatingReviewItem => Boolean(r));

      const merged = [...mappedFromSender, ...mappedFromDriver].sort(
        (a, b) => b.ratedAtMillis - a.ratedAtMillis,
      );

      const uniqueReviewerIds = Array.from(new Set(merged.map((r) => r.reviewerId)));
      const profileById: Record<string, { fullNameOrCompany?: string; profileImageUrl?: string }> = {};
      for (let i = 0; i < uniqueReviewerIds.length; i += 10) {
        const chunk = uniqueReviewerIds.slice(i, i + 10);
        const profilesSnap = await firestore()
          .collection('profiles')
          .where(firestore.FieldPath.documentId(), 'in', chunk)
          .get();
        profilesSnap.docs.forEach((p) => {
          profileById[p.id] = p.data() as any;
        });
      }

      setRatingReviews(
        merged.map((r) => ({
          ...r,
          reviewerName: String(profileById[r.reviewerId]?.fullNameOrCompany || 'משתמש'),
          reviewerPhotoUrl: profileById[r.reviewerId]?.profileImageUrl,
        })),
      );
    } catch (e) {
      console.error('AccountScreen load error:', e);
      setRawDeliveries([]);
      setRawTrips([]);
      setRatingReviews([]);
    }
  }, [uid]);

  useFocusEffect(
    useCallback(() => {
      let cancelled = false;
      (async () => {
        if (!hasLoadedOnce.current) {
          setLoading(true);
        }
        try {
          await loadData();
        } finally {
          // Always clear loading — if the user switched tabs before load finished, the previous
          // run skipped this and left the Account tab stuck on the spinner forever.
          setLoading(false);
          if (!cancelled) {
            hasLoadedOnce.current = true;
          }
        }
      })();
      return () => {
        cancelled = true;
      };
    }, [loadData]),
  );

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      await loadData();
    } finally {
      setRefreshing(false);
    }
  }, [loadData]);

  const handleLogout = () => {
    Alert.alert('התנתקות', 'האם אתה בטוח שברצונך לצאת?', [
      { text: 'ביטול', style: 'cancel' },
      {
        text: 'התנתק',
        style: 'destructive',
        onPress: async () => {
          await auth().signOut();
          navigation.replace('Login');
        },
      },
    ]);
  };

  const ratingCount = Number(profile?.ratingCount ?? 0);
  const averageRating =
    ratingCount > 0
      ? (Number(profile?.ratingSum ?? 0) / ratingCount).toFixed(1)
      : '0.0';

  const totalInAccount = isDriver ? rawTrips.length + rawDeliveries.length : rawDeliveries.length;

  useEffect(() => {
    if (!route.params?.focusReviews) return;
    const timer = setTimeout(() => {
      scrollRef.current?.scrollTo({ y: Math.max(0, reviewsSectionY - 20), animated: true });
      navigation.setParams({ focusReviews: undefined });
    }, 250);
    return () => clearTimeout(timer);
  }, [route.params?.focusReviews, reviewsSectionY, navigation]);
  const roleBadgeLine = `${isDriver ? 'נהג' : 'שולח'} · ${profile?.accountType === 'business' ? 'עסקי' : 'פרטי'}`;

  const profileImageUri =
    typeof profile?.profileImageUrl === 'string' && profile.profileImageUrl.trim() !== ''
      ? profile.profileImageUrl.trim()
      : null;

  if (loading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color={COLORS.primary} />
      </View>
    );
  }

  return (
    <ScrollView
      ref={scrollRef}
      style={styles.container}
      bounces
      showsVerticalScrollIndicator={false}
      contentContainerStyle={styles.contentContainer}
      refreshControl={
        <RefreshControl refreshing={refreshing} onRefresh={onRefresh} colors={[COLORS.primary]} />
      }
    >
      <View style={styles.header}>
        <View style={styles.profileInfo}>
          <View>
            <Text style={styles.userName}>{profile?.fullNameOrCompany || 'משתמש'}</Text>
            <View style={styles.badge}>
              <Text style={styles.badgeText}>{roleBadgeLine}</Text>
            </View>
          </View>
          <View style={styles.avatarContainer}>
            {profileImageUri ? (
              <Image source={{ uri: profileImageUri }} style={styles.avatarImage} resizeMode="cover" />
            ) : (
              <Icon name="account-circle" size={80} color={COLORS.textSecondary} />
            )}
          </View>
        </View>

        <View style={styles.statsRow}>
          <View style={styles.statItem}>
            <Text style={styles.statValue}>{averageRating} ★ ({ratingCount})</Text>
            <Text style={styles.statLabel}>דירוג</Text>
          </View>
          <View style={[styles.statItem, styles.statBorder]}>
            <Text style={styles.statValue}>{totalInAccount}</Text>
            <Text style={styles.statLabel}>{isDriver ? 'נסיעות ומשלוחים' : 'משלוחים'}</Text>
          </View>

        </View>
      </View>

      {isDriver && (
        <View style={styles.deliveriesSection}>
          <Text style={styles.sectionTitle}>נסיעות פעילות</Text>
          {activeTrips.length === 0 ? (
            <Text style={styles.activeEmptyText}>אין נסיעות פעילות. פרסם נסיעה ממסך הבית.</Text>
          ) : (
            activeTrips.map((item) => (
              <TripCard key={item.id} item={item} navigation={navigation} />
            ))
          )}
          <MenuButton
            icon="car-clock"
            label="היסטוריית נסיעות"
            onPress={() => navigation.navigate('TripHistory')}
          />
        </View>
      )}

      <View style={styles.deliveriesSection}>
        <Text style={styles.sectionTitle}>{isDriver ? 'משלוחים פעילים' : 'משלוחים פעילים'}</Text>

        {activeDeliveries.length === 0 ? (
          <Text style={styles.activeEmptyText}>
            {isDriver ? 'אין משלוחים משויכים אליך כרגע.' : 'אין משלוחים פעילים.'}
          </Text>
        ) : (
          activeDeliveries.map((item) => (
            <DeliveryCard
              key={item.id}
              item={item}
              onPress={() => navigation.navigate('DeliveryDetails', { deliveryId: item.id })}
            />
          ))
        )}

        {!isDriver && (
          <MenuButton
            icon="history"
            label="היסטוריית משלוחים"
            onPress={() => navigation.navigate('DeliveryHistory')}
          />
        )}
        {isDriver && (
          <MenuButton
            icon="history"
            label="היסטוריית משלוחים (שביצעתי)"
            onPress={() => navigation.navigate('DeliveryHistory')}
          />
        )}
      </View>

      <View
        style={styles.deliveriesSection}
        onLayout={(e) => setReviewsSectionY(e.nativeEvent.layout.y)}
      >
        <Text style={styles.sectionTitle}>ביקורות עליך</Text>
        <Text style={styles.sectionHint}>דירוגים והערות ממשתמשים שעבדו איתך</Text>
        {ratingReviews.length === 0 ? (
          <Text style={styles.activeEmptyText}>אין עדיין ביקורות להצגה.</Text>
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

      <View style={styles.menuSection}>
        <Text style={styles.menuTitle}>הגדרות חשבון</Text>

        <MenuButton
          icon="account-edit-outline"
          label="עריכת פרופיל"
          onPress={() => navigation.navigate('EditProfile')}
        />
        <MenuButton
          icon="credit-card-outline"
          label="אמצעי תשלום"
          onPress={() => Alert.alert('בקרוב', 'ניהול תשלומים יהיה זמין בגרסה הבאה')}
        />

      </View>

      <View style={styles.menuSection}>
        <Text style={styles.menuTitle}>תמיכה ומידע</Text>
        <MenuButton
          icon="shield-check-outline"
          label="בטיחות"
          onPress={() => navigation.navigate('InfoHub', { initialSegment: 'safety' })}
        />
        <MenuButton
          icon="help-circle-outline"
          label="עזרה"
          onPress={() => navigation.navigate('InfoHub', { initialSegment: 'help' })}
        />
        <MenuButton
          icon="information-outline"
          label="אודות"
          onPress={() => navigation.navigate('InfoHub', { initialSegment: 'about' })}
        />
      </View>

      <TouchableOpacity style={styles.logoutBtn} onPress={handleLogout}>
        <Icon name="logout" size={20} color={COLORS.error} />
        <Text style={styles.logoutText}>התנתק מהחשבון</Text>
      </TouchableOpacity>

      <Text style={styles.versionText}>גרסה 1.0.0 (Beta)</Text>

    </ScrollView>
  );
}

function TripCard({
  item,
  navigation,
}: {
  item: TripItem;
  navigation: StackNavigationProp<RootStackParamList, 'Account'>;
}) {
  return (
    <TouchableOpacity
      style={cardStyles.tripCard}
      onPress={() => navigation.navigate('TripDetails', { tripId: item.id })}
      activeOpacity={0.85}
    >
      <View style={cardStyles.tripIconWrap}>
        <Icon name="car-outline" size={40} color={COLORS.textSecondary} />
      </View>
      <View style={cardStyles.cardBody}>
        <Text style={cardStyles.cardTitle} numberOfLines={2}>
          {item.origin} ← {item.destination}
        </Text>
        <View style={cardStyles.cardRoute}>
          <Icon name="calendar-clock" size={14} color={COLORS.textSecondary} />
          <Text style={cardStyles.cardRouteText} numberOfLines={1}>
            {item.departureDate ?? ''} · {item.departureTime ?? ''}
          </Text>
        </View>
        <View style={cardStyles.cardFooter}>
          <Text style={cardStyles.tripVehicleMeta} numberOfLines={1}>
            {item.vehicleType ?? ''}
          </Text>
          <View style={[cardStyles.statusBadge, item.status === 'completed' && cardStyles.statusCompleted]}>
            <Text style={cardStyles.statusText}>
              {STATUS_LABELS[item.status || 'active'] || item.status}
            </Text>
          </View>
        </View>
      </View>
      <Icon name="chevron-left" size={22} color={COLORS.textSecondary} />
    </TouchableOpacity>
  );
}

function DeliveryCard({
  item,
  onPress,
}: {
  item: DeliveryItem;
  onPress: () => void;
}) {
  return (
    <TouchableOpacity style={cardStyles.card} onPress={onPress} activeOpacity={0.85}>
      {item.images?.[0] ? (
        <Image source={{ uri: item.images[0] }} style={cardStyles.cardImage} resizeMode="cover" />
      ) : (
        <View style={cardStyles.cardImagePlaceholder}>
          <Icon name="package-variant" size={40} color={COLORS.textSecondary} />
        </View>
      )}
      <View style={cardStyles.cardBody}>
        <Text style={cardStyles.cardTitle} numberOfLines={2}>
          {item.title}
        </Text>
        <View style={cardStyles.cardRoute}>
          <Icon name="map-marker-outline" size={14} color={COLORS.textSecondary} />
          <Text style={cardStyles.cardRouteText} numberOfLines={1}>
            {item.origin} ← {item.destination}
          </Text>
        </View>
        <View style={cardStyles.cardFooter}>
          <Text style={cardStyles.cardPrice}>₪{item.price}</Text>
          <View
            style={[
              cardStyles.statusBadge,
              item.status === 'completed' && cardStyles.statusCompleted,
              item.status === 'cancelled' && cardStyles.statusCancelled,
            ]}
          >
            <Text style={cardStyles.statusText}>
              {STATUS_LABELS[item.status || 'active'] || item.status}
            </Text>
          </View>
        </View>
      </View>
      <Icon name="chevron-left" size={22} color={COLORS.textSecondary} />
    </TouchableOpacity>
  );
}

const cardStyles = StyleSheet.create({
  tripCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.cardBackground,
    borderRadius: RADIUS.xl,
    marginBottom: SPACING.md,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  tripIconWrap: {
    width: 88,
    height: 88,
    backgroundColor: COLORS.border,
    justifyContent: 'center',
    alignItems: 'center',
  },
  tripVehicleMeta: {
    fontSize: 12,
    color: COLORS.textSecondary,
    textAlign: 'right',
    flex: 1,
    marginLeft: 8,
  },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.cardBackground,
    borderRadius: RADIUS.xl,
    marginBottom: SPACING.md,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  cardImage: {
    width: 88,
    height: 88,
    backgroundColor: COLORS.border,
  },
  cardImagePlaceholder: {
    width: 88,
    height: 88,
    backgroundColor: COLORS.border,
    justifyContent: 'center',
    alignItems: 'center',
  },
  cardBody: {
    flex: 1,
    padding: SPACING.md,
    justifyContent: 'space-between',
  },
  cardTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: COLORS.textPrimary,
    textAlign: 'right',
  },
  cardRoute: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 4,
    gap: 4,
  },
  cardRouteText: {
    fontSize: 12,
    color: COLORS.textSecondary,
    textAlign: 'right',
    flex: 1,
  },
  cardFooter: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 6,
  },
  cardPrice: {
    fontSize: 16,
    fontWeight: '800',
    color: COLORS.primary,
  },
  statusBadge: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: RADIUS.sm,
    backgroundColor: 'rgba(0,179,179,0.2)',
  },
  statusCompleted: {
    backgroundColor: 'rgba(76,175,80,0.25)',
  },
  statusCancelled: {
    backgroundColor: 'rgba(158,158,158,0.35)',
  },
  statusText: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.textPrimary,
  },
});

const MenuButton = ({
  icon,
  label,
  onPress,
}: {
  icon: string;
  label: string;
  onPress: () => void;
}) => (
  <TouchableOpacity style={styles.menuItem} onPress={onPress}>
    <Icon name="chevron-left" size={20} color={COLORS.textSecondary} />
    <View style={styles.menuItemContent}>
      <Text style={styles.menuItemLabel}>{label}</Text>
      <Icon name={icon} size={24} color={COLORS.textPrimary} style={styles.menuItemIcon} />
    </View>
  </TouchableOpacity>
);

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.background },
  contentContainer: { paddingBottom: 26 },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: COLORS.background },
  header: {
    backgroundColor: COLORS.cardBackground,
    marginHorizontal: 16,
    marginTop: '10%',
    borderRadius: 20,
    paddingTop: 24,
    paddingHorizontal: 18,
    paddingBottom: 18,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  profileInfo: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 18,
  },
  userName: { fontSize: 24, fontWeight: '800', color: COLORS.textPrimary, textAlign: 'right' },
  badge: {
    backgroundColor: 'rgba(0,179,179,0.17)',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    alignSelf: 'flex-end',
    marginTop: 7,
  },
  badgeText: { color: COLORS.primary, fontSize: 12, fontWeight: '700' },
  avatarContainer: {
    width: 80,
    height: 80,
    borderRadius: 40,
    backgroundColor: COLORS.border,
    justifyContent: 'center',
    alignItems: 'center',
    overflow: 'hidden',
  },
  avatarImage: {
    width: 80,
    height: 80,
    borderRadius: 40,
  },
  statsRow: {
    flexDirection: 'row-reverse',
    justifyContent: 'space-around',
    backgroundColor: COLORS.background,
    borderRadius: 14,
    paddingVertical: 12,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  statItem: { alignItems: 'center', flex: 1 },
  statBorder: { borderLeftWidth: 1, borderRightWidth: 1, borderColor: COLORS.border },
  statValue: { fontSize: 17, fontWeight: '800', color: COLORS.textPrimary },
  statLabel: { fontSize: 11, color: COLORS.textSecondary, marginTop: 3 },

  deliveriesSection: {
    marginTop: 14,
    marginHorizontal: 16,
    backgroundColor: COLORS.cardBackground,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: COLORS.border,
    paddingHorizontal: 16,
    paddingTop: 14,
    paddingBottom: 10,
  },
  sectionTitle: {
    fontSize: 15,
    fontWeight: '800',
    color: COLORS.textPrimary,
    marginBottom: 4,
    textAlign: 'right',
  },
  sectionHint: {
    fontSize: 12,
    color: COLORS.textSecondary,
    textAlign: 'right',
    marginBottom: 12,
    lineHeight: 18,
  },
  activeEmptyText: {
    fontSize: 13,
    color: COLORS.textSecondary,
    textAlign: 'right',
    lineHeight: 20,
    paddingVertical: 8,
  },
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
  reviewName: { fontSize: 13, fontWeight: '700', color: COLORS.textPrimary, textAlign: 'right', maxWidth: 160 },
  reviewStars: { marginTop: 2, fontSize: 12, fontWeight: '700', color: COLORS.primary, textAlign: 'right' },
  reviewComment: {
    marginTop: 10,
    fontSize: 12,
    lineHeight: 18,
    color: COLORS.textSecondary,
    textAlign: 'right',
    minHeight: 54,
  },

  menuSection: {
    marginTop: 14,
    marginHorizontal: 16,
    backgroundColor: COLORS.cardBackground,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: COLORS.border,
    paddingHorizontal: 16,
    paddingTop: 14,
    paddingBottom: 10,
  },
  menuTitle: {
    fontSize: 15,
    fontWeight: '800',
    color: COLORS.textPrimary,
    marginBottom: 10,
    textAlign: 'right',
  },
  menuItem: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.background,
    padding: 14,
    borderRadius: 12,
    marginBottom: 8,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  menuItemContent: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end' },
  menuItemLabel: { fontSize: 16, color: COLORS.textPrimary, marginRight: 15, fontWeight: '500' },
  menuItemIcon: { width: 25 },

  logoutBtn: {
    flexDirection: 'row-reverse',
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: 28,
    marginBottom: 10,
    gap: 8,
  },
  logoutText: { color: COLORS.error, fontSize: 16, fontWeight: '600' },
  versionText: { textAlign: 'center', color: COLORS.textSecondary, fontSize: 12, marginBottom: 40 },
});
