// Full-screen list of completed / cancelled deliveries (sender or driver)
import React, { useCallback, useMemo, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  TouchableOpacity,
  ActivityIndicator,
  RefreshControl,
  Image,
} from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { StackNavigationProp } from '@react-navigation/stack';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import auth from '@react-native-firebase/auth';
import firestore from '@react-native-firebase/firestore';
import { RootStackParamList } from '../types/navigation';
import { COLORS, SPACING, RADIUS } from '../constants/Colors';

type Props = { navigation: StackNavigationProp<RootStackParamList, 'DeliveryHistory'> };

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

const STATUS_LABELS: Record<string, string> = {
  pending: 'ממתין',
  active: 'פעיל',
  rescue_pending: 'חילוץ',
  in_progress: 'באיסוף',
  picked_up: 'במסירה',
  completed: 'הושלם',
  cancelled: 'בוטל',
  expired: 'פג תוקף',
};

function isHistoryStatus(status?: string): boolean {
  return status === 'completed' || status === 'cancelled' || status === 'expired';
}

export default function DeliveryHistoryScreen({ navigation }: Props): React.JSX.Element {
  const [rawList, setRawList] = useState<DeliveryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const uid = auth().currentUser?.uid;

  const list = useMemo(() => rawList.filter((d) => isHistoryStatus(d.status)), [rawList]);

  const load = useCallback(async () => {
    if (!uid) {
      setRawList([]);
      return;
    }
    try {
      const profileSnap = await firestore().collection('profiles').doc(uid).get();
      const role = profileSnap.exists ? (profileSnap.data()?.role as string | undefined) : undefined;
      const field = role === 'driver' ? 'assignedDriverId' : 'createdBy';
      const snapshot = await firestore().collection('deliveries').where(field, '==', uid).get();
      const items: DeliveryItem[] = snapshot.docs.map((doc) => ({
        id: doc.id,
        ...doc.data(),
      })) as DeliveryItem[];
      items.sort((a, b) => {
        const aTime = a.createdAt?.toMillis?.() ?? 0;
        const bTime = b.createdAt?.toMillis?.() ?? 0;
        return bTime - aTime;
      });
      setRawList(items);
    } catch (e) {
      console.error('DeliveryHistory load error:', e);
      setRawList([]);
    }
  }, [uid]);

  useFocusEffect(
    useCallback(() => {
      let cancelled = false;
      (async () => {
        setLoading(true);
        try {
          await load();
        } finally {
          if (!cancelled) setLoading(false);
        }
      })();
      return () => {
        cancelled = true;
      };
    }, [load]),
  );

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      await load();
    } finally {
      setRefreshing(false);
    }
  }, [load]);

  const renderItem = ({ item }: { item: DeliveryItem }) => (
    <TouchableOpacity
      style={styles.card}
      onPress={() => navigation.navigate('DeliveryDetails', { deliveryId: item.id })}
      activeOpacity={0.85}
    >
      {item.images?.[0] ? (
        <Image source={{ uri: item.images[0] }} style={styles.cardImage} resizeMode="cover" />
      ) : (
        <View style={styles.cardImagePlaceholder}>
          <Icon name="package-variant" size={40} color={COLORS.textSecondary} />
        </View>
      )}
      <View style={styles.cardBody}>
        <Text style={styles.cardTitle} numberOfLines={2}>
          {item.title}
        </Text>
        <View style={styles.cardRoute}>
          <Icon name="map-marker-outline" size={14} color={COLORS.textSecondary} />
          <Text style={styles.cardRouteText} numberOfLines={1}>
            {item.origin} ← {item.destination}
          </Text>
        </View>
        <View style={styles.cardFooter}>
          <Text style={styles.cardPrice}>₪{item.price}</Text>
          <View
            style={[
              styles.statusBadge,
              item.status === 'completed' && styles.statusCompleted,
              item.status === 'cancelled' && styles.statusCancelled,
            ]}
          >
            <Text style={styles.statusText}>
              {STATUS_LABELS[item.status || 'active'] || item.status}
            </Text>
          </View>
        </View>
      </View>
      <Icon name="chevron-left" size={22} color={COLORS.textSecondary} />
    </TouchableOpacity>
  );

  if (!uid) {
    return (
      <View style={styles.center}>
        <Text style={styles.emptyText}>יש להתחבר כדי לראות היסטוריה.</Text>
      </View>
    );
  }

  if (loading && list.length === 0) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color={COLORS.primary} />
      </View>
    );
  }

  return (
    <View style={styles.root}>
      <View style={styles.header}>
        <View style={styles.backBtn} />
        <Text style={styles.headerTitle}>היסטוריית משלוחים</Text>
        <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backBtn}>
          <Icon name="arrow-right" size={24} color={COLORS.textPrimary} />
        </TouchableOpacity>
      </View>
      {list.length === 0 ? (
        <View style={styles.emptyState}>
          <Icon name="history" size={56} color={COLORS.textSecondary} />
          <Text style={styles.emptyTitle}>אין היסטוריה</Text>
          <Text style={styles.emptySubtitle}>משלוחים שהושלמו או בוטלו יופיעו כאן.</Text>
        </View>
      ) : (
        <FlatList
          data={list}
          keyExtractor={(item) => item.id}
          renderItem={renderItem}
          contentContainerStyle={styles.listContent}
          refreshControl={
            <RefreshControl refreshing={refreshing} onRefresh={onRefresh} colors={[COLORS.primary]} />
          }
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: COLORS.background },
  center: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: COLORS.background,
    padding: 24,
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
    fontSize: 18,
    fontWeight: '800',
    color: COLORS.textPrimary,
    textAlign: 'center',
  },
  listContent: {
    padding: SPACING.lg,
    paddingBottom: SPACING.xxl,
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
  emptyState: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: SPACING.xxl,
  },
  emptyTitle: {
    fontSize: 18,
    fontWeight: '800',
    color: COLORS.textPrimary,
    marginTop: SPACING.lg,
    marginBottom: SPACING.sm,
  },
  emptySubtitle: {
    fontSize: 14,
    color: COLORS.textSecondary,
    textAlign: 'center',
    lineHeight: 22,
  },
  emptyText: {
    fontSize: 16,
    color: COLORS.textSecondary,
    textAlign: 'center',
  },
});
