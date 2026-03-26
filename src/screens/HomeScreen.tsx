// src/screens/HomeScreen.tsx
import React, { useEffect, useRef, useState, useCallback } from 'react';
import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  StyleSheet,
  TextInput,
  PermissionsAndroid,
  Platform,
  ActivityIndicator,
  RefreshControl,
  Alert,
  InteractionManager,
  Linking,
  Modal,
} from 'react-native';
import MapView, { Marker, PROVIDER_GOOGLE, Polyline, Callout} from 'react-native-maps';
import Geolocation from 'react-native-geolocation-service';
import { HomeScreenNavigationProp } from '../types/navigation';
import { COLORS, SPACING, RADIUS, TYPO, SHADOW, COMPONENTS } from '../constants/Colors';
import auth, { FirebaseAuthTypes } from '@react-native-firebase/auth';
import { Image } from 'react-native';
import ViewShot from 'react-native-view-shot';
import firestore from '@react-native-firebase/firestore';
import MapViewDirections from 'react-native-maps-directions';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';

type HomeScreenProps = {
  navigation: HomeScreenNavigationProp;
};

interface Delivery {
  id: string;
  title: string;
  description?: string;
  origin: string;
  destination: string;
  price: number;
  date: string;
  dateObject?: string;
  weight: string;
  packageType: string;
  images?: string[];
  imageCount?: number;

  createdBy: string;
  createdByName?: string;
  createdByEmail?: string;
  createdByPhone?: string;
  createdByPhotoUrl?: string;

  // שדות הסטטוס והנהג לניהול ה-Flow של Uber
  status: 'pending' | 'active' | 'rescue_pending' | 'in_progress' | 'picked_up' | 'completed' | 'cancelled';
  assignedDriverId?: string;
  deliveryCode?: string;
   assignedDriverPhone?: string | null;
  pickupLocation?: {
    lat: number;
    lng: number;
    address?: string;
  };
  isRescue?: boolean;

  // הוסף את אלו כדי למנוע את השגיאות ב-MapView
  originCoord?: {
    latitude: number;
    longitude: number;
  };
  destinationCoord?: {
    latitude: number;
    longitude: number;
  };
  originLatLng?: {
    lat: number;
    lng: number;
  };
  destinationLatLng?: {
    lat: number;
    lng: number;
  };
}


interface Trip {
  id: string;
  origin: string;
  destination: string;
  departureDate: string;
  departureTime: string;
  arrivalTime: string;
  driverId?: string;
  driverName: string;
  driverEmail: string;
  driverPhone: string;
  driverVehicleType: string;
  driverVehicleSubType: string;
  driverLicensePlate: string;
  maxWeight: string;
  availableSpace: string;
  vehicleType: string;
  notes: string;
  status: string;
  createdAt?: any;
  updatedAt?: any;
}
    const GOOGLE_MAPS_APIKEY = 'AIzaSyCorfiUip5R-_wv9yk8X42hn3P2QW4kn3I';

    const cityCoordinates: { [key: string]: { latitude: number; longitude: number } } = {
      'תל אביב': { latitude: 32.0853, longitude: 34.7818 },
      'תל-אביב': { latitude: 32.0853, longitude: 34.7818 },
      ירושלים: { latitude: 31.7683, longitude: 35.2137 },
      חיפה: { latitude: 32.794, longitude: 34.9896 },
      אשדוד: { latitude: 31.8044, longitude: 34.6553 },
      'באר שבע': { latitude: 31.2518, longitude: 34.7913 },
      'באר-שבע': { latitude: 31.2518, longitude: 34.7913 },
      רעננה: { latitude: 32.1843, longitude: 34.8708 },
      'פתח תקווה': { latitude: 32.0878, longitude: 34.8878 },
      'פתח-תקווה': { latitude: 32.0878, longitude: 34.8878 },
      נתניה: { latitude: 32.3215, longitude: 34.8532 },
      חולון: { latitude: 32.0117, longitude: 34.7692 },
      'בני ברק': { latitude: 32.0833, longitude: 34.8339 },
      'בני-ברק': { latitude: 32.0833, longitude: 34.8339 },
      'רמת גן': { latitude: 32.0678, longitude: 34.8237 },
      'רמת-גן': { latitude: 32.0678, longitude: 34.8237 },
      אילת: { latitude: 29.5577, longitude: 34.9519 },
      הרצליה: { latitude: 32.1656, longitude: 34.8433 },
    };
  
    const getCityCoordinates = (cityName: string) => {
      const normalized = (cityName || '').trim();
      return cityCoordinates[normalized] || null;
    };

    /** Haversine distance in km (fallback when MapViewDirections fails or has no result) */
    const getHaversineKm = (
      lat1: number,
      lon1: number,
      lat2: number,
      lon2: number
    ): number => {
      const R = 6371; // Earth radius in km
      const dLat = ((lat2 - lat1) * Math.PI) / 180;
      const dLon = ((lon2 - lon1) * Math.PI) / 180;
      const a =
        Math.sin(dLat / 2) * Math.sin(dLat / 2) +
        Math.cos((lat1 * Math.PI) / 180) *
          Math.cos((lat2 * Math.PI) / 180) *
          Math.sin(dLon / 2) *
          Math.sin(dLon / 2);
      const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
      return R * c;
    };
  
const PricePin = React.memo(({ price }: { price: number }) => {
  return (
    <View collapsable={false} style={styles.pricePinWrap}>
      <View collapsable={false} style={styles.pricePinBubble}>
        <Text style={styles.pricePinText}>₪{price}</Text>
      </View>

      <View collapsable={false} style={styles.pricePinTailWrap}>
        <View style={styles.pricePinTail} />
      </View>
    </View>
  );
});





