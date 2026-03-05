// src/screens/MyDeliveriesScreen.tsx – list of deliveries created by the current user (sender)
import React, { useCallback, useEffect, useState } from 'react';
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
import { useIsFocused } from '@react-navigation/native';
import { StackNavigationProp } from '@react-navigation/stack';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import auth from '@react-native-firebase/auth';
import firestore from '@react-native-firebase/firestore';
import { RootStackParamList } from '../types/navigation';
import { COLORS, SPACING, RADIUS } from '../constants/Colors';

type MyDeliveriesScreenProps = {
  navigation: StackNavigationProp<RootStackParamList, 'MyDeliveries'>;
};

interface DeliveryItem {
  id: string;
  title: string;
  origin: string;
  destination: string;
  price: number;
  date?: string;
  status?: string;
  deliveryCode?: string;
  images?: string[];
  [key: string]: any;
}

const STATUS_LABELS: Record<string, string> = {
  active: 'פעיל',
  in_progress: 'באיסוף',
  picked_up: 'במסירה',
  completed: 'הושלם',
  cancelled: 'בוטל',
};

function MyDeliveriesScreen({ navigation }: MyDeliveriesScreenProps): React.JSX.Element {
  const [list, setList] = useState<DeliveryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const isFocused = useIsFocused();
  const uid = auth().currentUser?.uid;

  const loadDeliveries = useCallback(async () => {
    if (!uid) {
      setList([]);
      setLoading(false);
      setRefreshing(false);
      return;
    }
    try {
      const snapshot = await firestore()
        .collection('deliveries')
        .where('createdBy', '==', uid)
        .get();
      const items: DeliveryItem[] = snapshot.docs.map((doc) => ({
        id: doc.id,
        ...doc.data(),
      })) as DeliveryItem[];
      items.sort((a, b) => {
        const aTime = a.createdAt?.toMillis?.() ?? 0;
        const bTime = b.createdAt?.toMillis?.() ?? 0;
        return bTime - aTime;
      });
      setList(items);
    } catch (e) {
      console.error('MyDeliveries load error:', e);
      setList([]);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [uid]);

  useEffect(() => {
    if (isFocused) loadDeliveries();
  }, [isFocused, loadDeliveries]);

  const onRefresh = () => {
    setRefreshing(true);
    loadDeliveries();
  };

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
        <Text style={styles.cardTitle} numberOfLines={2}>{item.title}</Text>
        <View style={styles.cardRoute}>
          <Icon name="map-marker-outline" size={14} color={COLORS.textSecondary} />
          <Text style={styles.cardRouteText} numberOfLines={1}>
            {item.origin} ← {item.destination}
          </Text>
        </View>
        <View style={styles.cardFooter}>
          <Text style={styles.cardPrice}>₪{item.price}</Text>
          <View style={[styles.statusBadge, item.status === 'completed' && styles.statusCompleted]}>
            <Text style={styles.statusText}>{STATUS_LABELS[item.status || 'active'] || item.status}</Text>
          </View>
        </View>
      </View>
      <Icon name="chevron-left" size={22} color={COLORS.textSecondary} />
    </TouchableOpacity>
  );

  const keyExtractor = (item: DeliveryItem) => item.id;

  if (!uid) {
    return (
      <View style={styles.center}>
        <Text style={styles.emptyText}>יש להתחבר כדי לראות את המשלוחים שלך</Text>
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
    <View style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backBtn}>
          <Icon name="arrow-right" size={24} color={COLORS.textPrimary} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>המשלוחים שלי</Text>
        <View style={styles.backBtn} />
      </View>
      {list.length === 0 ? (
        <View style={styles.emptyState}>
          <View style={styles.emptyIconWrap}>
            <Icon name="package-variant" size={56} color={COLORS.textSecondary} />
          </View>
          <Text style={styles.emptyTitle}>אין משלוחים</Text>
          <Text style={styles.emptySubtitle}>משלוחים שתפרסם יופיעו כאן. תוכל לצפות בקוד האימות ולשתף ב־WhatsApp.</Text>
        </View>
      ) : (
        <FlatList
          data={list}
          renderItem={renderItem}
          keyExtractor={keyExtractor}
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
  container: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  center: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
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
    fontSize: 18,
    fontWeight: '800',
    color: COLORS.textPrimary,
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
  emptyIconWrap: {
    width: 100,
    height: 100,
    borderRadius: 50,
    backgroundColor: COLORS.cardBackground,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: SPACING.xl,
  },
  emptyTitle: {
    fontSize: 18,
    fontWeight: '800',
    color: COLORS.textPrimary,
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

export default MyDeliveriesScreen;
