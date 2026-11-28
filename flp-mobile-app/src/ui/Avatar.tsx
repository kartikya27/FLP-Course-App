import { useState } from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';
import { initials } from '../lib/format';
import { colors } from './theme';

// Initials, or the person's photo when there is one (initials stay if it fails to load).
export function Avatar({
  name,
  size = 40,
  staff,
  photoUrl,
}: {
  name: string | null;
  size?: number;
  staff?: boolean;
  photoUrl?: string | null;
}) {
  const [failed, setFailed] = useState(false);
  if (photoUrl && !failed) {
    return (
      <Image
        source={{ uri: photoUrl }}
        accessibilityIgnoresInvertColors
        onError={() => setFailed(true)}
        style={[styles.avatar, { width: size, height: size, borderRadius: size / 2 }]}
      />
    );
  }
  return (
    <View
      style={[
        styles.avatar,
        { width: size, height: size, borderRadius: size / 2 },
        staff && styles.staff,
      ]}
    >
      <Text style={[styles.text, { fontSize: size * 0.38 }, staff && styles.staffText]}>{initials(name)}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  avatar: { backgroundColor: colors.primarySoft, alignItems: 'center', justifyContent: 'center' },
  staff: { backgroundColor: colors.primary },
  text: { fontWeight: '700', color: colors.primary },
  staffText: { color: '#FFFFFF' },
});
