import React from 'react';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { useNavigation, CommonActions } from '@react-navigation/native';
import { View, StyleSheet, Platform, TouchableOpacity } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import auth from '@react-native-firebase/auth';
import firestore from '@react-native-firebase/firestore';

import HomeScreen from '../screens/HomeScreen';
import AccountScreen from '../screens/AccountScreen';
import FavoritesScreen from '../screens/FavoritesScreen';
import { COLORS } from '../constants/Colors';
import NotificationsScreen from '../screens/NotificationsScreen';

const Tab = createBottomTabNavigator();

/** Placeholder screen for the middle "Post" tab - actual action is in tabBarButton */
function PostPlaceholderScreen() {
  return <View style={styles.placeholderContainer} />;
}

export default function TabNavigator() {
  const navigation = useNavigation();
  const insets = useSafeAreaInsets();

  const goToCreate = async () => {
    const root = navigation.getParent() ?? navigation;
    let screenName: 'CreateTrip' | 'CreateDelivery' = 'CreateDelivery';
    try {
      const uid = auth().currentUser?.uid;
      if (uid) {
        const snap = await firestore().collection('profiles').doc(uid).get();
        const role = snap.exists ? snap.data()?.role : null;
        if (role === 'driver') screenName = 'CreateTrip';
      }
    } catch (_) {
      // keep default CreateDelivery on error
    }
    root.dispatch(
      CommonActions.navigate({
        name: screenName,
      })
    );
  };

  return (
    <Tab.Navigator
      id={undefined}
      screenOptions={{
        tabBarShowLabel: false,
        headerShown: false,
        tabBarActiveTintColor: COLORS.primary,
        tabBarInactiveTintColor: COLORS.textSecondary,
        tabBarStyle: {
          backgroundColor: COLORS.cardBackground,
          borderTopColor: COLORS.border,
          borderTopWidth: 1,
          height: (Platform.OS === 'ios' ? 64 : 56) + insets.bottom,
          paddingBottom: (insets.bottom || 0) + (Platform.OS === 'ios' ? 8 : 4),
          paddingTop: 8,
        },
      }}
    >
      <Tab.Screen
        name="HomeTab"
        component={HomeScreen}
        options={{
          tabBarIcon: ({ color, size, focused }) => (
            <Icon name={focused ? 'home-variant' : 'home-variant-outline'} size={size} color={color} />
          ),
        }}
      />

      <Tab.Screen
        name="Favorites"
        component={FavoritesScreen}
        options={{
          tabBarIcon: ({ color, size, focused }) => (
            <Icon name={focused ? 'heart' : 'heart-outline'} size={size} color={color} />
          ),
        }}
      />

      <Tab.Screen
        name="PostTab"
        component={PostPlaceholderScreen}
        options={{
          tabBarButton: (props) => (
            <TouchableOpacity
              style={[styles.postTabButton, props.style]}
              onPress={goToCreate}
              activeOpacity={0.8}
              accessibilityRole="button"
              accessibilityLabel="פרסם"
            >
              {/* <View style={styles.postButton}> */}
                <Icon name="plus" size={28} color="#fff" />
              {/* </View> */}
            </TouchableOpacity>
          ),
        }}
      />

      <Tab.Screen
        name="Notifications"
        component={NotificationsScreen}
        options={{
          tabBarIcon: ({ color, size, focused }) => (
            <Icon name={focused ? 'bell' : 'bell-outline'} size={size} color={color} />
          ),
        }}
      />

      <Tab.Screen
        name="Profile"
        component={AccountScreen}
        options={{
          tabBarIcon: ({ color, size, focused }) => (
            <Icon name={focused ? 'account' : 'account-outline'} size={size} color={color} />
          ),
        }}
      />
    </Tab.Navigator>
  );
}

const styles = StyleSheet.create({
  placeholderContainer: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  postTabButton: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingTop: 4,
  },
  postButton: {
    width: 25,
    height: 25,
    borderRadius: 26,
    backgroundColor: COLORS.primary,
    justifyContent: 'center',
    alignItems: 'center',
  },
});