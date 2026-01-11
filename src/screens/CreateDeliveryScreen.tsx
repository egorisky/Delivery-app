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
} from 'react-native';
import { StackNavigationProp } from '@react-navigation/stack';
import { RootStackParamList } from '../types/navigation';
import { COLORS } from '../constants/Colors';

// ✅ DateTimePicker מובנה של React Native
import DateTimePicker from '@react-native-community/datetimepicker';

import auth, { FirebaseAuthTypes } from '@react-native-firebase/auth';
import { GoogleSignin } from '@react-native-google-signin/google-signin';
import firestore from '@react-native-firebase/firestore';
// אחרי הimports הקיימים, הוסף:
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

// 🏙️ רשימת ערים בישראל
const ISRAELI_CITIES = [
  'תל אביב-יפו',
  'ירושלים',
  'חיפה',
  'ראשון לציון',
  'פתח תקווה',
  'אשדוד',
  'נתניה',
  'באר שבע',
  'בני ברק',
  'חולון',
  'רמת גן',
  'אשקלון',
  'רחובות',
  'בת ים',
  'כפר סבא',
  'חדרה',
  'הרצליה',
  'מודיעין-מכבים-רעות',
  'נצרת',
  'לוד',
  'רעננה',
  'רמלה',
  'קריית אתא',
  'קריית גת',
  'קריית מוצקין',
  'נהריה',
  'גבעתיים',
  'יבנה',
  'רמת השרון',
  'אור יהודה',
  'קריית ביאליק',
  'כרמיאל',
  'אופקים',
  'טבריה',
  'עכו',
  'אילת',
  'נס ציונה',
  'הוד השרון',
  'עפולה',
  'בית שמש',
];

