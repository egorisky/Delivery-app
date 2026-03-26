// ./constants/Colors.js

export const COLORS = {
  primary: '#00B3B3',
  secondary: '#0099CC',     // כדי ש-COLORS.secondary לא ישבור לך
  accent: '#00C896',        // תגיות/היילייטים
  background: '#1a1a1a',
  cardBackground: '#242424',

  textPrimary: '#F2F2F2',   // לא #fff מוחלט (יותר נעים בדארק)
  textSecondary: '#b3b3b3',

  success: '#00C896',
  error: '#FF4F4F',
  warning: '#FFC93C',
  info: '#0099CC',

  border: '#333333',
  borderColor: '#333333',   // alias כי אתה משתמש בזה כבר
};

// ריווחים עקביים במקום 8/10/12/15/16/20 בכל מקום
export const SPACING = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  xxl: 24,
  huge: 32,
};

// רדיוסים עקביים
export const RADIUS = {
  xs: 4,
  sm: 6,
  md: 8,
  lg: 12,
  xl: 16,
  pill: 999,
};

// סולם טיפוגרפיה – במקום “24 פה, 15 שם, 13 שם”
export const TYPO = {
  h1: { fontSize: 24, lineHeight: 30, fontWeight: '800' as const },
  h2: { fontSize: 20, lineHeight: 26, fontWeight: '800' as const },
  h3: { fontSize: 18, lineHeight: 24, fontWeight: '800' as const },

  body: { fontSize: 16, lineHeight: 22, fontWeight: '500' as const },
  bodyBold: { fontSize: 16, lineHeight: 22, fontWeight: '800' as const },

  sm: { fontSize: 14, lineHeight: 20, fontWeight: '500' as const },
  smBold: { fontSize: 14, lineHeight: 20, fontWeight: '800' as const },

  xs: { fontSize: 12, lineHeight: 16, fontWeight: '500' as const },
  xsBold: { fontSize: 12, lineHeight: 16, fontWeight: '800' as const },
};


// צללים “סטנדרטיים” (iOS) + elevations (Android)
export const SHADOW = {
  soft: {
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.12,
    shadowRadius: 6,
  },
  strong: {
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.18,
    shadowRadius: 12,
  },
  elevation: {
    sm: 2,
    md: 4,
    lg: 6,
    xl: 10,
  },
};

// “רכיבי בסיס” שחוזרים בכל מסך
export const COMPONENTS = {
  card: {
    backgroundColor: COLORS.cardBackground,
    borderRadius: RADIUS.xl,
    padding: SPACING.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
  },

  input: {
    borderWidth: 1,
    borderColor: 'rgba(0,0,0,0.10)',
    borderRadius: RADIUS.md,
    paddingHorizontal: SPACING.lg,
    paddingVertical: SPACING.md,
  },

  pill: {
    borderRadius: RADIUS.pill,
    paddingHorizontal: SPACING.lg,
    paddingVertical: SPACING.sm,
  },

  button: {
    height: 52,
    borderRadius: RADIUS.lg,
    alignItems: 'center',
    justifyContent: 'center',
  },
};
