// src/screens/CreateTripScreen.tsx
// 🚗 FIXED VERSION - Better Error Handling
// ✅ Simple Autocomplete + Built-in DateTimePicker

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

import DateTimePicker from '@react-native-community/datetimepicker';

import firebase from '@react-native-firebase/app';
import auth, { FirebaseAuthTypes } from '@react-native-firebase/auth';
import { GoogleSignin } from '@react-native-google-signin/google-signin';
import firestore from '@react-native-firebase/firestore';

const { width } = Dimensions.get('window');

type CreateTripScreenProps = {
  navigation: StackNavigationProp<RootStackParamList, 'CreateTrip'>;
};

const TOTAL_STEPS = 3;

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

const VEHICLE_TYPES = [
  { label: 'רכב פרטי קטן', icon: '🚗', capacity: '1-2 חבילות קטנות' },
  { label: 'רכב משפחתי', icon: '🚙', capacity: '2-4 חבילות בינוניות' },
  { label: 'מיניוון', icon: '🚐', capacity: '4-6 חבילות גדולות' },
  { label: 'טנדר קטן', icon: '🛻', capacity: 'עד 500 ק״ג' },
  { label: 'משאית קטנה', icon: '🚚', capacity: 'עד 1 טון' },
  { label: 'משאית גדולה', icon: '🚛', capacity: 'מעל 1 טון' },
];

