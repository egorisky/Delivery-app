// src/screens/CreateDeliveryScreen.tsx
// 🚀 FINAL WORKING VERSION - No external dependencies!
// ✅ Simple Autocomplete + Built-in DatePicker

import React, { useState, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  ScrollView,
  Alert,
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Animated,
  Dimensions,
  PermissionsAndroid,
  Keyboard,
} from 'react-native';
import { StackNavigationProp } from '@react-navigation/stack';
import { RootStackParamList } from '../types/navigation';
import { COLORS } from '../constants/Colors';
import { SafeAreaView } from 'react-native-safe-area-context';

import DateTimePicker from '@react-native-community/datetimepicker';

import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import firebase from '@react-native-firebase/app';
import auth, { FirebaseAuthTypes } from '@react-native-firebase/auth';
import { GoogleSignin } from '@react-native-google-signin/google-signin';
import firestore from '@react-native-firebase/firestore';
import { launchCamera, launchImageLibrary, ImagePickerResponse } from 'react-native-image-picker';
import storage from '@react-native-firebase/storage';
import { Image } from 'react-native';

const { width } = Dimensions.get('window');

type CreateDeliveryScreenProps = {
  navigation: StackNavigationProp<RootStackParamList, 'CreateDelivery'>;
};

const TOTAL_STEPS = 3;

const PACKAGE_ICONS: { [key: string]: string } = {
  'מסמכים': '📄',
  'בגדים': '👕',
  'אלקטרוניקה': '💻',
  'מזון': '🍕',
  'רהיטים': '🪑',
  'אחר': '📦',
};

const GOOGLE_PLACES_KEY = 'AIzaSyCorfiUip5R-_wv9yk8X42hn3P2QW4kn3I';

  type PlacePrediction = { description: string; place_id: string };

const generateDeliveryCode = (): string => {
  return Math.floor(1000 + Math.random() * 9000).toString();
};