function HomeScreen({ navigation }: HomeScreenProps): React.JSX.Element {
  const mapRef = useRef<MapView>(null);
  const [searchText, setSearchText] = useState('');
  const [selectedFilter] = useState('הכל');
  const [userLocation, setUserLocation] = useState<{ latitude: number; longitude: number } | null>(
    null
  );
  const [trackMarkers, setTrackMarkers] = useState(false);

  const [deliveries, setDeliveries] = useState<Delivery[]>([]);
  const [trips, setTrips] = useState<Trip[]>([]);
  const [tripDriverRatings, setTripDriverRatings] = useState<Record<string, number>>({});
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const [_user, setUser] = useState<FirebaseAuthTypes.User | null>(auth().currentUser);
  const [userProfile, setUserProfile] = useState<any>(null);
  const [myDeliveries, setMyDeliveries] = useState<Delivery[]>([]);
  const [myActiveTasks, setMyActiveTasks] = useState<Delivery[]>([]);

  const markerShotRefs = useRef<Record<string, ViewShot | null>>({});
  const [markerIconById, setMarkerIconById] = useState<Record<string, string>>({});
  const [profilePhotoByUid, setProfilePhotoByUid] = useState<Record<string, string>>({});
  const [activeDelivery, setActiveDelivery] = useState<Delivery | null>(null);

  // Verification modal (driver confirms delivery with OTP)
  const [verifyModalVisible, setVerifyModalVisible] = useState(false);
  const [verifyCode, setVerifyCode] = useState('');
  const [verifyLoading, setVerifyLoading] = useState(false);
  const [verifySuccess, setVerifySuccess] = useState(false);
  const verifyInputRef = useRef<TextInput>(null);

  // Distance to current target (origin/destination) for proximity logic
  const [distanceToTargetKm, setDistanceToTargetKm] = useState<number | null>(null);
  const [confirmActionLoading, setConfirmActionLoading] = useState(false);

  useEffect(() => {
    // 1. בדיקה שהמשתמש מחובר ושיש לו UID
    if (!userProfile?.uid) {
      setActiveDelivery(null);
      return;
    }

    const unsubscribe = firestore()
      .collection('deliveries')
      .where('assignedDriverId', '==', userProfile.uid)
      .where('status', 'in', ['in_progress', 'picked_up'])
      .onSnapshot(
        snapshot => {
        // 2. טיפול במקרה שהמשלוח נמחק או שהסטטוס השתנה ל-completed/cancelled
        if (snapshot && !snapshot.empty) {
          const doc = snapshot.docs[0];
          const data = doc.data();

          // 3. עדכון ה-State רק אם הנתונים באמת קיימים (מניעת קריסות)
          if (data) {
            setActiveDelivery({ id: doc.id, ...data } as Delivery);
          }
        } else {
          // אם אין תוצאות, אנחנו מאפסים את ה-Active Delivery (הבאנר ייעלם)
          if (activeDelivery) {
            Alert.alert(
              'המשלוח בוטל או הושלם',
              'המשלוח כבר לא פעיל. המסך יסגר.'
            );
          }
          setActiveDelivery(null);
        }
        },
        error => {
          console.error('Error listening to active delivery:', error);
        }
      );

    return () => unsubscribe();
  }, [userProfile?.uid, activeDelivery]);

  useEffect(() => {
    if (!userProfile?.uid || userProfile?.role !== 'driver') {
      setMyActiveTasks([]);
      return;
    }

    const unsubscribe = firestore()
      .collection('deliveries')
      .where('assignedDriverId', '==', userProfile.uid)
      .where('status', '==', 'active')
      .onSnapshot(
        (snapshot) => {
          const tasks: Delivery[] = snapshot.docs.map((doc) => {
            const data = doc.data();
            return {
              id: doc.id,
              title: data.title || '',
              origin: data.origin || '',
              destination: data.destination || '',
              price: data.price || 0,
              date: data.date || '',
              weight: data.weight || '',
              packageType: data.packageType || 'אחר',
              createdBy: data.createdBy || '',
              status: data.status || 'active',
              createdByPhone: data.createdByPhone || '',
              deliveryCode: data.deliveryCode || '',
            } as Delivery;
          });
          setMyActiveTasks(tasks);
        },
        () => setMyActiveTasks([]),
      );

    return () => unsubscribe();
  }, [userProfile?.uid, userProfile?.role]);

  const getDriverStructure = useCallback((p: any) => {
    if (!p || p.role !== 'driver' || !p.driver) return null;
    return p.driver;
  }, []);



    useEffect(() => {
    if (Platform.OS !== 'android') return;

    setTrackMarkers(true);
    const t = setTimeout(() => setTrackMarkers(false), 600);
    return () => clearTimeout(t);
  }, [deliveries, userProfile?.role]);


  useEffect(() => {
    const u = auth().currentUser;
    setUser(u);

    if (!u) {
      setUserProfile(null);
      return;
    }

    const unsubProfile = firestore()
      .collection('profiles')
      .doc(u.uid)
      .onSnapshot(
        snap => {
          const profile = snap.exists ? snap.data() : null;
          setUserProfile(profile);
          getDriverStructure(profile);
        },
        err => {
          console.log('🔴 [HomeScreen] שגיאה בהאזנה לפרופיל:', err);
          setUserProfile(null);
        }
      );

    return () => unsubProfile();
  }, [getDriverStructure]);

  useEffect(() => {
    console.log('🔵 [HomeScreen] מתחיל האזנה ל-Firebase deliveries');

    const unsubscribe = firestore()
      .collection('deliveries')
      .where('status', 'in', ['pending', 'rescue_pending'])
      .onSnapshot(
        snapshot => {
          console.log('🟢 [HomeScreen] קיבלתי נתונים מ-Firebase:', snapshot.size, 'משלוחים');

const deliveriesList: Delivery[] = snapshot.docs.map(doc => {
  const data = doc.data();

return {
  id: doc.id,
  title: data.title || '',
  origin: data.origin || '',
  destination: data.destination || '',
  price: data.price || 0,
  date: data.date || '',
  weight: data.weight || '',
  packageType: data.packageType || 'אחר',
  description: data.description || '',
  createdBy: data.createdBy || '',
  createdByName: data.createdByName || '',
  status: data.status || 'pending',
  pickupLocation: data.pickupLocation ?? undefined,
  isRescue: Boolean(data.isRescue),
  createdAt: data.createdAt,

  originLatLng: data.originLatLng ?? undefined,
  destinationLatLng: data.destinationLatLng ?? undefined,

  originCoord: getCityCoordinates(data.origin),
  destinationCoord: getCityCoordinates(data.destination),
  images: Array.isArray(data.images) ? data.images : [],
  imageCount: typeof data.imageCount === 'number' ? data.imageCount : 0,

};

});

          setDeliveries(deliveriesList);
          setLoading(false);
          setRefreshing(false);

          console.log('🟢 [HomeScreen] עודכנו המשלוחים:', deliveriesList.length);
        },
        error => {
          console.error('🔴 [HomeScreen] שגיאה בהאזנה ל-Firebase deliveries:', error);
          setLoading(false);
          setRefreshing(false);
        }
      );

    return () => {
      console.log('🔵 [HomeScreen] מפסיק האזנה ל-Firebase deliveries');
      unsubscribe();
    };
  }, []);




  useEffect(() => {
    const unsubscribe = firestore()
      .collection('trips')
      .where('status', '==', 'active')
      .onSnapshot(
        snapshot => {
          const tripsList: Trip[] = snapshot.docs.map(doc => {
            const data = doc.data();
            return {
              id: doc.id,
              origin: data.origin || '',
              destination: data.destination || '',
              departureDate: data.departureDate || '',
              departureTime: data.departureTime || '',
              arrivalTime: data.arrivalTime || '',
              driverId: data.driverId || undefined,
              driverName: data.driverName || '',
              driverEmail: data.driverEmail || '',
              driverPhone: data.driverPhone || '',
              driverVehicleType: data.driverVehicleType || '',
              driverVehicleSubType: data.driverVehicleSubType || '',
              driverLicensePlate: data.driverLicensePlate || '',
              maxWeight: data.maxWeight || '',
              availableSpace: data.availableSpace || '',
              vehicleType: data.vehicleType || '',
              notes: data.notes || '',
              status: data.status || '',
              createdAt: data.createdAt,
              updatedAt: data.updatedAt,
            };
          });

          setTrips(tripsList);
          setLoading(false);
          setRefreshing(false);
        },
        error => {
          console.error('🔴 שגיאה בקריאת trips:', error);
          setLoading(false);
          setRefreshing(false);
        }
      );

    return () => unsubscribe();
  }, []);

  // Fetch driver rating for each trip (for sender "driver cards")
  useEffect(() => {
    const driverIds = [...new Set(trips.map((t) => t.driverId).filter(Boolean))] as string[];
    if (driverIds.length === 0) {
      setTripDriverRatings({});
      return;
    }
    let cancelled = false;
    const load = async () => {
      const next: Record<string, number> = {};
      await Promise.all(
        driverIds.map(async (id) => {
          try {
            const doc = await firestore().collection('profiles').doc(id).get();
            const data = doc.data();
            const avg = data?.ratingAverage;
            if (typeof avg === 'number' && !Number.isNaN(avg)) next[id] = avg;
          } catch (_) {}
        })
      );
      if (!cancelled) setTripDriverRatings((prev) => ({ ...prev, ...next }));
    };
    load();
    return () => { cancelled = true; };
  }, [trips]);

  const onRefresh = () => {
    setRefreshing(true);
    setTimeout(() => setRefreshing(false), 1000);
  };

  const filteredDeliveries = deliveries.filter(d => {
    const matchesSearch =
      d.title.toLowerCase().includes(searchText.toLowerCase()) ||
      d.origin.toLowerCase().includes(searchText.toLowerCase()) ||
      d.destination.toLowerCase().includes(searchText.toLowerCase());
    const matchesFilter = selectedFilter === 'הכל' || d.packageType === selectedFilter;
    return matchesSearch && matchesFilter;
  });

  const filteredDrivers = deliveries.filter(d => {
    const matchesSearch =
      d.title.toLowerCase().includes(searchText.toLowerCase()) ||
      d.origin.toLowerCase().includes(searchText.toLowerCase()) ||
      d.destination.toLowerCase().includes(searchText.toLowerCase());
    const matchesFilter = selectedFilter === 'הכל' || d.packageType === selectedFilter;
    return matchesSearch && matchesFilter;
  });

    useEffect(() => {
  const uids = Array.from(
    new Set(filteredDrivers.map(d => d.createdBy).filter(Boolean))
  ) as string[];

  const missing = uids.filter(uid => !profilePhotoByUid[uid]);
  if (missing.length === 0) return;

  let cancelled = false;

  (async () => {
    try {
      const chunks: string[][] = [];
      for (let i = 0; i < missing.length; i += 10) {
        chunks.push(missing.slice(i, i + 10));
      }

      const updates: Record<string, string> = {};

      for (const chunk of chunks) {
        const snap = await firestore()
          .collection('profiles')
          .where(firestore.FieldPath.documentId(), 'in', chunk)
          .get();

        snap.docs.forEach(doc => {
          const data = doc.data() as any;
          if (data?.photoURL) {
            updates[doc.id] = data.photoURL;
          }
        });
      }

      if (!cancelled && Object.keys(updates).length) {
        setProfilePhotoByUid(prev => ({ ...prev, ...updates }));
      }
    } catch (e) {
      console.log('Profile photo fetch error:', e);
    }
  })();

  return () => {
    cancelled = true;
  };
}, [filteredDrivers, profilePhotoByUid]);



  useEffect(() => {
    if (Platform.OS !== 'android') return;

    // מייצרים אייקון רק לנהגים שרואים במפה (filteredDrivers)
    const ids = filteredDrivers.map(d => d.id);

    ids.forEach(id => {
      if (markerIconById[id]) return;

      const ref = markerShotRefs.current[id];
      if (!ref) return;

      // נותנים רגע ל-layout להתייצב
      setTimeout(async () => {
        try {
          const uri = await (ref as any).capture?.();
          if (!uri) return;
          setMarkerIconById(prev => ({ ...prev, [id]: uri }));
        } catch (e) {
          // שקט. אם נכשל, זה ינסה שוב ברינדור הבא
        }
      }, 50);
    });
  }, [filteredDrivers, markerIconById]);


  // Continuous location tracking (watchPosition) with cleanup to avoid leaks
  useEffect(() => {
    let watchId: number | null = null;

    const startWatching = async () => {
      try {
        if (Platform.OS === 'android') {
          const granted = await PermissionsAndroid.request(
            PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION
          );
          if (granted !== PermissionsAndroid.RESULTS.GRANTED) return;
        }

        watchId = Geolocation.watchPosition(
          pos => {
            setUserLocation({
              latitude: pos.coords.latitude,
              longitude: pos.coords.longitude,
            });
          },
          err => console.log('Geo watch error', err),
          {
            enableHighAccuracy: false,
            distanceFilter: 10,
            interval: 10000,
            fastestInterval: 5000,
          }
        );
      } catch (error) {
        console.log('Location watch init error:', error);
      }
    };

    startWatching();

    return () => {
      if (watchId != null) {
        Geolocation.clearWatch(watchId);
      }
    };
  }, []);

  useEffect(() => {
    if (userLocation && mapRef.current) {
      mapRef.current.animateToRegion(
        {
          latitude: userLocation.latitude,
          longitude: userLocation.longitude,
          latitudeDelta: 0.04,
          longitudeDelta: 0.04,
        },
        400
      );
    }
  }, [userLocation]);

useEffect(() => {
    const u = auth().currentUser;
    if (u && userProfile?.role === 'sender') {
      const unsubscribe = firestore()
        .collection('deliveries')
        .where('createdBy', '==', u.uid)
        // הערה: אם orderBy גורם לשגיאה, צריך ליצור Index ב-Firebase
        .onSnapshot(snapshot => {
          if (snapshot) {
            const list = snapshot.docs.map(doc => ({
              id: doc.id,
              ...doc.data()
            })) as Delivery[];
            setMyDeliveries(list);
          }
        }, err => console.log('🔴 שגיאה בשליפת משלוחים שלי:', err));
      
      return () => unsubscribe();
    }
  }, [userProfile?.role]);

  const handleDeliveryPress = (deliveryId: string) => {
    navigation.navigate('DeliveryDetails', { deliveryId });
  };

  const openVerifyModal = () => {
    setVerifyCode('');
    setVerifyModalVisible(true);
  };

  const closeVerifyModal = () => {
    if (!verifyLoading) {
      setVerifyModalVisible(false);
      setVerifyCode('');
      setVerifySuccess(false);
    }
  };

  const verifyAndComplete = async () => {
    if (!activeDelivery || verifyCode.length !== 4 || verifyLoading) return;

    // השוואה קפדנית כמחרוזות (כולל אפסים מובילים)
    const expected = String(activeDelivery.deliveryCode ?? '').padStart(4, '0').trim();
    const entered = String(verifyCode).padStart(4, '0').trim();
    if (entered !== expected) {
      Alert.alert(
        'קוד לא תקין',
        'Invalid code. Please ask the receiver for the correct code.'
      );
      return;
    }

    setVerifyLoading(true);
    try {
      await firestore()
        .collection('deliveries')
        .doc(activeDelivery.id)
        .update({ status: 'completed' });

      // אנימציית הצלחה קצרה לפני סגירה
      setVerifySuccess(true);
      setTimeout(() => {
        setVerifyModalVisible(false);
        setVerifyCode('');
        setVerifySuccess(false);
        setActiveDelivery(null);
      }, 700);
    } catch (error: any) {
      // השארת המודאל פתוח והקלט קיים, כדי לאפשר נסיון חוזר
      Alert.alert('שגיאה', `לא הצלחנו לעדכן את הסטטוס: ${error.message || 'נסה שוב'}`);
    } finally {
      setVerifyLoading(false);
    }
  };

  useEffect(() => {
    if (verifyModalVisible && !verifySuccess) {
      const t = setTimeout(() => verifyInputRef.current?.focus(), 300);
      return () => clearTimeout(t);
    }
  }, [verifyModalVisible, verifySuccess]);

  const focusOnDelivery = (d: Delivery) => {
  const origin = d.originLatLng
    ? { latitude: d.originLatLng.lat, longitude: d.originLatLng.lng }
    : d.originCoord;

  const dest = d.destinationLatLng
    ? { latitude: d.destinationLatLng.lat, longitude: d.destinationLatLng.lng }
    : d.destinationCoord;

  if (origin && dest && mapRef.current) {
    mapRef.current.fitToCoordinates([origin, dest], {
      edgePadding: { top: 80, right: 80, bottom: 80, left: 80 },
      animated: true,
    });
  } else if (origin && mapRef.current) {
    mapRef.current.animateToRegion(
      { ...origin, latitudeDelta: 0.04, longitudeDelta: 0.04 },
      400
    );
  }
};


  const darkMapStyle = [
    { elementType: 'geometry', stylers: [{ color: '#1a1a1a' }] },
    { elementType: 'labels.icon', stylers: [{ visibility: 'off' }] },
    { elementType: 'labels.text.fill', stylers: [{ color: '#b3b3b3' }] },
    { elementType: 'labels.text.stroke', stylers: [{ color: '#1a1a1a' }] },
    { featureType: 'administrative', elementType: 'geometry', stylers: [{ color: '#2a2a2a' }] },
    {
      featureType: 'administrative.country',
      elementType: 'labels.text.fill',
      stylers: [{ color: '#00B3B3' }],
    },
    { featureType: 'poi', elementType: 'geometry', stylers: [{ color: '#242424' }] },
    { featureType: 'poi.park', elementType: 'geometry.fill', stylers: [{ color: '#1f3a37' }] },
    { featureType: 'road', elementType: 'geometry', stylers: [{ color: '#2b2b2b' }] },
    { featureType: 'road.arterial', elementType: 'geometry', stylers: [{ color: '#333333' }] },
    { featureType: 'road.highway', elementType: 'geometry', stylers: [{ color: '#3a3a3a' }] },
    { featureType: 'road.highway', elementType: 'geometry.stroke', stylers: [{ color: '#121212' }] },
    { featureType: 'road.local', elementType: 'geometry', stylers: [{ color: '#252525' }] },
    { featureType: 'transit.line', elementType: 'geometry', stylers: [{ color: '#2d2d2d' }] },
    { featureType: 'transit.station', elementType: 'geometry', stylers: [{ color: '#333333' }] },
    { featureType: 'water', elementType: 'geometry', stylers: [{ color: '#003f46' }] },
    { featureType: 'water', elementType: 'labels.text.fill', stylers: [{ color: '#0f436dff' }] },
    { featureType: 'poi.business', stylers: [{ visibility: 'off' }] },
    { featureType: 'road', elementType: 'geometry.stroke', stylers: [{ color: '#111111' }] },
    { featureType: 'road', elementType: 'labels.text.fill', stylers: [{ color: '#b3b3b3' }] },
    { featureType: 'transit', elementType: 'labels.icon', stylers: [{ visibility: 'off' }] },
  ];


  if (loading) {
    return (
      <View style={[styles.container, styles.centerContent]}>
        <ActivityIndicator size="large" color={COLORS.primary} />
        <Text style={styles.loadingText}>טוען משלוחים...</Text>
      </View>
    );
  }

  

  return (
    <View style={styles.container}>
<MapView
  ref={mapRef}
  style={StyleSheet.absoluteFillObject}
  provider={PROVIDER_GOOGLE}
  customMapStyle={darkMapStyle}
  initialRegion={{
    latitude: userLocation?.latitude ?? 31.4118,
    longitude: userLocation?.longitude ?? 35.0818,
    latitudeDelta: 2.5,
    longitudeDelta: 2.5,
  }}
  showsUserLocation={true}
>
  {/* משימה פעילה (Active Delivery Mode) */}
  {activeDelivery ? (
    <>
      {/* המרקר של היעד הנוכחי - משתנה דינמית בין איסוף למסירה */}
      <Marker
        key="active-target"
        coordinate={
          activeDelivery.status === 'in_progress'
            ? (activeDelivery.originLatLng ? { latitude: activeDelivery.originLatLng.lat, longitude: activeDelivery.originLatLng.lng } : activeDelivery.originCoord)
            : (activeDelivery.destinationLatLng ? { latitude: activeDelivery.destinationLatLng.lat, longitude: activeDelivery.destinationLatLng.lng } : activeDelivery.destinationCoord)
        }
        title={activeDelivery.status === 'in_progress' ? 'נווט לאיסוף החבילה' : 'נווט ליעד המסירה'}
        pinColor={activeDelivery.status === 'in_progress' ? COLORS.primary : 'green'}
      />
      
      {/* כאן השינוי: מחליפים את ה-Polyline ב-MapViewDirections */}
{userLocation && activeDelivery && (
        <MapViewDirections
          origin={{ latitude: userLocation.latitude, longitude: userLocation.longitude }}
          destination={
            activeDelivery.status === 'in_progress'
              ? (activeDelivery.originCoord || { latitude: activeDelivery.originLatLng.lat, longitude: activeDelivery.originLatLng.lng })
              : (activeDelivery.destinationCoord || { latitude: activeDelivery.destinationLatLng.lat, longitude: activeDelivery.destinationLatLng.lng })
          }
          apikey={GOOGLE_MAPS_APIKEY}
          strokeWidth={6}
          strokeColor={COLORS.primary}
          mode="DRIVING"
          onReady={(result) => {
            // מרחק בק\"מ ליעד (לאפשר לוגיקת קרבה)
            if (typeof result.distance === 'number') {
              setDistanceToTargetKm(result.distance);
            } else {
              setDistanceToTargetKm(null);
            }

            // זה גורם למפה להתמקד בדיוק על המסלול (נהג + יעד)
            mapRef.current?.fitToCoordinates(result.coordinates, {
              edgePadding: { top: 50, right: 50, bottom: 250, left: 50 },
              animated: true,
            });
          }}
        />
      )}
    </>
  ) : (
    /* מצב חיפוש רגיל (Browsing Mode) - הקוד הקיים שלך */
    <>
      {userProfile?.role === 'driver' ? (
        filteredDrivers.map(d => {
          const coord = d.originLatLng
            ? { latitude: d.originLatLng.lat, longitude: d.originLatLng.lng }
            : d.originCoord;

          if (!coord) return null;
          const iconUri = markerIconById[d.id];

          if (Platform.OS === 'android' && iconUri) {
            return (
              <Marker
                key={`pickup-${d.id}`}
                coordinate={coord}
                anchor={{ x: 0.5, y: 1 }}
                image={{ uri: iconUri }}
                onPress={() => {
                  focusOnDelivery(d);
                  handleDeliveryPress(d.id);
                }}
              />
            );
          }

          return (
            <Marker
              key={`pickup-${d.id}`}
              coordinate={coord}
              anchor={{ x: 0.5, y: 1 }}
              tracksViewChanges={trackMarkers}
              onPress={() => {
                focusOnDelivery(d);
                handleDeliveryPress(d.id);
              }}
            >
              <PricePin price={d.price} />
            </Marker>
          );
        })
      ) : (
        filteredDeliveries.map(d => (
          <React.Fragment key={d.id}>
            {d.originCoord && (
              <Marker
                coordinate={d.originCoord}
                title={d.title}
                description={`מ${d.origin} אל ${d.destination}`}
              />
            )}
            {d.destinationCoord && (
              <Marker
                coordinate={d.destinationCoord}
                pinColor="green"
                title={`${d.title} - יעד`}
                description={d.destination}
              />
            )}
            {d.originCoord && d.destinationCoord && (
              <Polyline
                coordinates={[d.originCoord, d.destinationCoord]}
                strokeWidth={4}
                strokeColor={COLORS.primary}
              />
            )}
          </React.Fragment>
        ))
      )}
    </>
  )}
</MapView>
{/* offscreen renderer: מייצר PNG markers לאנדרואיד */}
{Platform.OS === 'android' && userProfile?.role === 'driver' && (
  <View pointerEvents="none" style={styles.offscreenMarkerFactory}>
    {filteredDrivers.map(d => (
      <ViewShot
        key={`shot-${d.id}`}
        ref={r => {
          markerShotRefs.current[d.id] = r;
        }}
        options={{
          format: 'png',
          quality: 1,
          result: 'tmpfile',
          width: 180,
          height: 110,
        }}
      >
        <PricePin price={d.price} />
      </ViewShot>
    ))}
  </View>
)}

<View style={styles.overlay}>
        {/* Header - משתנה לפי סוג המשתמש */}
        <View style={styles.header}>
          <Text style={styles.headerTitle}>Idelivery</Text>
        </View>

        <View style={styles.bottomContainer}>
          
          {/* --- ממשק מוביל (Driver) --- */}
          {userProfile?.role === 'driver' && (
            <View style={styles.driverSectionWrap}>
              <Text style={styles.sectionTitle}>המשימות הפעילות שלי</Text>
              <ScrollView
                horizontal
                style={styles.filtersContainer}
                showsHorizontalScrollIndicator={false}
              >
                {myActiveTasks.length > 0 ? (
                  myActiveTasks.map((task) => (
                    <TouchableOpacity
                      key={task.id}
                      style={styles.activeTaskCard}
                      onPress={() => navigation.navigate('ActiveDelivery', { deliveryId: task.id })}
                    >
                      <Text style={styles.activeTaskTitle} numberOfLines={1}>
                        {task.title || 'משימה פעילה'}
                      </Text>
                      <Text style={styles.activeTaskRoute} numberOfLines={1}>
                        {task.origin} ← {task.destination}
                      </Text>
                      <Text style={styles.activeTaskPrice}>₪{task.price}</Text>
                    </TouchableOpacity>
                  ))
                ) : (
                  <View style={styles.emptyContainer}>
                    <Text style={styles.emptyText}>אין לך משימות פעילות כרגע</Text>
                  </View>
                )}
              </ScrollView>

              <Text style={styles.sectionTitle}>משלוחים זמינים</Text>
              <ScrollView
                horizontal
                style={[styles.filtersContainer]}
                showsHorizontalScrollIndicator={false}
                refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
              >
                {filteredDrivers.length > 0 ? (
                  filteredDrivers.map(d => (
<TouchableOpacity
  key={d.id}
  style={[styles.rideCard, d.status === 'rescue_pending' && styles.rideCardRescue]}
  activeOpacity={0.9}
  onPress={() => {
    handleDeliveryPress(d.id);
    focusOnDelivery(d);
  }}
>
  <View style={styles.rideImageWrap}>
<Image
  source={d.images?.[0] ? { uri: d.images[0] } : undefined}
  style={styles.rideImage}
  resizeMode="cover"   
/>

  </View>

  <View style={styles.rideBody}>
    {d.status === 'rescue_pending' && (
      <View style={styles.rescueBadge}>
        <Text style={styles.rescueBadgeText}>RESCUE MISSION ⚠️</Text>
      </View>
    )}
    <Text style={styles.rideTitle} numberOfLines={1}>{d.title}</Text>
    <Text style={styles.rideSubtitle} numberOfLines={1}>
      {d.packageType}
    </Text>
    {d.status === 'rescue_pending' && userLocation && d.pickupLocation?.lat && d.pickupLocation?.lng && (
      <Text style={styles.rescueDistanceText}>
        מרחק לנקודת חילוץ:{' '}
        {getHaversineKm(
          userLocation.latitude,
          userLocation.longitude,
          d.pickupLocation.lat,
          d.pickupLocation.lng,
        ).toFixed(1)}
        {' '}ק"מ
      </Text>
    )}

    <View style={styles.rideFooterRow}>
      <Text style={styles.rideMetaLeft} numberOfLines={1}>
        {d.weight ? `${d.weight}kg` : ''}
      </Text>
      <Text style={styles.rideMetaRight} numberOfLines={1}>
        ₪{d.price}
      </Text>
    </View>
  </View>
</TouchableOpacity>


                  ))
                ) : (
                  <View style={styles.emptyContainer}>
                    <Text style={styles.emptyText}>
                      {deliveries.length === 0
                        ? '🎉 אין משלוחים זמינים כרגע'
                        : 'לא נמצאו משלוחים מתאימים'}
                    </Text>
                  </View>
                )}
              </ScrollView>
            </View>
          )}

          {/* --- ממשק משלח (Sender) --- */}
{/* --- ממשק משלח (Sender) --- */}
{userProfile?.role === 'sender' && (
            <View style={{ flex: 1 }}>
              

              {/* חלק 2: חיפוש נהגים זמינים (הקוד הקיים שלך) */}
              <Text style={styles.sectionTitle}>נהגים פנויים בדרך:</Text>
              <ScrollView
                horizontal
                style={[styles.filtersContainer]}
                showsHorizontalScrollIndicator={false}
                refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
              >
                {trips.length > 0 ? (
                  trips.map(t => (
                    <TouchableOpacity
                      key={t.id}
                      style={styles.Card}
                      onPress={() =>
                        focusOnDelivery({
                          id: t.id,
                          title: `${t.origin} → ${t.destination}`,
                          origin: t.origin,
                          destination: t.destination,
                          originCoord: getCityCoordinates(t.origin),
                          destinationCoord: getCityCoordinates(t.destination),
                          price: 0,
                          date: t.departureDate,
                          weight: t.maxWeight,
                          packageType: t.vehicleType,
                        })
                      }
                    >
                      <View style={styles.cardHeader}>
                        <Text style={styles.deliveryTitle}>{t.origin} → {t.destination}</Text>
                        <Text style={styles.deliveryPrice}>{t.departureTime}</Text>
                      </View>
                      <View style={styles.routeContainer}>
                        <Text style={styles.routeText}>
                          {t.driverVehicleSubType} • {t.availableSpace} מקומות
                        </Text>
                      </View>
                      <View style={styles.cardFooter}>
                        <View style={styles.detailsContainer}>
                          <Text style={styles.detailText}>
                          נהג: {t.driverName}
                          {t.driverId && typeof tripDriverRatings[t.driverId] === 'number'
                            ? ` · ${tripDriverRatings[t.driverId].toFixed(1)} ★`
                            : ''}
                        </Text>
                          <Text style={styles.detailText}>תאריך: {t.departureDate}</Text>
                        </View>
                        <View style={styles.typeTag}>
                          <Text style={styles.typeTagText}>{t.vehicleType}</Text>
                        </View>
                      </View>
                    </TouchableOpacity>
                  ))
                ) : (
                  <View style={styles.emptyContainer}>
                    <Text style={styles.emptyText}>אין  נסיעות פעילות</Text>
                  </View>
                )}
              </ScrollView>
            </View>
          )}

{activeDelivery && (
  <View style={styles.activeDeliveryOverlay}>
    <View style={styles.headerRow}>
      <Text style={styles.stepTitle}>
        {activeDelivery.status === 'in_progress' ? 'איסוף חבילה' : 'מסירת חבילה'}
      </Text>
      <View style={styles.priceBadge}>
        <Text style={styles.priceText}>₪{activeDelivery.price}</Text>
      </View>
    </View>

    <Text style={styles.targetAddress} numberOfLines={2}>
      {activeDelivery.status === 'in_progress' ? activeDelivery.origin : activeDelivery.destination}
    </Text>

    <View style={styles.actionButtons}>
      <TouchableOpacity
        style={confirmActionLoading ? [styles.primaryAction, styles.primaryActionDisabled] : styles.primaryAction}
        onPress={async () => {
          if (!activeDelivery) return;
          const currentId = activeDelivery.id;
          const currentStatus = activeDelivery.status;

          if (currentStatus === 'picked_up') {
            if (!activeDelivery.deliveryCode || activeDelivery.deliveryCode.length !== 4) {
              Alert.alert(
                'אין קוד אימות',
                'למשלוח זה לא הוגדר קוד אימות. יש לבקש מהשולח לשלוח את הקוד למקבל.'
              );
              return;
            }
            openVerifyModal();
            return;
          }

          // שלב "הגעתי לאיסוף" זמין רק כאשר הנהג קרוב לנקודת האיסוף (MapViewDirections או Haversine fallback)
          if (currentStatus === 'in_progress') {
            const targetCoord =
              activeDelivery.originCoord ||
              (activeDelivery.originLatLng && {
                latitude: activeDelivery.originLatLng.lat,
                longitude: activeDelivery.originLatLng.lng,
              });
            const distKm =
              distanceToTargetKm ??
              (userLocation && targetCoord
                ? getHaversineKm(
                    userLocation.latitude,
                    userLocation.longitude,
                    targetCoord.latitude,
                    targetCoord.longitude
                  )
                : null);
            if (distKm == null || distKm >= 0.5) {
              Alert.alert('עדיין בדרך', 'כדי לאשר איסוף, התקרב לנקודת האיסוף (פחות מ-500 מטר).');
              return;
            }
          }

          const nextStatus = 'picked_up';
          setConfirmActionLoading(true);
          try {
            await firestore()
              .collection('deliveries')
              .doc(currentId)
              .update({ status: nextStatus });
            setActiveDelivery({ ...activeDelivery, status: nextStatus });
          } catch (error: any) {
            console.error('Firestore Update Failed:', error.message);
            const doc = await firestore().collection('deliveries').doc(currentId).get();
            if (doc.exists) {
              setActiveDelivery({ id: doc.id, ...doc.data() } as Delivery);
            }
            Alert.alert('שגיאה', `לא הצלחנו לעדכן את הסטטוס: ${error.message}`);
          } finally {
            setConfirmActionLoading(false);
          }
        }}
        disabled={confirmActionLoading}
      >
        {confirmActionLoading ? (
          <ActivityIndicator size="small" color="white" />
        ) : (
          <Text style={styles.actionText}>
            {activeDelivery.status === 'in_progress' ? 'אישרתי איסוף' : 'אישרתי מסירה'}
          </Text>
        )}
      </TouchableOpacity>
      
      <TouchableOpacity style={styles.secondaryAction} onPress={() => Linking.openURL(`tel:${activeDelivery.createdByPhone}`)}>
        <Icon name="phone" size={24} color="white" />
      </TouchableOpacity>
    </View>
  </View>
)}

          {/* Verify Delivery Modal (driver OTP) */}
          <Modal
            visible={verifyModalVisible}
            transparent
            animationType="fade"
            onRequestClose={closeVerifyModal}
          >
            <View style={styles.verifyModalOverlay}>
              <View style={styles.verifyModalContent}>
                {verifySuccess ? (
                  <>
                    <Icon name="check-circle-outline" size={56} color="#4CAF50" style={{ alignSelf: 'center', marginBottom: SPACING.lg }} />
                    <Text style={styles.verifyModalTitle}>המשלוח הושלם</Text>
                    <Text style={styles.verifyModalHint}>הקוד אושר בהצלחה. ניתן לסגור את המסך.</Text>
                  </>
                ) : (
                  <>
                    <Text style={styles.verifyModalTitle}>Verify Delivery</Text>
                    <Text style={styles.verifyModalHint}>הזן את הקוד בן 4 הספרות שקיבלת מהמקבל</Text>
                    <TextInput
                      ref={verifyInputRef}
                      style={styles.verifyModalInput}
                      value={verifyCode}
                      onChangeText={(t) => setVerifyCode(t.replace(/\D/g, '').slice(0, 4))}
                      placeholder="0000"
                      placeholderTextColor={COLORS.textSecondary}
                      keyboardType="number-pad"
                      maxLength={4}
                      editable={!verifyLoading}
                      textAlign="center"
                    />
                    <TouchableOpacity
                      style={[
                        styles.verifyModalButton,
                        (verifyCode.length !== 4 || verifyLoading) && styles.verifyModalButtonDisabled,
                      ]}
                      onPress={verifyAndComplete}
                      disabled={verifyCode.length !== 4 || verifyLoading}
                    >
                      {verifyLoading ? (
                        <ActivityIndicator size="small" color="#fff" />
                      ) : (
                        <Text style={styles.verifyModalButtonText}>Verify & Complete</Text>
                      )}
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={styles.verifyModalCancel}
                      onPress={closeVerifyModal}
                      disabled={verifyLoading}
                    >
                      <Text style={styles.verifyModalCancelText}>Cancel</Text>
                    </TouchableOpacity>
                  </>
                )}
              </View>
            </View>
          </Modal>

          {/* --- ממשק מקבל (Receiver) - UX חדש ומקצועי --- */}
          {userProfile?.role === 'receiver' && (
            <View style={styles.receiverContainer}>
              <View style={styles.receiverCard}>
                <View style={styles.receiverStatusBadge}>
                  <Text style={styles.statusBadgeText}>בדרך אליך</Text>
                </View>
                
                <Text style={styles.receiverWelcome}>המשלוח שלך כמעט כאן! 🎁</Text>
                <Text style={styles.receiverSubtitle}>
                  הנהג נמצא כרגע בדרכו. תוכל לאשר את הקבלה ברגע שהחבילה תגיע.
                </Text>

                <TouchableOpacity 
                  style={styles.confirmReceiptButton}
                  activeOpacity={0.8}
                  onPress={() => {
                    Alert.alert(
                      'אישור קבלת משלוח',
                      'האם אתה מאשר שקיבלת את החבילה במצב תקין?',
                      [
                        { text: 'ביטול', style: 'cancel' },
                        { 
                          text: 'כן, קיבלתי!', 
                          onPress: () => {
                            // כאן תבוא הפעולה של עדכון הסטטוס ב-Firebase
                            Alert.alert('תודה!', 'המשלוח עודכן כנמסר בהצלחה.');
                          } 
                        }
                      ]
                    );
                  }}
                >
                  <Text style={styles.confirmButtonText}>אישור קבלת משלוח ✅</Text>
                </TouchableOpacity>
              </View>

              <Text style={styles.sectionTitle}>פרטי המשלוח:</Text>
              <View style={styles.miniDeliveryCard}>
                <Text style={styles.miniCardTitle}>חבילה משפחתית - רהיטים</Text>
                <Text style={styles.miniCardDetail}>מוביל: יאגור סטפינסקי</Text>
                <Text style={styles.miniCardDetail}>זמן הגעה משוער: 14:30</Text>
              </View>
            </View>
          )}

        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.background,
  },

  centerContent: {
    alignItems: 'center',
    justifyContent: 'center',
  },

  loadingText: {
    marginTop: SPACING.xl,
    ...TYPO.body,
    color: COLORS.textSecondary,
  },

  overlay: {
    bottom: 0,
    left: 0,
    right: 0,
    height: '100%',
    backgroundColor: 'transparent',
  },

  bottomContainer: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    height: '30%',
    backgroundColor: 'transparent',
  },

  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: SPACING.xl,
    paddingTop: 50, // סטטוס בר
    backgroundColor: 'transparent',
    elevation: SHADOW.elevation.sm,
  },

  headerTitle: {
    ...TYPO.h1,
    color: COLORS.textPrimary,
  },

  createButton: {
    backgroundColor: COLORS.secondary,
    paddingHorizontal: SPACING.lg,
    paddingVertical: SPACING.sm,
    borderRadius: RADIUS.sm,
  },

  createButtonText: {
    ...TYPO.smBold,
    color: COLORS.textPrimary,
  },

  searchContainer: {
    padding: SPACING.xl,
  },

  searchInput: {
    ...COMPONENTS.input,
    ...TYPO.body,
    backgroundColor: 'rgba(255, 255, 255, 0.95)',
    textAlign: 'right',

    // iOS
    ...SHADOW.soft,
    // Android
    elevation: SHADOW.elevation.sm,
  },

  filtersContainer: {
    paddingHorizontal: SPACING.xl,
    marginBottom: SPACING.md,
  },

  filterButton: {
    ...COMPONENTS.pill,
    marginRight: SPACING.md,
    backgroundColor: 'rgba(255, 255, 255, 0.95)',
    borderWidth: 1,
    borderColor: 'rgba(0, 0, 0, 0.1)',

    ...SHADOW.soft,
    elevation: 1,
  },

  selectedFilterButton: {
    backgroundColor: COLORS.primary,
    borderColor: COLORS.primary,
  },

  filterButtonText: {
    ...TYPO.sm,
    color: COLORS.textSecondary,
  },

  selectedFilterButtonText: {
    color: COLORS.textPrimary,
    fontWeight: '800',
  },

  deliveriesContainer: {
    flex: 1,
    paddingHorizontal: SPACING.xl,
  },


