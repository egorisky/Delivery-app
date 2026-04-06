// src/screens/InfoHubScreen.tsx
import React, { useCallback, useEffect, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Linking,
  Alert,
  Platform,
} from 'react-native';
import { useRoute, useNavigation, RouteProp } from '@react-navigation/native';
import { StackNavigationProp } from '@react-navigation/stack';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import { RootStackParamList } from '../types/navigation';
import { COLORS, SPACING, RADIUS, TYPO } from '../constants/Colors';

export type InfoHubSegment = 'safety' | 'help' | 'about';

type InfoHubRoute = RouteProp<RootStackParamList, 'InfoHub'>;
type InfoHubNav = StackNavigationProp<RootStackParamList, 'InfoHub'>;

/** Shown at bottom of About — align with product marketing */
const APP_DISPLAY_VERSION = 'MVP v1.0.0';

const SUPPORT_EMAIL = 'support@fillit.app';
const SUPPORT_PHONE_DISPLAY = '03-000-0000';
const SUPPORT_PHONE_TEL = '+97230000000';

const SEGMENTS: { key: InfoHubSegment; label: string }[] = [
  { key: 'safety', label: 'בטיחות' },
  { key: 'help', label: 'עזרה' },
  { key: 'about', label: 'אודות' },
];

export default function InfoHubScreen(): React.JSX.Element {
  const navigation = useNavigation<InfoHubNav>();
  const route = useRoute<InfoHubRoute>();
  const insets = useSafeAreaInsets();
  const initial = route.params?.initialSegment ?? 'safety';
  const [segment, setSegment] = useState<InfoHubSegment>(initial);

  useEffect(() => {
    if (route.params?.initialSegment) {
      setSegment(route.params.initialSegment);
    }
  }, [route.params?.initialSegment]);

  const openMail = useCallback(() => {
    const url = `mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent('תמיכה — Fill It')}`;
    Linking.canOpenURL(url).then((ok) => {
      if (ok) Linking.openURL(url);
      else Alert.alert('שגיאה', 'לא ניתן לפתוח את הדוא״ל מהמכשיר.');
    });
  }, []);

  const openPhone = useCallback(() => {
    Linking.openURL(`tel:${SUPPORT_PHONE_TEL}`).catch(() =>
      Alert.alert('שגיאה', 'לא ניתן להתחיל שיחה מהמכשיר.'),
    );
  }, []);

  const reportIssue = useCallback(() => {
    Alert.alert(
      'דיווח על בעיה / הונאה',
      'כאן יתווסף טופס דיווח מפורט. בינתיים ניתן לפנות לתמיכה בדוא״ל או בטלפון.',
      [
        { text: 'סגור', style: 'cancel' },
        { text: 'דוא״ל', onPress: openMail },
      ],
    );
  }, [openMail]);

  return (
    <View style={[styles.root, { paddingTop: insets.top }]}>
      <View style={styles.header}>
        <TouchableOpacity
          onPress={() => navigation.goBack()}
          style={styles.backBtn}
          hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
          accessibilityLabel="חזרה"
        >
          <Icon name="chevron-right" size={28} color={COLORS.textPrimary} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>מידע ותמיכה</Text>
        <View style={styles.headerSpacer} />
      </View>

      <View style={styles.segmentRow}>
        {SEGMENTS.map(({ key, label }) => {
          const active = segment === key;
          return (
            <TouchableOpacity
              key={key}
              style={[styles.segmentChip, active && styles.segmentChipActive]}
              onPress={() => setSegment(key)}
              activeOpacity={0.85}
            >
              <Text style={[styles.segmentLabel, active && styles.segmentLabelActive]}>{label}</Text>
            </TouchableOpacity>
          );
        })}
      </View>

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        {segment === 'safety' && <SafetySection />}
        {segment === 'help' && (
          <HelpSection onReport={reportIssue} onMail={openMail} onPhone={openPhone} />
        )}
        {segment === 'about' && <AboutSection />}
      </ScrollView>
    </View>
  );
}

