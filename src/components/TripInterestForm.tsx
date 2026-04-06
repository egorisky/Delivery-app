// Sender interest in a driver's trip — fields aligned with CreateDelivery (no date/time, no weight)
import React, { forwardRef, useImperativeHandle, useRef, useState } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  Alert,
  Image,
  ActivityIndicator,
  Platform,
  PermissionsAndroid,
} from 'react-native';
import { launchCamera, launchImageLibrary, ImagePickerResponse } from 'react-native-image-picker';
import storage from '@react-native-firebase/storage';
import firebase from '@react-native-firebase/app';
import auth from '@react-native-firebase/auth';
import firestore from '@react-native-firebase/firestore';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import { COLORS, SPACING, RADIUS } from '../constants/Colors';

const PACKAGE_ICONS: { [key: string]: string } = {
  מסמכים: '📄',
  בגדים: '👕',
  אלקטרוניקה: '💻',
  מזון: '🍕',
  רהיטים: '🪑',
  אחר: '📦',
};

const packageTypes = ['מסמכים', 'בגדים', 'אלקטרוניקה', 'מזון', 'רהיטים', 'אחר'];

export type TripInterestFormRef = {
  submit: () => Promise<void>;
  canSubmit: () => boolean;
};

type Props = {
  tripId: string;
  tripOrigin: string;
  tripDestination: string;
  driverId: string;
  /** שדות מתוך פרסום הנסיעה של הנהג — נשמרים במסמך המשלוח */
  tripDepartureDate?: string;
  tripDepartureTime?: string;
  tripArrivalTime?: string;
  tripVehicleType?: string;
  tripMaxWeight?: string;
  onSuccess: () => void;
  disabled?: boolean;
};

async function ensureCameraPermission(): Promise<boolean> {
  if (Platform.OS !== 'android') return true;
  const granted = await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.CAMERA, {
    title: 'הרשאת מצלמה',
    message: 'צריך מצלמה כדי לצלם תמונה',
    buttonPositive: 'אישור',
    buttonNegative: 'ביטול',
  });
  return granted === PermissionsAndroid.RESULTS.GRANTED;
}