card: {
  backgroundColor: COLORS.cardBackground,
  borderRadius: RADIUS.xl,
  borderWidth: 1,
  borderColor: COLORS.border,
  overflow: 'hidden',

  width: 210,        // היה 240
  minHeight: 260,    // היה 300

  ...SHADOW.soft,
  elevation: SHADOW.elevation.md,

  marginRight: SPACING.md, // היה lg
  marginBottom: SPACING.md,
},






title: {
  fontSize: 16,
  fontWeight: '800',
  color: COLORS.textPrimary,
},

subText: {
  marginTop: 4,
  fontSize: 13,
  color: 'rgba(0,0,0,0.65)',
},

metaRow: {
  marginTop: SPACING.sm,
  flexDirection: 'row',
  justifyContent: 'space-between',
  gap: SPACING.md,
},

metaText: {
  fontSize: 12,
  color: 'rgba(0,0,0,0.7)',
},

footerRow: {
  marginTop: SPACING.md,
  flexDirection: 'row',
  alignItems: 'center',
  justifyContent: 'space-between',
},

priceText: {
  fontSize: 14,
  fontWeight: '800',
  color: '#111',
},

badge: {
  position: 'absolute',
  top: SPACING.sm,
  left: SPACING.sm,
  backgroundColor: 'rgba(255,255,255,0.95)',
  paddingHorizontal: SPACING.md,
  paddingVertical: 6,
  borderRadius: RADIUS.pill,
},

