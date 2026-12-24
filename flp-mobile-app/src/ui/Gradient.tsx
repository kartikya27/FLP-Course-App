import { useId, useState, type ReactNode } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';

// A linear gradient background behind `children` (drawn with react-native-svg; no extra native module).
export function Gradient({
  from,
  to,
  direction = 'diagonal',
  style,
  children,
}: {
  from: string;
  to: string;
  direction?: 'vertical' | 'diagonal';
  style?: StyleProp<ViewStyle>;
  children?: ReactNode;
}) {
  const id = `g${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  const end = direction === 'vertical' ? { x2: '0', y2: '1' } : { x2: '1', y2: '1' };
  // The drawing is sized from the box's measured size: on Android a percentage-sized drawing can
  // keep its first height when the content grows, leaving a band at the bottom.
  const [size, setSize] = useState<{ width: number; height: number } | null>(null);
  return (
    <View
      style={style}
      onLayout={(e) => {
        const { width, height } = e.nativeEvent.layout;
        if (!size || size.width !== width || size.height !== height) setSize({ width, height });
      }}
    >
      <Svg
        width={size?.width ?? '100%'}
        height={size?.height ?? '100%'}
        style={StyleSheet.absoluteFill}
        pointerEvents="none"
      >
        <Defs>
          <LinearGradient id={id} x1="0" y1="0" {...end}>
            <Stop offset="0" stopColor={from} />
            <Stop offset="1" stopColor={to} />
          </LinearGradient>
        </Defs>
        <Rect width="100%" height="100%" fill={`url(#${id})`} />
      </Svg>
      {children}
    </View>
  );
}
