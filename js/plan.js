// Startplan. Claude schickt neue Pläne als Text, die ersetzen ihn (Tab „Mehr“).
const ex = (name, sets, reps, kind = 'kraft') => ({ name, sets, reps, kind });
const car = (name, reps) => ({ name, sets: 0, reps, kind: 'cardio' });

export const DEFAULT_PLAN = {
  version: 2,
  note: '',
  sessions: [
    { id: 'unten', name: 'Beine + Explosiv', desc: 'Schnell werden, schwer heben, am Ende leer sein.', blocks: [
      { title: 'Explosiv', hint: 'Frisch und maximal schnell. Lange Pausen.', options: [ex('Medball Slams', 4, '5', 'explosiv'), ex('Kettlebell Swings', 4, '8', 'explosiv'), ex('Medball-Wurf rückwärts', 4, '5', 'explosiv'), ex('Schlitten-Sprint', 5, '15', 'explosiv'), ex('Box Jumps', 4, '4', 'explosiv'), ex('Standweitsprung', 4, '3', 'explosiv'), ex('Power Clean', 4, '3', 'explosiv')] },
      { title: 'Schwer', hint: 'Ein Lift. Hocharbeiten, dann harte Sätze mit 1–2 in Reserve.', options: [ex('Kniebeuge', 3, '5'), ex('Kreuzheben', 3, '5'), ex('Trap-Bar Deadlift', 3, '5'), ex('Frontkniebeuge', 3, '5'), ex('Beinpresse', 3, '8')] },
      { title: 'Beine Zubehör', hint: '1–2 aussuchen. Letzter Satz bis kurz vors Limit.', options: [ex('Bulgarian Split Squat', 3, '8-12'), ex('Rumänisches Kreuzheben', 3, '8-12'), ex('Hip Thrust', 3, '8-12'), ex('Beinbeuger', 3, '10-15'), ex('Beinstrecker', 3, '10-15'), ex('Ausfallschritte', 3, '10-12')] },
      { title: 'Rumpf', hint: 'Eine Übung reicht.', options: [ex('Hanging Leg Raises', 3, '8-12'), ex('Ab Wheel', 3, '8-12'), ex('Pallof Press', 3, '10-12'), ex('Plank mit Gewicht', 3, '45')] },
      { title: 'Finisher', hint: 'Kurz und brutal.', options: [car('SkiErg', '6× 1 min hart / 1 min locker'), car('Rudern', '4× 500 m, 90 s Pause'), car('Assault Bike', '10× 20 s all-out / 40 s locker')] },
    ] },
    { id: 'oben', name: 'Oberkörper', desc: 'Drücken und Ziehen, schwer und sauber.', blocks: [
      { title: 'Explosiv', hint: 'Schnellkraft für oben.', options: [ex('Medball Brustpass', 4, '5', 'explosiv'), ex('Explosive Liegestütze', 4, '5', 'explosiv'), ex('Landmine Push Press', 4, '5', 'explosiv')] },
      { title: 'Schwer drücken', hint: 'Ein Lift, harte Sätze.', options: [ex('Bankdrücken', 3, '5'), ex('Schulterdrücken', 3, '5'), ex('Dips mit Gewicht', 3, '6'), ex('Schrägbank Langhantel', 3, '6')] },
      { title: 'Schwer ziehen', hint: 'Ein Lift, harte Sätze.', options: [ex('Klimmzüge mit Gewicht', 3, '5'), ex('Klimmzüge', 3, 'max'), ex('Langhantelrudern', 3, '6'), ex('T-Bar Rudern', 3, '8')] },
      { title: 'Zubehör', hint: '2–3 aussuchen, worauf du Bock hast.', options: [ex('Schrägbank Kurzhantel', 3, '8-12'), ex('Latzug', 3, '8-12'), ex('Kabelrudern', 3, '8-12'), ex('Seitheben', 3, '12-15'), ex('Face Pulls', 3, '12-15'), ex('Bizeps Curls', 3, '8-12'), ex('Trizeps Pushdown', 3, '10-15')] },
      { title: 'Finisher', hint: 'Wenn noch was geht.', options: [car('SkiErg', '500 m all-out'), car('Rudern', '1000 m hart')] },
    ] },
    { id: 'engine', name: 'Engine', desc: 'Ausdauer für die 5 km.', blocks: [
      { title: 'Hauptteil', hint: 'Entweder lang und locker oder Intervalle. Nicht beides.', options: [car('SkiErg lang', '30–40 min locker, du kannst noch reden'), car('Rudern lang', '5 km gleichmäßig'), car('Rad lang', '45 min locker'), car('SkiErg Intervalle', '5× 4 min hart / 2 min locker'), car('Rudern Intervalle', '8× 500 m, 90 s Pause'), car('Rad Intervalle', '10× 1 min hart / 1 min locker'), car('Geh-Lauf-Wechsel', '8× 1 min laufen / 2 min gehen'), car('Laufen', '20–30 min locker'), car('Laufen Intervalle', '5× 1000 m in 4:00, 2 min Pause')] },
      { title: 'Rumpf', hint: 'Zum Abschluss.', options: [ex('Hanging Leg Raises', 3, '8-12'), ex('Ab Wheel', 3, '8-12'), ex('Rückenstrecker', 3, '12-15'), ex('Side Plank', 3, '40')] },
    ] },
    { id: 'frei', name: 'Freestyle', desc: 'Dein Tag. Mischen und Neues ausprobieren.', blocks: [
      { title: 'Etwas Neues', hint: 'Eine Übung, die du noch nie oder lange nicht gemacht hast.', options: [ex('Turkish Get-up', 3, '3'), ex('Muscle-up', 3, 'max'), ex('L-Sit', 3, '15'), ex('Hang Clean', 4, '3', 'explosiv'), ex('Kurzhantel Snatch', 4, '4', 'explosiv')] },
      { title: 'Kraft', hint: '2–4 Übungen quer durch den Körper.', options: [ex('Kniebeuge', 3, '5'), ex('Bankdrücken', 3, '5'), ex('Klimmzüge', 3, 'max'), ex('Kreuzheben', 3, '5'), ex('Schulterdrücken', 3, '6'), ex('Farmers Walk', 4, '30'), ex('Schlitten schieben', 5, '20')] },
      { title: 'Engine', hint: 'Kraft und Ausdauer im Wechsel macht den Hybrid-Athleten.', options: [car('SkiErg', '5× 500 m'), car('Rudern', '2000 m auf Zeit'), car('Assault Bike', '10 min, so viele Kalorien wie möglich')] },
    ] },
  ],
};