const TripInterestForm = forwardRef<TripInterestFormRef, Props>(function TripInterestForm(
  {
    tripId,
    tripOrigin,
    tripDestination,
    driverId,
    tripDepartureDate = '',
    tripDepartureTime = '',
    tripArrivalTime = '',
    tripVehicleType = '',
    tripMaxWeight = '',
    onSuccess,
    disabled,
  },
  ref,
) {
  const [title, setTitle] = useState('');
  const [selectedType, setSelectedType] = useState('');
  const [origin, setOrigin] = useState('');
  const [destination, setDestination] = useState('');
  const [price, setPrice] = useState('');
  const [receiverPhone, setReceiverPhone] = useState('');
  const [description, setDescription] = useState('');
  const [images, setImages] = useState<string[]>([]);
  const [submitting, setSubmitting] = useState(false);

  const isValidIsraeliPhone = (value: string) => /^05\d{8}$/.test(value.replace(/\s/g, ''));

  const canSubmit = () => {
    if (disabled || submitting) return false;
    if (!title.trim() || !selectedType) return false;
    if (!origin.trim() || !destination.trim()) return false;
    if (!price.trim() || Number.isNaN(parseFloat(price))) return false;
    if (!receiverPhone.trim() || !isValidIsraeliPhone(receiverPhone)) return false;
    return true;
  };

  const latest = useRef({
    title,
    selectedType,
    origin,
    destination,
    price,
    receiverPhone,
    description,
    images,
    submitting,
    tripId,
    driverId,
    tripOrigin,
    tripDestination,
    tripDepartureDate,
    tripDepartureTime,
    tripArrivalTime,
    tripVehicleType,
    tripMaxWeight,
  });
  latest.current = {
    title,
    selectedType,
    origin,
    destination,
    price,
    receiverPhone,
    description,
    images,
    submitting,
    tripId,
    driverId,
    tripOrigin,
    tripDestination,
    tripDepartureDate,
    tripDepartureTime,
    tripArrivalTime,
    tripVehicleType,
    tripMaxWeight,
  };

  useImperativeHandle(ref, () => ({
    submit: async () => {
      const s = latest.current;
      if (s.submitting) return;
      if (!s.title.trim() || !s.selectedType || !s.origin.trim() || !s.destination.trim()) {
        Alert.alert('שדות חסרים', 'מלא את כל השדות המסומנים בכוכבית.');
        return;
      }
      if (!s.price.trim() || Number.isNaN(parseFloat(s.price))) {
        Alert.alert('מחיר', 'הזן מחיר תקין.');
        return;
      }
      if (!s.receiverPhone.trim() || !/^05\d{8}$/.test(s.receiverPhone.replace(/\s/g, ''))) {
        Alert.alert('טלפון', 'הזן מספר ישראלי תקין למקבל (05 ועוד 8 ספרות).');
        return;
      }

      const user = auth().currentUser;
      if (!user) {
        Alert.alert('שגיאה', 'יש להתחבר.');
        return;
      }

      setSubmitting(true);
      try {
        const profileSnap = await firestore().collection('profiles').doc(user.uid).get();
        const profile = profileSnap.exists ? profileSnap.data() : null;
        const senderName = (profile?.fullNameOrCompany as string) || user.displayName || 'שולח';

        let imageUrls: string[] = [];
        if (s.images.length > 0) {
          imageUrls = await (async () => {
            const uploadPromises = s.images.map(async (imageUri, index) => {
              const filename = `${s.tripId}_${index}_${Date.now()}.jpg`;
              const reference = storage().ref(`tripInterest/${user.uid}/${s.tripId}/${filename}`);
              await reference.putFile(imageUri);
              return reference.getDownloadURL();
            });
            return Promise.all(uploadPromises);
          })();
        }

        const interestPayload = {
          title: s.title.trim(),
          packageType: s.selectedType,
          origin: s.origin.trim(),
          destination: s.destination.trim(),
          price: parseFloat(s.price),
          receiverPhone: s.receiverPhone.trim(),
          description: s.description.trim(),
          images: imageUrls,
          tripRouteHint: `${s.tripOrigin} ← ${s.tripDestination}`,
        };

        const tripTitle = `${s.tripOrigin} ← ${s.tripDestination}`;

        const deliveryRef = firestore().collection('deliveries').doc();
        const notifRef = firestore().collection('notifications').doc();
        const batch = firestore().batch();

        const deliveryData: Record<string, unknown> = {
          title: interestPayload.title,
          origin: interestPayload.origin,
          destination: interestPayload.destination,
          price: interestPayload.price,
          weight: '',
          date: s.tripDepartureDate?.trim() || '',
          tripDepartureTime: s.tripDepartureTime?.trim() || '',
          tripArrivalTime: s.tripArrivalTime?.trim() || '',
          packageType: interestPayload.packageType,
          description: interestPayload.description || '',
          receiverPhone: interestPayload.receiverPhone,
          images: imageUrls,
          imageCount: imageUrls.length,
          createdBy: user.uid,
          createdByName: senderName,
          createdByEmail: user.email || '',
          createdByPhone: (profile?.phone as string) || '',
          status: 'trip_interest_pending',
          source: 'trip_interest',
          linkedTripId: s.tripId,
          targetDriverId: s.driverId,
          tripRouteLabel: tripTitle,
          tripVehicleType: s.tripVehicleType?.trim() || '',
          tripMaxWeight: s.tripMaxWeight?.trim() || '',
          originPlaceId: null,
          destinationPlaceId: null,
          originLatLng: null,
          destinationLatLng: null,
          createdAt: firebase.firestore.FieldValue.serverTimestamp(),
          updatedAt: firebase.firestore.FieldValue.serverTimestamp(),
          views: 0,
          interestedDrivers: [],
        };

        batch.set(deliveryRef, deliveryData);

        batch.set(notifRef, {
          type: 'TRIP_INTEREST_REQUEST',
          tripId: s.tripId,
          deliveryId: deliveryRef.id,
          senderId: user.uid,
          driverId: s.driverId,
          senderName,
          tripTitle,
          status: 'pending',
          interestPayload,
          createdAt: firebase.firestore.FieldValue.serverTimestamp(),
        });

        const tripRef = firestore().collection('trips').doc(s.tripId);
        batch.update(tripRef, {
          interestedSenderIds: firebase.firestore.FieldValue.arrayUnion(user.uid),
        });

        await batch.commit();

        Alert.alert('הצלחה!', 'בקשת העניין נשלחה לנהג. לאחר אישור תוכל לראות את מספר הטלפון שלו.');
        onSuccess();
      } catch (e: any) {
        console.error('Trip interest submit', e);
        Alert.alert('שגיאה', e?.message || 'לא ניתן לשלוח את הבקשה.');
      } finally {
        setSubmitting(false);
      }
    },
    canSubmit: () => canSubmit(),
  }));

  const pickImageFromGallery = () => {
    if (images.length >= 5) {
      Alert.alert('מקסימום תמונות', 'עד 5 תמונות');
      return;
    }
    launchImageLibrary({ mediaType: 'photo', quality: 0.8, maxWidth: 1200, maxHeight: 1200 }, (response: ImagePickerResponse) => {
      if (response.assets?.[0]?.uri) setImages((prev) => [...prev, response.assets![0].uri!]);
    });
  };

  const takePhoto = async () => {
    if (images.length >= 5) return;
    if (!(await ensureCameraPermission())) {
      Alert.alert('שגיאה', 'אין הרשאת מצלמה');
      return;
    }
    launchCamera({ mediaType: 'photo', quality: 0.8 }, (response) => {
      const uri = response.assets?.[0]?.uri;
      if (uri) setImages((prev) => [...prev, uri]);
    });
  };

  const removeImage = (index: number) => {
    setImages((prev) => prev.filter((_, i) => i !== index));
  };

  const showImagePickerMenu = () => {
    Alert.alert('הוסף תמונה', '', [
      { text: 'צלם', onPress: takePhoto },
      { text: 'גלריה', onPress: pickImageFromGallery },
      { text: 'ביטול', style: 'cancel' },
    ]);
  };

  if (disabled) return null;

  return (
    <View style={styles.wrap}>
      <Text style={styles.blockTitle}>פרטי החבילה שלך</Text>
      <Text style={styles.blockHint}>
        מלא את הפרטים כדי שהנהג יבין מה תרצה לשלוח בנסיעה (ללא תאריך/משקל — פרטי הנסיעה כבר נקבעו על ידי הנהג).
      </Text>

      <Text style={styles.label}>סוג חבילה *</Text>
      <View style={styles.typeGrid}>
        {packageTypes.map((type) => (
          <TouchableOpacity
            key={type}
            style={[styles.typeCard, selectedType === type && styles.typeCardSelected]}
            onPress={() => setSelectedType(type)}
            disabled={submitting}
          >
            <Text style={styles.typeIcon}>{PACKAGE_ICONS[type]}</Text>
            <Text style={[styles.typeText, selectedType === type && styles.typeTextSelected]}>{type}</Text>
          </TouchableOpacity>
        ))}
      </View>

      <Text style={styles.label}>כותרת קצרה *</Text>
      <TextInput
        style={styles.input}
        value={title}
        onChangeText={setTitle}
        placeholder="למשל: חבילה קטנה לירושלים"
        placeholderTextColor={COLORS.textSecondary}
        textAlign="right"
        editable={!submitting}
      />

      <Text style={styles.label}>נקודת איסוף (אצלך) *</Text>
      <TextInput
        style={styles.input}
        value={origin}
        onChangeText={setOrigin}
        placeholder="כתובת או עיר לאיסוף"
        placeholderTextColor={COLORS.textSecondary}
        textAlign="right"
        editable={!submitting}
      />

      <Text style={styles.label}>יעד מסירה *</Text>
      <TextInput
        style={styles.input}
        value={destination}
        onChangeText={setDestination}
        placeholder="כתובת או עיר למסירה"
        placeholderTextColor={COLORS.textSecondary}
        textAlign="right"
        editable={!submitting}
      />

      <Text style={styles.label}>מחיר מוצע (₪) *</Text>
      <TextInput
        style={styles.input}
        value={price}
        onChangeText={setPrice}
        placeholder="0"
        keyboardType="decimal-pad"
        placeholderTextColor={COLORS.textSecondary}
        textAlign="right"
        editable={!submitting}
      />

      <Text style={styles.label}>טלפון מקבל החבילה *</Text>
      <TextInput
        style={styles.input}
        value={receiverPhone}
        onChangeText={setReceiverPhone}
        placeholder="05XXXXXXXX"
        keyboardType="phone-pad"
        placeholderTextColor={COLORS.textSecondary}
        textAlign="right"
        editable={!submitting}
      />

      <Text style={styles.label}>תיאור (אופציונלי)</Text>
      <TextInput
        style={[styles.input, styles.textArea]}
        value={description}
        onChangeText={setDescription}
        placeholder="הערות למשלוח"
        placeholderTextColor={COLORS.textSecondary}
        textAlign="right"
        multiline
        editable={!submitting}
      />

      <Text style={styles.label}>תמונות (עד 5)</Text>
      <TouchableOpacity style={styles.addPhotoBtn} onPress={showImagePickerMenu} disabled={submitting}>
        <Icon name="camera-plus" size={22} color={COLORS.primary} />
        <Text style={styles.addPhotoText}>הוסף תמונה</Text>
      </TouchableOpacity>
      <View style={styles.thumbRow}>
        {images.map((uri, i) => (
          <View key={uri + i} style={styles.thumbWrap}>
            <Image source={{ uri }} style={styles.thumb} />
            <TouchableOpacity style={styles.thumbRemove} onPress={() => removeImage(i)}>
              <Icon name="close-circle" size={22} color={COLORS.error} />
            </TouchableOpacity>
          </View>
        ))}
      </View>

      {submitting ? (
        <ActivityIndicator style={{ marginTop: SPACING.md }} color={COLORS.primary} />
      ) : null}
    </View>
  );
});

