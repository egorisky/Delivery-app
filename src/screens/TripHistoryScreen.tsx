// Completed / cancelled trips for the current driver
import React, { useCallback, useMemo, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  TouchableOpacity,
  ActivityIndicator,
  RefreshControl,
} from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { StackNavigationProp } from '@react-navigation/stack';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import auth from '@react-native-firebase/auth';
import firestore from '@react-native-firebase/firestore';
import { RootStackParamList } from '../types/navigation';
import { COLORS, SPACING, RADIUS } from '../constants/Colors';

type Props = { navigation: StackNavigationProp<RootStackParamList, 'TripHistory'> };

interface TripItem {
  id: string;
  origin: string;
  destination: string;
  departureDate?: string;
  departureTime?: string;
  vehicleType?: string;
  status?: string;
  createdAt?: { toMillis: () => number };
  [key: string]: any;
}

const STATUS_LABELS: Record<string, string> = {
  active: 'פעיל',
  completed: 'הושלם',
  cancelled: 'בוטל',
  expired: 'פג תוקף',
};

function isHistoryStatus(status?: string): boolean {
  return status === 'completed' || status === 'cancelled' || status === 'expired';
}

export default function TripHistoryScreen({ navigation }: Props): React.JSX.Element {
  const [rawList, setRawList] = useState<TripItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const uid = auth().currentUser?.uid;

  const list = useMemo(() => rawList.filter((t) => isHistoryStatus(t.status)), [rawList]);

  const load = useCallback(async () => {
    if (!uid) {
      setRawList([]);
      return;
    }
    try {
      const snapshot = await firestore().collection('trips').where('driverId', '==', uid).get();
      const items: TripItem[] = snapshot.docs.map((doc) => ({
        id: doc.id,
        ...doc.data(),
      })) as TripItem[];
      items.sort((a, b) => {
        const aTime = a.createdAt?.toMillis?.() ?? 0;
        const bTime = b.createdAt?.toMillis?.() ?? 0;
        return bTime - aTime;
      });
      setRawList(items);
    } catch (e) {
      console.error('TripHistory load error:', e);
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

  const renderItem = ({ item }: { item: TripItem }) => (
    <TouchableOpacity
      style={styles.card}
      activeOpacity={0.85}
      onPress={() => navigation.navigate('TripDetails', { tripId: item.id })}
    >
      <View style={styles.cardIconWrap}>
        <Icon name="car-outline" size={36} color={COLORS.primary} />
      </View>
      <View style={styles.cardBody}>
        <Text style={styles.cardTitle} numberOfLines={2}>
          {item.origin} ← {item.destination}
        </Text>
        <Text style={styles.cardMeta}>
          {item.departureDate ?? ''} · {item.departureTime ?? ''}
          {item.vehicleType ? ` · ${item.vehicleType}` : ''}
        </Text>
        <View style={styles.cardFooter}>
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
    </TouchableOpacity>
  );

  if (!uid) {
    return (
      <View style={styles.center}>
        <Text style={styles.emptyText}>יש להתחבר כדי לראות היסטוריית נסיעות.</Text>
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
        <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backBtn}>
          <Icon name="arrow-right" size={24} color={COLORS.textPrimary} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>היסטוריית נסיעות</Text>
        <View style={styles.backBtn} />
      </View>
      {list.length === 0 ? (
        <View style={styles.emptyState}>
          <Icon name="car-off" size={56} color={COLORS.textSecondary} />
          <Text style={styles.emptyTitle}>אין נסיעות בהיסטוריה</Text>
          <Text style={styles.emptySubtitle}>נסיעות שהסתיימו או בוטלו יופיעו כאן.</Text>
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
    fontSize: 18,
    fontWeight: '800',
    color: COLORS.textPrimary,
  },
  listContent: {
    padding: SPACING.lg,
    paddingBottom: SPACING.xxl,
  },
  card: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    backgroundColor: COLORS.cardBackground,
    borderRadius: RADIUS.xl,
    marginBottom: SPACING.md,
    padding: SPACING.md,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  cardIconWrap: {
    width: 56,
    height: 56,
    borderRadius: RADIUS.md,
    backgroundColor: COLORS.border,
    justifyContent: 'center',
    alignItems: 'center',
    marginLeft: SPACING.md,
  },
  cardBody: { flex: 1 },
  cardTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: COLORS.textPrimary,
    textAlign: 'right',
  },
  cardMeta: {
    fontSize: 12,
    color: COLORS.textSecondary,
    textAlign: 'right',
    marginTop: 4,
  },
  cardFooter: {
    flexDirection: 'row-reverse',
    marginTop: 8,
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