export const DEFAULT_GOALS = [
  { t: '5 km unter 20:00', d: false, test: 'run5k', target: 1200 },
  { t: 'Sport-Abi: Explosivkraft und Ausdauer', d: false },
  { t: 'Schienbein ausheilen, dann wieder laufen', d: false },
  { t: 'Fit für Ski und Berge', d: false },
];

// Tests: dir -1 = kleiner ist besser (Zeit in Sekunden).
export const TESTS = [
  { id: 'run5k', name: '5 km Laufen', u: 'zeit', dir: -1, imp: true, m: 5000, mach: 'run' },
  { id: 'run1500', name: '1500 m Laufen', u: 'zeit', dir: -1, imp: true, m: 1500, mach: 'run' },
  { id: 'sprint', name: '100 m Sprint', u: 's', dir: -1, imp: true },
  { id: 'long', name: 'Weitsprung', u: 'm', dir: 1, imp: true },
  { id: 'high', name: 'Hochsprung', u: 'm', dir: 1, imp: true },
  { id: 'shot', name: 'Kugelstoßen (6 kg)', u: 'm', dir: 1 },
  { id: 'row2k', name: '2000 m Rudern', u: 'zeit', dir: -1, m: 2000, mach: 'row' },
  { id: 'row500', name: '500 m Rudern', u: 'zeit', short: true, dir: -1, m: 500, mach: 'row' },
  { id: 'ski1k', name: '1000 m SkiErg', u: 'zeit', dir: -1, m: 1000, mach: 'ski' },
  { id: 'ski500', name: '500 m SkiErg', u: 'zeit', short: true, dir: -1, m: 500, mach: 'ski' },
  { id: 'jump', name: 'Standweitsprung', u: 'cm', dir: 1, imp: true },
  { id: 'pullups', name: 'Klimmzüge am Stück', u: 'Wdh', dir: 1 },
  { id: 'pushups', name: 'Liegestütze am Stück', u: 'Wdh', dir: 1 },
  { id: 'hang', name: 'Dead Hang', u: 'zeit', short: true, dir: 1 },
];
