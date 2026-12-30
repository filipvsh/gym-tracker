// Übungsliste. Muskel: Hauptmuskel zählt 1 Satz, Nebenmuskel 0,5.
// Felder: name, kind (kraft|explosiv|cardio), main, side, u (Wdh|Sek|m), bw (Körpergewicht zählt mit), imp (Aufprall: lauf|sprung), step (kg-Schritt)
export const GROUPS = ['Brust', 'Rücken', 'Schultern', 'Arme', 'Beine vorn', 'Beine hinten', 'Rumpf'];

const R = (name, kind, main, side = [], o = {}) => ({ name, kind, main: [].concat(main || []), side, u: 'Wdh', step: 2.5, ...o });
const B = 'Brust', L = 'Rücken', S = 'Schultern', A = 'Arme', V = 'Beine vorn', H = 'Beine hinten', C = 'Rumpf';

export const LIB = [
  // Beine
  R('Kniebeuge', 'kraft', V, [H, C], { step: 5 }), R('Frontkniebeuge', 'kraft', V, [H, C]), R('Goblet Squat', 'kraft', V, [H]),
  R('Kreuzheben', 'kraft', H, [L, C], { step: 5 }), R('Trap-Bar Deadlift', 'kraft', [V, H], [L], { step: 5 }), R('Rumänisches Kreuzheben', 'kraft', H, [L], { step: 5 }),
  R('Beinpresse', 'kraft', V, [H], { step: 10 }), R('Hackenschmidt', 'kraft', V, [H], { step: 5 }), R('Hip Thrust', 'kraft', H, [], { step: 5 }),
  R('Bulgarian Split Squat', 'kraft', V, [H]), R('Ausfallschritte', 'kraft', V, [H]), R('Step-ups', 'kraft', V, [H]),
  R('Beinbeuger', 'kraft', H), R('Beinstrecker', 'kraft', V), R('Nordic Curl', 'kraft', H, [], { bw: true }), R('Adduktoren', 'kraft', H),
  R('Wadenheben stehend', 'kraft', H, [], { step: 5 }), R('Wadenheben sitzend', 'kraft', H, [], { step: 5 }), R('Tibialis-Heben', 'kraft', V),
  R('Wandsitz', 'kraft', V, [], { u: 'Sek' }), R('Schlitten schieben', 'kraft', V, [H, C], { u: 'm', step: 10 }),
  // Drücken
  R('Bankdrücken', 'kraft', B, [S, A]), R('Schrägbank Langhantel', 'kraft', B, [S, A]), R('Schrägbank Kurzhantel', 'kraft', B, [S, A], { step: 2 }), R('Kurzhantel-Bankdrücken', 'kraft', B, [S, A], { step: 2 }),
  R('Schulterdrücken', 'kraft', S, [A]), R('Kurzhantel-Schulterdrücken', 'kraft', S, [A], { step: 2 }), R('Dips', 'kraft', B, [A, S], { bw: true }), R('Dips mit Gewicht', 'kraft', B, [A, S], { bw: true }),
  R('Liegestütze', 'kraft', B, [A, C], { bw: true }), R('Butterfly', 'kraft', B), R('Kabelzug Brust', 'kraft', B), R('Seitheben', 'kraft', S, [], { step: 1 }), R('Handstand-Liegestütze', 'kraft', S, [A], { bw: true }),
  R('Trizeps Pushdown', 'kraft', A), R('Trizeps über Kopf', 'kraft', A),
  // Ziehen
  R('Klimmzüge', 'kraft', L, [A], { bw: true }), R('Klimmzüge mit Gewicht', 'kraft', L, [A], { bw: true }), R('Muscle-up', 'kraft', L, [B, A], { bw: true }), R('Latzug', 'kraft', L, [A]),
  R('Langhantelrudern', 'kraft', L, [A]), R('T-Bar Rudern', 'kraft', L, [A], { step: 5 }), R('Kabelrudern', 'kraft', L, [A]), R('Kurzhantelrudern', 'kraft', L, [A], { step: 2 }),
  R('Face Pulls', 'kraft', S, [L]), R('Reverse Butterfly', 'kraft', S, [L]), R('Bizeps Curls', 'kraft', A, [], { step: 1 }), R('Hammer Curls', 'kraft', A, [], { step: 1 }), R('Rückenstrecker', 'kraft', L, [H]), R('Dead Hang', 'kraft', L, [A], { u: 'Sek', bw: true }),
  // Rumpf und Tragen
  R('Hanging Leg Raises', 'kraft', C, [], { bw: true }), R('Ab Wheel', 'kraft', C, [], { bw: true }), R('Pallof Press', 'kraft', C), R('Plank mit Gewicht', 'kraft', C, [], { u: 'Sek' }), R('Side Plank', 'kraft', C, [], { u: 'Sek', bw: true }),
  R('Kabel-Crunch', 'kraft', C), R('L-Sit', 'kraft', C, [A], { u: 'Sek', bw: true }), R('Farmers Walk', 'kraft', C, [L, A], { u: 'm', step: 4 }), R('Turkish Get-up', 'kraft', C, [S], { step: 2 }),
  // Explosiv
  R('Medball Slams', 'explosiv', C, [L], { step: 1 }), R('Medball-Wurf Wand', 'explosiv', C, [], { step: 1 }), R('Medball Brustpass', 'explosiv', B, [A], { step: 1 }), R('Medball-Wurf rückwärts', 'explosiv', H, [S], { step: 1 }),
  R('Kettlebell Swings', 'explosiv', H, [C], { step: 4 }), R('Explosive Liegestütze', 'explosiv', B, [A], { bw: true }), R('Landmine Push Press', 'explosiv', S, [V, A]), R('Push Press', 'explosiv', S, [V, A]),
  R('Power Clean', 'explosiv', H, [V, S]), R('Hang Clean', 'explosiv', H, [V, S]), R('Kurzhantel Snatch', 'explosiv', H, [S, V], { step: 2 }), R('Schlitten-Sprint', 'explosiv', V, [H], { u: 'm', step: 10 }),
  R('Box Jumps', 'explosiv', V, [H], { bw: true, imp: 'sprung' }), R('Standweitsprung', 'explosiv', V, [H], { bw: true, imp: 'sprung' }), R('Hürdensprünge', 'explosiv', V, [H], { bw: true, imp: 'sprung' }), R('Trap-Bar Jumps', 'explosiv', V, [H], { imp: 'sprung' }), R('Sprints', 'explosiv', H, [V], { u: 'm', bw: true, imp: 'sprung' }),
  // Ausdauer
  ...['SkiErg', 'Rudern', 'Rad', 'Assault Bike', 'Crosstrainer', 'Stairmaster', 'Schwimmen', 'Wandern', 'Skifahren'].map(n => R(n, 'cardio')),
  R('Laufen', 'cardio', [], [], { imp: 'lauf' }), R('Laufen Intervalle', 'cardio', [], [], { imp: 'lauf' }), R('Geh-Lauf-Wechsel', 'cardio', [], [], { imp: 'aufbau' }),
  ...['SkiErg lang', 'SkiErg Intervalle', 'Rudern lang', 'Rudern Intervalle', 'Rad lang', 'Rad Intervalle'].map(n => R(n, 'cardio')),
];

const MAP = new Map(LIB.map(e => [e.name.toLowerCase(), e]));
export function info(name, custom = []) {
  const k = String(name || '').trim().toLowerCase();
  const c = custom.find(x => x.name.toLowerCase() === k);
  return MAP.get(k) || (c ? { main: [], side: [], u: 'Wdh', step: 2.5, ...c } : { name, kind: 'kraft', main: [], side: [], u: 'Wdh', step: 2.5 });
}
// Ausdauer-Gerät: daran hängen Pace und Vergleich.
export function machine(name) {
  const n = String(name || '').toLowerCase();
  if (/ski-?erg/.test(n)) return 'ski';
  if (/^ruder|row/.test(n)) return 'row';
  if (/geh-lauf/.test(n)) return 'walkrun';
  if (/lauf|run|5 ?km/.test(n)) return 'run';
  if (/bike|rad\b|^rad/.test(n)) return 'bike';
  if (/schwimm|swim/.test(n)) return 'swim';
  return 'other';
}
export const MACHINE = { run: 'Laufen', row: 'Rudern', ski: 'SkiErg', bike: 'Rad', swim: 'Schwimmen', walkrun: 'Geh-Lauf', other: 'Sonstige' };
