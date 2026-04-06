import React, { useCallback, useEffect, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  SectionList,
  Image,
  ActivityIndicator,
  RefreshControl,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import firestore from '@react-native-firebase/firestore';
import { useIsFocused } from '@react-navigation/native';
import { COLORS, SPACING, RADIUS } from '../constants/Colors';
import { FavoritesNavigationProp } from '../types/navigation';

const FAVORITE_DELIVERY_IDS_KEY = 'favoriteDeliveryIds';
const FAVORITE_TRIP_IDS_KEY = 'favoriteTripIds';

type FavoritesScreenProps = {
  navigation: FavoritesNavigationProp;
};

interface DeliveryItem {
  id: string;
  title: string;
  origin?: string;
  destination?: string;
  price?: number;
  packageType?: string;
  weight?: string;
  images?: string[];
}

interface TripItem {
  id: string;
  origin: string;
  destination: string;
  departureDate?: string;
  departureTime?: string;
  vehicleType?: string;
  driverVehicleSubType?: string;
  availableSpace?: string;
  driverId?: string;
  /** Loaded from driver profile for sender-facing favorites */
  driverProfileImageUrl?: string;
}

type FavRow =
  | ({ kind: 'delivery' } & DeliveryItem)
  | ({ kind: 'trip' } & TripItem);

type Section = { title: string; data: FavRow[] };

export default function FavoritesScreen({ navigation }: FavoritesScreenProps) {
  const [sections, setSections] = useState<Section[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const isFocused = useIsFocused();

  const loadFavorites = useCallback(async () => {
    try {
      const [rawDeliveries, rawTrips] = await Promise.all([
        AsyncStorage.getItem(FAVORITE_DELIVERY_IDS_KEY),
        AsyncStorage.getItem(FAVORITE_TRIP_IDS_KEY),
      ]);
      const deliveryIds: string[] = rawDeliveries ? JSON.parse(rawDeliveries) : [];
      const tripIds: string[] = rawTrips ? JSON.parse(rawTrips) : [];

      const deliverySnaps =
        deliveryIds.length === 0
          ? []
          : await Promise.all(deliveryIds.map((id) => firestore().collection('deliveries').doc(id).get()));
      const tripSnaps =
        tripIds.length === 0
          ? []
          : await Promise.all(tripIds.map((id) => firestore().collection('trips').doc(id).get()));

      const deliveries: FavRow[] = [];
      deliverySnaps.forEach((snap) => {
        if (snap.exists && snap.data()) {
          deliveries.push({ kind: 'delivery', id: snap.id, ...snap.data() } as FavRow);
        }
      });

      const trips: FavRow[] = [];
      const tripDriverIds: string[] = [];
      tripSnaps.forEach((snap) => {
        if (snap.exists && snap.data()) {
          const data = snap.data() as Record<string, unknown>;
          const driverId = typeof data.driverId === 'string' ? data.driverId : undefined;
          if (driverId) tripDriverIds.push(driverId);
          trips.push({ kind: 'trip', id: snap.id, ...data, driverId } as FavRow);
        }
      });

      const uniqueDriverIds = [...new Set(tripDriverIds)];
      const driverAvatarById: Record<string, string | undefined> = {};
      if (uniqueDriverIds.length > 0) {
        const profileSnaps = await Promise.all(
          uniqueDriverIds.map((id) => firestore().collection('profiles').doc(id).get()),
        );
        uniqueDriverIds.forEach((id, i) => {
          const p = profileSnaps[i]?.data() as { profileImageUrl?: string } | undefined;
          driverAvatarById[id] =
            typeof p?.profileImageUrl === 'string' && p.profileImageUrl.trim() !== ''
              ? p.profileImageUrl
              : undefined;
        });
      }
      trips.forEach((row) => {
        if (row.kind !== 'trip') return;
        const d = row.driverId;
        if (d && driverAvatarById[d] !== undefined) {
          (row as TripItem).driverProfileImageUrl = driverAvatarById[d];
        }
      });

      const next: Section[] = [];
      if (deliveries.length > 0) next.push({ title: 'משלוחים', data: deliveries });
      if (trips.length > 0) next.push({ title: 'נסיעות', data: trips });
      setSections(next);
    } catch (e) {
      console.error('Error loading favorites:', e);
      setSections([]);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    if (isFocused) loadFavorites();
  }, [isFocused, loadFavorites]);

  const onRefresh = () => {
    setRefreshing(true);
    loadFavorites();
  };

  const onPressRow = (item: FavRow) => {
    if (item.kind === 'delivery') {
      navigation.navigate('DeliveryDetails', { deliveryId: item.id });
    } else {
      navigation.navigate('TripDetails', { tripId: item.id });
    }
  };

  const renderItem = ({ item }: { item: FavRow }) => {
    if (item.kind === 'delivery') {
      return (
        <TouchableOpacity
          style={styles.card}
          activeOpacity={0.9}
          onPress={() => onPressRow(item)}
        >
          <View style={styles.cardImageWrap}>
            <Image
              source={item.images?.[0] ? { uri: item.images[0] } : undefined}
              style={styles.cardImage}
              resizeMode="cover"
            />
          </View>
          <View style={styles.cardBody}>
            <Text style={styles.cardTitle} numberOfLines={1}>
              {item.title}
            </Text>
            <Text style={styles.cardSubtitle} numberOfLines={1}>
              {item.origin} → {item.destination}
            </Text>
            <View style={styles.cardFooter}>
              <Text style={styles.cardMeta}>{item.weight ? `${item.weight} kg` : ''}</Text>
              <Text style={styles.cardPrice}>₪{item.price}</Text>
            </View>
          </View>
        </TouchableOpacity>
      );
    }

    return (
      <TouchableOpacity
        style={styles.tripCard}
        activeOpacity={0.9}
        onPress={() => onPressRow(item)}
      >
        <View style={styles.tripAvatarWrap}>
          {item.driverProfileImageUrl ? (
            <Image
              source={{ uri: item.driverProfileImageUrl }}
              style={styles.tripAvatarImage}
              resizeMode="cover"
            />
          ) : (
            <Icon name="account-circle-outline" size={40} color={COLORS.primary} />
          )}
        </View>
        <View style={styles.tripCardBody}>
          <Text style={styles.cardTitle} numberOfLines={2}>
            {item.origin} ← {item.destination}
          </Text>
          <Text style={styles.cardSubtitle} numberOfLines={1}>
            {[item.departureDate, item.departureTime].filter(Boolean).join(' · ')}
            {item.vehicleType ? ` · ${item.vehicleType}` : ''}
          </Text>
          {(item.driverVehicleSubType || item.availableSpace) && (
            <Text style={styles.cardMeta} numberOfLines={1}>
              {[item.driverVehicleSubType, item.availableSpace ? `${item.availableSpace} מקומות` : '']
                .filter(Boolean)
                .join(' · ')}
            </Text>
          )}
        </View>
        <Icon name="chevron-left" size={22} color={COLORS.textSecondary} />
      </TouchableOpacity>
    );
  };

  const totalCount = sections.reduce((n, s) => n + s.data.length, 0);

  if (loading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color={COLORS.primary} />
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <View style={styles.backBtn} />
        <Text style={styles.headerTitle}>מועדפים</Text>
        <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backBtn}>
          <Icon name="arrow-right" size={24} color={COLORS.textPrimary} />
        </TouchableOpacity>
      </View>
      {totalCount === 0 ? (
        <View style={styles.empty}>
          <Icon name="heart-outline" size={64} color={COLORS.textSecondary} />
          <Text style={styles.emptyTitle}>אין מועדפים</Text>
          <Text style={styles.emptySubtitle}>
            סמן משלוחים או נסיעות שאהבת בעזרת הלב בדף הפרטים
          </Text>
        </View>
      ) : (
        <SectionList<FavRow, Section>
          sections={sections}
          renderItem={renderItem}
          keyExtractor={(item) => `${item.kind}-${item.id}`}
          renderSectionHeader={({ section: { title } }) => (
            <Text style={styles.sectionTitle}>{title}</Text>
          )}
          stickySectionHeadersEnabled={false}
          contentContainerStyle={styles.listContent}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={onRefresh}
              colors={[COLORS.primary]}
            />
          }
        />
      )}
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
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: SPACING.lg,
    paddingTop: SPACING.xl + 8,
    paddingBottom: SPACING.md,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
    backgroundColor: COLORS.background,
  },
  backBtn: {
    width: 44,
    height: 44,
    justifyContent: 'center',
    alignItems: 'center',
  },
  headerTitle: {
    flex: 1,
    fontSize: 22,
    fontWeight: '800',
    color: COLORS.textPrimary,
    textAlign: 'center',
  },
  sectionTitle: {
    fontSize: 14,
    fontWeight: '800',
    color: COLORS.textSecondary,
    textAlign: 'right',
    marginBottom: SPACING.sm,
    marginTop: SPACING.md,
    textTransform: 'uppercase',
  },
  listContent: {
    padding: SPACING.lg,
    paddingBottom: 100,
  },
  card: {
    backgroundColor: COLORS.cardBackground,
    borderRadius: RADIUS.lg,
    overflow: 'hidden',
    marginBottom: SPACING.md,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  cardImageWrap: {
    width: '100%',
    aspectRatio: 16 / 9,
    backgroundColor: COLORS.background,
  },
  cardImage: {
    width: '100%',
    height: '100%',
  },
  tripCard: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    backgroundColor: COLORS.cardBackground,
    borderRadius: RADIUS.lg,
    marginBottom: SPACING.md,
    padding: SPACING.md,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  tripAvatarWrap: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: COLORS.border,
    justifyContent: 'center',
    alignItems: 'center',
    marginLeft: SPACING.md,
    overflow: 'hidden',
  },
  tripAvatarImage: {
    width: 56,
    height: 56,
    borderRadius: 28,
  },
  cardBody: {
    padding: SPACING.lg,
  },
  tripCardBody: {
    flex: 1,
    minWidth: 0,
  },
  cardTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: COLORS.textPrimary,
    textAlign: 'right',
    marginBottom: 4,
  },
  cardSubtitle: {
    fontSize: 13,
    color: COLORS.textSecondary,
    textAlign: 'right',
    marginBottom: 8,
  },
  cardFooter: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  cardMeta: {
    fontSize: 12,
    color: COLORS.textSecondary,
    textAlign: 'right',
  },
  cardPrice: {
    fontSize: 16,
    fontWeight: '800',
    color: COLORS.primary,
  },
  empty: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 40,
  },
  emptyTitle: {
    fontSize: 20,
    fontWeight: '800',
    color: COLORS.textPrimary,
    marginTop: SPACING.lg,
  },
  emptySubtitle: {
    fontSize: 14,
    color: COLORS.textSecondary,
    textAlign: 'center',
    marginTop: SPACING.sm,
  },
});