badgeText: {
  fontSize: 12,
  fontWeight: '700',
  color: '#111',
},

actions: {
  position: 'absolute',
  top: SPACING.sm,
  right: SPACING.sm,
  flexDirection: 'row',
  gap: SPACING.sm,
},

actionBtn: {
  width: 34,
  height: 34,
  borderRadius: RADIUS.pill,
  backgroundColor: 'rgba(255,255,255,0.95)',
  alignItems: 'center',
  justifyContent: 'center',
},

actionIcon: {
  fontSize: 16,
  color: '#111',
},

dots: {
  position: 'absolute',
  bottom: SPACING.sm,
  alignSelf: 'center',
  flexDirection: 'row',
  gap: 6,
  backgroundColor: 'rgba(0,0,0,0.25)',
  paddingHorizontal: SPACING.sm,
  paddingVertical: 6,
  borderRadius: RADIUS.pill,
},

dot: {
  width: 6,
  height: 6,
  borderRadius: 3,
  backgroundColor: 'rgba(255,255,255,0.55)',
},

dotActive: {
  backgroundColor: 'rgba(255,255,255,0.95)',
},


  Card: {
    ...COMPONENTS.card,

    // iOS
    ...SHADOW.soft,
    // Android
    elevation: SHADOW.elevation.md,

    marginBottom: SPACING.md,
    marginRight: SPACING.lg,
    width: 200,
  },

  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: SPACING.md,
  },

  deliveryTitle: {
    ...TYPO.bodyBold,
    color: COLORS.textPrimary,
    flex: 1,
    textAlign: 'right',
  },

  deliveryPrice: {
    ...TYPO.h3,
    color: COLORS.success,
  },

  routeContainer: {
    marginBottom: SPACING.md,
  },

  routeText: {
    ...TYPO.sm,
    color: COLORS.primary,
    textAlign: 'right',
  },

  cardFooter: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },

  detailsContainer: {
    flex: 1,
  },

  detailText: {
    ...TYPO.xs,
    color: COLORS.textSecondary,
    textAlign: 'right',
  },

  typeTag: {
    ...COMPONENTS.pill,
    backgroundColor: COLORS.accent,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.xs,
    borderRadius: RADIUS.xs, // תגית יותר "מרובעת" מפיל
  },

  typeTagText: {
    ...TYPO.xsBold,
    color: COLORS.textPrimary,
  },

  emptyContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingTop: SPACING.huge,
    minWidth: 300,
  },

  emptyText: {
    ...TYPO.body,
    color: COLORS.textSecondary,
    textAlign: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.9)',
    padding: SPACING.xl,
    borderRadius: RADIUS.md,
  },

  // --- Receiver ---

  receiverContainer: {
    padding: SPACING.lg,
    width: '100%',
  },

  receiverCard: {
    ...COMPONENTS.card,
    alignItems: 'center',

    // iOS
    ...SHADOW.strong,
    // Android
    elevation: SHADOW.elevation.xl,

    marginBottom: SPACING.xl,
  },

  receiverStatusBadge: {
    ...COMPONENTS.pill,
    backgroundColor: 'rgba(0, 153, 204, 0.18)', // info tint
    marginBottom: SPACING.md,
    alignSelf: 'center',
  },

  statusBadgeText: {
    ...TYPO.xsBold,
    color: COLORS.info,
    textAlign: 'center',
  },

  receiverWelcome: {
    ...TYPO.h2,
    color: COLORS.textPrimary,
    marginBottom: SPACING.sm,
    textAlign: 'center',
  },

  receiverSubtitle: {
    ...TYPO.sm,
    color: COLORS.textSecondary,
    textAlign: 'center',
    marginBottom: SPACING.xl,
    paddingHorizontal: SPACING.md,
  },

  confirmReceiptButton: {
    ...COMPONENTS.button,
    backgroundColor: COLORS.success,
    width: '100%',

    // iOS
    ...SHADOW.soft,
    // Android
    elevation: SHADOW.elevation.md,
  } as ViewStyle,

  confirmButtonText: {
    ...TYPO.bodyBold,
    color: COLORS.textPrimary,
  },

  sectionTitle: {
    ...TYPO.bodyBold,
    color: COLORS.textPrimary,
    marginBottom: SPACING.md,
    textAlign: 'right',
    textShadowColor: 'rgba(0, 0, 0, 0.75)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 3,
  },

  miniDeliveryCard: {
    backgroundColor: 'rgba(255, 255, 255, 0.95)',
    borderRadius: RADIUS.xl,
    padding: SPACING.lg,
    width: '100%',

    ...SHADOW.soft,
    elevation: SHADOW.elevation.sm,
  },

  miniCardTitle: {
    ...TYPO.smBold,
    color: COLORS.textPrimary,
    textAlign: 'right',
    marginBottom: SPACING.xs,
  },

  miniCardDetail: {
    ...TYPO.xs,
    color: COLORS.textSecondary,
    textAlign: 'right',
    marginTop: SPACING.xs,
  },

  myDeliveryCard: {
    backgroundColor: 'rgba(255, 255, 255, 0.95)',
    borderRadius: RADIUS.xl,
    padding: SPACING.md,
    width: 210,
    marginRight: SPACING.md,

    ...SHADOW.soft,
    elevation: SHADOW.elevation.md,

    height: 100,
    justifyContent: 'space-between',
  },

  statusTag: {
    paddingHorizontal: SPACING.sm,
    paddingVertical: SPACING.xs,
    borderRadius: RADIUS.sm,
  },

  statusTagText: {
    ...TYPO.xsBold,
    color: COLORS.textPrimary,
  },

  routeTextSmall: {
    fontSize: 11, // טקסט קטן במיוחד רק פה
    lineHeight: 14,
    color: COLORS.textSecondary,
    textAlign: 'right',
    marginVertical: SPACING.xs,
    fontWeight: '500',
  },

  detailTextSmall: {
    ...TYPO.xs,
    color: COLORS.primary,
    textAlign: 'left',
    fontWeight: '600',
  },

  emptyMiniCard: {
    backgroundColor: 'rgba(255,255,255,0.2)',
    borderRadius: RADIUS.xl,
    padding: SPACING.xl,
    width: 210,
    height: 100,
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: COLORS.textPrimary,
    borderStyle: 'dashed',
  },

  emptyTextSmall: {
    ...TYPO.xs,
    color: COLORS.textPrimary,
  },

  // --- Android marker PNG factory ---

  offscreenMarkerFactory: {
    position: 'absolute',
    left: -2000,
    top: -2000,
    opacity: 0,
  },

  // --- Price Pin (for Marker) ---

  pricePinWrap: {
    backgroundColor: 'transparent',
    alignItems: 'center',
    justifyContent: 'center',
  },

  pricePinBubble: {
    backgroundColor: COLORS.primary,
    borderRadius: RADIUS.pill,

    paddingHorizontal: SPACING.xxl,
    paddingVertical: SPACING.lg,
    minWidth: 110,

    alignItems: 'center',
    justifyContent: 'center',

    borderWidth: 1,
    borderColor: 'rgba(0,0,0,0.10)',

    // חשוב ל-Android marker bitmap
    overflow: 'visible',
  },

  pricePinText: {
    ...TYPO.h2,
    color: COLORS.textPrimary,
    includeFontPadding: false,
    textAlign: 'center',
  },

  pricePinTailWrap: {
    height: 12,
    alignItems: 'center',
    justifyContent: 'flex-start',
  },

  pricePinTail: {
    width: 18,
    height: 18,
    backgroundColor: COLORS.primary,
    transform: [{ rotate: '45deg' }],
    marginTop: -7,

    borderRightWidth: 1,
    borderBottomWidth: 1,
    borderColor: COLORS.borderColor,
  },



