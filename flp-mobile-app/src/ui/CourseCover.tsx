import {
  BookOpen,
  Briefcase,
  HeartPulse,
  Megaphone,
  Sparkles,
  type LucideIcon,
} from 'lucide-react-native';
import { Image, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { radius } from './theme';

const palettes = [
  { bg: '#3667AC', blob: '#4A7CC2' },
  { bg: '#5DB995', blob: '#7BCBAB' },
  { bg: '#0EA5E9', blob: '#38BDF8' },
  { bg: '#F59E0B', blob: '#FBBF24' },
  { bg: '#EC4899', blob: '#F472B6' },
  { bg: '#8B5CF6', blob: '#A78BFA' },
];

const categoryIcons: Record<string, LucideIcon> = {
  business: Briefcase,
  wellness: HeartPulse,
  marketing: Megaphone,
  growth: Sparkles,
};

// Small stable hash so a course always gets the same colour.
function hash(text: string): number {
  let h = 0;
  for (let i = 0; i < text.length; i++) h = (h * 31 + text.charCodeAt(i)) % 1_000_003;
  return h;
}

// Shows the course thumbnail, or a colourful generated cover when there is none.
export function CourseCover({
  slug,
  categorySlug,
  thumbnailUrl,
  height = 120,
  style,
}: {
  slug: string;
  categorySlug?: string | null;
  thumbnailUrl?: string | null;
  height?: number;
  style?: StyleProp<ViewStyle>;
}) {
  if (thumbnailUrl) {
    return <Image source={{ uri: thumbnailUrl }} style={[styles.cover, { height }, style as object]} />;
  }
  const palette = palettes[hash(slug) % palettes.length]!;
  const Icon = (categorySlug && categoryIcons[categorySlug]) || BookOpen;
  return (
    <View style={[styles.cover, { height, backgroundColor: palette.bg }, style]}>
      <View style={[styles.blob, { backgroundColor: palette.blob, width: height * 1.4, height: height * 1.4 }]} />
      <Icon size={Math.round(height * 0.32)} color="#FFFFFF" />
    </View>
  );
}

const styles = StyleSheet.create({
  cover: {
    borderRadius: radius.md,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  blob: { position: 'absolute', borderRadius: 999, right: '-35%', top: '-45%', opacity: 0.6 },
});
