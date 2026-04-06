// src/screens/HomeScreen.tsx
import React, { useEffect, useRef, useState, useCallback, useMemo } from 'react';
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
  Animated,
  Dimensions,
  ViewStyle,
} from 'react-native';
import MapView, { Marker, PROVIDER_GOOGLE, Callout, Region } from 'react-native-maps';
import Geolocation from 'react-native-geolocation-service';
import { useRoute, useNavigation, RouteProp } from '@react-navigation/native';
import { BottomTabNavigationProp } from '@react-navigation/bottom-tabs';
import { HomeScreenNavigationProp, TabParamList } from '../types/navigation';
import { COLORS, SPACING, RADIUS, TYPO, SHADOW, COMPONENTS } from '../constants/Colors';
import auth, { FirebaseAuthTypes } from '@react-native-firebase/auth';
import { Image } from 'react-native';
import ViewShot from 'react-native-view-shot';
import firestore from '@react-native-firebase/firestore';
import MapViewDirections from 'react-native-maps-directions';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import { sendPushNotification } from '../services/sendPushNotification';
import { getExpectedPinDigits } from '../utils/deliveryCode';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { bestRouteMatchScoreKm, RoutePoints } from '../utils/matching';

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
  departureTime?: string;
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
  verificationPin?: string;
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
  createdAt?: any;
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
  approvedSenderId?: string;
  originLatLng?: {
    lat: number;
    lng: number;
  };
  destinationLatLng?: {
    lat: number;
    lng: number;
  };
  createdAt?: any;
  updatedAt?: any;
}
    const GOOGLE_MAPS_APIKEY = 'AIzaSyCorfiUip5R-_wv9yk8X42hn3P2QW4kn3I';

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

