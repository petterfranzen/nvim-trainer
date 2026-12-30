// The keys that solve each level the way it is meant to be solved. Shared by
// playtest.mjs (typed) and playtest-thumb.mjs (tapped on the screen).
export const levelSequences = [
  { title: 'First Steps', keys: ['8', 'l', '2', 'j', '8', 'h', '2', 'j', '8', 'l', '2', 'j'] },
  { title: 'Line Endings', keys: ['$', 'j', 'j', '0', 'j', 'j', '$', 'j', 'j', '0'] },
  // Step up to the pit, then hop it with w - the pits sit on both sides of
  // the goal so a line jump ($) only lands past it, never on it.
  { title: 'Word Hops', keys: ['l', 'l', 'w'] },
  { title: 'Top and Bottom', keys: ['G', 'l', 'l', 'l', 'l', 'g', 'g'] },
  { title: 'Clear the Rubble', keys: ['8', 'l', '2', 'j', '8', 'h', '2', 'j', '8', 'l', '2', 'j', 'd', 'd'] },
  { title: 'Fetch and Place', keys: ['l', 'l', 'l', 'y', 'y', 'l', 'l', 'l', 'l', 'l', 'p', 'j', 'j'] },
  { title: 'Combined Trial', keys: ['w', 'G', '0', 'G', '$', 'd', 'd'] },
  { title: 'The Gauntlet', keys: ['G', 'h', 'h', 'y', 'y', 'l', 'l', 'p', 'j', 'j'] },
  // <space>ff, then "in" - already an unambiguous fuzzy match for
  // "index.ts" among the level's decoy files (utils.ts/router.ts have
  // no 'n' at all; config.ts's only 'n' comes before its only 'i') -
  // then Enter to warp straight onto the sealed vault's goal.
  { title: 'Find Files', keys: [' ', 'f', 'f', 'i', 'n', 'Enter'] },
  // Levels 10-17: no new keybindings, just chasms ('C', needs Far
  // Jump) and phase walls ('P', needs Phase) alongside everything
  // already known. See levels.ts's own header comment on this batch.
  { title: 'Deeper In', keys: ['j', '$', 'j', 'j', '0', 'j', 'j', 'l', 'l', 'l', 'y', 'y', 'l', 'l', 'l', 'l', 'l', 'p', 'l', 'l', 'l', 'l', 'j', 'j'] },
  { title: 'Far Jump', keys: ['w', 'e', 'G', 'e', 'y', 'y', 'b', 'b', 'j', 'p', 'G', 'e'] },
  { title: 'The Chasm', keys: ['G', 'w', 'g', 'g', 'w', 'e', 'G', 'b', 'G', 'w'] },
  // The whole point of this level is that ff needs no walking at all -
  // straight from the start tile to the vault.
  { title: 'Cross-Reference', keys: [' ', 'f', 'f', 'v', 'Enter'] },
  { title: 'Phase', keys: ['$', '3', 'j', '5', 'h', '2', 'k', '3', 'h', '2', 'j', 'h', 'y', 'y', '$', 'g', 'g', '0', 'l', 'G', '2', 'k', '$', 'p', '$'] },
  { title: 'Through the Wall', keys: ['l', 'l', 'l', 'l', 'l', 'l', 'l', 'l', 'l', 'l', 'l', 'l', 'l', 'j', 'j', 'h', 'h', 'h', 'h', 'h', 'h', 'h', 'h', 'h', 'h', 'h', 'h', 'j', 'j', 'l', 'l', 'l', 'l', 'l', 'l', 'l', 'l', 'l', 'l', 'l', 'l', 'j', 'j'] },
// w lands on the shaft where $ would fly past it; gg jumps over the door
  // room, which is then reached on foot through the phase walls.
  { title: 'Compound Interest', keys: ['w', 'G', '3', 'l', 'y', 'y', 'b', 'g', 'g', '3', 'j', '$', 'p', '$'] },
  { title: 'The Grid', keys: ['j', '$', 'j', 'j', '0', 'j', 'j', '$', 'j', 'j', '0', 'y', 'y', ' ', 'f', 'f', 'x', 'Enter', 'p', 'l', 'l'] },
  // The finds, one of each: f{x} onto the first x mark, ; on to the second
  // (the shaft column), G down, ; again to the next corridor's mark, G down
  // once more, then t{G} to stop just short of the goal and l on to it.
  { title: 'Sight Lines', keys: ['f', 'x', ';', 'G', ';', 'G', 't', 'G', 'l'] },
  // One find out to the key and , back to the door, then T{X} to the last shaft.
  { title: 'Look Back', keys: ['F', 'x', ';', ';', 'G', 'y', 'y', 'g', 'g', ',', ',', 'p', 'G', 'T', 'X', 'G'] },
];
