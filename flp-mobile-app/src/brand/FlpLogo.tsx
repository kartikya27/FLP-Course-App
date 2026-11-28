import { Image, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import Svg, { Path, Rect } from 'react-native-svg';
import { BRAND, LETTERS, LOCKUP, MARK, QUADRANTS, SQUARE, SQUARES, WORLDWIDE, place } from './geometry';

const worldwide = require('./worldwides.png');

// The FLP mark alone (four corners and the green squares).
export function FlpMark({ size }: { size: number }) {
  return (
    <Svg width={size} height={size} viewBox={`${MARK.x} ${MARK.y} ${MARK.size} ${MARK.size}`}>
      <MarkShapes />
    </Svg>
  );
}

function MarkShapes() {
  return (
    <>
      {QUADRANTS.flatMap(q =>
        q.paths.map(d => <Path key={d} d={d} fill="none" stroke={BRAND.blue} strokeWidth={MARK.stroke} />),
      )}
      {SQUARES.map(s => (
        <Rect key={`${s.x}-${s.y}`} x={s.x} y={s.y} width={SQUARE} height={SQUARE} fill={BRAND.green} />
      ))}
    </>
  );
}

// Full lockup: mark, "FLP" and "WORLDWIDES". Set the height; the width follows.
export function FlpLogo({ height, style }: { height: number; style?: StyleProp<ViewStyle> }) {
  const scale = height / LOCKUP.height;
  const width = LOCKUP.width * scale;

  return (
    <View
      accessible
      accessibilityRole="image"
      accessibilityLabel="FLP Worldwides"
      style={[{ width, height }, style]}
    >
      <Svg
        width={width}
        height={height}
        viewBox={`${LOCKUP.x} ${LOCKUP.y} ${LOCKUP.width} ${LOCKUP.height}`}
        style={StyleSheet.absoluteFill}
      >
        <MarkShapes />
        {LETTERS.map(l => (
          <Path key={l.key} d={l.path} fill={BRAND.blue} fillRule="evenodd" />
        ))}
      </Svg>
      <Image
        source={worldwide}
        resizeMode="contain"
        style={place(WORLDWIDE, WORLDWIDE.width, WORLDWIDE.height, scale)}
      />
    </View>
  );
}
