import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity, Image } from 'react-native';
import { COLORS } from '../constants/Colors';

/** Profile fields used for avatar + meta line (same as Notifications interest “room” header). */
export type CounterpartyRoomProfile = {
  profileImageUrl?: string;
  ratingAverage?: number;
  role?: string;
  vehicleType?: string;
};

export const interestRoomStyles = StyleSheet.create({
  room: {
    marginBottom: 16,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.background,
    overflow: 'hidden',
  },
  roomHeader: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingBottom: 8,
    gap: 10,
  },
  roomAvatar: { width: 44, height: 44, borderRadius: 22 },
  roomAvatarPh: {
    backgroundColor: COLORS.cardBackground,
    borderWidth: 1,
    borderColor: COLORS.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  roomAvatarPhText: { color: COLORS.textSecondary, fontWeight: '700' },
  roomHeaderText: { flex: 1, alignItems: 'flex-end' },
  roomNameLower: {
    fontSize: 15,
    fontWeight: '700',
    color: COLORS.textPrimary,
    textAlign: 'right',
    textTransform: 'lowercase',
  },
  roomMetaLower: {
    fontSize: 12,
    color: COLORS.textSecondary,
    textAlign: 'right',
    marginTop: 2,
    textTransform: 'lowercase',
  },
  roomCard: {
    backgroundColor: COLORS.cardBackground,
    padding: 15,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
  },
});

type Props = {
  displayName: string;
  profile?: CounterpartyRoomProfile | null;
  onPress?: () => void;
};

/**
 * Top block for interest-style cards: avatar, name (lowercase), meta (role · rating · vehicle).
 * Matches {@link NotificationsScreen} interest room header.
 */
export default function CounterpartyRoomHeader({ displayName, profile, onPress }: Props): React.JSX.Element {
  const cpRoleLabel =
    profile?.role === 'driver' ? 'נהג' : profile?.role === 'sender' ? 'שולח' : '';
  const cpRating =
    typeof profile?.ratingAverage === 'number' ? profile.ratingAverage.toFixed(1) : null;

  const headerInner = (
    <>
      {profile?.profileImageUrl ? (
        <Image source={{ uri: profile.profileImageUrl }} style={interestRoomStyles.roomAvatar} />
      ) : (
        <View style={[interestRoomStyles.roomAvatar, interestRoomStyles.roomAvatarPh]}>
          <Text style={interestRoomStyles.roomAvatarPhText}>?</Text>
        </View>
      )}
      <View style={interestRoomStyles.roomHeaderText}>
        <Text style={interestRoomStyles.roomNameLower}>{displayName}</Text>
        <Text style={interestRoomStyles.roomMetaLower}>
          {[cpRoleLabel, cpRating != null ? `${cpRating} ★` : null, profile?.vehicleType]
            .filter(Boolean)
            .join(' · ')}
        </Text>
      </View>
    </>
  );

  if (onPress) {
    return (
      <TouchableOpacity
        style={interestRoomStyles.roomHeader}
        onPress={onPress}
        activeOpacity={0.7}
        accessibilityRole="link"
        accessibilityLabel="מעבר לפרופיל"
      >
        {headerInner}
      </TouchableOpacity>
    );
  }

  return <View style={interestRoomStyles.roomHeader}>{headerInner}</View>;
}