function CreateTripScreen({ navigation }: CreateTripScreenProps): React.JSX.Element {
  const [step, setStep] = useState(1);
  const [origin, setOrigin] = useState('');
  const [destination, setDestination] = useState('');
  
  const [departureDate, setDepartureDate] = useState(new Date());
  const [departureDateString, setDepartureDateString] = useState('');
  const [showDepartureDatePicker, setShowDepartureDatePicker] = useState(false);
  
  const [departureTime, setDepartureTime] = useState(new Date());
  const [departureTimeString, setDepartureTimeString] = useState('');
  const [showDepartureTimePicker, setShowDepartureTimePicker] = useState(false);
  
  const [arrivalTime, setArrivalTime] = useState(new Date());
  const [arrivalTimeString, setArrivalTimeString] = useState('');
  const [showArrivalTimePicker, setShowArrivalTimePicker] = useState(false);
  
  const [selectedVehicleType, setSelectedVehicleType] = useState('');
  const [availableSpace, setAvailableSpace] = useState('');
  const [maxWeight, setMaxWeight] = useState('');
  const [notes, setNotes] = useState('');
  
  const [user, setUser] = useState<FirebaseAuthTypes.User | null>(null);
  const [initializing, setInitializing] = useState(true);
  const [loading, setLoading] = useState(false);
  
  const [originQuery, setOriginQuery] = useState('');
  const [destinationQuery, setDestinationQuery] = useState('');
  const [showOriginSuggestions, setShowOriginSuggestions] = useState(false);
  const [showDestinationSuggestions, setShowDestinationSuggestions] = useState(false);
  const [originSuggestions, setOriginSuggestions] = useState<string[]>([]);
  const [destinationSuggestions, setDestinationSuggestions] = useState<string[]>([]);
  
  const [slideAnim] = useState(new Animated.Value(0));
  const [fadeAnim] = useState(new Animated.Value(1));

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

  const filterCities = (query: string): string[] => {
    if (!query || query.length < 2) return [];
    return ISRAELI_CITIES.filter((city) => city.includes(query)).slice(0, 5);
  };

  useEffect(() => {
    if (originQuery.length >= 2) {
      const suggestions = filterCities(originQuery);
      setOriginSuggestions(suggestions);
      setShowOriginSuggestions(suggestions.length > 0);
    } else {
      setShowOriginSuggestions(false);
    }
  }, [originQuery]);

  useEffect(() => {
    if (destinationQuery.length >= 2) {
      const suggestions = filterCities(destinationQuery);
      setDestinationSuggestions(suggestions);
      setShowDestinationSuggestions(suggestions.length > 0);
    } else {
      setShowDestinationSuggestions(false);
    }
  }, [destinationQuery]);

  const formatDate = (date: Date) => {
    const day = date.getDate().toString().padStart(2, '0');
    const month = (date.getMonth() + 1).toString().padStart(2, '0');
    const year = date.getFullYear();
    return `${day}/${month}/${year}`;
  };

  const formatTime = (date: Date) => {
    const hours = date.getHours().toString().padStart(2, '0');
    const minutes = date.getMinutes().toString().padStart(2, '0');
    return `${hours}:${minutes}`;
  };

  const onDepartureDateChange = (event: any, selectedDate?: Date) => {
    setShowDepartureDatePicker(Platform.OS === 'ios');
    if (selectedDate) {
      setDepartureDate(selectedDate);
      setDepartureDateString(formatDate(selectedDate));
    }
  };

  const onDepartureTimeChange = (event: any, selectedTime?: Date) => {
    setShowDepartureTimePicker(Platform.OS === 'ios');
    if (selectedTime) {
      setDepartureTime(selectedTime);
      setDepartureTimeString(formatTime(selectedTime));
    }
  };

  const onArrivalTimeChange = (event: any, selectedTime?: Date) => {
    setShowArrivalTimePicker(Platform.OS === 'ios');
    if (selectedTime) {
      setArrivalTime(selectedTime);
      setArrivalTimeString(formatTime(selectedTime));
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
        if (!origin) missingFields.push('נקודת יציאה');
        if (!destination) missingFields.push('יעד');
        if (!departureDateString) missingFields.push('תאריך יציאה');
        if (!departureTimeString) missingFields.push('שעת יציאה');
        break;
      case 2:
        if (!selectedVehicleType) missingFields.push('סוג רכב');
        if (!availableSpace) missingFields.push('מקום פנוי');
        break;
      case 3:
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
    // 🔥 Validation
    if (!origin || !destination || !departureDateString || !departureTimeString || !selectedVehicleType || !availableSpace) {
      Alert.alert('שגיאה', 'אנא מלא את כל השדות הנדרשים');
      return;
    }

    if (!user) {
      Alert.alert('שגיאה', 'עליך להיות מחובר כדי לפרסם נסיעה');
      navigation.navigate('Login');
      return;
    }

    setLoading(true);

    try {
      console.log('🟢 [CreateTrip] מתחיל פרסום נסיעה...');
      
      // Get profile
      const profileSnap = await firestore().collection('profiles').doc(user.uid).get();
      
      if (!profileSnap.exists) {
        throw new Error('PROFILE_NOT_FOUND');
      }
      
      const profile = profileSnap.data();
      console.log('🟢 [CreateTrip] פרופיל נמצא:', profile?.fullNameOrCompany);

      const driverInfo = profile?.driver || {};

      const tripData = {
        origin: origin.trim(),
        destination: destination.trim(),
        departureDate: departureDateString,
        departureDateObject: departureDate.toISOString(),
        departureTime: departureTimeString,
        arrivalTime: arrivalTimeString || 'גמיש',
        vehicleType: selectedVehicleType,
        availableSpace: availableSpace.trim(),
        maxWeight: maxWeight.trim() || 'לא צוין',
        notes: notes.trim() || '',
        
        driverId: user.uid,
        driverName: profile?.fullNameOrCompany || user.displayName || 'נהג',
        driverPhone: profile?.phone || '',
        driverEmail: user.email || '',
        driverVehicleType: driverInfo.vehicleType || '',
        driverVehicleSubType: driverInfo.vehicleSubType || '',
        driverLicensePlate: driverInfo.licensePlate || '',
        
        status: 'active',
        createdAt: firebase.firestore.FieldValue.serverTimestamp(),
        updatedAt: firebase.firestore.FieldValue.serverTimestamp(),
        views: 0,
        interestedCustomers: [],
      };

      console.log('🟢 [CreateTrip] שומר נסיעה:', tripData);

      const docRef = await firestore().collection('trips').add(tripData);
      
      console.log('🟢 [CreateTrip] נסיעה נשמרה בהצלחה! ID:', docRef.id);

      Alert.alert(
        '🎉 מעולה!',
        'הנסיעה פורסמה בהצלחה!',
        [
          {
            text: 'אישור',
            onPress: () => {
              setOrigin('');
              setOriginQuery('');
              setDestination('');
              setDestinationQuery('');
              setDepartureDate(new Date());
              setDepartureDateString('');
              setDepartureTime(new Date());
              setDepartureTimeString('');
              setArrivalTime(new Date());
              setArrivalTimeString('');
              setSelectedVehicleType('');
              setAvailableSpace('');
              setMaxWeight('');
              setNotes('');
              setStep(1);
              navigation.navigate('MainTabs');
            },
          },
        ]
      );
    } catch (error: any) {
      console.log('🔴 [CreateTrip] שגיאה:', error);
      
      let errorMessage = 'שגיאה בפרסום הנסיעה';
      
      if (error.message === 'PROFILE_NOT_FOUND') {
        errorMessage = 'לא נמצא פרופיל. אנא השלם את הפרופיל שלך';
        navigation.navigate('ProfileSetup');
      } else if (error.code === 'permission-denied') {
        errorMessage = 'אין לך הרשאה לפרסם נסיעות. ודא שהפרופיל שלך מאושר';
      } else if (error.code === 'unavailable') {
        errorMessage = 'שירות Firebase לא זמין כרגע. נסה שוב מאוחר יותר';
      } else if (error.code === 'unauthenticated') {
        errorMessage = 'נדרש להתחבר מחדש';
        navigation.navigate('Login');
      } else {
        errorMessage = `שגיאה: ${error.message || 'לא ידוע'}`;
      }
      
      Alert.alert('❌ שגיאה', errorMessage);
    } finally {
      setLoading(false);
    }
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
              <Text style={styles.stepTitle}>לאן אתה נוסע?</Text>
              <Text style={styles.stepSubtitle}>מסלול ומועד יציאה</Text>
            </View>

            <View style={styles.section}>
              <Text style={styles.sectionLabel}>📍 נקודת יציאה *</Text>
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

            <View style={styles.section}>
              <Text style={styles.sectionLabel}>🎯 יעד הנסיעה *</Text>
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

            <View style={styles.section}>
              <Text style={styles.sectionLabel}>📅 תאריך יציאה *</Text>
              <TouchableOpacity
                style={[styles.input, styles.dateButton]}
                onPress={() => setShowDepartureDatePicker(true)}
                disabled={loading}
              >
                <Text
                  style={[
                    styles.dateButtonText,
                    !departureDateString && styles.dateButtonPlaceholder,
                  ]}
                >
                  {departureDateString || 'בחר תאריך'}
                </Text>
              </TouchableOpacity>
            </View>

            {showDepartureDatePicker && (
              <DateTimePicker
                value={departureDate}
                mode="date"
                display={Platform.OS === 'ios' ? 'spinner' : 'default'}
                onChange={onDepartureDateChange}
                minimumDate={new Date()}
              />
            )}

            <View style={styles.section}>
              <Text style={styles.sectionLabel}>🕐 שעת יציאה *</Text>
              <TouchableOpacity
                style={[styles.input, styles.dateButton]}
                onPress={() => setShowDepartureTimePicker(true)}
                disabled={loading}
              >
                <Text
                  style={[
                    styles.dateButtonText,
                    !departureTimeString && styles.dateButtonPlaceholder,
                  ]}
                >
                  {departureTimeString || 'בחר שעה'}
                </Text>
              </TouchableOpacity>
              <Text style={styles.hint}>💡 שעת היציאה המשוערת</Text>
            </View>

            {showDepartureTimePicker && (
              <DateTimePicker
                value={departureTime}
                mode="time"
                display={Platform.OS === 'ios' ? 'spinner' : 'default'}
                onChange={onDepartureTimeChange}
              />
            )}

            <View style={styles.section}>
              <Text style={styles.sectionLabel}>🕐 שעת הגעה משוערת (אופציונלי)</Text>
              <TouchableOpacity
                style={[styles.input, styles.dateButton]}
                onPress={() => setShowArrivalTimePicker(true)}
                disabled={loading}
              >
                <Text
                  style={[
                    styles.dateButtonText,
                    !arrivalTimeString && styles.dateButtonPlaceholder,
                  ]}
                >
                  {arrivalTimeString || 'בחר שעה'}
                </Text>
              </TouchableOpacity>
            </View>

            {showArrivalTimePicker && (
              <DateTimePicker
                value={arrivalTime}
                mode="time"
                display={Platform.OS === 'ios' ? 'spinner' : 'default'}
                onChange={onArrivalTimeChange}
              />
            )}
          </Animated.View>
        );

      case 2:
        return (
          <Animated.View style={animatedStyle}>
            <View style={styles.stepHeader}>
              <Text style={styles.stepNumber}>שלב 2</Text>
              <Text style={styles.stepTitle}>פרטי הרכב</Text>
              <Text style={styles.stepSubtitle}>כמה מקום יש?</Text>
            </View>

            <View style={styles.section}>
              <Text style={styles.sectionLabel}>🚗 סוג הרכב *</Text>
              <View style={styles.vehicleGrid}>
                {VEHICLE_TYPES.map((vehicle) => (
                  <TouchableOpacity
                    key={vehicle.label}
                    style={[
                      styles.vehicleCard,
                      selectedVehicleType === vehicle.label && styles.vehicleCardSelected,
                    ]}
                    onPress={() => setSelectedVehicleType(vehicle.label)}
                    disabled={loading}
                  >
                    <Text style={styles.vehicleIcon}>{vehicle.icon}</Text>
                    <Text
                      style={[
                        styles.vehicleLabel,
                        selectedVehicleType === vehicle.label && styles.vehicleLabelSelected,
                      ]}
                    >
                      {vehicle.label}
                    </Text>
                    <Text style={styles.vehicleCapacity}>{vehicle.capacity}</Text>
                  </TouchableOpacity>
                ))}
              </View>
            </View>

            <View style={styles.section}>
              <Text style={styles.sectionLabel}>📦 מקום פנוי *</Text>
              <TextInput
                style={styles.input}
                value={availableSpace}
                onChangeText={setAvailableSpace}
                placeholder="לדוגמה: 3 חבילות בינוניות"
                placeholderTextColor={COLORS.textSecondary}
                textAlign="right"
                editable={!loading}
              />
              <Text style={styles.hint}>💡 כמה חבילות אתה יכול לקחת?</Text>
            </View>

            <View style={styles.section}>
              <Text style={styles.sectionLabel}>⚖️ משקל מקסימלי (אופציונלי)</Text>
              <TextInput
                style={styles.input}
                value={maxWeight}
                onChangeText={setMaxWeight}
                placeholder="לדוגמה: עד 50 ק״ג"
                placeholderTextColor={COLORS.textSecondary}
                textAlign="right"
                editable={!loading}
              />
            </View>
          </Animated.View>
        );

      case 3:
        return (
          <Animated.View style={animatedStyle}>
            <View style={styles.stepHeader}>
              <Text style={styles.stepNumber}>שלב 3</Text>
              <Text style={styles.stepTitle}>פרטים נוספים</Text>
              <Text style={styles.stepSubtitle}>הערות והשלמה</Text>
            </View>

            <View style={styles.section}>
              <Text style={styles.sectionLabel}>📝 הערות (אופציונלי)</Text>
              <TextInput
                style={[styles.input, styles.textArea]}
                value={notes}
                onChangeText={setNotes}
                placeholder="הערות מיוחדות, העדפות, תנאים..."
                placeholderTextColor={COLORS.textSecondary}
                multiline
                numberOfLines={4}
                textAlignVertical="top"
                textAlign="right"
                editable={!loading}
              />
            </View>

            <View style={styles.summaryCard}>
              <Text style={styles.summaryTitle}>📋 סיכום הנסיעה</Text>
              
              <View style={styles.summaryRow}>
                <Text style={styles.summaryValue} numberOfLines={1}>
                  {origin || '—'} → {destination || '—'}
                </Text>
                <Text style={styles.summaryLabel}>מסלול:</Text>
              </View>

              <View style={styles.summaryRow}>
                <Text style={styles.summaryValue}>
                  {departureDateString || '—'}
                </Text>
                <Text style={styles.summaryLabel}>תאריך:</Text>
              </View>

              <View style={styles.summaryRow}>
                <Text style={styles.summaryValue}>
                  {departureTimeString || '—'}
                  {arrivalTimeString && ` - ${arrivalTimeString}`}
                </Text>
                <Text style={styles.summaryLabel}>שעות:</Text>
              </View>

              <View style={styles.summaryDivider} />

              <View style={styles.summaryRow}>
                <Text style={styles.summaryValue}>
                  {selectedVehicleType || '—'}
                </Text>
                <Text style={styles.summaryLabel}>רכב:</Text>
              </View>

              <View style={styles.summaryRow}>
                <Text style={styles.summaryValueBold}>
                  {availableSpace || '—'}
                </Text>
                <Text style={styles.summaryLabel}>מקום פנוי:</Text>
              </View>

              {maxWeight && (
                <View style={styles.summaryRow}>
                  <Text style={styles.summaryValue}>{maxWeight}</Text>
                  <Text style={styles.summaryLabel}>משקל מקס׳:</Text>
                </View>
              )}
            </View>

            <View style={styles.infoBox}>
              <Text style={styles.infoIcon}>ℹ️</Text>
              <Text style={styles.infoText}>
                פרטי הקשר שלך יצורפו אוטומטית לנסיעה ויהיו זמינים רק למתעניינים
              </Text>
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
        <Text style={styles.headerTitle}>נסיעה חדשה</Text>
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
              <Text style={styles.submitButtonText}>🚗 פרסם נסיעה</Text>
            )}
          </TouchableOpacity>
        )}
      </View>
    </KeyboardAvoidingView>
  );
}