/** יעד ניווט לנהג: איסוף עד picked_up, אחר כך מסירה */
const getDriverRouteDestination = (d: Delivery): { latitude: number; longitude: number } | null => {
  if (d.status === 'picked_up') {
    if (d.destinationCoord) return { ...d.destinationCoord };
    if (d.destinationLatLng) {
      return { latitude: d.destinationLatLng.lat, longitude: d.destinationLatLng.lng };
    }
    return null;
  }
  if (d.originCoord) return { ...d.originCoord };
  if (d.originLatLng) {
    return { latitude: d.originLatLng.lat, longitude: d.originLatLng.lng };
  }
  return null;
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
  const route = useRoute<RouteProp<TabParamList, 'HomeTab'>>();
  const tabNavigation = useNavigation<BottomTabNavigationProp<TabParamList>>();
  const mapRef = useRef<MapView>(null);
  const [mapRegion, setMapRegion] = useState<Region | null>(null);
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

  const markerShotRefs = useRef<Record<string, ViewShot | null>>({});
  const [markerIconById, setMarkerIconById] = useState<Record<string, string>>({});
  const tripMarkerShotRefs = useRef<Record<string, ViewShot | null>>({});
  const [tripMarkerIconById, setTripMarkerIconById] = useState<Record<string, string>>({});
  const [profilePhotoByUid, setProfilePhotoByUid] = useState<Record<string, string>>({});
  const senderTripsScrollRef = useRef<ScrollView>(null);
  const driverCardsScrollRef = useRef<ScrollView>(null);
  const [highlightedTripId, setHighlightedTripId] = useState<string | null>(null);
  const tripCardPulse = useRef(new Animated.Value(1)).current;
  /** All deliveries assigned to this driver (מאושר / בביצוע / בדרך למסירה) */
  const [assignedDeliveries, setAssignedDeliveries] = useState<Delivery[]>([]);
  const [selectedAssignedId, setSelectedAssignedId] = useState<string | null>(null);
  const assignedCountPrevRef = useRef(0);

  const sheetDetailHeight = useRef(new Animated.Value(0)).current;
  const [jobSheetExpanded, setJobSheetExpanded] = useState(false);
  /** Keeps toggle / double-tap in sync while spring is running (avoids state bugs) */
  const jobSheetExpandedRef = useRef(false);
  const insets = useSafeAreaInsets();

  // Verification modal (driver confirms delivery with OTP)
  const [verifyModalVisible, setVerifyModalVisible] = useState(false);
  const [verifyCode, setVerifyCode] = useState('');
  const [verifyLoading, setVerifyLoading] = useState(false);
  const [verifySuccess, setVerifySuccess] = useState(false);
  const verifyInputRef = useRef<TextInput>(null);

  // Distance to current route target (from MapViewDirections / fallback) — display only
  const [_distanceToTargetKm, setDistanceToTargetKm] = useState<number | null>(null);
  const [confirmActionLoading, setConfirmActionLoading] = useState(false);
  const [rescuingJobId, setRescuingJobId] = useState<string | null>(null);

  const WINDOW_HEIGHT = Dimensions.get('window').height;
  const JOB_SHEET_EXPANDED = Math.min(480, Math.round(WINDOW_HEIGHT * 0.54));

  const activeDelivery = useMemo(
    () => assignedDeliveries.find((d) => d.id === selectedAssignedId) ?? null,
    [assignedDeliveries, selectedAssignedId],
  );

  const assignedToMeIds = useMemo(
    () => new Set(assignedDeliveries.map((d) => d.id)),
    [assignedDeliveries],
  );

  const sortAssignedDeliveries = useCallback((list: Delivery[]) => {
    const rank = (s: string) => {
      if (s === 'picked_up') return 0;
      if (s === 'in_progress') return 1;
      return 2;
    };
    return [...list].sort((a, b) => rank(a.status) - rank(b.status));
  }, []);

  useEffect(() => {
    if (!userProfile?.uid) {
      setAssignedDeliveries([]);
      setSelectedAssignedId(null);
      return;
    }

    const unsubscribe = firestore()
      .collection('deliveries')
      .where('assignedDriverId', '==', userProfile.uid)
      .where('status', 'in', ['active', 'in_progress', 'picked_up'])
      .onSnapshot(
        (snapshot) => {
          const list: Delivery[] = snapshot.docs.map(
            (doc) => ({ id: doc.id, ...doc.data() } as Delivery),
          );
          const sorted = sortAssignedDeliveries(list);
          setAssignedDeliveries(sorted);

          const prev = assignedCountPrevRef.current;
          if (prev > 0 && sorted.length === 0) {
            Alert.alert('המשלוח בוטל או הושלם', 'אין משימות משובצות פעילות.');
          }
          assignedCountPrevRef.current = sorted.length;
        },
        (error) => {
          console.error('Error listening to assigned deliveries:', error);
        },
      );

    return () => unsubscribe();
  }, [userProfile?.uid, sortAssignedDeliveries]);

  useEffect(() => {
    if (assignedDeliveries.length === 0) {
      setSelectedAssignedId(null);
      return;
    }
    setSelectedAssignedId((prev) => {
      if (prev && assignedDeliveries.some((d) => d.id === prev)) return prev;
      return assignedDeliveries[0].id;
    });
  }, [assignedDeliveries]);

  const collapseJobSheetImmediate = useCallback(() => {
    sheetDetailHeight.stopAnimation();
    sheetDetailHeight.setValue(0);
    jobSheetExpandedRef.current = false;
    setJobSheetExpanded(false);
  }, [sheetDetailHeight]);

  useEffect(() => {
    if (assignedDeliveries.length === 0) {
      collapseJobSheetImmediate();
    }
  }, [assignedDeliveries.length, collapseJobSheetImmediate]);

  const animateJobSheet = useCallback(
    (expanded: boolean) => {
      sheetDetailHeight.stopAnimation();
      jobSheetExpandedRef.current = expanded;
      setJobSheetExpanded(expanded);
      Animated.spring(sheetDetailHeight, {
        toValue: expanded ? JOB_SHEET_EXPANDED : 0,
        useNativeDriver: false,
        friction: 8,
        tension: 70,
        restDisplacementThreshold: 0.5,
        restSpeedThreshold: 0.5,
      }).start(({ finished }) => {
        if (finished && !expanded) {
          sheetDetailHeight.setValue(0);
        }
      });
    },
    [JOB_SHEET_EXPANDED, sheetDetailHeight],
  );

  /** Same-row assigned cards: tap opens sheet; tap again on selected + expanded collapses */
  const onAssignedRideCardPress = useCallback(
    (id: string) => {
      if (id === selectedAssignedId && jobSheetExpandedRef.current) {
        animateJobSheet(false);
        return;
      }
      setSelectedAssignedId(id);
      animateJobSheet(true);
    },
    [selectedAssignedId, animateJobSheet],
  );

  const openActiveDeliveryDetails = useCallback(() => {
    if (!activeDelivery?.id) return;
    animateJobSheet(false);
    navigation.navigate('DeliveryDetails', { deliveryId: activeDelivery.id });
  }, [activeDelivery?.id, animateJobSheet, navigation]);

  const focusDeliveryId = route.params?.focusDeliveryId;
  useEffect(() => {
    if (!focusDeliveryId) return;
    const found = assignedDeliveries.some((d) => d.id === focusDeliveryId);
    if (!found) return;
    setSelectedAssignedId(focusDeliveryId);
    animateJobSheet(true);
    tabNavigation.setParams({ focusDeliveryId: undefined });
  }, [focusDeliveryId, assignedDeliveries, animateJobSheet, tabNavigation]);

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
      /** Open listings: legacy `pending` / rescue + new posts from CreateDelivery (`active`). */
      .where('status', 'in', ['pending', 'rescue_pending', 'active'])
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

  originCoord: data.originLatLng
    ? { latitude: data.originLatLng.lat, longitude: data.originLatLng.lng }
    : undefined,
  destinationCoord: data.destinationLatLng
    ? { latitude: data.destinationLatLng.lat, longitude: data.destinationLatLng.lng }
    : undefined,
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
              approvedSenderId: data.approvedSenderId || undefined,
              originLatLng: data.originLatLng ?? undefined,
              destinationLatLng: data.destinationLatLng ?? undefined,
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

  const myPublishedTrips = useMemo(
    () => trips.filter((t) => t.driverId === userProfile?.uid && t.status === 'active'),
    [trips, userProfile?.uid],
  );

  const filteredDrivers = deliveries.filter(d => {
    const matchesSearch =
      d.title.toLowerCase().includes(searchText.toLowerCase()) ||
      d.origin.toLowerCase().includes(searchText.toLowerCase()) ||
      d.destination.toLowerCase().includes(searchText.toLowerCase());
    const matchesFilter = selectedFilter === 'הכל' || d.packageType === selectedFilter;
    const isPubliclyOpen = !d.assignedDriverId;
    return matchesSearch && matchesFilter && !assignedToMeIds.has(d.id) && isPubliclyOpen;
  });

  const getDeliveryRoutePoints = useCallback((delivery: Delivery): RoutePoints | null => {
    const origin =
      delivery.originLatLng ??
      (delivery.originCoord ? { lat: delivery.originCoord.latitude, lng: delivery.originCoord.longitude } : undefined);
    const destination =
      delivery.destinationLatLng ??
      (delivery.destinationCoord
        ? { lat: delivery.destinationCoord.latitude, lng: delivery.destinationCoord.longitude }
        : undefined);

    if (!origin || !destination) return null;
    return { origin, destination };
  }, []);

  const getTripRoutePoints = useCallback((trip: Trip): RoutePoints | null => {
    const origin = trip.originLatLng;
    const destination = trip.destinationLatLng;

    if (!origin || !destination) return null;
    return { origin, destination };
  }, []);

  const driverReferenceRoutes = useMemo(
    () =>
      myPublishedTrips
        .map(getTripRoutePoints)
        .filter((routePoints): routePoints is RoutePoints => Boolean(routePoints)),
    [myPublishedTrips, getTripRoutePoints],
  );

  const senderReferenceDelivery = useMemo(() => {
    const activeOrPending = myDeliveries.filter(
      (d) => d.status === 'pending' || d.status === 'active' || d.status === 'rescue_pending',
    );
    if (activeOrPending.length === 0) return null;

    const sorted = [...activeOrPending].sort((a, b) => {
      const aTs = a.createdAt?.toMillis ? a.createdAt.toMillis() : 0;
      const bTs = b.createdAt?.toMillis ? b.createdAt.toMillis() : 0;
      return bTs - aTs;
    });
    return sorted[0];
  }, [myDeliveries]);

  const senderReferenceRoute = useMemo(
    () => (senderReferenceDelivery ? getDeliveryRoutePoints(senderReferenceDelivery) : null),
    [senderReferenceDelivery, getDeliveryRoutePoints],
  );

  const rankedDrivers = useMemo(() => {
    if (driverReferenceRoutes.length === 0) return filteredDrivers;

    return [...filteredDrivers].sort((a, b) => {
      const routeA = getDeliveryRoutePoints(a);
      const routeB = getDeliveryRoutePoints(b);

      const scoreA = routeA
        ? bestRouteMatchScoreKm(routeA.origin, routeA.destination, driverReferenceRoutes)
        : Number.POSITIVE_INFINITY;
      const scoreB = routeB
        ? bestRouteMatchScoreKm(routeB.origin, routeB.destination, driverReferenceRoutes)
        : Number.POSITIVE_INFINITY;

      return scoreA - scoreB;
    });
  }, [filteredDrivers, driverReferenceRoutes, getDeliveryRoutePoints]);

  const rankedTripsForSender = useMemo(() => {
    const visibleTrips = trips.filter((t) => {
      const isAlreadyApprovedForAnotherSender =
        !!t.approvedSenderId && t.approvedSenderId !== userProfile?.uid;
      return !isAlreadyApprovedForAnotherSender;
    });

    if (!senderReferenceRoute) return visibleTrips;

    return [...visibleTrips].sort((a, b) => {
      const routeA = getTripRoutePoints(a);
      const routeB = getTripRoutePoints(b);

      const scoreA = routeA
        ? bestRouteMatchScoreKm(senderReferenceRoute.origin, senderReferenceRoute.destination, [routeA])
        : Number.POSITIVE_INFINITY;
      const scoreB = routeB
        ? bestRouteMatchScoreKm(senderReferenceRoute.origin, senderReferenceRoute.destination, [routeB])
        : Number.POSITIVE_INFINITY;

      return scoreA - scoreB;
    });
  }, [trips, senderReferenceRoute, getTripRoutePoints, userProfile?.uid]);

  const shouldShowDiscoveryMarkers = !!mapRegion && mapRegion.latitudeDelta <= 0.35;
  const isCoordInVisibleRegion = useCallback(
    (coord: { latitude: number; longitude: number }) => {
      if (!mapRegion) return false;
      const halfLat = mapRegion.latitudeDelta / 2;
      const halfLng = mapRegion.longitudeDelta / 2;
      const minLat = mapRegion.latitude - halfLat;
      const maxLat = mapRegion.latitude + halfLat;
      const minLng = mapRegion.longitude - halfLng;
      const maxLng = mapRegion.longitude + halfLng;
      return (
        coord.latitude >= minLat &&
        coord.latitude <= maxLat &&
        coord.longitude >= minLng &&
        coord.longitude <= maxLng
      );
    },
    [mapRegion],
  );

  const focusSenderTripCard = useCallback(
    (tripId: string) => {
      const idx = rankedTripsForSender.findIndex((t) => t.id === tripId);
      if (idx < 0) return;

      const cardWidth = 200;
      const cardGap = SPACING.lg;
      senderTripsScrollRef.current?.scrollTo({
        x: idx * (cardWidth + cardGap),
        animated: true,
      });

      setHighlightedTripId(tripId);
      tripCardPulse.setValue(1);
      Animated.sequence([
        Animated.timing(tripCardPulse, {
          toValue: 1.07,
          duration: 170,
          useNativeDriver: true,
        }),
        Animated.timing(tripCardPulse, {
          toValue: 1,
          duration: 200,
          useNativeDriver: true,
        }),
      ]).start(() => {
        setTimeout(() => setHighlightedTripId((prev) => (prev === tripId ? null : prev)), 250);
      });
    },
    [rankedTripsForSender, tripCardPulse],
  );

  useEffect(() => {
    if (userProfile?.role !== 'driver') return;
    const t = setTimeout(() => {
      driverCardsScrollRef.current?.scrollToEnd({ animated: false });
    }, 40);
    return () => clearTimeout(t);
  }, [userProfile?.role, rankedDrivers.length, assignedDeliveries.length]);

  useEffect(() => {
    if (userProfile?.role !== 'sender') return;
    const t = setTimeout(() => {
      senderTripsScrollRef.current?.scrollToEnd({ animated: false });
    }, 40);
    return () => clearTimeout(t);
  }, [userProfile?.role, rankedTripsForSender.length]);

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
    const driverIds = Array.from(
      new Set(rankedTripsForSender.map((t) => t.driverId).filter(Boolean))
    ) as string[];

    const missing = driverIds.filter((uid) => !profilePhotoByUid[uid]);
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
          snap.docs.forEach((doc) => {
            const data = doc.data() as any;
            if (data?.photoURL) updates[doc.id] = data.photoURL;
            if (data?.profileImageUrl) updates[doc.id] = data.profileImageUrl;
          });
        }
        if (!cancelled && Object.keys(updates).length) {
          setProfilePhotoByUid((prev) => ({ ...prev, ...updates }));
        }
      } catch (e) {
        console.log('Trip driver photo fetch error:', e);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [rankedTripsForSender, profilePhotoByUid]);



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

  useEffect(() => {
    if (Platform.OS !== 'android' || userProfile?.role !== 'sender') return;

    rankedTripsForSender.forEach((t) => {
      const id = t.id;
      const driverPhoto = t.driverId ? profilePhotoByUid[t.driverId] : undefined;
      // If we still don't have a real profile photo, keep existing icon/fallback.
      // Once photo arrives, recapture even if an icon already exists.
      if (!driverPhoto && tripMarkerIconById[id]) return;

      const ref = tripMarkerShotRefs.current[id];
      if (!ref) return;
      setTimeout(async () => {
        try {
          const uri = await (ref as any).capture?.();
          if (!uri) return;
          setTripMarkerIconById((prev) => ({ ...prev, [id]: uri }));
        } catch (_) {}
      }, 260);
    });
  }, [rankedTripsForSender, tripMarkerIconById, userProfile?.role, profilePhotoByUid]);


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
    const typedDigits = String(verifyCode).replace(/\D/g, '');
    if (!activeDelivery || typedDigits.length !== 4 || verifyLoading) return;

    const currentUid = auth().currentUser?.uid;
    if (!currentUid || activeDelivery.assignedDriverId !== currentUid) {
      Alert.alert('שגיאה', 'רק הנהג המשובץ יכול להשלים את המשלוח.');
      return;
    }

    const deliveryId = activeDelivery.id;
    setVerifyLoading(true);
    try {
      const latestSnap = await firestore().collection('deliveries').doc(deliveryId).get();
      if (!latestSnap.exists) {
        Alert.alert('שגיאה', 'המשלוח לא נמצא.');
        return;
      }
      const latestData = latestSnap.data() as Delivery;
      const expectedDigits = getExpectedPinDigits(latestData);
      const enteredDigits = typedDigits;
      if (expectedDigits.length !== 4) {
        Alert.alert(
          'אין קוד אימות',
          'למשלוח זה לא הוגדר קוד אימות תקין. פנה לשולח.',
        );
        return;
      }
      if (enteredDigits !== expectedDigits) {
        Alert.alert('קוד לא תקין', 'בקש מהמקבל את קוד האימות הנכון (4 ספרות).');
        return;
      }

      const deliveryRef = firestore().collection('deliveries').doc(deliveryId);
      const driverProfileRef = firestore().collection('profiles').doc(currentUid);

      await firestore().runTransaction(async (tx) => {
        const deliverySnap = await tx.get(deliveryRef);
        if (!deliverySnap.exists) throw new Error('משלוח לא נמצא');
        const latest = deliverySnap.data() as any;
        if ((latest?.assignedDriverId ?? null) !== currentUid) {
          throw new Error('המשלוח כבר לא משויך אליך.');
        }
        if (String(latest?.status ?? '').toLowerCase() === 'completed') {
          throw new Error('המשלוח כבר סומן כהושלם.');
        }

        tx.update(deliveryRef, {
          status: 'completed',
          completedAt: firestore.FieldValue.serverTimestamp(),
          updatedAt: firestore.FieldValue.serverTimestamp(),
        });
        tx.set(
          driverProfileRef,
          { completedDeliveries: firestore.FieldValue.increment(1) },
          { merge: true },
        );
      });

      const senderId = activeDelivery.createdBy;
      if (senderId) {
        try {
          const senderProfileSnap = await firestore().collection('profiles').doc(senderId).get();
          const senderToken = senderProfileSnap.exists ? senderProfileSnap.data()?.fcmToken : undefined;
          if (senderToken) {
            await sendPushNotification(
              String(senderToken),
              'החבילה הגיעה! ✅',
              'המשלוח הסתיים בהצלחה. נשמח אם תדרג את השליח.',
              { type: 'DELIVERY_COMPLETED', deliveryId: String(deliveryId) },
            );
          }
        } catch (pushError) {
          console.warn('[Home] completion push failed:', pushError);
        }
      }

      setVerifySuccess(true);
      setTimeout(() => {
        setVerifyModalVisible(false);
        setVerifyCode('');
        setVerifySuccess(false);
        animateJobSheet(false);
      }, 700);
    } catch (error: any) {
      Alert.alert('שגיאה', error?.message ?? 'לא הצלחנו להשלים את המשלוח.');
    } finally {
      setVerifyLoading(false);
    }
  };

  const getCurrentCoordinates = async (): Promise<{ lat: number; lng: number }> => {
    if (Platform.OS === 'android') {
      const granted = await PermissionsAndroid.request(
        PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION,
      );
      if (granted !== PermissionsAndroid.RESULTS.GRANTED) {
        throw new Error('נדרשת הרשאת מיקום כדי לדווח על תקלה.');
      }
    }

    return new Promise((resolve, reject) => {
      Geolocation.getCurrentPosition(
        (position) => {
          resolve({
            lat: position.coords.latitude,
            lng: position.coords.longitude,
          });
        },
        (error) => reject(new Error(error.message || 'נכשל באיתור מיקום נוכחי')),
        {
          enableHighAccuracy: true,
          timeout: 15000,
          maximumAge: 5000,
          forceRequestLocation: true,
        },
      );
    });
  };

  const openMapsSearch = (address: string) => {
    const url = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address)}`;
    Linking.openURL(url);
  };

  const handleRescueRelist = (d: Delivery) => {
    const currentUid = auth().currentUser?.uid;
    if (!currentUid || d.assignedDriverId !== currentUid) return;

    Alert.alert(
      'דיווח תקלה',
      'המשלוח יוחזר כמשימת חילוץ ויוסר מרשימת המשובצים שלך. להמשיך?',
      [
        { text: 'ביטול', style: 'cancel' },
        {
          text: 'אישור',
          style: 'destructive',
          onPress: async () => {
            setRescuingJobId(d.id);
            try {
              const coords = await getCurrentCoordinates();
              const deliveryRef = firestore().collection('deliveries').doc(d.id);
              const driverProfileRef = firestore().collection('profiles').doc(currentUid);

              let senderIdForPush: string | null = null;
              await firestore().runTransaction(async (tx) => {
                const [deliverySnap, driverProfileSnap] = await Promise.all([
                  tx.get(deliveryRef),
                  tx.get(driverProfileRef),
                ]);

                if (!deliverySnap.exists) throw new Error('משלוח לא נמצא');
                const latest = deliverySnap.data() as any;
                if ((latest?.assignedDriverId ?? null) !== currentUid) {
                  throw new Error('המשלוח כבר לא משויך אליך.');
                }
                if (String(latest?.status ?? '').toLowerCase() === 'completed') {
                  throw new Error('לא ניתן לדווח על תקלה במשלוח שהושלם.');
                }

                senderIdForPush = typeof latest?.createdBy === 'string' ? latest.createdBy : null;
                const profileData = driverProfileSnap.exists ? (driverProfileSnap.data() as any) : {};
                const existingAverage = Number(profileData?.averageRating ?? 0);
                const adjustedAverage = Math.max(0, existingAverage - 0.5);
                const driverPhone =
                  String(profileData?.phone || auth().currentUser?.phoneNumber || '').trim() || null;

                tx.update(deliveryRef, {
                  status: 'rescue_pending',
                  assignedDriverId: null,
                  pickupLocation: {
                    lat: coords.lat,
                    lng: coords.lng,
                    address: 'Breakdown Location - Needs Rescue',
                  },
                  isRescue: true,
                  originalDriverPhone: driverPhone,
                  updatedAt: firestore.FieldValue.serverTimestamp(),
                });

                tx.set(
                  driverProfileRef,
                  {
                    lastCancellationAt: firestore.FieldValue.serverTimestamp(),
                    averageRating: adjustedAverage,
                    rescueLockUntil: Date.now() + 4 * 60 * 60 * 1000,
                    isLockedForRescue: true,
                  },
                  { merge: true },
                );
              });

              if (senderIdForPush) {
                try {
                  const senderProfileSnap = await firestore()
                    .collection('profiles')
                    .doc(senderIdForPush)
                    .get();
                  const senderToken = senderProfileSnap.exists
                    ? senderProfileSnap.data()?.fcmToken
                    : undefined;
                  if (senderToken) {
                    await sendPushNotification(
                      String(senderToken),
                      'עדכון: תקלה במשלוח',
                      "הנהג דיווח על תקלה. סימנו את המשלוח כ'משימת חילוץ' למציאת מחליף ממיקומו הנוכחי.",
                      { type: 'RESCUE_RELISTED', deliveryId: String(d.id) },
                    );
                  }
                } catch (pushError) {
                  console.warn('[Home] rescue push failed:', pushError);
                }
              }

              Alert.alert('עודכן', 'המשלוח הוחזר כמשימת חילוץ וממתין לנהג מחליף.');
              animateJobSheet(false);
            } catch (e: any) {
              Alert.alert('שגיאה', e?.message ?? 'לא הצלחנו להחזיר את המשלוח לחילוץ.');
            } finally {
              setRescuingJobId(null);
            }
          },
        },
      ],
    );
  };

  const dialSender = (phone?: string) => {
    const digits = String(phone || '').replace(/\D/g, '');
    if (!digits) {
      Alert.alert('אין מספר', 'לא נמצא מספר טלפון של השולח.');
      return;
    }
    Linking.openURL(`tel:${digits}`);
  };

  const handleDriverJobPrimaryAction = async () => {
    if (!activeDelivery) return;
    const currentId = activeDelivery.id;
    const currentStatus = activeDelivery.status;

    if (currentStatus === 'picked_up') {
      const code = getExpectedPinDigits(activeDelivery);
      if (code.length !== 4) {
        Alert.alert(
          'אין קוד אימות',
          'למשלוח זה לא הוגדר קוד אימות. יש לבקש מהשולח לשלוח את הקוד למקבל.',
        );
        return;
      }
      openVerifyModal();
      return;
    }

    setConfirmActionLoading(true);
    try {
      await firestore().collection('deliveries').doc(currentId).update({ status: 'picked_up' });
    } catch (error: any) {
      console.error('Firestore Update Failed:', error.message);
      Alert.alert('שגיאה', `לא הצלחנו לעדכן את הסטטוס: ${error.message}`);
    } finally {
      setConfirmActionLoading(false);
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

  const focusOnTrip = (t: Trip) => {
    const o = t.originLatLng ? { latitude: t.originLatLng.lat, longitude: t.originLatLng.lng } : null;
    const d = t.destinationLatLng ? { latitude: t.destinationLatLng.lat, longitude: t.destinationLatLng.lng } : null;
    if (o && d && mapRef.current) {
      mapRef.current.fitToCoordinates(
        [o, d],
        { edgePadding: { top: 80, right: 80, bottom: 80, left: 80 }, animated: true }
      );
    } else if (o && mapRef.current) {
      mapRef.current.animateToRegion(
        { latitude: o.latitude, longitude: o.longitude, latitudeDelta: 0.04, longitudeDelta: 0.04 },
        400
      );
    }
  };

  const compactPlaceLabel = useCallback((value: string): string => {
    const trimmed = String(value || '').trim();
    if (!trimmed) return '—';
    return trimmed.split(',')[0].trim();
  }, []);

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
  onRegionChangeComplete={(region) => setMapRegion(region)}
  showsUserLocation={true}
>
  {/* משימות משובצות — מסלול למשלוח הנבחר; סימונים משניים לשאר */}
  {activeDelivery ? (
    <>
      {assignedDeliveries
        .filter((d) => d.id !== activeDelivery.id)
        .map((d) => {
          const c = getDriverRouteDestination(d);
          if (!c) return null;
          return (
            <Marker
              key={`assigned-other-${d.id}`}
              coordinate={c}
              pinColor="#888"
              opacity={0.75}
              title={d.title || 'משלוח נוסף'}
            />
          );
        })}

      {(() => {
        const mainCoord = getDriverRouteDestination(activeDelivery);
        if (!mainCoord) return null;
        const pickupLeg = activeDelivery.status !== 'picked_up';
        return (
          <Marker
            key={`active-target-${activeDelivery.id}`}
            coordinate={mainCoord}
            title={pickupLeg ? 'נווט לאיסוף החבילה' : 'נווט ליעד המסירה'}
            pinColor={pickupLeg ? COLORS.primary : '#2E7D32'}
          />
        );
      })()}

      {userLocation && activeDelivery && getDriverRouteDestination(activeDelivery) && (
        <MapViewDirections
          key={`dir-${activeDelivery.id}-${activeDelivery.status}`}
          origin={{ latitude: userLocation.latitude, longitude: userLocation.longitude }}
          destination={getDriverRouteDestination(activeDelivery)!}
          apikey={GOOGLE_MAPS_APIKEY}
          strokeWidth={6}
          strokeColor={COLORS.primary}
          mode="DRIVING"
          onReady={(result) => {
            if (typeof result.distance === 'number') {
              setDistanceToTargetKm(result.distance);
            } else {
              setDistanceToTargetKm(null);
            }

            const bottomPad = jobSheetExpanded ? JOB_SHEET_EXPANDED + 100 : 220;
            mapRef.current?.fitToCoordinates(result.coordinates, {
              edgePadding: { top: 50, right: 50, bottom: bottomPad, left: 50 },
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

          if (!coord || !shouldShowDiscoveryMarkers || !isCoordInVisibleRegion(coord)) return null;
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
        rankedTripsForSender.map((t) => {
          if (!t.originLatLng) return null;
          const coord = { latitude: t.originLatLng.lat, longitude: t.originLatLng.lng };
          if (!shouldShowDiscoveryMarkers || !isCoordInVisibleRegion(coord)) return null;
          const driverPhoto = t.driverId ? profilePhotoByUid[t.driverId] : undefined;
          const tripIconUri = tripMarkerIconById[t.id];
          if (Platform.OS === 'android' && tripIconUri) {
            return (
              <Marker
                key={`trip-driver-${t.id}`}
                coordinate={coord}
                anchor={{ x: 0.5, y: 0.5 }}
                image={{ uri: tripIconUri }}
                onPress={() => {
                  focusOnTrip(t);
                  focusSenderTripCard(t.id);
                }}
              />
            );
          }
          return (
            <Marker
              key={`trip-driver-${t.id}`}
              coordinate={coord}
              anchor={{ x: 0.5, y: 0.5 }}
              tracksViewChanges={false}
              onPress={() => {
                focusOnTrip(t);
                focusSenderTripCard(t.id);
              }}
            >
              <View style={styles.tripDriverMarkerWrap}>
                {driverPhoto ? (
                  <Image source={{ uri: driverPhoto }} style={styles.tripDriverMarkerImage} />
                ) : (
                  <View style={[styles.tripDriverMarkerImage, styles.tripDriverMarkerFallback]}>
                    <Icon name="account" size={18} color={COLORS.textSecondary} />
                  </View>
                )}
              </View>
            </Marker>
          );
        })
      )}
    </>
  )}
</MapView>
{/* offscreen renderer: מייצר PNG markers לאנדרואיד */}
{Platform.OS === 'android' && userProfile?.role === 'driver' && (
  <View pointerEvents="none" style={styles.offscreenMarkerFactory}>
    {filteredDrivers
      .filter((d) => {
        const coord = d.originLatLng
          ? { latitude: d.originLatLng.lat, longitude: d.originLatLng.lng }
          : d.originCoord;
        return !!coord && shouldShowDiscoveryMarkers && isCoordInVisibleRegion(coord);
      })
      .map(d => (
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
{Platform.OS === 'android' && userProfile?.role === 'sender' && (
  <View pointerEvents="none" style={styles.offscreenMarkerFactory}>
    {rankedTripsForSender
      .filter((t) => {
        if (!t.originLatLng) return false;
        const coord = { latitude: t.originLatLng.lat, longitude: t.originLatLng.lng };
        return shouldShowDiscoveryMarkers && isCoordInVisibleRegion(coord);
      })
      .map((t) => {
      const driverPhoto = t.driverId ? profilePhotoByUid[t.driverId] : undefined;
      return (
        <ViewShot
          key={`trip-shot-${t.id}`}
          ref={(r) => {
            tripMarkerShotRefs.current[t.id] = r;
          }}
          options={{
            format: 'png',
            quality: 1,
            result: 'tmpfile',
            width: 88,
            height: 88,
          }}
        >
          <View style={styles.tripDriverMarkerWrap}>
            {driverPhoto ? (
              <Image source={{ uri: driverPhoto }} style={styles.tripDriverMarkerImage} />
            ) : (
              <View style={[styles.tripDriverMarkerImage, styles.tripDriverMarkerFallback]}>
                <Icon name="account" size={18} color={COLORS.textSecondary} />
              </View>
            )}
          </View>
        </ViewShot>
      );
    })}
  </View>
)}

<View style={styles.overlay}>
        {/* Header - משתנה לפי סוג המשתמש */}
        <View style={styles.header}>
          <Text style={styles.headerTitle}>Fill It</Text>
        </View>

        <View style={styles.bottomContainer}>
          
          {/* --- ממשק מוביל (Driver) --- */}
          {userProfile?.role === 'driver' && (
            <View style={styles.driverSectionWrap}>


              <Text style={styles.sectionTitle}>משלוחים</Text>
              <ScrollView
                ref={driverCardsScrollRef}
                horizontal
                style={[styles.filtersContainer]}
                contentContainerStyle={styles.horizontalCardsRtl}
                showsHorizontalScrollIndicator={false}
                refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
              >
                {assignedDeliveries.map((d) => {
                  const isLive = d.status === 'in_progress' || d.status === 'picked_up';
                  return (
                    <TouchableOpacity
                      key={`assigned-${d.id}`}
                      style={[
                        styles.rideCard,
                        styles.rideCardMine,
                        isLive && styles.rideCardMineLive,
                        selectedAssignedId === d.id && styles.rideCardMineSelected,
                      ]}
                      activeOpacity={0.9}
                      onPress={() => onAssignedRideCardPress(d.id)}
                    >
                      <View style={styles.rideImageWrap}>
                        <Image
                          source={d.images?.[0] ? { uri: d.images[0] } : undefined}
                          style={styles.rideImage}
                          resizeMode="cover"
                        />
                      </View>
                      <View style={styles.rideBody}>
                        <View style={styles.rideMineBadge}>
                          <Text style={styles.rideMineBadgeText}>
                            {isLive ? 'המשלוח שלי' : 'משובץ'}
                          </Text>
                        </View>
                        <Text style={styles.rideTitle} numberOfLines={1}>
                          {d.title}
                        </Text>
                        <Text style={styles.rideSubtitle} numberOfLines={1}>
                          {d.packageType || '—'}
                        </Text>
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
                  );
                })}
                {rankedDrivers.map((d) => (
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
                      <Text style={styles.rideTitle} numberOfLines={1}>
                        {d.title}
                      </Text>
                      <Text style={styles.rideSubtitle} numberOfLines={1}>
                        {d.packageType}
                      </Text>
                      {d.status === 'rescue_pending' &&
                        userLocation &&
                        d.pickupLocation?.lat &&
                        d.pickupLocation?.lng && (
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
                ))}
                {assignedDeliveries.length === 0 && rankedDrivers.length === 0 ? (
                  <View style={styles.emptyContainer}>
                    <Text style={styles.emptyText}>
                      {deliveries.length === 0
                        ? '🎉 אין משלוחים זמינים כרגע'
                        : 'לא נמצאו משלוחים מתאימים'}
                    </Text>
                  </View>
                ) : null}
              </ScrollView>
            </View>
          )}

          {/* --- ממשק משלח (Sender) --- */}
          {userProfile?.role === 'sender' && (
            <View style={{ flex: 1 }}>
              

              {/* חלק 2: חיפוש נהגים זמינים (הקוד הקיים שלך) */}
              <Text style={styles.sectionTitle}>נהגים פנויים בדרך:</Text>
              <ScrollView
                ref={senderTripsScrollRef}
                horizontal
                style={[styles.filtersContainer]}
                contentContainerStyle={styles.horizontalCardsRtl}
                showsHorizontalScrollIndicator={false}
                refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
              >
                {rankedTripsForSender.length > 0 ? (
                  rankedTripsForSender.map(t => (
                    <Animated.View
                      key={t.id}
                      style={highlightedTripId === t.id ? { transform: [{ scale: tripCardPulse }] } : undefined}
                    >
                      <TouchableOpacity
                        style={styles.Card}
                        onPress={() => {
                          navigation.navigate('TripDetails', { tripId: t.id });
                          focusOnTrip(t);
                        }}
                      >
                        {t.driverId ? (
                          <TouchableOpacity
                            style={styles.tripDriverProfileRow}
                            onPress={() =>
                              navigation.navigate('UserProfile', {
                                userId: t.driverId!,
                                tripId: t.id,
                              })
                            }
                            activeOpacity={0.85}
                          >
                            {profilePhotoByUid[t.driverId] ? (
                              <Image
                                source={{ uri: profilePhotoByUid[t.driverId] }}
                                style={styles.tripDriverProfileImage}
                                resizeMode="cover"
                              />
                            ) : (
                              <View style={[styles.tripDriverProfileImage, styles.tripDriverProfileFallback]}>
                                <Icon name="account" size={16} color={COLORS.textSecondary} />
                              </View>
                            )}
                            <View style={styles.tripDriverProfileMeta}>
                              <Text style={styles.tripDriverProfileName} numberOfLines={1}>
                                {t.driverName || 'נהג'}
                              </Text>
                              <Text style={styles.tripDriverProfileRating} numberOfLines={1}>
                                {typeof tripDriverRatings[t.driverId] === 'number'
                                  ? `${tripDriverRatings[t.driverId].toFixed(1)} ★`
                                  : 'דירוג חדש'}
                              </Text>
                            </View>
                          </TouchableOpacity>
                        ) : null}
                        <View style={styles.cardHeader}>
                          <Text style={styles.deliveryTitle} numberOfLines={1}>
                            {compactPlaceLabel(t.origin)} ← {compactPlaceLabel(t.destination)}
                          </Text>
                        </View>
                        <View style={styles.routeContainer}>
                          <Text style={styles.routeText}>
                            {t.driverVehicleSubType} • {t.availableSpace} מקומות
                          </Text>
                          <Text style={styles.tripTimeText}>{t.departureTime}</Text>
                        </View>
                        <View style={styles.cardFooter}>
                          <View style={styles.detailsContainer}>
                            <Text style={styles.detailText}>{t.departureDate}</Text>
                          </View>
                          <View style={styles.typeTag}>
                            <Text style={styles.typeTagText}>{t.vehicleType}</Text>
                          </View>
                        </View>
                      </TouchableOpacity>
                    </Animated.View>
                  ))
                ) : (
                  <View style={styles.emptyContainer}>
                    <Text style={styles.emptyText}>אין  נסיעות פעילות</Text>
                  </View>
                )}
              </ScrollView>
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
                    <Text style={styles.verifyModalTitle}>אימות משלוח</Text>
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
                        <Text style={styles.verifyModalButtonText}>אימות והשלמה</Text>
                      )}
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={styles.verifyModalCancel}
                      onPress={closeVerifyModal}
                      disabled={verifyLoading}
                    >
                      <Text style={styles.verifyModalCancelText}>ביטול</Text>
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

        {assignedDeliveries.length > 0 && activeDelivery && (
          <View
            style={[
              styles.driverJobsDock,
              {
                paddingLeft: Math.max(insets.left, 0),
                paddingRight: Math.max(insets.right, 0),
              },
            ]}
            pointerEvents="box-none"
          >
            <Animated.View
              style={[
                styles.driverJobSheetDetail,
                {
                  height: sheetDetailHeight,
                },
              ]}
            >
              <View style={styles.driverSheetGrabberWrap}>
                <View style={styles.driverSheetGrabber} />
                <TouchableOpacity
                  onPress={() => animateJobSheet(!jobSheetExpandedRef.current)}
                  style={styles.driverSheetCollapseHit}
                  hitSlop={{ top: 10, bottom: 10, left: 20, right: 20 }}
                  accessibilityLabel={jobSheetExpanded ? 'כווץ פרטי משלוח' : 'הרחב פרטי משלוח'}
                >
                  <Icon
                    name={jobSheetExpanded ? 'chevron-down' : 'chevron-up'}
                    size={24}
                    color={COLORS.primary}
                  />
                </TouchableOpacity>
              </View>

              <ScrollView
                showsVerticalScrollIndicator={false}
                keyboardShouldPersistTaps="handled"
                contentContainerStyle={styles.driverJobSheetScrollContent}
                bounces={false}
              >
                <View style={styles.jobDetailHeaderRow}>
                  <Text style={styles.jobDetailTitle} numberOfLines={2}>
                    {activeDelivery.title || 'משלוח'}
                  </Text>
                  <View
                    style={[
                      styles.jobStatusPill,
                      activeDelivery.status === 'picked_up' && styles.jobStatusPillDeliver,
                      (activeDelivery.status === 'in_progress' || activeDelivery.status === 'active') &&
                        styles.jobStatusPillPickup,
                    ]}
                  >
                    <Text style={styles.jobStatusPillText}>
                      {activeDelivery.status === 'picked_up'
                        ? 'בדרך למסירה'
                        : activeDelivery.status === 'in_progress'
                          ? 'בדרך לאיסוף'
                          : 'משובץ — לפני איסוף'}
                    </Text>
                  </View>
                </View>

                <Text style={styles.jobDetailPrice}>₪{activeDelivery.price}</Text>

                <TouchableOpacity
                  style={styles.jobMoreBtn}
                  onPress={openActiveDeliveryDetails}
                  activeOpacity={0.85}
                >
                  <Text style={styles.jobMoreBtnText}>עוד — דף מלא של המשלוח</Text>
                  <Icon name="chevron-left" size={20} color="#0D9488" />
                </TouchableOpacity>

                <View style={styles.jobAddressBlock}>
                  <Text style={styles.jobAddressLabel}>נקודת איסוף</Text>
                  <Text style={styles.jobAddressText} numberOfLines={3}>
                    {activeDelivery.origin}
                  </Text>
                  <TouchableOpacity
                    style={styles.jobNavBtn}
                    onPress={() => openMapsSearch(activeDelivery.origin)}
                    activeOpacity={0.85}
                  >
                    <Icon name="navigation" size={18} color="#0A0F12" />
                    <Text style={styles.jobNavBtnText}>נווט לאיסוף</Text>
                  </TouchableOpacity>
                </View>

                <View style={styles.jobAddressBlock}>
                  <Text style={styles.jobAddressLabel}>יעד למסירה</Text>
                  <Text style={styles.jobAddressText} numberOfLines={3}>
                    {activeDelivery.destination}
                  </Text>
                  <TouchableOpacity
                    style={[styles.jobNavBtn, styles.jobNavBtnSecondary]}
                    onPress={() => openMapsSearch(activeDelivery.destination)}
                    activeOpacity={0.85}
                  >
                    <Icon name="flag-checkered" size={18} color="#0A0F12" />
                    <Text style={styles.jobNavBtnText}>נווט ליעד</Text>
                  </TouchableOpacity>
                </View>

                <View style={styles.jobActionsRow}>
                  <TouchableOpacity
                    style={styles.jobIconCircle}
                    onPress={() => dialSender(activeDelivery.createdByPhone)}
                    activeOpacity={0.85}
                  >
                    <Icon name="phone" size={22} color={COLORS.primary} />
                  </TouchableOpacity>
                </View>

                <TouchableOpacity
                  style={
                    confirmActionLoading
                      ? [styles.jobPrimaryBtn, styles.jobPrimaryBtnDisabled]
                      : styles.jobPrimaryBtn
                  }
                  onPress={handleDriverJobPrimaryAction}
                  disabled={confirmActionLoading}
                  activeOpacity={0.9}
                >
                  {confirmActionLoading ? (
                    <ActivityIndicator size="small" color="#0A0F12" />
                  ) : (
                    <Text style={styles.jobPrimaryBtnText}>
                      {activeDelivery.status === 'picked_up'
                        ? 'אישור מסירה עם קוד'
                        : 'אישרתי איסוף מהשולח'}
                    </Text>
                  )}
                </TouchableOpacity>

                <TouchableOpacity
                  style={[
                    styles.jobRescueBtn,
                    rescuingJobId === activeDelivery.id && styles.jobPrimaryBtnDisabled,
                  ]}
                  onPress={() => handleRescueRelist(activeDelivery)}
                  disabled={rescuingJobId === activeDelivery.id}
                  activeOpacity={0.9}
                >
                  {rescuingJobId === activeDelivery.id ? (
                    <ActivityIndicator size="small" color="#fff" />
                  ) : (
                    <>
                      <Icon name="alert-octagon-outline" size={20} color="#fff" />
                      <Text style={styles.jobRescueBtnText}>דווח תקלה והחזר לחילוץ</Text>
                    </>
                  )}
                </TouchableOpacity>
              </ScrollView>
            </Animated.View>
          </View>
        )}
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
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'transparent',
    pointerEvents: 'box-none',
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
  horizontalCardsRtl: {
    flexDirection: 'row-reverse',
    paddingHorizontal: SPACING.xs,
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
    width: 196,
    paddingTop: 6,
    paddingBottom: 6,
  },
  tripDriverProfileRow: {
    alignSelf: 'center',
    flexDirection: 'row-reverse',
    alignItems: 'center',
    backgroundColor: 'rgba(255,255,255,0.06)',
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 999,
    paddingVertical: 6,
    paddingHorizontal: 10,
    marginBottom: SPACING.sm,
    maxWidth: '92%',
  },
  tripDriverProfileImage: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: COLORS.border,
  },
  tripDriverProfileFallback: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  tripDriverProfileMeta: {
    marginRight: 8,
    alignItems: 'flex-end',
    flexShrink: 1,
  },
  tripDriverProfileName: {
    ...TYPO.smBold,
    color: COLORS.textPrimary,
    textAlign: 'right',
    maxWidth: 150,
  },
  tripDriverProfileRating: {
    ...TYPO.xs,
    color: COLORS.textSecondary,
    textAlign: 'right',
    marginTop: 1,
  },

  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    alignItems: 'center',
    marginBottom: SPACING.sm,
  },

  deliveryTitle: {
    ...TYPO.sm,
    color: COLORS.textPrimary,
    flex: 1,
    textAlign: 'right',
    marginLeft: 0,
    fontWeight: '700',
  },

  deliveryPrice: {
    ...TYPO.smBold,
    color: COLORS.primary,
  },

  routeContainer: {
    marginBottom: SPACING.sm,
  },

  routeText: {
    ...TYPO.sm,
    color: COLORS.primary,
    textAlign: 'right',
  },
  tripTimeText: {
    ...TYPO.xs,
    color: COLORS.textSecondary,
    textAlign: 'right',
    marginTop: 4,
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
    opacity: 0.9,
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
  tripDriverMarkerWrap: {
    width: 78,
    height: 78,
    borderRadius: 39,
    backgroundColor: COLORS.cardBackground,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 3,
    borderColor: COLORS.primary,
    ...SHADOW.soft,
    elevation: SHADOW.elevation.sm,
  },
  tripDriverMarkerImage: {
    width: 68,
    height: 68,
    borderRadius: 34,
  },
  tripDriverMarkerFallback: {
    backgroundColor: COLORS.border,
    alignItems: 'center',
    justifyContent: 'center',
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
  width: 128,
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
/** משלוחים משובצים — אותו כרטיס כמו בשוק, עם גוון ירקרק */
rideCardMine: {
  borderWidth: 1.5,
  borderColor: 'rgba(46, 125, 50, 0.45)',
  backgroundColor: '#EEF7F0',
},
rideCardMineLive: {
  borderColor: 'rgba(56, 142, 60, 0.75)',
  backgroundColor: '#E4F4E8',
},
rideCardMineSelected: {
  borderWidth: 2.5,
  borderColor: '#2E7D32',
  ...SHADOW.soft,
  elevation: SHADOW.elevation.lg,
},
rideMineBadge: {
  alignSelf: 'flex-start',
  backgroundColor: 'rgba(46, 125, 50, 0.9)',
  paddingHorizontal: 8,
  paddingVertical: 3,
  borderRadius: 8,
  marginBottom: 6,
},
rideMineBadgeText: {
  color: '#fff',
  fontSize: 10,
  fontWeight: '800',
},

rideImageWrap: {
  width: '100%',
  aspectRatio: 16 / 10,
  backgroundColor: '#f2f2f2',
},


rideImage: {
  width: '100%',
  height: '100%',
},

rideBody: {
  paddingHorizontal: 10,
  paddingBottom: 8,
  paddingTop: 4,
  
},

rideTitle: {
  fontSize: 13,
  fontWeight: '800',
  color: '#111',
      textAlign: 'right',

},

rideSubtitle: {
  marginTop: 2,
  fontSize: 11,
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




  driverJobsDock: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: 2000,
    elevation: 24,
  },
  driverJobSheetDetail: {
    width: '100%',
    overflow: 'hidden',
    backgroundColor: '#1A1F24',
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    borderTopWidth: 1,
    borderTopColor: 'rgba(0, 179, 179, 0.45)',
    borderLeftWidth: 0,
    borderRightWidth: 0,
    borderBottomWidth: 0,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: -4 },
    shadowOpacity: 0.35,
    shadowRadius: 12,
    elevation: 20,
  },
  driverSheetGrabberWrap: {
    alignItems: 'center',
    paddingTop: SPACING.md,
    paddingBottom: SPACING.sm,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: 'rgba(255,255,255,0.08)',
  },
  driverSheetGrabber: {
    width: 44,
    height: 5,
    borderRadius: 3,
    backgroundColor: 'rgba(0, 179, 179, 0.45)',
  },
  driverSheetCollapseHit: {
    position: 'absolute',
    right: SPACING.lg,
    top: SPACING.sm,
    padding: SPACING.sm,
    borderRadius: RADIUS.md,
    backgroundColor: 'rgba(0, 179, 179, 0.12)',
  },
  driverJobSheetScrollContent: {
    paddingHorizontal: SPACING.lg,
    paddingTop: SPACING.sm,
    paddingBottom: SPACING.xxl + 8,
  },
  jobDetailHeaderRow: {
    flexDirection: 'row-reverse',
    alignItems: 'flex-start',
    gap: SPACING.sm,
    marginBottom: SPACING.xs,
  },
  jobDetailTitle: {
    flex: 1,
    ...TYPO.bodyBold,
    color: '#F2F4F6',
    textAlign: 'right',
  },
  jobStatusPill: {
    paddingHorizontal: SPACING.md,
    paddingVertical: 5,
    borderRadius: RADIUS.pill,
    backgroundColor: 'rgba(255,255,255,0.08)',
    maxWidth: '46%',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.1)',
  },
  jobStatusPillPickup: {
    backgroundColor: 'rgba(255, 167, 38, 0.18)',
    borderColor: 'rgba(255, 167, 38, 0.35)',
  },
  jobStatusPillDeliver: {
    backgroundColor: 'rgba(102, 187, 106, 0.2)',
    borderColor: 'rgba(102, 187, 106, 0.4)',
  },
  jobStatusPillText: {
    ...TYPO.xsBold,
    color: '#E8ECEF',
    textAlign: 'center',
  },
  jobDetailPrice: {
    ...TYPO.h3,
    color: '#5EEAD4',
    textAlign: 'right',
    marginBottom: SPACING.sm,
  },
  jobMoreBtn: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: SPACING.md,
    paddingHorizontal: SPACING.lg,
    marginBottom: SPACING.md,
    borderRadius: RADIUS.lg,
    borderWidth: 1,
    borderColor: 'rgba(0, 179, 179, 0.5)',
    backgroundColor: 'rgba(0, 179, 179, 0.1)',
  },
  jobMoreBtnText: {
    ...TYPO.smBold,
    color: '#5EEAD4',
  },
  jobAddressBlock: {
    marginBottom: SPACING.md,
    backgroundColor: 'rgba(0,0,0,0.28)',
    borderRadius: RADIUS.lg,
    padding: SPACING.md,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.07)',
  },
  jobAddressLabel: {
    ...TYPO.xsBold,
    color: 'rgba(255,255,255,0.55)',
    textAlign: 'right',
    marginBottom: SPACING.xs,
  },
  jobAddressText: {
    ...TYPO.sm,
    color: '#E8ECEF',
    textAlign: 'right',
    marginBottom: SPACING.sm,
    lineHeight: 21,
  },
  jobNavBtn: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: '#00CFCF',
    paddingVertical: SPACING.sm + 2,
    borderRadius: RADIUS.md,
  },
  jobNavBtnSecondary: {
    backgroundColor: '#0891B2',
  },
  jobNavBtnText: {
    ...TYPO.smBold,
    color: '#0A0F12',
  },
  jobActionsRow: {
    flexDirection: 'row-reverse',
    justifyContent: 'flex-end',
    marginBottom: SPACING.md,
  },
  jobIconCircle: {
    width: 50,
    height: 50,
    borderRadius: 25,
    backgroundColor: 'rgba(0, 179, 179, 0.12)',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: 'rgba(0, 179, 179, 0.35)',
  },
  jobPrimaryBtn: {
    backgroundColor: '#00B3B3',
    paddingVertical: SPACING.md + 2,
    borderRadius: RADIUS.lg,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: SPACING.sm,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.15)',
  },
  jobPrimaryBtnDisabled: {
    opacity: 0.55,
  },
  jobPrimaryBtnText: {
    ...TYPO.bodyBold,
    color: '#0A0F12',
  },
  jobRescueBtn: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: '#C62828',
    paddingVertical: SPACING.md,
    borderRadius: RADIUS.lg,
    marginBottom: SPACING.sm,
  },
  jobRescueBtnText: {
    ...TYPO.smBold,
    color: '#fff',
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
