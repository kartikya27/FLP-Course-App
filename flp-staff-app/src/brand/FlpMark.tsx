import Svg, { Path, Rect } from 'react-native-svg';
import { colors } from '../ui/theme';

// The mark of the FLP logo, in the units of the artwork.
const PATHS = [
  'M305 473H262A40 40 0 0 0 222 513V625',
  'M151 625V583A40 40 0 0 1 191 543H305',
  'M329 473H372A40 40 0 0 1 412 513V625',
  'M483 625V583A40 40 0 0 0 443 543H329',
  'M305 807H262A40 40 0 0 1 222 767V655',
  'M151 655V697A40 40 0 0 0 191 737H305',
  'M329 807H372A40 40 0 0 0 412 767V655',
  'M483 655V697A40 40 0 0 1 443 737H329',
];
const SQUARES = [
  [260, 581],
  [329, 581],
  [260, 654],
  [329, 654],
] as const;

export function FlpMark({ size }: { size: number }) {
  return (
    <Svg width={size} height={size} viewBox="135 458 364 364">
      {PATHS.map(d => (
        <Path key={d} d={d} stroke={colors.primary} strokeWidth={23} fill="none" />
      ))}
      {SQUARES.map(([x, y]) => (
        <Rect key={`${x}-${y}`} x={x} y={y} width={45} height={45} fill={colors.brandGreen} />
      ))}
    </Svg>
  );
}
