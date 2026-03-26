import React, { useCallback, useEffect, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  FlatList,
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

export default function FavoritesScreen({ navigation }: FavoritesScreenProps) {
  const [ids, setIds] = useState<string[]>([]);
  const [deliveries, setDeliveries] = useState<DeliveryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const isFocused = useIsFocused();

  const loadFavorites = useCallback(async () => {
    try {
      const raw = await AsyncStorage.getItem(FAVORITE_DELIVERY_IDS_KEY);
      const list: string[] = raw ? JSON.parse(raw) : [];
      setIds(list);
      if (list.length === 0) {
        setDeliveries([]);
        return;
      }
      const snaps = await Promise.all(
        list.map((id) => firestore().collection('deliveries').doc(id).get())
      );
      const items: DeliveryItem[] = [];
      snaps.forEach((snap, i) => {
        if (snap.exists && snap.data()) {
          items.push({ id: snap.id, ...snap.data() } as DeliveryItem);
        }
      });
      setDeliveries(items);
    } catch (e) {
      console.error('Error loading favorites:', e);
      setDeliveries([]);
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

  const onPressItem = (id: string) => {
    navigation.navigate('DeliveryDetails', { deliveryId: id });
  };

  const renderItem = ({ item }: { item: DeliveryItem }) => (
    <TouchableOpacity
      style={styles.card}
      activeOpacity={0.9}
      onPress={() => onPressItem(item.id)}
    >
      <View style={styles.cardImageWrap}>
        <Image
          source={item.images?.[0] ? { uri: item.images[0] } : undefined}
          style={styles.cardImage}
          resizeMode="cover"
        />
      </View>
      <View style={styles.cardBody}>
        <Text style={styles.cardTitle} numberOfLines={1}>{item.title}</Text>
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

  const keyExtractor = (item: DeliveryItem) => item.id;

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
        <Text style={styles.headerTitle}>מועדפים</Text>
      </View>
      {deliveries.length === 0 ? (
        <View style={styles.empty}>
          <Icon name="heart-outline" size={64} color={COLORS.textSecondary} />
          <Text style={styles.emptyTitle}>אין מועדפים</Text>
          <Text style={styles.emptySubtitle}>סמן משלוחים שאהבת בעזרת הלב בדף הפרטים</Text>
        </View>
      ) : (
        <FlatList
          data={deliveries}
          renderItem={renderItem}
          keyExtractor={keyExtractor}
          contentContainerStyle={styles.listContent}
          refreshControl={
            <RefreshControl refreshing={refreshing} onRefresh={onRefresh} color={COLORS.primary} />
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
    paddingHorizontal: SPACING.xl,
    paddingTop: SPACING.xl + 8,
    paddingBottom: SPACING.md,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
  headerTitle: {
    fontSize: 22,
    fontWeight: '800',
    color: COLORS.textPrimary,
    textAlign: 'right',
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
  cardBody: {
    padding: SPACING.lg,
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
