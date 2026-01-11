import React from 'react';
import { View, Text, StyleSheet, SafeAreaView, TouchableOpacity } from 'react-native';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import { COLORS } from '../constants/Colors';

export default function MyDeliveriesScreen() {
  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <Text style={styles.title}>הפעילות שלי</Text>
      </View>

      <View style={styles.emptyState}>
        <View style={styles.iconCircle}>
          <Icon name="package-variant" size={50} color="#CCC" />
        </View>
        <Text style={styles.emptyTitle}>אין משלוחים פעילים</Text>
        <Text style={styles.emptySubtitle}>כאן תוכל לעקוב אחרי משלוחים ששלחת או הובלות שביצעת.</Text>
        
        <TouchableOpacity style={styles.actionBtn}>
          <Text style={styles.actionBtnText}>הזמן משלוח חדש</Text>
        </TouchableOpacity>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#FFF' },
  header: { padding: 20, borderBottomWidth: 1, borderBottomColor: '#EEE' },
  title: { fontSize: 28, fontWeight: 'bold', textAlign: 'right', color: '#000' },
  emptyState: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 40 },
  iconCircle: { width: 100, height: 100, borderRadius: 50, backgroundColor: '#F6F6F6', justifyContent: 'center', alignItems: 'center', marginBottom: 20 },
  emptyTitle: { fontSize: 20, fontWeight: 'bold', color: '#000', marginBottom: 10 },
  emptySubtitle: { fontSize: 16, color: '#666', textAlign: 'center', lineHeight: 22 },
  actionBtn: { marginTop: 30, backgroundColor: '#000', paddingHorizontal: 25, paddingVertical: 12, borderRadius: 30 },
  actionBtnText: { color: '#FFF', fontWeight: 'bold', fontSize: 16 }
});