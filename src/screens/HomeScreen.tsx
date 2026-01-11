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
} from 'react-native';
import MapView, { Marker, PROVIDER_GOOGLE, Polyline } from 'react-native-maps';
import Geolocation from 'react-native-geolocation-service';
import { HomeScreenNavigationProp } from '../types/navigation';
import { COLORS } from '../constants/Colors';
import auth, { FirebaseAuthTypes } from '@react-native-firebase/auth';

// 🔥 Firebase imports
import firestore from '@react-native-firebase/firestore';

type HomeScreenProps = {
  navigation: HomeScreenNavigationProp;
};

interface Delivery {
  id: string;
  title: string;
  origin: string;
  destination: string;
  price: number;
  date: string;
  weight: string;
  packageType: string;
  originCoord?: { latitude: number; longitude: number };
  destinationCoord?: { latitude: number; longitude: number };
  description?: string;
  createdBy?: string;
  createdByName?: string;
  status?: string;
  createdAt?: any;
}

interface Trip {
  id: string;
  origin: string;
  destination: string;
  departureDate: string;
  departureTime: string;
  arrivalTime: string;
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

function HomeScreen({ navigation }: HomeScreenProps): React.JSX.Element {
  const mapRef = useRef<MapView>(null);
  const [searchText, setSearchText] = useState('');
  const [selectedFilter] = useState('הכל');
  const [userLocation, setUserLocation] = useState<{ latitude: number; longitude: number } | null>(
    null
  );

  // 🔥 State חדש ל-Firebase
  const [deliveries, setDeliveries] = useState<Delivery[]>([]);
  const [trips, setTrips] = useState<Trip[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const [_user, setUser] = useState<FirebaseAuthTypes.User | null>(auth().currentUser);
  const [userProfile, setUserProfile] = useState<any>(null);

  // 🔥 קואורדינטות של ערים בישראל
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

  // ✅ HomeScreen לא מנהל Flow. רק טוען פרופיל לתצוגה (לפי currentUser)
  const getDriverStructure = useCallback((p: any) => {
    if (!p || p.role !== 'driver' || !p.driver) return null;
    return p.driver;
  }, []);

  useEffect(() => {
    const u = auth().currentUser;
    setUser(u);

    if (!u) {
      setUserProfile(null);
      return;
    }

    // Realtime על הפרופיל בלבד (לא auth listener, אין ניווט מפה)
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

  // 🔥 פונקציה לטעינת משלוחים מ-Firebase (Real-time!)
  useEffect(() => {
    console.log('🔵 [HomeScreen] מתחיל האזנה ל-Firebase deliveries');

    const unsubscribe = firestore()
      .collection('deliveries')
      .where('status', '==', 'active')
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
              status: data.status || 'active',
              createdAt: data.createdAt,
              originCoord: getCityCoordinates(data.origin),
              destinationCoord: getCityCoordinates(data.destination),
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

  // 🔥 האזנה לנסיעות מ-Firebase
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

  // 🔥 Pull to Refresh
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
    const init = async () => {
      try {
        if (Platform.OS === 'android') {
          const granted = await PermissionsAndroid.request(
            PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION
          );

          if (granted === PermissionsAndroid.RESULTS.GRANTED) {
            Geolocation.getCurrentPosition(
              pos => {
                console.log('Got location:', pos);
                setUserLocation({
                  latitude: pos.coords.latitude,
                  longitude: pos.coords.longitude,
                });
              },
              err => console.log('Geo error', err),
              { enableHighAccuracy: false, timeout: 30000, maximumAge: 60000 }
            );
          }
        }
      } catch (error) {
        console.log('Init error:', error);
      }
    };
    init();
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

  const handleDeliveryPress = (deliveryId: string) => {
    navigation.navigate('DeliveryDetails', { deliveryId });
  };

  const handleCreateDelivery = () => {
    navigation.navigate('CreateDelivery');
  };

  const focusOnDelivery = (d: Delivery) => {
    if (d.originCoord && d.destinationCoord && mapRef.current) {
      mapRef.current.fitToCoordinates([d.originCoord, d.destinationCoord], {
        edgePadding: { top: 80, right: 80, bottom: 80, left: 80 },
        animated: true,
      });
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

  // 🔥 מסך טעינה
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
        {filteredDeliveries.map(d => (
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
        ))}
      </MapView>

      <View style={styles.overlay}>
        <View style={styles.header}>
          <Text style={styles.headerTitle}>Idelivery</Text>

          {userProfile?.role === 'sender' && (
            <TouchableOpacity style={styles.createButton} onPress={handleCreateDelivery}>
              <Text style={styles.createButtonText}>+ פרסם משולח</Text>
            </TouchableOpacity>
          )}

          {userProfile?.role === 'driver' && (
            <TouchableOpacity style={styles.createButton} onPress={handleCreateDelivery}>
              <Text style={styles.createButtonText}>+ פרסם נסיעה</Text>
            </TouchableOpacity>
          )}
        </View>

        <View style={styles.bottomContainer}>
          {userProfile?.role === 'driver' && (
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
                    style={styles.Card}
                    onPress={() => {
                      handleDeliveryPress(d.id);
                      focusOnDelivery(d);
                    }}
                  >
                    <View style={styles.cardHeader}>
                      <Text style={styles.deliveryTitle}>{d.title}</Text>
                      <Text style={styles.deliveryPrice}>₪{d.price}</Text>
                    </View>
                    <View style={styles.routeContainer}>
                      <Text style={styles.routeText}>
                        {d.origin} ← {d.destination}
                      </Text>
                    </View>
                    <View style={styles.cardFooter}>
                      <View style={styles.detailsContainer}>
                        <Text style={styles.detailText}>תאריך: {d.date}</Text>
                        <Text style={styles.detailText}>משקל: {d.weight}</Text>
                      </View>
                      <View style={styles.typeTag}>
                        <Text style={styles.typeTagText}>{d.packageType}</Text>
                      </View>
                    </View>
                  </TouchableOpacity>
                ))
              ) : (
                <View style={styles.emptyContainer}>
                  <Text style={styles.emptyText}>
                    {deliveries.length === 0
                      ? '🎉 אין משלוחים עדיין. היה הראשון לפרסם!'
                      : 'לא נמצאו משלוחים מתאימים'}
                  </Text>
                </View>
              )}
            </ScrollView>
          )}

          {userProfile?.role === 'sender' && (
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
                      <Text style={styles.deliveryTitle}>
                        {t.origin} → {t.destination}
                      </Text>
                      <Text style={styles.deliveryPrice}>{t.departureTime}</Text>
                    </View>

                    <View style={styles.routeContainer}>
                      <Text style={styles.routeText}>
                        {t.driverVehicleSubType} • {t.availableSpace} מקומות
                      </Text>
                    </View>

                    <View style={styles.cardFooter}>
                      <View style={styles.detailsContainer}>
                        <Text style={styles.detailText}>נהג: {t.driverName}</Text>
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
                  <Text style={styles.emptyText}>אין כרגע נסיעות פעילות</Text>
                </View>
              )}
            </ScrollView>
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
    justifyContent: 'center',
    alignItems: 'center',
  },
  loadingText: {
    marginTop: 16,
    fontSize: 16,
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
    height: '25%',
    backgroundColor: 'transparent',
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: 20,
    paddingTop: 50,
    backgroundColor: 'transparent',
    elevation: 3,
  },
  headerTitle: {
    fontSize: 24,
    fontWeight: 'bold',
    color: COLORS.textPrimary,
  },
  createButton: {
    backgroundColor: COLORS.secondary,
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 6,
  },
  createButtonText: {
    color: 'white',
    fontSize: 14,
    fontWeight: 'bold',
  },
  searchContainer: {
    padding: 20,
  },
  searchInput: {
    borderWidth: 1,
    borderColor: 'rgba(0, 0, 0, 0.1)',
    borderRadius: 8,
    padding: 12,
    fontSize: 16,
    backgroundColor: 'rgba(255, 255, 255, 0.95)',
    textAlign: 'right',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 2,
  },
  filtersContainer: {
    paddingHorizontal: 20,
    marginBottom: 10,
  },
  filterButton: {
    paddingHorizontal: 16,
    paddingVertical: 8,
    marginRight: 10,
    borderRadius: 20,
    backgroundColor: 'rgba(255, 255, 255, 0.95)',
    borderWidth: 1,
    borderColor: 'rgba(0, 0, 0, 0.1)',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.1,
    shadowRadius: 2,
    elevation: 1,
  },
  selectedFilterButton: {
    backgroundColor: COLORS.primary,
    borderColor: COLORS.primary,
  },
  filterButtonText: {
    fontSize: 14,
    color: COLORS.textSecondary,
  },
  selectedFilterButtonText: {
    color: 'white',
  },
  deliveriesContainer: {
    flex: 1,
    paddingHorizontal: 20,
  },
  Card: {
    backgroundColor: COLORS.cardBackground,
    borderRadius: 15,
    padding: 16,
    marginBottom: 12,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.15,
    shadowRadius: 6,
    elevation: 4,
    marginRight: 16,
    width: 200,
    height: 'auto',
  },
  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: 12,
  },
  deliveryTitle: {
    fontSize: 16,
    fontWeight: 'bold',
    color: COLORS.textPrimary,
    flex: 1,
    textAlign: 'right',
  },
  deliveryPrice: {
    fontSize: 18,
    fontWeight: 'bold',
    color: COLORS.success,
  },
  routeContainer: {
    marginBottom: 12,
  },
  routeText: {
    fontSize: 14,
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
    fontSize: 12,
    color: COLORS.textSecondary,
    textAlign: 'right',
  },
  typeTag: {
    backgroundColor: COLORS.accent,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 4,
  },
  typeTagText: {
    fontSize: 10,
    color: 'white',
    fontWeight: 'bold',
  },
  emptyContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingTop: 100,
    minWidth: 300,
  },
  emptyText: {
    fontSize: 16,
    color: COLORS.textSecondary,
    textAlign: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.9)',
    padding: 20,
    borderRadius: 8,
  },
});

export default HomeScreen;