function SafetySection() {
  const items: { icon: string; title: string; body: string; iconColor: string }[] = [
    {
      icon: 'two-factor-authentication',
      title: 'אימות PIN דו-שלבי',
      body:
        'במסירה נדרש קוד בן 4 ספרות מהמקבל. השולח והנהג רואים סטטוס ברור — כך מפחיתים מסירה לצד הלא נכון ומגבירים אחריות הדדית.',
      iconColor: COLORS.primary,
    },
    {
      icon: 'map-marker-radius',
      title: 'פרוטוקול משימת חילוץ (Rescue)',
      body:
        'במקרי תקלה המשלוח יכול לעבור למצב חילוץ: נקודת איסוף מעודכנת, מעקב אחרי ההקשר, והעברות כספיות נעולות עד לסגירה מסודרת — כדי להגן על השולח ועל הנהגים.',
      iconColor: '#66BB6A',
    },
    {
      icon: 'star-check-outline',
      title: 'מוניטין נהגים',
      body:
        'דירוגים והיסטוריית ביצועים נשמרים בפרופיל. בחירת נהגים מאושרים ושקיפות לשולחים מחזקות אמון במערכת.',
      iconColor: '#FFB74D',
    },
  ];

  return (
    <View>
      <Text style={styles.sectionIntro}>
        איך אנחנו שומרים עליכם במסלול המשלוח — בקצרה ובבירור.
      </Text>
      {items.map((item) => (
        <View key={item.title} style={styles.featureCard}>
          <View style={[styles.featureIconWrap, { backgroundColor: `${item.iconColor}22` }]}>
            <Icon name={item.icon} size={26} color={item.iconColor} />
          </View>
          <View style={styles.featureTextCol}>
            <Text style={styles.featureTitle}>{item.title}</Text>
            <Text style={styles.featureBody}>{item.body}</Text>
          </View>
        </View>
      ))}
    </View>
  );
}

function HelpSection({
  onReport,
  onMail,
  onPhone,
}: {
  onReport: () => void;
  onMail: () => void;
  onPhone: () => void;
}) {
  const faq: { q: string; a: string }[] = [
    {
      q: 'מה אם הנהג לא מגיע?',
      a: 'בדקו את זמן האיסוף המתוכנן בפרטי המשלוח. אם אין מענה — פנו לתמיכה או דווחו על בעיה; ניתן גם להפעיל תהליך חילוץ לפי תנאי השירות.',
    },
    {
      q: 'איך מבטלים משלוח?',
      a: 'ביטולים מנוהלים לפי סטטוס המשלוח והסכם בין הצדדים. פרטים מלאים יופיעו כאן בגרסה הבאה.',
    },
    {
      q: 'איך משלמים?',
      a: 'תשלום מאובטח דרך ספק הסליקה יתווסף בהדרגה. כרגע המערכת מתמקדת בתיאום ובאמון בין משתמשים.',
    },
  ];

  return (
    <View>
      <TouchableOpacity style={styles.primaryCta} onPress={onReport} activeOpacity={0.9}>
        <Icon name="shield-alert-outline" size={22} color="#0A0F12" />
        <Text style={styles.primaryCtaText}>דיווח על בעיה / הונאה</Text>
      </TouchableOpacity>

      <Text style={styles.subActionsTitle}>יצירת קשר</Text>
      <View style={styles.supportRow}>
        <TouchableOpacity style={styles.supportBtn} onPress={onPhone} activeOpacity={0.85}>
          <Icon name="phone-outline" size={22} color={COLORS.primary} />
          <Text style={styles.supportBtnText}>{SUPPORT_PHONE_DISPLAY}</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.supportBtn} onPress={onMail} activeOpacity={0.85}>
          <Icon name="email-outline" size={22} color={COLORS.primary} />
          <Text style={styles.supportBtnText} numberOfLines={1}>
            {SUPPORT_EMAIL}
          </Text>
        </TouchableOpacity>
      </View>

      <Text style={styles.faqTitle}>שאלות נפוצות</Text>
      {faq.map((row) => (
        <View key={row.q} style={styles.faqCard}>
          <Text style={styles.faqQ}>{row.q}</Text>
          <Text style={styles.faqA}>{row.a}</Text>
        </View>
      ))}
    </View>
  );
}

