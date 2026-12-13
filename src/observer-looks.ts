// Heights in pond coordinates. watchingInSheet is for the archived sprite audit.
export const OBSERVER_LOOKS = {
  adult: [
    { name: 'Blue jacket and flat cap', height: 172, watchingInSheet: false },
    { name: 'Sage dress and daisy', height: 166, watchingInSheet: false },
    { name: 'Rust cardigan and indigo skirt', height: 158, watchingInSheet: false },
    { name: 'Straw boater and linen jacket', height: 178, watchingInSheet: true },
    { name: 'Navy sailor and cream trousers', height: 174, watchingInSheet: true },
    { name: 'Sunflower dress and rose ribbon', height: 167, watchingInSheet: true },
  ],
  kid: [
    { name: 'Ochre sweater', height: 119, watchingInSheet: false },
    { name: 'Coral dress and bow', height: 123, watchingInSheet: false },
    { name: 'Little sailor', height: 110, watchingInSheet: false },
    { name: 'Sunshine pinafore', height: 115, watchingInSheet: true },
    { name: 'Blue dress and pink ribbons', height: 123, watchingInSheet: true },
    { name: 'Russet vest and cap', height: 129, watchingInSheet: true },
  ],
} as const;

export const OBSERVER_DESIGNS = (['adult', 'kid'] as const).flatMap(age =>
  OBSERVER_LOOKS[age].map((look, index) => ({ ...look, age, look: index, design: `observer-${age}-${index}` })));
