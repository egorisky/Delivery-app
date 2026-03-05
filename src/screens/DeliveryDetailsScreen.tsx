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
import auth from '@react-native-firebase/auth';
import AsyncStorage from '@react-native-async-storage/async-storage';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';

const FAVORITE_DELIVERY_IDS_KEY = 'favoriteDeliveryIds';

const { width: SCREEN_WIDTH } = Dimensions.get('window');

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

  // Rating modal (sender rates driver after completed delivery)
  const [showRatingModal, setShowRatingModal] = useState(false);
  const [ratingScore, setRatingScore] = useState(0);
  const [ratingComment, setRatingComment] = useState('');
  const [ratingLoading, setRatingLoading] = useState(false);
  const [alreadyRatedForDelivery, setAlreadyRatedForDelivery] = useState(false);

  useEffect(() => {
    const fetchDelivery = async () => {
      try {
        const doc = await firestore()
          .collection('deliveries')
          .doc(deliveryId)
          .get();

        if (!doc.exists) {
          Alert.alert('שגיאה', 'המשלוח לא נמצא');
          navigation.goBack();
          return;
        }

        setDelivery({
          id: doc.id,
          ...doc.data(),
        });
      } catch (e) {
        Alert.alert('שגיאה', 'נכשל לטעון משלוח');
        navigation.goBack();
      } finally {
        setLoading(false);
      }
    };

    fetchDelivery();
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

  /** When delivery is completed and user is sender, check if they already rated; if not, show rating modal */
  useEffect(() => {
    const uid = auth().currentUser?.uid;
    if (!delivery || !uid || alreadyRatedForDelivery) return;
    if (delivery.status !== 'completed' || delivery.createdBy !== uid || !delivery.assignedDriverId) return;

    const checkAndShowRating = async () => {
      try {
        const snap = await firestore()
          .collection('ratings')
          .where('deliveryId', '==', deliveryId)
          .get();
        const alreadyRated = snap.docs.some((d) => d.data().senderId === uid);
        if (!alreadyRated) setShowRatingModal(true);
      } catch (e) {
        console.error('Error checking rating:', e);
      }
    };
    checkAndShowRating();
  }, [delivery, deliveryId, alreadyRatedForDelivery]);

  const submitRating = async () => {
    if (!ratingScore || ratingScore < 1 || ratingScore > 5 || !delivery?.assignedDriverId) {
      Alert.alert('נדרש', 'אנא בחר דירוג (1-5 כוכבים)');
      return;
    }
    const uid = auth().currentUser?.uid;
    if (!uid) return;

    setRatingLoading(true);
    try {
      const driverId = delivery.assignedDriverId;

      await firestore().collection('ratings').add({
        deliveryId,
        senderId: uid,
        driverId,
        score: ratingScore,
        comment: ratingComment.trim() || null,
        createdAt: firebase.firestore.FieldValue.serverTimestamp(),
      });

      const driverSnap = await firestore().collection('profiles').doc(driverId).get();
      const driverData: any = driverSnap.exists ? driverSnap.data() : {};
      const currentAverage = Number(driverData.ratingAverage) || 0;
      const totalRatings = Number(driverData.totalRatings) || 0;
      const newTotal = totalRatings + 1;
      const newAverage = (currentAverage * totalRatings + ratingScore) / newTotal;

      await firestore().collection('profiles').doc(driverId).set(
        {
          ratingAverage: Math.round(newAverage * 10) / 10,
          totalRatings: newTotal,
        },
        { merge: true }
      );

      setAlreadyRatedForDelivery(true);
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
    const url = `whatsapp://send?phone=${phone}&text=${encodeURIComponent(message)}`;

    Linking.canOpenURL(url).then((supported) => {
      if (supported) {
        return Linking.openURL(url);
      }
      return Linking.openURL(
        `sms:${phone}?body=${encodeURIComponent(message)}`
      );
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

      const ref = await firestore().collection('notifications').add({
        type: 'INTEREST_REQUEST',
        deliveryId: deliveryId,
        deliveryTitle: delivery.title,
        senderId: delivery.createdBy,
        driverId: currentUser.uid,
        driverName: currentUser.displayName || 'נהג',
        status: 'pending',
        createdAt: firebase.firestore.FieldValue.serverTimestamp(),
      });

      setPendingInterestId(ref.id);
      Alert.alert('הבקשה נשלחה!', 'הודעה נשלחה לבעל המשלוח. תוכל לעקוב אחר הסטטוס בטאב הפעילות.');
    } catch (error) {
      console.error('Error sending interest:', error);
      Alert.alert('שגיאה', 'לא הצלחנו לשלוח את הבקשה. נסה שוב מאוחר יותר.');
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

  const images = Array.isArray(delivery.images) ? delivery.images : [];
  const hasImages = images.length > 0;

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
          {/* Title + location (only visible after sender has approved a driver) */}
          <Text style={styles.title}>{delivery.title}</Text>
          {delivery.assignedDriverId ? (
            <View style={styles.locationRow}>
              <Icon name="map-marker-outline" size={18} color={COLORS.textSecondary} />
              <Text style={styles.locationText} numberOfLines={1}>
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



          {/* Property details - icon grid */}
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>פרטי המשלוח</Text>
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
              {delivery.assignedDriverId && (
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

          {/* Description */}
          {delivery.description ? (
            <View style={styles.section}>
              <Text style={styles.sectionTitle}>תיאור</Text>
              <Text style={styles.descriptionText}>{delivery.description}</Text>
            </View>
          ) : null}

          {/* Verification code & share (sender side, active deliveries only) */}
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

      {/* Bottom CTA - Send interest or cancel interest (only for non-owners) */}
      {delivery.createdBy !== auth().currentUser?.uid && (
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

      {/* Rating modal (sender rates driver after completed delivery) */}
      <Modal visible={showRatingModal} transparent animationType="fade">
        <View style={styles.ratingModalOverlay}>
          <View style={styles.ratingModalContent}>
            <Text style={styles.ratingModalTitle}>דרג את הנהג</Text>
            <Text style={styles.ratingModalHint}>איך הייתה החוויה עם הנהג במשלוח זה?</Text>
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
  },
  ctaButton: {
    backgroundColor: COLORS.primary,
    borderRadius: RADIUS.xl,
    paddingVertical: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ctaButtonText: {
    color: '#fff',
    fontSize: 18,
    fontWeight: '800',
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
