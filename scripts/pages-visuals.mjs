export const publicVisuals = [
  'favicon.svg',
  ...['beginning','love','reunion'].map(name=>`sample/${name}.webp`),
  ...['clouds-compact','clouds','earth-compact','earth','jupiter','lunar-color-compact','lunar-color',
    'lunar-relief-compact','lunar-relief','mars-relief-compact','mars-relief','mars','mercury',
    'milky-way-compact','milky-way','moon','neptune','night-compact','night','saturn-compact','saturn','sun','venus',
  ].map(name=>`space/${name}.webp`),
  'space/rings.png',
  ...['earth','jupiter','mars','mercury','moon','neptune','saturn','sun','venus'].map(name=>`space/thumbs/${name}.webp`),
];
