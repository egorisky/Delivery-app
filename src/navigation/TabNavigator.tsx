import React from 'react';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { View, Text, StyleSheet, Platform } from 'react-native';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';

// ייבוא המסכים
import HomeScreen from '../screens/HomeScreen';
import AccountScreen from '../screens/AccountScreen'; 
import { COLORS } from '../constants/Colors';

const Tab = createBottomTabNavigator();

function MyDeliveriesScreen() {
  return (
    <View style={styles.placeholderContainer}>
      <Text style={styles.placeholderText}>הפעילות שלי</Text>
    </View>
  );
}

export default function TabNavigator() {
  return (
    <Tab.Navigator
      screenOptions={{
        tabBarShowLabel: true, 
        headerShown: false,
        tabBarActiveTintColor: COLORS.primary, // עודכן לטורקיז
        tabBarInactiveTintColor: COLORS.textSecondary, // עודכן לאפור רך
        tabBarStyle: {
          backgroundColor: COLORS.cardBackground, // עודכן לרקע כרטיס כהה
          borderTopColor: COLORS.border, // עודכן לצבע הגבול שלך
          borderTopWidth: 1,
          height: Platform.OS === 'ios' ? 90 : 70, 
          paddingBottom: Platform.OS === 'ios' ? 30 : 12,
          paddingTop: 10,
        },
        tabBarLabelStyle: {
          fontSize: 12,
          fontWeight: '600',
        },
      }}
    >
      <Tab.Screen
        name="HomeTab"
        component={HomeScreen}
        options={{
          tabBarLabel: 'ראשי',
          tabBarIcon: ({ color, size, focused }) => (
            <Icon name={focused ? 'home-variant' : 'home-variant-outline'} size={size} color={color} />
          ),
        }}
      />

      <Tab.Screen
        name="MyDeliveries"
        component={MyDeliveriesScreen}
        options={{
          tabBarLabel: 'פעילות',
          tabBarIcon: ({ color, size, focused }) => (
            <Icon name={focused ? 'package-variant' : 'package-variant-closed'} size={size} color={color} />
          ),
        }}
      />

      <Tab.Screen
        name="Profile"
        component={AccountScreen} 
        options={{
          tabBarLabel: 'חשבון',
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
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: COLORS.background, // צבע רקע ראשי
  },
  placeholderText: {
    fontSize: 18,
    fontWeight: 'bold',
    color: COLORS.textPrimary, // טקסט לבן
  },
});