const styles = StyleSheet.create({
  wrap: {
    marginTop: SPACING.lg,
    backgroundColor: COLORS.cardBackground,
    borderRadius: RADIUS.xl,
    padding: SPACING.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  blockTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: COLORS.textPrimary,
    textAlign: 'right',
    marginBottom: SPACING.sm,
  },
  blockHint: {
    fontSize: 12,
    color: COLORS.textSecondary,
    textAlign: 'right',
    marginBottom: SPACING.md,
    lineHeight: 18,
  },
  label: {
    fontSize: 13,
    fontWeight: '600',
    color: COLORS.textSecondary,
    textAlign: 'right',
    marginBottom: 6,
    marginTop: SPACING.sm,
  },
  input: {
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADIUS.md,
    paddingHorizontal: SPACING.md,
    paddingVertical: 12,
    fontSize: 15,
    color: COLORS.textPrimary,
    backgroundColor: COLORS.background,
  },
  textArea: { minHeight: 80, textAlignVertical: 'top' },
  typeGrid: {
    flexDirection: 'row-reverse',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: SPACING.sm,
  },
  typeCard: {
    width: '30%',
    minWidth: 100,
    paddingVertical: 10,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    alignItems: 'center',
    backgroundColor: COLORS.background,
  },
  typeCardSelected: {
    borderColor: COLORS.primary,
    backgroundColor: 'rgba(0,179,179,0.12)',
  },
  typeIcon: { fontSize: 22, marginBottom: 4 },
  typeText: { fontSize: 12, color: COLORS.textPrimary, textAlign: 'center' },
  typeTextSelected: { fontWeight: '700', color: COLORS.primary },
  addPhotoBtn: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: 8,
    alignSelf: 'flex-end',
    marginBottom: SPACING.sm,
  },
  addPhotoText: { color: COLORS.primary, fontWeight: '600' },
  thumbRow: { flexDirection: 'row-reverse', flexWrap: 'wrap', gap: 8 },
  thumbWrap: { position: 'relative' },
  thumb: { width: 72, height: 72, borderRadius: RADIUS.sm },
  thumbRemove: { position: 'absolute', top: -6, left: -6 },
});

export default TripInterestForm;
