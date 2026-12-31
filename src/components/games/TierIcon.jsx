// A small pixel picture for each of Tehom's tiers, in the tier's own color.
// '#' is that color, 'o' is light, 'x' is dark, '.' is empty.

const PICTURES = {
  plankton: [ // bubbles
    '...####.....', '..#....#....', '.#.oo...#...', '.#.o....#...', '.#......#...', '..#....#.##.',
    '...####.#..#', '........#..#', '..##.....##.', '.#..#.......', '.#..#.......', '..##........',
  ],
  clever: [ // an octopus
    '...######...', '..########..', '.##########.', '.##oo##oo##.', '.##ox##ox##.', '.##########.',
    '..########..', '.#.##..##.#.', '#..#....#..#', '#.##....##.#', '.##......##.',
  ],
  schooler: [ // a fish
    '.....###......', '...#######..##', '.##########.##', '###ox#########', '#####xx#######', '.##########.##',
    '...#######..##', '.....###......',
  ],
  rare: [ // a squid
    '.....##.....', '....####....', '...######...', '..########..', '....####....', '....####....', '...######...',
    '...#o##o#...', '...######...', '..#.#..#.#..', '.#..#..#..#.', '.#.#....#.#.', '...#....#...',
  ],
  deepcut: [ // an anglerfish
    '...####.....', '..#....#....', '..#....oo...', '..#....oo...', '..#######...', '.##########.', '#######ox##.',
    '############', '######o#o#o.', '######......', '#######o#o#.', '.##########.', '..#######...',
  ],
  tehom: [ // the gates of the deep, ajar
    '.....##.....', '...######...', '..###oo###..', '.##x#oo#x##.', '##x##oo##x##', '##x##oo##x##',
    '##xx#oo#xx##', '##x##oo##x##', '##x##oo##x##', '##x##oo##x##', '############', '############',
  ],
};
const COLORS = { '#': 'currentColor', o: '#fff', x: '#0b1424' };

export default function TierIcon({ tier, size = 48 }) {
  const rows = PICTURES[tier];
  const w = rows[0].length;
  return (
    <svg viewBox={`0 0 ${w} ${rows.length}`} width={size} height={size} shapeRendering="crispEdges" aria-hidden="true">
      {rows.flatMap((row, y) => [...row].map((k, x) => COLORS[k] && <rect key={`${x}-${y}`} x={x} y={y} width="1" height="1" fill={COLORS[k]} />))}
    </svg>
  );
}