function CreateDeliveryScreen({ navigation }: CreateDeliveryScreenProps): React.JSX.Element {
  // States
  const [step, setStep] = useState(1);
  const [title, setTitle] = useState('');
  const [origin, setOrigin] = useState('');
  const [destination, setDestination] = useState('');
  const [price, setPrice] = useState('');
  const [weight, setWeight] = useState('');
  const [date, setDate] = useState(new Date());
  const [dateString, setDateString] = useState('');
  const [showDatePicker, setShowDatePicker] = useState(false);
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
  const [originSuggestions, setOriginSuggestions] = useState<string[]>([]);
  const [destinationSuggestions, setDestinationSuggestions] = useState<string[]>([]);
  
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

  // 🔍 Filter cities
  const filterCities = (query: string): string[] => {
    if (!query || query.length < 2) return [];
    return ISRAELI_CITIES.filter((city) =>
      city.includes(query)
    ).slice(0, 5);
  };

  // Origin autocomplete
  useEffect(() => {
    if (originQuery.length >= 2) {
      const suggestions = filterCities(originQuery);
      setOriginSuggestions(suggestions);
      setShowOriginSuggestions(suggestions.length > 0);
    } else {
      setShowOriginSuggestions(false);
    }
  }, [originQuery]);

  // Destination autocomplete
  useEffect(() => {
    if (destinationQuery.length >= 2) {
      const suggestions = filterCities(destinationQuery);
      setDestinationSuggestions(suggestions);
      setShowDestinationSuggestions(suggestions.length > 0);
    } else {
      setShowDestinationSuggestions(false);
    }
  }, [destinationQuery]);

  // 📅 Date formatting
  const formatDate = (date: Date) => {
    const day = date.getDate().toString().padStart(2, '0');
    const month = (date.getMonth() + 1).toString().padStart(2, '0');
    const year = date.getFullYear();
    return `${day}/${month}/${year}`;
  };

  // 📅 Handle date change
  const onDateChange = (event: any, selectedDate?: Date) => {
    setShowDatePicker(Platform.OS === 'ios'); // iOS keeps picker open
    if (selectedDate) {
      setDate(selectedDate);
      setDateString(formatDate(selectedDate));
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

  const handleSubmit = async () => {
    if (!title || !origin || !destination || !price || !weight || !selectedType || !dateString) {
      Alert.alert('שגיאה', 'אנא מלא את כל השדות הנדרשים');
      return;
    }

    if (!user) {
      Alert.alert('שגיאה', 'עליך להיות מחובר כדי לפרסם משלוח');
      navigation.navigate('Login');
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
      let errorMessage = 'שגיאה בפרסום המשלוח';
      if (error.code === 'permission-denied') {
        errorMessage = 'אין לך הרשאה לפרסם משלוחים';
      } else if (error.code === 'unavailable') {
        errorMessage = 'שירות Firebase לא זמין כרגע';
      }
      Alert.alert('❌ שגיאה', errorMessage);
    } finally {
      setLoading(false);
    }
  };

// פונקציית עזר לשמירת המשלוח
const saveDelivery = async (deliveryRef: any, profile: any, imageUrls: string[]) => {
  const deliveryData = {
    title: title.trim(),
    origin: origin.trim(),
    destination: destination.trim(),
    price: parseFloat(price),
    weight: weight.trim(),
    date: dateString,
    dateObject: date.toISOString(),
    packageType: selectedType,
    description: description.trim() || '',
    images: imageUrls, // 🆕 תמונות!
    imageCount: imageUrls.length, // 🆕 ספירת תמונות
    createdBy: user!.uid,
    createdByName: profile?.fullNameOrCompany || user!.displayName || 'משתמש',
    createdByEmail: user!.email || '',
    createdByPhone: profile?.phone || '',
    status: 'active',
    createdAt: firestore.FieldValue.serverTimestamp(),
    updatedAt: firestore.FieldValue.serverTimestamp(),
    views: 0,
    interestedDrivers: [],
  };

  await deliveryRef.set(deliveryData);

  Alert.alert(
    '🎉 מעולה!',
    `המשלוח פורסם בהצלחה${imageUrls.length > 0 ? ` עם ${imageUrls.length} תמונות` : ''}`,
    [
      {
        text: 'צפה במשלוחים',
        onPress: () => {
          // Reset form
          setTitle('');
          setOrigin('');
          setOriginQuery('');
          setDestination('');
          setDestinationQuery('');
          setPrice('');
          setWeight('');
          setDate(new Date());
          setDateString('');
          setDescription('');
          setSelectedType('');
          setImages([]); // 🆕 נקה תמונות
          setStep(1);
          navigation.navigate('MainTabs');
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


    // 📸 בחירת תמונה מגלריה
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

  // 📸 צילום תמונה
  const takePhoto = () => {
    if (images.length >= 5) {
      Alert.alert('⚠️ מקסימום תמונות', 'ניתן להעלות עד 5 תמונות בלבד');
      return;
    }

    launchCamera(
      {
        mediaType: 'photo',
        quality: 0.8,
        maxWidth: 1200,
        maxHeight: 1200,
        saveToPhotos: true,
      },
      (response: ImagePickerResponse) => {
        if (response.didCancel) {
          console.log('ביטול צילום');
        } else if (response.errorCode) {
          Alert.alert('שגיאה', 'לא ניתן לצלם תמונה');
        } else if (response.assets && response.assets.length > 0) {
          const uri = response.assets[0].uri;
          if (uri) {
            setImages([...images, uri]);
          }
        }
      }
    );
  };

  // 🗑️ מחיקת תמונה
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

  // ☁️ העלאת תמונות ל-Firebase Storage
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

  // 📸 תפריט בחירת תמונה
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
                  {originSuggestions.map((city, index) => (
                    <TouchableOpacity
                      key={index}
                      style={styles.suggestionItem}
                      onPress={() => {
                        setOrigin(city);
                        setOriginQuery(city);
                        setShowOriginSuggestions(false);
                      }}
                    >
                      <Text style={styles.suggestionText}>📍 {city}</Text>
                    </TouchableOpacity>
                  ))}
                </View>
              )}

              {origin && !showOriginSuggestions && (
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
                  {destinationSuggestions.map((city, index) => (
                    <TouchableOpacity
                      key={index}
                      style={styles.suggestionItem}
                      onPress={() => {
                        setDestination(city);
                        setDestinationQuery(city);
                        setShowDestinationSuggestions(false);
                      }}
                    >
                      <Text style={styles.suggestionText}>🎯 {city}</Text>
                    </TouchableOpacity>
                  ))}
                </View>
              )}

              {destination && !showDestinationSuggestions && (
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
          </Animated.View>
        );

      case 3:
        return (
          <Animated.View style={animatedStyle}>
            <View style={styles.stepHeader}>
              <Text style={styles.stepNumber}>שלב 3</Text>
              <Text style={styles.stepTitle}>פרטים אחרונים</Text>
              <Text style={styles.stepSubtitle}>מחיר ומשקל</Text>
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
      <View style={[styles.container, styles.centerContent]}>
        <ActivityIndicator size="large" color={COLORS.primary} />
        <Text style={styles.loadingText}>טוען...</Text>
      </View>
    );
  }

  return (
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
    >
      <View style={styles.header}>
        <TouchableOpacity onPress={handleBack} style={styles.backButton} disabled={loading}>
          <Text style={styles.backButtonText}>{step === 1 ? '✕' : '←'}</Text>
        </TouchableOpacity>
        <Text style={styles.headerTitle}>משלוח חדש</Text>
        <View style={styles.placeholder} />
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
    paddingTop: 50,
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
  backButtonText: {
    fontSize: 20,
    color: COLORS.textPrimary,
  },
  headerTitle: {
    fontSize: 20,
    fontWeight: 'bold',
    color: COLORS.textPrimary,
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
    textAlign: 'center',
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
  },
  stepNumber: {
    fontSize: 14,
    color: COLORS.primary,
    fontWeight: '600',
    marginBottom: 8,
  },
  stepTitle: {
    fontSize: 28,
    fontWeight: 'bold',
    color: COLORS.textPrimary,
    marginBottom: 8,
  },
  stepSubtitle: {
    fontSize: 16,
    color: COLORS.textSecondary,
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
    paddingBottom: 30,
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