function CreateDeliveryScreen({ navigation }: CreateDeliveryScreenProps): React.JSX.Element {
  // States
  const [step, setStep] = useState(1);
  const [title, setTitle] = useState('');
  const [origin, setOrigin] = useState('');
  const [destination, setDestination] = useState('');
  const [price, setPrice] = useState('');
  const [weight, setWeight] = useState('');
  const [receiverPhone, setReceiverPhone] = useState('');
  const [date, setDate] = useState(new Date());
  const [dateString, setDateString] = useState('');
  const [showDatePicker, setShowDatePicker] = useState(false);
  /** Pickup / handoff time (same HH:mm format as trips; stored as departureTime for coordination) */
  const [pickupTime, setPickupTime] = useState(new Date());
  const [pickupTimeString, setPickupTimeString] = useState('');
  const [showPickupTimePicker, setShowPickupTimePicker] = useState(false);
  const [description, setDescription] = useState('');
  const [images, setImages] = useState<string[]>([]); // URIs של התמונות

  const [selectedType, setSelectedType] = useState('');
  const [user, setUser] = useState<FirebaseAuthTypes.User | null>(null);
  const [initializing, setInitializing] = useState(true);
  const [loading, setLoading] = useState(false);
  
  // Autocomplete states
  const [originQuery, setOriginQuery] = useState('');
  const [destinationQuery, setDestinationQuery] = useState('');
  const [showOriginSuggestions, setShowOriginSuggestions] = useState(false);
  const [showDestinationSuggestions, setShowDestinationSuggestions] = useState(false);
  const [originSuggestions, setOriginSuggestions] = useState<PlacePrediction[]>([]);
  const [destinationSuggestions, setDestinationSuggestions] = useState<PlacePrediction[]>([]);

  const [originPlaceId, setOriginPlaceId] = useState<string | null>(null);
  const [destinationPlaceId, setDestinationPlaceId] = useState<string | null>(null);
  const [originLatLng, setOriginLatLng] = useState<{ lat: number; lng: number } | null>(null);
  const [destinationLatLng, setDestinationLatLng] = useState<{ lat: number; lng: number } | null>(null);
  
  // Animation values
  const [slideAnim] = useState(new Animated.Value(0));
  const [fadeAnim] = useState(new Animated.Value(1));

  const packageTypes = ['מסמכים', 'בגדים', 'אלקטרוניקה', 'מזון', 'רהיטים', 'אחר'];

  useEffect(() => {
    GoogleSignin.configure({
      webClientId: '142545342897-i9p1isl1vul0okkp1hpn408aplie4bgg.apps.googleusercontent.com',
      offlineAccess: true,
    });
  }, []);

  async function ensureCameraPermission(): Promise<boolean> {
  if (Platform.OS !== 'android') return true;

  const granted = await PermissionsAndroid.request(
    PermissionsAndroid.PERMISSIONS.CAMERA,
    {
      title: 'הרשאת מצלמה',
      message: 'צריך מצלמה כדי לצלם תמונה למשלוח',
      buttonPositive: 'אישור',
      buttonNegative: 'ביטול',
    }
  );

  return granted === PermissionsAndroid.RESULTS.GRANTED;
}


  const onAuthStateChanged = useCallback(
    async (currentUser: FirebaseAuthTypes.User | null) => {
      setUser(currentUser);
      if (initializing) setInitializing(false);

      if (currentUser) {
        try {
          const snap = await firestore().collection('profiles').doc(currentUser.uid).get();
          const profile: any = snap.exists ? snap.data() : null;

          const isProfileComplete = (p: any) => {
            if (!p) return false;
            if (!p.role || !p.accountType || !p.fullNameOrCompany || !p.phone) return false;
            if (p.role === 'driver') {
              const d = p.driver || {};
              if (!d.vehicleType || !d.vehicleSubType || !d.maxWeightKg) return false;
            }
            return true;
          };

          if (!isProfileComplete(profile)) {
            navigation.replace('ProfileSetup');
          }
        } catch (error) {
          navigation.replace('ProfileSetup');
        }
      }
    },
    [initializing, navigation]
  );

  useEffect(() => {
    const subscriber = auth().onAuthStateChanged(onAuthStateChanged);
    return subscriber;
  }, [onAuthStateChanged]);

  // Origin autocomplete — don’t reopen list after a confirmed Google selection (same text as query)
  useEffect(() => {
    const t = setTimeout(async () => {
      if (!originQuery || originQuery.trim().length < 2) {
        setOriginSuggestions([]);
        setShowOriginSuggestions(false);
        return;
      }
      if (originPlaceId && origin.trim() === originQuery.trim()) {
        setShowOriginSuggestions(false);
        return;
      }
      const list = await fetchPlacePredictions(originQuery);
      setOriginSuggestions(list.slice(0, 6));
      setShowOriginSuggestions(list.length > 0);
    }, 250);

    return () => clearTimeout(t);
  }, [originQuery, originPlaceId, origin]);

  useEffect(() => {
    const t = setTimeout(async () => {
      if (!destinationQuery || destinationQuery.trim().length < 2) {
        setDestinationSuggestions([]);
        setShowDestinationSuggestions(false);
        return;
      }
      if (destinationPlaceId && destination.trim() === destinationQuery.trim()) {
        setShowDestinationSuggestions(false);
        return;
      }
      const list = await fetchPlacePredictions(destinationQuery);
      setDestinationSuggestions(list.slice(0, 6));
      setShowDestinationSuggestions(list.length > 0);
    }, 250);

    return () => clearTimeout(t);
  }, [destinationQuery, destinationPlaceId, destination]);



const fetchPlacePredictions = async (query: string): Promise<PlacePrediction[]> => {
  if (!query || query.trim().length < 2) return [];

  const url =
    `https://maps.googleapis.com/maps/api/place/autocomplete/json` +
    `?input=${encodeURIComponent(query.trim())}` +
    `&key=${GOOGLE_PLACES_KEY}` +
    `&language=iw` +
    `&components=country:il`;

  const res = await fetch(url);
  const json = await res.json();

  if (json.status !== 'OK') return [];
  return (json.predictions || []).map((p: any) => ({
    description: p.description,
    place_id: p.place_id,
  }));
};

const fetchPlaceDetails = async (placeId: string) => {
  const url =
    `https://maps.googleapis.com/maps/api/place/details/json` +
    `?place_id=${encodeURIComponent(placeId)}` +
    `&key=${GOOGLE_PLACES_KEY}` +
    `&language=iw` +
    `&fields=formatted_address,geometry`;

  const res = await fetch(url);
  const json = await res.json();

  if (json.status !== 'OK') throw new Error('Place details failed');

  const r = json.result;
  return {
    address: r.formatted_address as string,
    lat: r.geometry.location.lat as number,
    lng: r.geometry.location.lng as number,
  };
};


  // 📅 Date formatting
  const formatDate = (date: Date) => {
    const day = date.getDate().toString().padStart(2, '0');
    const month = (date.getMonth() + 1).toString().padStart(2, '0');
    const year = date.getFullYear();
    return `${day}/${month}/${year}`;
  };

  const formatTime = (d: Date) => {
    const hours = d.getHours().toString().padStart(2, '0');
    const minutes = d.getMinutes().toString().padStart(2, '0');
    return `${hours}:${minutes}`;
  };

  // 📅 Handle date change
  const onDateChange = (event: any, selectedDate?: Date) => {
    setShowDatePicker(Platform.OS === 'ios'); // iOS keeps picker open
    if (selectedDate) {
      setDate(selectedDate);
      setDateString(formatDate(selectedDate));
    }
  };

  const onPickupTimeChange = (event: any, selectedTime?: Date) => {
    setShowPickupTimePicker(Platform.OS === 'ios');
    if (selectedTime) {
      setPickupTime(selectedTime);
      setPickupTimeString(formatTime(selectedTime));
    }
  };

  const animateStepTransition = (direction: 'next' | 'back') => {
    Animated.sequence([
      Animated.timing(fadeAnim, {
        toValue: 0,
        duration: 150,
        useNativeDriver: true,
      }),
      Animated.timing(slideAnim, {
        toValue: direction === 'next' ? -20 : 20,
        duration: 0,
        useNativeDriver: true,
      }),
      Animated.parallel([
        Animated.timing(fadeAnim, {
          toValue: 1,
          duration: 200,
          useNativeDriver: true,
        }),
        Animated.timing(slideAnim, {
          toValue: 0,
          duration: 200,
          useNativeDriver: true,
        }),
      ]),
    ]).start();
  };

  const handleNext = () => {
    let missingFields: string[] = [];

    switch (step) {
      case 1:
        if (!title) missingFields.push('כותרת');
        if (!selectedType) missingFields.push('סוג חבילה');
        break;
      case 2:
        if (!origin) missingFields.push('נקודת איסוף');
        if (!destination) missingFields.push('יעד');
        if (!dateString) missingFields.push('תאריך');
        if (!pickupTimeString) missingFields.push('שעת איסוף');
        break;
      case 3:
        if (!price) missingFields.push('מחיר');
        if (!weight) missingFields.push('משקל');
        break;
    }

    if (missingFields.length > 0) {
      Alert.alert(
        '⚠️ שדות חסרים',
        `אנא מלא את: ${missingFields.join(', ')}`,
        [{ text: 'הבנתי', style: 'default' }]
      );
      return;
    }

    if (step < TOTAL_STEPS) {
      animateStepTransition('next');
      setStep(step + 1);
    }
  };

  const handleBack = () => {
    if (step > 1) {
      animateStepTransition('back');
      setStep(step - 1);
    } else {
      handleCancel();
    }
  };

  const isValidIsraeliPhone = (value: string) =>
    /^05\d{8}$/.test(value.replace(/\s/g, ''));

  const handleSubmit = async () => {
    if (
      !title ||
      !origin ||
      !destination ||
      !price ||
      !weight ||
      !selectedType ||
      !dateString ||
      !pickupTimeString ||
      !receiverPhone.trim()
    ) {
      Alert.alert('שגיאה', 'אנא מלא את כל השדות הנדרשים');
      return;
    }

    if (!user) {
      Alert.alert('שגיאה', 'עליך להיות מחובר כדי לפרסם משלוח');
      navigation.navigate('Login');
      return;
    }

    const trimmedReceiverPhone = receiverPhone.trim();
    if (!isValidIsraeliPhone(trimmedReceiverPhone)) {
      Alert.alert(
        'מספר טלפון לא תקין',
        'אנא הזן מספר ישראלי תקין למקבל (מתחיל ב-05 ו-10 ספרות, למשל 0501234567).'
      );
      return;
    }

    setLoading(true);

    try {
      const profileSnap = await firestore().collection('profiles').doc(user.uid).get();
      const profile = profileSnap.exists ? profileSnap.data() : null;

      // יצירת המסמך תחילה כדי לקבל ID
      const deliveryRef = firestore().collection('deliveries').doc();
      const deliveryId = deliveryRef.id;

      // העלאת תמונות (אם יש)
      let imageUrls: string[] = [];
      if (images.length > 0) {
        try {
          imageUrls = await uploadImages(user.uid, deliveryId);
        } catch (error) {
          Alert.alert(
            '⚠️ שגיאה בהעלאת תמונות',
            'האם להמשיך בפרסום המשלוח בלי תמונות?',
            [
              { text: 'ביטול', style: 'cancel', onPress: () => setLoading(false) },
              { text: 'המשך', onPress: async () => {
                await saveDelivery(deliveryRef, profile, []);
              }},
            ]
          );
          return;
        }
      }

      await saveDelivery(deliveryRef, profile, imageUrls);

    } catch (error: any) {
      const systemError = error?.message || String(error);
      let errorMessage = systemError;
      if (error?.code === 'permission-denied') {
        errorMessage =
          'אין לך הרשאה לפרסם משלוחים. וודא שהתחברת בהצלחה (Google / אימייל) ושה-SHA-1 של הבנייה רשום ב-Firebase Console.\n\n' + systemError;
      } else if (error?.code === 'unavailable') {
        errorMessage = 'שירות Firebase לא זמין כרגע.\n\n' + systemError;
      }
      Alert.alert('שגיאה בפרסום', errorMessage);
    } finally {
      setLoading(false);
    }
  };

const saveDelivery = async (deliveryRef: any, profile: any, imageUrls: string[]) => {
  const deliveryData = {
    title: title.trim(),

    origin: origin.trim(),
    destination: destination.trim(),

    // ✅ Google Places
    originPlaceId: originPlaceId || null,
    destinationPlaceId: destinationPlaceId || null,
    originLatLng: originLatLng || null,
    destinationLatLng: destinationLatLng || null,

    price: parseFloat(price),
    weight: weight.trim(),
    date: dateString,
    dateObject: date.toISOString(),
    departureTime: pickupTimeString,
    packageType: selectedType,
    description: description.trim() || '',
    receiverPhone: receiverPhone.trim(),

    images: imageUrls,
    imageCount: imageUrls.length,

    createdBy: user!.uid,
    createdByName: profile?.fullNameOrCompany || user!.displayName || 'משתמש',
    createdByEmail: user!.email || '',
    createdByPhone: profile?.phone || '',

    deliveryCode: generateDeliveryCode(),
    status: 'active',
    createdAt: firebase.firestore.FieldValue.serverTimestamp(),
    updatedAt: firebase.firestore.FieldValue.serverTimestamp(),
    views: 0,
    interestedDrivers: [],
  };

  await deliveryRef.set(deliveryData);

  const deliveryId = deliveryRef.id;
  Alert.alert(
    '🎉 מעולה!',
    `המשלוח פורסם בהצלחה${imageUrls.length > 0 ? ` עם ${imageUrls.length} תמונות` : ''}. שתף את קוד האימות עם המקבל.`,
    [
      {
        text: 'צפה במשלוח ושתף קוד',
        onPress: () => {
          setTitle('');
          setOrigin('');
          setOriginQuery('');
          setOriginPlaceId(null);
          setOriginLatLng(null);
          setDestination('');
          setDestinationQuery('');
          setDestinationPlaceId(null);
          setDestinationLatLng(null);
          setPrice('');
          setWeight('');
          setReceiverPhone('');
          setDate(new Date());
          setDateString('');
          setPickupTime(new Date());
          setPickupTimeString('');
          setDescription('');
          setSelectedType('');
          setImages([]);
          setStep(1);
          navigation.navigate('DeliveryDetails', { deliveryId });
        },
      },
    ]
  );
};


  const handleCancel = () => {
    Alert.alert(
      '🤔 לצאת?',
      'המידע שהזנת יאבד',
      [
        { text: 'המשך', style: 'cancel' },
        {
          text: 'צא',
          onPress: () => navigation.navigate('MainTabs'),
          style: 'destructive',
        },
      ]
    );
  };

  const progress = (step / TOTAL_STEPS) * 100;


  const pickImageFromGallery = () => {
    if (images.length >= 5) {
      Alert.alert('⚠️ מקסימום תמונות', 'ניתן להעלות עד 5 תמונות בלבד');
      return;
    }

    launchImageLibrary(
      {
        mediaType: 'photo',
        quality: 0.8,
        maxWidth: 1200,
        maxHeight: 1200,
      },
      (response: ImagePickerResponse) => {
        if (response.didCancel) {
          console.log('ביטול בחירת תמונה');
        } else if (response.errorCode) {
          Alert.alert('שגיאה', 'לא ניתן לבחור תמונה');
        } else if (response.assets && response.assets.length > 0) {
          const uri = response.assets[0].uri;
          if (uri) {
            setImages([...images, uri]);
          }
        }
      }
    );
  };
const takePhoto = async () => {
  if (images.length >= 5) {
    Alert.alert('⚠️ מקסימום תמונות', 'ניתן להעלות עד 5 תמונות בלבד');
    return;
  }

  const ok = await ensureCameraPermission();
  if (!ok) {
    Alert.alert('שגיאה', 'אין הרשאת מצלמה');
    return;
  }

  launchCamera(
    {
      mediaType: 'photo',
      quality: 0.8,
      maxWidth: 1200,
      maxHeight: 1200,
      saveToPhotos: false,
    },
    (response) => {
      if (response.didCancel) return;

      if (response.errorCode) {
        console.log('CAMERA errorCode:', response.errorCode);
        console.log('CAMERA errorMessage:', response.errorMessage);
        Alert.alert('שגיאה', `לא ניתן לצלם תמונה (${response.errorCode})`);
        return;
      }

      const uri = response.assets?.[0]?.uri;
      if (uri) {
        setImages(prev => [...prev, uri]);
      }
    }
  );
};

  const removeImage = (index: number) => {
    Alert.alert(
      '🗑️ מחק תמונה?',
      'האם אתה בטוח שברצונך למחוק תמונה זו?',
      [
        { text: 'ביטול', style: 'cancel' },
        {
          text: 'מחק',
          style: 'destructive',
          onPress: () => {
            const newImages = images.filter((_, i) => i !== index);
            setImages(newImages);
          },
        },
      ]
    );
  };

  const uploadImages = async (userId: string, deliveryId: string): Promise<string[]> => {
    if (images.length === 0) return [];

    try {
      const uploadPromises = images.map(async (imageUri, index) => {
        const filename = `${deliveryId}_${index}_${Date.now()}.jpg`;
        const reference = storage().ref(`deliveries/${userId}/${filename}`);
        
        await reference.putFile(imageUri);
        const downloadUrl = await reference.getDownloadURL();
        
        return downloadUrl;
      });

      const uploadedUrls = await Promise.all(uploadPromises);
      console.log('✅ הועלו', uploadedUrls.length, 'תמונות');
      return uploadedUrls;
    } catch (error) {
      console.log('🔴 שגיאה בהעלאת תמונות:', error);
      throw error;
    } finally {
    }
  };

  const showImagePickerMenu = () => {
    Alert.alert(
      '📸 הוסף תמונה',
      'בחר מאיפה להוסיף תמונה',
      [
        {
          text: '📷 צלם תמונה',
          onPress: takePhoto,
        },
        {
          text: '🖼️ בחר מהגלריה',
          onPress: pickImageFromGallery,
        },
        {
          text: 'ביטול',
          style: 'cancel',
        },
      ]
    );
  };



  const renderStepContent = () => {
    const animatedStyle = {
      opacity: fadeAnim,
      transform: [{ translateX: slideAnim }],
    };

    switch (step) {
      case 1:
        return (
          <Animated.View style={animatedStyle}>
            <View style={styles.stepHeader}>
              <Text style={styles.stepNumber}>שלב 1</Text>
              <Text style={styles.stepTitle}>מה אתה רוצה לשלוח?</Text>
              <Text style={styles.stepSubtitle}>בחר סוג ותאר את החבילה</Text>
            </View>

            <View style={styles.section}>
              <Text style={styles.sectionLabel}>סוג החבילה *</Text>
              <View style={styles.typeGrid}>
                {packageTypes.map((type) => (
                  <TouchableOpacity
                    key={type}
                    style={[
                      styles.typeCard,
                      selectedType === type && styles.typeCardSelected,
                    ]}
                    onPress={() => setSelectedType(type)}
                    disabled={loading}
                  >
                    <Text style={styles.typeIcon}>{PACKAGE_ICONS[type]}</Text>
                    <Text
                      style={[
                        styles.typeText,
                        selectedType === type && styles.typeTextSelected,
                      ]}
                    >
                      {type}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>
            </View>

            <View style={styles.section}>
              <Text style={styles.sectionLabel}>כותרת המשלוח *</Text>
              <TextInput
                style={styles.input}
                value={title}
                onChangeText={setTitle}
                placeholder="לדוגמה: מחשב נייד מתל אביב לחיפה"
                placeholderTextColor={COLORS.textSecondary}
                textAlign="right"
                editable={!loading}
              />
            </View>

            <View style={styles.section}>
              <Text style={styles.sectionLabel}>תיאור (אופציונלי)</Text>
              <TextInput
                style={[styles.input, styles.textArea]}
                value={description}
                onChangeText={setDescription}
                placeholder="פרטים נוספים, הערות מיוחדות..."
                placeholderTextColor={COLORS.textSecondary}
                multiline
                numberOfLines={3}
                textAlignVertical="top"
                textAlign="right"
                editable={!loading}
              />
            </View>


            {/* 📸 תמונות */}
<View style={styles.section}>
  <Text style={styles.sectionLabel}>📸 תמונות (אופציונלי)</Text>
  <Text style={styles.hint}>עד 5 תמונות של החבילה</Text>
  
  {/* תצוגת תמונות */}
  {images.length > 0 && (
    <ScrollView 
      horizontal 
      style={styles.imagesScrollView}
      showsHorizontalScrollIndicator={false}
    >
      {images.map((uri, index) => (
        <View key={index} style={styles.imageContainer}>
          <Image source={{ uri }} style={styles.imagePreview} />
          <TouchableOpacity
            style={styles.removeImageButton}
            onPress={() => removeImage(index)}
          >
            <Text style={styles.removeImageText}>✕</Text>
          </TouchableOpacity>
        </View>
      ))}
    </ScrollView>
  )}
  
  {/* כפתור הוספת תמונה */}
  {images.length < 5 && (
    <TouchableOpacity
      style={styles.addImageButton}
      onPress={showImagePickerMenu}
      disabled={loading}
    >
      <Text style={styles.addImageIcon}>📷</Text>
      <Text style={styles.addImageText}>
        {images.length === 0 ? 'הוסף תמונות' : `הוסף תמונה נוספת (${images.length}/5)`}
      </Text>
    </TouchableOpacity>
  )}
</View>


          </Animated.View>
        );

      case 2:
        return (
          <Animated.View style={animatedStyle}>
            <View style={styles.stepHeader}>
              <Text style={styles.stepNumber}>שלב 2</Text>
              <Text style={styles.stepTitle}>מאיפה לאיפה?</Text>
              <Text style={styles.stepSubtitle}>הזן עיר או כתובת</Text>
            </View>

            {/* Origin */}
            <View style={styles.section}>
              <Text style={styles.sectionLabel}>📍 נקודת איסוף *</Text>
              <TextInput
                style={styles.input}
                value={originQuery}
                onChangeText={(text) => {
                  setOriginQuery(text);
                  setOrigin(text);

                  // אם המשתמש מקליד ידנית — מנקה בחירה קודמת
                  setOriginPlaceId(null);
                  setOriginLatLng(null);
                }}
                placeholder="התחל להקליד עיר..."
                placeholderTextColor={COLORS.textSecondary}
                textAlign="right"
                editable={!loading}
                onFocus={() => {
                  if (originQuery.length >= 2) setShowOriginSuggestions(true);
                }}
              />
              
              {showOriginSuggestions && originSuggestions.length > 0 && (
                <View style={styles.suggestionsContainer}>
                {originSuggestions.map((p, index) => (
                  <TouchableOpacity
                    key={p.place_id}
                    style={styles.suggestionItem}
                    onPress={async () => {
                      Keyboard.dismiss();
                      setShowOriginSuggestions(false);
                      try {
                        const details = await fetchPlaceDetails(p.place_id);
                        setOrigin(details.address);
                        setOriginQuery(details.address);
                        setOriginPlaceId(p.place_id);
                        setOriginLatLng({ lat: details.lat, lng: details.lng });
                        setShowOriginSuggestions(false);
                      } catch {
                        Alert.alert('שגיאה', 'נכשל להביא פרטי כתובת');
                      }
                    }}
                  >
                    <Text style={styles.suggestionText}>📍 {p.description}</Text>
                  </TouchableOpacity>
                ))}

                </View>
              )}

              {originPlaceId && origin && !showOriginSuggestions && (
                <View style={styles.selectedBox}>
                  <Text style={styles.selectedText}>✓ {origin}</Text>
                </View>
              )}

            </View>

            {/* Destination */}
            <View style={styles.section}>
              <Text style={styles.sectionLabel}>🎯 יעד המשלוח *</Text>
              <TextInput
                style={styles.input}
                value={destinationQuery}
                onChangeText={(text) => {
                  setDestinationQuery(text);
                  setDestination(text);

                  // ✅ אם המשתמש מקליד ידנית אחרי שבחר מקום – מנקים בחירה קודמת
                  setDestinationPlaceId(null);
                  setDestinationLatLng(null);
                }}

                placeholder="התחל להקליד עיר..."
                placeholderTextColor={COLORS.textSecondary}
                textAlign="right"
                editable={!loading}
                onFocus={() => {
                  if (destinationQuery.length >= 2) setShowDestinationSuggestions(true);
                }}
              />
              
              {showDestinationSuggestions && destinationSuggestions.length > 0 && (
                <View style={styles.suggestionsContainer}>
                {destinationSuggestions.map((p) => (
                  <TouchableOpacity
                    key={p.place_id}
                    style={styles.suggestionItem}
                    onPress={async () => {
                      Keyboard.dismiss();
                      setShowDestinationSuggestions(false);
                      try {
                        const details = await fetchPlaceDetails(p.place_id);
                        setDestination(details.address);
                        setDestinationQuery(details.address);
                        setDestinationPlaceId(p.place_id);
                        setDestinationLatLng({ lat: details.lat, lng: details.lng });
                        setShowDestinationSuggestions(false);
                      } catch {
                        Alert.alert('שגיאה', 'נכשל להביא פרטי כתובת');
                      }
                    }}
                  >
                    <Text style={styles.suggestionText}>🎯 {p.description}</Text>
                  </TouchableOpacity>
                ))}

                </View>
              )}

              {destinationPlaceId && destination && !showDestinationSuggestions && (
                <View style={styles.selectedBox}>
                  <Text style={styles.selectedText}>✓ {destination}</Text>
                </View>
              )}
            </View>

            {/* Date Picker */}
            <View style={styles.section}>
              <Text style={styles.sectionLabel}>📅 תאריך רצוי *</Text>
              <TouchableOpacity
                style={[styles.input, styles.dateButton]}
                onPress={() => setShowDatePicker(true)}
                disabled={loading}
              >
                <Text
                  style={[
                    styles.dateButtonText,
                    !dateString && styles.dateButtonPlaceholder,
                  ]}
                >
                  {dateString || 'בחר תאריך'}
                </Text>
              </TouchableOpacity>
              <Text style={styles.hint}>💡 ניתן לשנות בהמשך</Text>
            </View>

            {/* DateTimePicker - Android shows modal, iOS shows inline */}
            {showDatePicker && (
              <DateTimePicker
                value={date}
                mode="date"
                display={Platform.OS === 'ios' ? 'spinner' : 'default'}
                onChange={onDateChange}
                minimumDate={new Date()}
              />
            )}

            <View style={styles.section}>
              <Text style={styles.sectionLabel}>🕐 שעת איסוף / מסירה רצויה *</Text>
              <TouchableOpacity
                style={[styles.input, styles.dateButton]}
                onPress={() => setShowPickupTimePicker(true)}
                disabled={loading}
              >
                <Text
                  style={[
                    styles.dateButtonText,
                    !pickupTimeString && styles.dateButtonPlaceholder,
                  ]}
                >
                  {pickupTimeString || 'בחר שעה'}
                </Text>
              </TouchableOpacity>
              <Text style={styles.hint}>💡 מתי צריך שהחבילה תיאסף (לתיאום עם הנהג)</Text>
            </View>

            {showPickupTimePicker && (
              <DateTimePicker
                value={pickupTime}
                mode="time"
                display={Platform.OS === 'ios' ? 'spinner' : 'default'}
                onChange={onPickupTimeChange}
              />
            )}
          </Animated.View>
        );

      case 3:
        return (
          <Animated.View style={animatedStyle}>
            <View style={styles.stepHeader}>
              <Text style={styles.stepNumber}>שלב 3</Text>
              <Text style={styles.stepTitle}>פרטים אחרונים</Text>
              <Text style={styles.stepSubtitle}>מחיר, משקל ופרטי מקבל</Text>
            </View>

            <View style={styles.section}>
              <Text style={styles.sectionLabel}>💰 מחיר *</Text>
              <View style={styles.priceInputContainer}>
                <Text style={styles.currencySymbol}>₪</Text>
                <TextInput
                  style={[styles.input, styles.priceInput]}
                  value={price}
                  onChangeText={setPrice}
                  placeholder="0"
                  placeholderTextColor={COLORS.textSecondary}
                  keyboardType="numeric"
                  textAlign="right"
                  editable={!loading}
                />
              </View>
              <Text style={styles.hint}>💡 המחיר שתקבל עבור המשלוח</Text>
            </View>

            <View style={styles.section}>
              <Text style={styles.sectionLabel}>⚖️ משקל משוער *</Text>
              <TextInput
                style={styles.input}
                value={weight}
                onChangeText={setWeight}
                placeholder="לדוגמה: 2 ק״ג"
                placeholderTextColor={COLORS.textSecondary}
                textAlign="right"
                editable={!loading}
              />
            </View>

            <View style={styles.section}>
              <Text style={styles.sectionLabel}>📱 טלפון של המקבל *</Text>
              <TextInput
                style={styles.input}
                value={receiverPhone}
                onChangeText={setReceiverPhone}
                placeholder="לדוגמה: 0501234567"
                placeholderTextColor={COLORS.textSecondary}
                keyboardType="phone-pad"
                textAlign="right"
                editable={!loading}
              />
            </View>

            <View style={styles.summaryCard}>
              <Text style={styles.summaryTitle}>📋 סיכום</Text>
              <View style={styles.summaryRow}>
                <Text style={styles.summaryValue} numberOfLines={1}>
                  {title || '—'}
                </Text>
                <Text style={styles.summaryLabel}>משלוח:</Text>
              </View>
              <View style={styles.summaryRow}>
                <Text style={styles.summaryValue}>
                  {selectedType ? PACKAGE_ICONS[selectedType] + ' ' + selectedType : '—'}
                </Text>
                <Text style={styles.summaryLabel}>סוג:</Text>
              </View>
              <View style={styles.summaryRow}>
                <Text style={styles.summaryValue} numberOfLines={1}>
                  {origin || '—'} ← {destination || '—'}
                </Text>
                <Text style={styles.summaryLabel}>מסלול:</Text>
              </View>
              <View style={styles.summaryRow}>
                <Text style={styles.summaryValue}>{dateString || '—'}</Text>
                <Text style={styles.summaryLabel}>תאריך:</Text>
              </View>
              <View style={styles.summaryRow}>
                <Text style={styles.summaryValue}>{pickupTimeString || '—'}</Text>
                <Text style={styles.summaryLabel}>שעה:</Text>
              </View>
              <View style={styles.summaryDivider} />
              <View style={styles.summaryRow}>
                <Text style={styles.summaryValueBold}>₪{price || '0'}</Text>
                <Text style={styles.summaryLabel}>מחיר:</Text>
              </View>
            </View>
          </Animated.View>
        );

      default:
        return null;
    }
  };

  if (initializing) {
    return (
      <SafeAreaView style={[styles.container, styles.centerContent]} edges={['top', 'bottom', 'left', 'right']}>
        <ActivityIndicator size="large" color={COLORS.primary} />
        <Text style={styles.loadingText}>טוען...</Text>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.container} edges={['top', 'bottom', 'left', 'right']}>
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
    >
      <View style={styles.header}>
        <View style={styles.placeholder} />
        <Text style={styles.headerTitle}>משלוח חדש</Text>
        <TouchableOpacity onPress={handleBack} style={styles.backButton} disabled={loading}>
          <Icon name="arrow-right" size={24} color={COLORS.textPrimary} />
        </TouchableOpacity>
      </View>

      <View style={styles.progressBarContainer}>
        <View style={styles.progressBarBackground}>
          <View style={[styles.progressBarFill, { width: `${progress}%` }]} />
        </View>
        <Text style={styles.progressText}>
          {step} מתוך {TOTAL_STEPS}
        </Text>
      </View>

      <ScrollView
        style={styles.content}
        contentContainerStyle={styles.contentContainer}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        {renderStepContent()}
      </ScrollView>

      <View style={styles.footer}>
        {step < TOTAL_STEPS ? (
          <TouchableOpacity
            style={[styles.nextButton, loading && styles.buttonDisabled]}
            onPress={handleNext}
            disabled={loading}
          >
            <Text style={styles.nextButtonText}>המשך →</Text>
          </TouchableOpacity>
        ) : (
          <TouchableOpacity
            style={[styles.submitButton, loading && styles.buttonDisabled]}
            onPress={handleSubmit}
            disabled={loading}
          >
            {loading ? (
              <ActivityIndicator color="white" />
            ) : (
              <Text style={styles.submitButtonText}>🚀 פרסם משלוח</Text>
            )}
          </TouchableOpacity>
        )}
      </View>
    </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  centerContent: {
    justifyContent: 'center',
    alignItems: 'center',
  },
  loadingText: {
    marginTop: 12,
    fontSize: 16,
    color: COLORS.textSecondary,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingTop: 14,
    paddingBottom: 15,
    backgroundColor: COLORS.cardBackground,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
  backButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: COLORS.background,
    justifyContent: 'center',
    alignItems: 'center',
  },
  headerTitle: {
    flex: 1,
    fontSize: 20,
    fontWeight: 'bold',
    color: COLORS.textPrimary,
    textAlign: 'center',
  },
  placeholder: {
    width: 40,
  },
  progressBarContainer: {
    paddingHorizontal: 20,
    paddingVertical: 15,
    backgroundColor: COLORS.cardBackground,
  },
  progressBarBackground: {
    height: 6,
    backgroundColor: COLORS.border,
    borderRadius: 3,
    overflow: 'hidden',
    flexDirection: 'row-reverse',
  },
  progressBarFill: {
    height: '100%',
    backgroundColor: COLORS.primary,
    borderRadius: 3,
  },
  progressText: {
    marginTop: 8,
    fontSize: 12,
    color: COLORS.textSecondary,
    textAlign: 'right',
    width: '100%',
  },
  content: {
    flex: 1,
  },
  contentContainer: {
    padding: 20,
    paddingBottom: 40,
  },
  stepHeader: {
    marginBottom: 30,
    alignItems: 'flex-end',
    width: '100%',
  },
  stepNumber: {
    fontSize: 14,
    color: COLORS.primary,
    fontWeight: '600',
    marginBottom: 8,
    textAlign: 'right',
    alignSelf: 'stretch',
    writingDirection: 'rtl',
  },
  stepTitle: {
    fontSize: 28,
    fontWeight: 'bold',
    color: COLORS.textPrimary,
    marginBottom: 8,
    textAlign: 'right',
    alignSelf: 'stretch',
    writingDirection: 'rtl',
  },
  stepSubtitle: {
    fontSize: 16,
    color: COLORS.textSecondary,
    textAlign: 'right',
    alignSelf: 'stretch',
    writingDirection: 'rtl',
  },
  section: {
    marginBottom: 24,
    zIndex: 1,
  },
  sectionLabel: {
    fontSize: 16,
    fontWeight: '600',
    color: COLORS.textPrimary,
    marginBottom: 12,
    textAlign: 'right',
  },
  input: {
    backgroundColor: COLORS.cardBackground,
    borderWidth: 2,
    borderColor: COLORS.border,
    borderRadius: 12,
    padding: 16,
    fontSize: 16,
    color: COLORS.textPrimary,
    textAlign: 'right',
  },
  textArea: {
    minHeight: 100,
    textAlignVertical: 'top',
  },
  hint: {
    marginTop: 8,
    fontSize: 13,
    color: COLORS.textSecondary,
    textAlign: 'right',
  },
  priceInputContainer: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  priceInput: {
    flex: 1,
  },
  currencySymbol: {
    fontSize: 20,
    fontWeight: 'bold',
    color: COLORS.primary,
    marginLeft: 12,
  },
  typeGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
  },
  typeCard: {
    width: (width - 64) / 3,
    backgroundColor: COLORS.cardBackground,
    borderWidth: 2,
    borderColor: COLORS.border,
    borderRadius: 16,
    padding: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  typeCardSelected: {
    borderColor: COLORS.primary,
    backgroundColor: `${COLORS.primary}15`,
  },
  typeIcon: {
    fontSize: 32,
    marginBottom: 8,
  },
  typeText: {
    fontSize: 13,
    fontWeight: '600',
    color: COLORS.textSecondary,
    textAlign: 'center',
  },
  typeTextSelected: {
    color: COLORS.primary,
  },
  suggestionsContainer: {
    backgroundColor: COLORS.cardBackground,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 12,
    marginTop: 8,
    maxHeight: 200,
    elevation: 3,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
  },
  suggestionItem: {
    padding: 14,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
  suggestionText: {
    fontSize: 15,
    color: COLORS.textPrimary,
    textAlign: 'right',
  },
  selectedBox: {
    marginTop: 8,
    padding: 12,
    backgroundColor: `${COLORS.primary}15`,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: `${COLORS.primary}40`,
  },
  selectedText: {
    fontSize: 14,
    color: COLORS.primary,
    textAlign: 'right',
    fontWeight: '600',
  },
  dateButton: {
    justifyContent: 'center',
  },
  dateButtonText: {
    fontSize: 16,
    color: COLORS.textPrimary,
  },
  dateButtonPlaceholder: {
    color: COLORS.textSecondary,
  },
  summaryCard: {
    backgroundColor: `${COLORS.primary}10`,
    borderRadius: 16,
    padding: 20,
    marginTop: 20,
  },
  summaryTitle: {
    fontSize: 18,
    fontWeight: 'bold',
    color: COLORS.textPrimary,
    marginBottom: 16,
    textAlign: 'right',
  },
  summaryRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  summaryLabel: {
    fontSize: 14,
    color: COLORS.textSecondary,
  },
  summaryValue: {
    fontSize: 14,
    color: COLORS.textPrimary,
    textAlign: 'right',
    flex: 1,
    marginLeft: 12,
  },
  summaryValueBold: {
    fontSize: 20,
    fontWeight: 'bold',
    color: COLORS.primary,
  },
  summaryDivider: {
    height: 1,
    backgroundColor: COLORS.border,
    marginVertical: 12,
  },
  footer: {
    padding: 20,
    paddingBottom: 20,
    backgroundColor: COLORS.cardBackground,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
  },
  nextButton: {
    backgroundColor: COLORS.primary,
    borderRadius: 12,
    padding: 18,
    alignItems: 'center',
  },
  nextButtonText: {
    color: 'white',
    fontSize: 18,
    fontWeight: 'bold',
  },
  submitButton: {
    backgroundColor: COLORS.secondary,
    borderRadius: 12,
    padding: 18,
    alignItems: 'center',
  },
  submitButtonText: {
    color: 'white',
    fontSize: 18,
    fontWeight: 'bold',
  },
  buttonDisabled: {
    opacity: 0.5,
  },

  imagesScrollView: {
  marginVertical: 12,
},
imageContainer: {
  position: 'relative',
  marginRight: 12,
},
imagePreview: {
  width: 100,
  height: 100,
  borderRadius: 12,
  backgroundColor: COLORS.border,
},
removeImageButton: {
  position: 'absolute',
  top: -8,
  right: -8,
  backgroundColor: 'red',
  width: 24,
  height: 24,
  borderRadius: 12,
  justifyContent: 'center',
  alignItems: 'center',
  shadowColor: '#000',
  shadowOffset: { width: 0, height: 2 },
  shadowOpacity: 0.3,
  shadowRadius: 3,
  elevation: 5,
},
removeImageText: {
  color: 'white',
  fontSize: 16,
  fontWeight: 'bold',
},
addImageButton: {
  backgroundColor: COLORS.cardBackground,
  borderWidth: 2,
  borderColor: COLORS.border,
  borderStyle: 'dashed',
  borderRadius: 12,
  padding: 20,
  alignItems: 'center',
  justifyContent: 'center',
  marginTop: 8,
},
addImageIcon: {
  fontSize: 40,
  marginBottom: 8,
},
addImageText: {
  fontSize: 14,
  color: COLORS.textSecondary,
  fontWeight: '600',
},
});

export default CreateDeliveryScreen;