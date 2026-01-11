// src/screens/DeliveryDetailsScreen.tsx
import React from 'react'; // Import React
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  ScrollView,
  Alert,
  Linking,
} from 'react-native'; // Import React Native UI components
import { StackNavigationProp } from '@react-navigation/stack'; // Import navigation prop type
import { RouteProp } from '@react-navigation/native'; // Import route prop type for parameters
import { RootStackParamList } from '../types/navigation'; // Import shared navigation types
import { COLORS } from '../constants/Colors'; // Import color constants

type DeliveryDetailsScreenProps = { // Define component props type
  navigation: StackNavigationProp<RootStackParamList, 'DeliveryDetails'>; // Navigation prop with proper typing
  route: RouteProp<RootStackParamList, 'DeliveryDetails'>; // Route prop to access passed parameters
};

function DeliveryDetailsScreen({ navigation, route }: DeliveryDetailsScreenProps): React.JSX.Element {
  const { deliveryId } = route.params; // Extract delivery ID from route parameters

  // Sample delivery data - in real app, this would be fetched from server using the deliveryId
  const delivery = {
    id: deliveryId,
    title: 'משלוח מסמכים חשובים',
    origin: 'תל אביב - רחוב דיזנגוף 50',
    destination: 'ירושלים - רחוב יפו 25',
    price: 50,
    date: '2025-01-15',
    weight: '1 ק"ג',
    type: 'מסמכים',
    description: 'מסמכים משפטיים חשובים הדורשים טיפול זהיר. אין צורך בקירור או תנאים מיוחדים.',
    senderName: 'יוסי כהן',
    senderPhone: '052-1234567',
    urgency: 'רגיל',
    pickupTime: '09:00-17:00',
    deliveryTime: 'עד 18:00',
  };

  const handleCall = () => { // Function to handle phone call
    Alert.alert(
      'התקשרות',
      `האם ברצונך להתקשר ל${delivery.senderName}?`,
      [
        { text: 'ביטול', style: 'cancel' },
        { 
          text: 'התקשר', 
          onPress: () => Linking.openURL(`tel:${delivery.senderPhone}`) // Open phone app with number
        }
      ]
    );
  };

  const handleInterested = () => { // Function to handle interest in delivery
    Alert.alert(
      'עניין במשלוח',
      'הודעת העניין נשלחה לשולח המשלוח. הוא יוכל ליצור איתך קשר בקרוב.',
      [
        {
          text: 'אישור',
          onPress: () => navigation.navigate('MainTabs') // Navigate back to home
        }
      ]
    );
  };

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backButton}>
          <Text style={styles.backButtonText}>← חזרה</Text>
        </TouchableOpacity>
        <Text style={styles.headerTitle}>פרטי משלוח</Text>
        <View style={styles.placeholder} /> {/* Empty view for layout balance */}
      </View>

      <ScrollView style={styles.content}>
        <View style={styles.mainCard}>
          <View style={styles.titleSection}>
            <Text style={styles.deliveryTitle}>{delivery.title}</Text>
            <View style={styles.priceContainer}>
              <Text style={styles.priceText}>₪{delivery.price}</Text>
              <Text style={styles.priceLabel}>תמורה</Text>
            </View>
          </View>

          <View style={styles.routeSection}>
            <View style={styles.routeItem}>
              <Text style={styles.routeLabel}>מוצא</Text>
              <Text style={styles.routeValue}>{delivery.origin}</Text>
            </View>
            <View style={styles.routeConnector} />
            <View style={styles.routeItem}>
              <Text style={styles.routeLabel}>יעד</Text>
              <Text style={styles.routeValue}>{delivery.destination}</Text>
            </View>
          </View>
        </View>

        <View style={styles.detailsCard}>
          <Text style={styles.sectionTitle}>פרטי המשלוח</Text>
          
          <View style={styles.detailRow}>
            <Text style={styles.detailLabel}>תאריך:</Text>
            <Text style={styles.detailValue}>{delivery.date}</Text>
          </View>

          <View style={styles.detailRow}>
            <Text style={styles.detailLabel}>משקל משוער:</Text>
            <Text style={styles.detailValue}>{delivery.weight}</Text>
          </View>

          <View style={styles.detailRow}>
            <Text style={styles.detailLabel}>סוג חבילה:</Text>
            <View style={styles.typeTag}>
              <Text style={styles.typeTagText}>{delivery.type}</Text>
            </View>
          </View>

          <View style={styles.detailRow}>
            <Text style={styles.detailLabel}>דחיפות:</Text>
            <Text style={styles.detailValue}>{delivery.urgency}</Text>
          </View>

          <View style={styles.detailRow}>
            <Text style={styles.detailLabel}>שעות איסוף:</Text>
            <Text style={styles.detailValue}>{delivery.pickupTime}</Text>
          </View>

          <View style={styles.detailRow}>
            <Text style={styles.detailLabel}>זמן מסירה רצוי:</Text>
            <Text style={styles.detailValue}>{delivery.deliveryTime}</Text>
          </View>
        </View>

        {delivery.description && ( // Show description section only if description exists
          <View style={styles.descriptionCard}>
            <Text style={styles.sectionTitle}>תיאור נוסף</Text>
            <Text style={styles.descriptionText}>{delivery.description}</Text>
          </View>
        )}

        <View style={styles.contactCard}>
          <Text style={styles.sectionTitle}>פרטי קשר</Text>
          <View style={styles.contactInfo}>
            <Text style={styles.contactName}>{delivery.senderName}</Text>
            <TouchableOpacity style={styles.phoneButton} onPress={handleCall}>
              <Text style={styles.phoneButtonText}>📞 {delivery.senderPhone}</Text>
            </TouchableOpacity>
          </View>
        </View>
      </ScrollView>

      <View style={styles.bottomActions}>
        <TouchableOpacity style={styles.interestedButton} onPress={handleInterested}>
          <Text style={styles.interestedButtonText}>אני מעוניין במשלוח הזה</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: 20,
    backgroundColor: COLORS.cardBackground,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
  backButton: {
    paddingHorizontal: 16,
    paddingVertical: 8,
  },
  backButtonText: {
    color: COLORS.primary,
    fontSize: 16,
  },
  headerTitle: {
    fontSize: 18,
    fontWeight: 'bold',
    color: COLORS.textPrimary,
  },
  placeholder: {
    width: 60,
  },
  content: {
    flex: 1,
    padding: 20,
  },
  mainCard: {
    backgroundColor: COLORS.cardBackground,
    borderRadius: 12,
    padding: 20,
    marginBottom: 16,
    shadowColor: COLORS.shadow,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 8,
    elevation: 4,
  },
  titleSection: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: 20,
  },
  deliveryTitle: {
    fontSize: 20,
    fontWeight: 'bold',
    color: COLORS.textPrimary,
    flex: 1,
    textAlign: 'right',
    marginRight: 16,
  },
  priceContainer: {
    alignItems: 'center',
  },
  priceText: {
    fontSize: 24,
    fontWeight: 'bold',
    color: COLORS.secondary,
  },
  priceLabel: {
    fontSize: 12,
    color: COLORS.textSecondary,
    marginTop: 2,
  },
  routeSection: {
    marginTop: 12,
  },
  routeItem: {
    marginBottom: 12,
  },
  routeLabel: {
    fontSize: 12,
    color: COLORS.textSecondary,
    marginBottom: 4,
    textAlign: 'right',
  },
  routeValue: {
    fontSize: 16,
    color: COLORS.textPrimary,
    textAlign: 'right',
  },
  routeConnector: {
    width: 2,
    height: 20,
    backgroundColor: COLORS.primary,
    alignSelf: 'flex-end',
    marginRight: 8,
    marginBottom: 8,
  },
  detailsCard: {
    backgroundColor: COLORS.cardBackground,
    borderRadius: 12,
    padding: 20,
    marginBottom: 16,
    shadowColor: COLORS.shadow,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 3,
  },
  sectionTitle: {
    fontSize: 18,
    fontWeight: 'bold',
    color: COLORS.textPrimary,
    marginBottom: 16,
    textAlign: 'right',
  },
  detailRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  detailLabel: {
    fontSize: 14,
    color: COLORS.textSecondary,
    flex: 1,
    textAlign: 'right',
  },
  detailValue: {
    fontSize: 14,
    color: COLORS.textPrimary,
    fontWeight: '500',
  },
  typeTag: {
    backgroundColor: COLORS.accent,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 4,
  },
  typeTagText: {
    fontSize: 12,
    color: 'white',
    fontWeight: 'bold',
  },
  descriptionCard: {
    backgroundColor: COLORS.cardBackground,
    borderRadius: 12,
    padding: 20,
    marginBottom: 16,
    shadowColor: COLORS.shadow,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 3,
  },
  descriptionText: {
    fontSize: 14,
    color: COLORS.textPrimary,
    lineHeight: 22,
    textAlign: 'right',
  },
  contactCard: {
    backgroundColor: COLORS.cardBackground,
    borderRadius: 12,
    padding: 20,
    marginBottom: 100,
    shadowColor: COLORS.shadow,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 3,
  },
  contactInfo: {
    alignItems: 'flex-end',
  },
  contactName: {
    fontSize: 16,
    fontWeight: 'bold',
    color: COLORS.textPrimary,
    marginBottom: 8,
    textAlign: 'right',
  },
  phoneButton: {
    backgroundColor: COLORS.primary,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 8,
  },
  phoneButtonText: {
    color: 'white',
    fontSize: 16,
    fontWeight: 'bold',
  },
  bottomActions: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    backgroundColor: COLORS.cardBackground,
    padding: 20,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
  },
  interestedButton: {
    backgroundColor: COLORS.primary,
    borderRadius: 12,
    padding: 16,
    alignItems: 'center',
  },
  interestedButtonText: {
    color: 'white',
    fontSize: 18,
    fontWeight: 'bold',
  },
});

export default DeliveryDetailsScreen;