// FLP Worldwide logo, rebuilt as vectors from the supplied artwork.
// Every coordinate is in the 1280-unit space the artwork was measured in.

export const BRAND = { blue: '#3667AC', green: '#5DB995', ink: '#292928' } as const;

// The horizontal lockup: mark, then "FLP", with "WORLDWIDE" under the letters.
export const LOCKUP = { x: 135, y: 458, width: 1013, height: 364 } as const;

export const MARK = { x: 135, y: 458, size: 364, stroke: 23 } as const;

// The mark in four quarters (each 182 × 182), so the splash can fly them in.
export const QUARTER = 182;
export const QUADRANTS = [
  {
    key: 'tl',
    x: 135,
    y: 458,
    from: { x: -1, y: -1 },
    paths: ['M305 473H262A40 40 0 0 0 222 513V625', 'M151 625V583A40 40 0 0 1 191 543H305'],
  },
  {
    key: 'tr',
    x: 317,
    y: 458,
    from: { x: 1, y: -1 },
    paths: ['M329 473H372A40 40 0 0 1 412 513V625', 'M483 625V583A40 40 0 0 0 443 543H329'],
  },
  {
    key: 'bl',
    x: 135,
    y: 640,
    from: { x: -1, y: 1 },
    paths: ['M305 807H262A40 40 0 0 1 222 767V655', 'M151 655V697A40 40 0 0 0 191 737H305'],
  },
  {
    key: 'br',
    x: 317,
    y: 640,
    from: { x: 1, y: 1 },
    paths: ['M329 807H372A40 40 0 0 0 412 767V655', 'M483 655V697A40 40 0 0 1 443 737H329'],
  },
] as const;

export const SQUARE = 45;
export const SQUARES = [
  { x: 260, y: 581 },
  { x: 329, y: 581 },
  { x: 260, y: 654 },
  { x: 329, y: 654 },
] as const;

export const LETTERS = [
  { key: 'F', x: 618, y: 479, width: 149, height: 217, path: 'M618 479H767V528H670V564H758V613H670V696H618Z' },
  { key: 'L', x: 801, y: 479, width: 140, height: 217, path: 'M801 479H853V647H941V696H801Z' },
  {
    key: 'P',
    x: 972,
    y: 479,
    width: 170.5,
    height: 217,
    path: 'M972 479H1068A74.5 74.5 0 0 1 1068 628H1024V696H972ZM1024 529V579H1061A25 25 0 0 0 1061 529Z',
  },
] as const;

// "WORLDWIDES" is a transparent cut-out of the artwork (worldwides.png, 2× this size): the original
// letters plus an S, spread over the same width under "FLP".
export const WORLDWIDE = { x: 614, y: 741, width: 534, height: 66 } as const;

// Position of a piece inside the lockup, in points, for a lockup drawn `scale` points per unit.
export function place(piece: { x: number; y: number }, width: number, height: number, scale: number) {
  return {
    position: 'absolute' as const,
    left: (piece.x - LOCKUP.x) * scale,
    top: (piece.y - LOCKUP.y) * scale,
    width: width * scale,
    height: height * scale,
  };
}