// Styles remain the same as before...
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
    minHeight: 120,
    textAlignVertical: 'top',
  },
  hint: {
    marginTop: 8,
    fontSize: 13,
    color: COLORS.textSecondary,
    textAlign: 'right',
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
  vehicleGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
  },
  vehicleCard: {
    width: (width - 64) / 2,
    backgroundColor: COLORS.cardBackground,
    borderWidth: 2,
    borderColor: COLORS.border,
    borderRadius: 16,
    padding: 16,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 120,
  },
  vehicleCardSelected: {
    borderColor: COLORS.primary,
    backgroundColor: `${COLORS.primary}15`,
  },
  vehicleIcon: {
    fontSize: 36,
    marginBottom: 8,
  },
  vehicleLabel: {
    fontSize: 14,
    fontWeight: '600',
    color: COLORS.textSecondary,
    textAlign: 'center',
    marginBottom: 4,
  },
  vehicleLabelSelected: {
    color: COLORS.primary,
  },
  vehicleCapacity: {
    fontSize: 11,
    color: COLORS.textSecondary,
    textAlign: 'center',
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
    fontSize: 18,
    fontWeight: 'bold',
    color: COLORS.primary,
  },
  summaryDivider: {
    height: 1,
    backgroundColor: COLORS.border,
    marginVertical: 12,
  },
  infoBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    backgroundColor: `${COLORS.secondary}15`,
    borderRadius: 12,
    padding: 16,
    marginTop: 20,
  },
  infoIcon: {
    fontSize: 20,
    marginLeft: 12,
  },
  infoText: {
    flex: 1,
    fontSize: 13,
    color: COLORS.textPrimary,
    textAlign: 'right',
    lineHeight: 20,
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
});

export default CreateTripScreen;