rideCard: {
  width: 150,
  borderRadius: 18,
  backgroundColor: '#fff',
  overflow: 'hidden',
  // minHeight: 200,   // 👈 תבטל או תרד ל-170 אם אתה חייב

  ...SHADOW.soft,
  elevation: SHADOW.elevation.md,
  marginRight: SPACING.md,
},
rideCardRescue: {
  borderWidth: 2,
  borderColor: '#D9534F',
  backgroundColor: '#FFF5F5',
},


rideImageWrap: {
  width: '100%',
  aspectRatio: 4 / 3,     // 👈 אחידות
  backgroundColor: '#f2f2f2',
},


rideImage: {
  width: '100%',
  height: '100%',
},

rideBody: {
  paddingHorizontal: SPACING.md,
  paddingBottom: SPACING.md,
  paddingTop: 6,
  
},

rideTitle: {
  fontSize: 14,
  fontWeight: '800',
  color: '#111',
      textAlign: 'right',

},

rideSubtitle: {
  marginTop: 2,
  fontSize: 12,
  color: 'rgba(0,0,0,0.6)',
      textAlign: 'right',

},
rescueBadge: {
  alignSelf: 'flex-start',
  backgroundColor: '#D9534F',
  paddingHorizontal: 8,
  paddingVertical: 4,
  borderRadius: 8,
  marginBottom: 6,
},
rescueBadgeText: {
  color: '#fff',
  fontSize: 10,
  fontWeight: '800',
},
rescueDistanceText: {
  fontSize: 12,
  color: '#B04545',
  fontWeight: '700',
  textAlign: 'right',
  marginTop: 4,
},
  driverSectionWrap: {
    flex: 1,
  },
  activeTaskCard: {
    width: 180,
    borderRadius: 14,
    backgroundColor: '#EAF8EF',
    borderWidth: 1,
    borderColor: '#B7E6C6',
    padding: SPACING.md,
    marginRight: SPACING.md,
  },
  activeTaskTitle: {
    fontSize: 13,
    fontWeight: '800',
    color: '#1E7A3E',
    textAlign: 'right',
  },
  activeTaskRoute: {
    marginTop: 4,
    fontSize: 12,
    color: COLORS.textSecondary,
    textAlign: 'right',
  },
  activeTaskPrice: {
    marginTop: 8,
    fontSize: 14,
    fontWeight: '800',
    color: COLORS.textPrimary,
    textAlign: 'left',
  },