function AboutSection() {
  return (
    <View>
      <View style={styles.legalBlock}>
        <Text style={styles.legalTitle}>תנאי שימוש (Terms of Service)</Text>
        <Text style={styles.legalPlaceholder}>
          כאן יוצג טקסט משפטי מלא של תנאי השימוש באפליקציה, לרבות זכויות והתחייבויות משתמשים, נהגים,
          ושולחים, מגבלות אחריות, ופתרון מחלוקות. הטקסט יסופק על ידי ייעוץ משפטי ויוטמע בגרסה סופית.
        </Text>
      </View>

      <View style={styles.legalBlock}>
        <Text style={styles.legalTitle}>מדיניות פרטיות (Privacy Policy)</Text>
        <Text style={styles.legalPlaceholder}>
          כאן יוצג הסבר מפורט על איסוף נתונים, שימוש במיקום, אחסון ב-Firebase, הודעות דחיפה, זכויות
          עיון ומחיקה לפי דין, ושמירת מידע. הטקסט יוכן ע״י ייעוץ משפטי ויוטמע בגרסה סופית.
        </Text>
      </View>

      <View style={styles.versionFooter}>
        <Icon name="information-outline" size={18} color={COLORS.textSecondary} />
        <Text style={styles.versionText}>גרסת אפליקציה: {APP_DISPLAY_VERSION}</Text>
      </View>
      <Text style={styles.versionHint}>
        {Platform.OS === 'ios' ? 'iOS' : 'Android'} · מצב MVP
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  header: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: SPACING.sm,
    paddingVertical: SPACING.sm,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: COLORS.border,
  },
  backBtn: {
    padding: SPACING.sm,
    width: 48,
    alignItems: 'center',
  },
  headerTitle: {
    ...TYPO.h3,
    color: COLORS.textPrimary,
    flex: 1,
    textAlign: 'center',
  },
  headerSpacer: {
    width: 48,
  },
  segmentRow: {
    flexDirection: 'row-reverse',
    justifyContent: 'center',
    gap: SPACING.sm,
    paddingHorizontal: SPACING.lg,
    paddingVertical: SPACING.md,
  },
  segmentChip: {
    paddingVertical: SPACING.sm,
    paddingHorizontal: SPACING.lg,
    borderRadius: RADIUS.pill,
    backgroundColor: COLORS.cardBackground,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  segmentChipActive: {
    backgroundColor: 'rgba(0, 179, 179, 0.2)',
    borderColor: COLORS.primary,
  },
  segmentLabel: {
    ...TYPO.smBold,
    color: COLORS.textSecondary,
  },
  segmentLabelActive: {
    color: COLORS.primary,
  },
  scroll: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: SPACING.lg,
    paddingBottom: SPACING.xxl * 2,
  },
  sectionIntro: {
    ...TYPO.sm,
    color: COLORS.textSecondary,
    textAlign: 'right',
    marginBottom: SPACING.lg,
    lineHeight: 22,
  },
  featureCard: {
    flexDirection: 'row-reverse',
    alignItems: 'flex-start',
    gap: SPACING.md,
    backgroundColor: COLORS.cardBackground,
    borderRadius: RADIUS.xl,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: SPACING.lg,
    marginBottom: SPACING.md,
  },
  featureIconWrap: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
  featureTextCol: {
    flex: 1,
  },
  featureTitle: {
    ...TYPO.bodyBold,
    color: COLORS.textPrimary,
    textAlign: 'right',
    marginBottom: SPACING.xs,
  },
  featureBody: {
    ...TYPO.sm,
    color: COLORS.textSecondary,
    textAlign: 'right',
    lineHeight: 21,
  },
  primaryCta: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    justifyContent: 'center',
    gap: SPACING.sm,
    backgroundColor: COLORS.primary,
    paddingVertical: SPACING.md + 2,
    borderRadius: RADIUS.lg,
    marginBottom: SPACING.xl,
  },
  primaryCtaText: {
    ...TYPO.bodyBold,
    color: '#0A0F12',
  },
  subActionsTitle: {
    ...TYPO.smBold,
    color: COLORS.textSecondary,
    textAlign: 'right',
    marginBottom: SPACING.sm,
  },
  supportRow: {
    gap: SPACING.sm,
    marginBottom: SPACING.xl,
  },
  supportBtn: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: SPACING.md,
    backgroundColor: COLORS.cardBackground,
    borderRadius: RADIUS.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    paddingVertical: SPACING.md,
    paddingHorizontal: SPACING.lg,
  },
  supportBtnText: {
    ...TYPO.body,
    color: COLORS.textPrimary,
    flex: 1,
    textAlign: 'right',
  },
  faqTitle: {
    ...TYPO.bodyBold,
    color: COLORS.textPrimary,
    textAlign: 'right',
    marginBottom: SPACING.md,
  },
  faqCard: {
    backgroundColor: COLORS.cardBackground,
    borderRadius: RADIUS.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: SPACING.lg,
    marginBottom: SPACING.md,
  },
  faqQ: {
    ...TYPO.smBold,
    color: COLORS.textPrimary,
    textAlign: 'right',
    marginBottom: SPACING.sm,
  },
  faqA: {
    ...TYPO.sm,
    color: COLORS.textSecondary,
    textAlign: 'right',
    lineHeight: 21,
  },
  legalBlock: {
    backgroundColor: COLORS.cardBackground,
    borderRadius: RADIUS.xl,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: SPACING.lg,
    marginBottom: SPACING.lg,
  },
  legalTitle: {
    ...TYPO.bodyBold,
    color: COLORS.textPrimary,
    textAlign: 'right',
    marginBottom: SPACING.md,
  },
  legalPlaceholder: {
    ...TYPO.sm,
    color: COLORS.textSecondary,
    textAlign: 'right',
    lineHeight: 22,
  },
  versionFooter: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    justifyContent: 'center',
    gap: SPACING.sm,
    marginTop: SPACING.lg,
    paddingTop: SPACING.lg,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: COLORS.border,
  },
  versionText: {
    ...TYPO.smBold,
    color: COLORS.textSecondary,
  },
  versionHint: {
    ...TYPO.xs,
    color: COLORS.textSecondary,
    textAlign: 'center',
    marginTop: SPACING.xs,
    opacity: 0.85,
  },
});