rideFooterRow: {
  marginTop: SPACING.sm,
  flexDirection: 'row',
  justifyContent: 'space-between',
  alignItems: 'center',
},

rideMetaLeft: {
  fontSize: 12,
  color: '#111',
  fontWeight: '700',
},

rideMetaRight: {
  fontSize: 12,
  color: '#111',
  fontWeight: '800',
},




activeDeliveryOverlay: {
    position: 'absolute',
    bottom: Platform.OS === 'ios' ? 110 : 90, // ממוקם מעל ה-Tab Bar
    left: SPACING.lg,
    right: SPACING.lg,
    backgroundColor: 'white',
    borderRadius: 24,
    padding: 20,
    zIndex: 1000,
    // צל בסגנון Uber שנותן תחושת עומק
    ...SHADOW.large, 
    elevation: 12,
  },
  headerRow: {
    flexDirection: 'row-reverse',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  stepTitle: {
    fontSize: 14,
    fontWeight: 'bold',
    color: COLORS.textSecondary,
    textAlign: 'right',
  },
  priceBadge: {
    backgroundColor: '#F0F9F4',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 8,
  },

  targetAddress: {
    fontSize: 18,
    fontWeight: 'bold',
    color: COLORS.textPrimary,
    textAlign: 'right',
    marginBottom: 20,
    lineHeight: 24,
  },
  actionButtons: {
    flexDirection: 'row-reverse',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  primaryAction: {
    backgroundColor: COLORS.primary,
    flex: 0.8, // לוקח את רוב הרוחב
    paddingVertical: 15,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryActionDisabled: {
    opacity: 0.7,
  },
  actionText: {
    color: 'white',
    fontSize: 16,
    fontWeight: 'bold',
  },
  secondaryAction: {
    backgroundColor: '#333',
    width: 50,
    height: 50,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },

  verifyModalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: SPACING.xl,
  },
  verifyModalContent: {
    backgroundColor: COLORS.cardBackground,
    borderRadius: RADIUS.xl,
    padding: SPACING.xxl,
    width: '100%',
    maxWidth: 340,
  },
  verifyModalTitle: {
    fontSize: 20,
    fontWeight: '800',
    color: COLORS.textPrimary,
    textAlign: 'center',
    marginBottom: SPACING.sm,
  },
  verifyModalHint: {
    fontSize: 14,
    color: COLORS.textSecondary,
    textAlign: 'center',
    marginBottom: SPACING.lg,
  },
  verifyModalInput: {
    backgroundColor: COLORS.background,
    borderRadius: RADIUS.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    paddingVertical: SPACING.lg,
    paddingHorizontal: SPACING.xl,
    fontSize: 24,
    fontWeight: '700',
    color: COLORS.textPrimary,
    marginBottom: SPACING.xl,
  },
  verifyModalButton: {
    backgroundColor: COLORS.primary,
    borderRadius: RADIUS.lg,
    paddingVertical: 14,
    alignItems: 'center',
    marginBottom: SPACING.md,
  },
  verifyModalButtonDisabled: {
    opacity: 0.5,
  },
  verifyModalButtonText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '800',
  },
  verifyModalCancel: {
    alignItems: 'center',
    paddingVertical: SPACING.sm,
  },
  verifyModalCancelText: {
    fontSize: 16,
    color: COLORS.textSecondary,
    fontWeight: '600',
  },
});

export default HomeScreen;
