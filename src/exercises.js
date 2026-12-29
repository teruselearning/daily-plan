// video: YouTube id. hold: how the dumbbells are held.
// range: reps from the Muscle & Strength 5-day dumbbell split.
const db = (name, video, range, tip, extra = {}) =>
  ({ name, video, range, tip, hold: 'One dumbbell in each hand', ...extra });

export const EXERCISES = {
  pushup: { name: 'Push-ups', video: 'IODxDxX7oi4', tip: 'Body in a straight line, chest close to the floor. Rest 90 seconds between sets.' },
  pullup: { name: 'Pull-ups', video: 'eGo4IYlbE5g', tip: 'Start from a full hang. Rest 2 minutes between sets.' },
  situp: { name: 'Sit-ups', video: 'jDwoBqPH0jk', tip: 'Curl up slowly without pulling on your neck. Rest 60 seconds between sets.' },

  bench: db('Dumbbell bench press', 'G9nf-QZeYWI', [8, 10], 'Lower slowly to chest level, then press up.', { bench: true }),
  incline: db('Incline dumbbell bench press', 'gl8H4QLXKTo', [8, 10], 'Set the bench to about 30 degrees.', { bench: true }),
  floorpress: db('Dumbbell floor press', 'uUGDRwge4F8', [8, 12], 'Lie on the floor and pause when your elbows touch down.'),
  ohp: db('Standing dumbbell press', 'qEwKCR5JCog', [8, 10], 'Squeeze your glutes so your lower back does not arch.'),
  lateral: db('Dumbbell lateral raise', 'pgrWjBfaFe8', [8, 12], 'Raise to shoulder height with soft elbows.'),
  kickback: db('Dumbbell tricep kickback', '6SS6K3lAwZ8', [8, 12], 'Keep your upper arm still.'),

  goblet: db('Dumbbell goblet squat', 'gCESNsDsbqk', [8, 10], 'Only go as deep as is comfortable. If your knees hurt, stop and tap “Failed”.', { hold: 'One dumbbell, both hands' }),
  sldl: db('Dumbbell stiff leg deadlift', 'uMlKNyFFOLI', [8, 10], 'Push your hips back and keep your back flat.'),
  calf: db('Dumbbell calf raise', 'jlDvVeOcP5M', [12, 20], 'Pause at the top, lower slowly.'),
  crunch: db('Weighted crunch', '_nzyLUvtgvs', [12, 20], 'Lift your shoulders, not your whole back.', { hold: 'One dumbbell, both hands' }),

  row: db('Dumbbell bent over row', 'fFmwY2dA2ds', [8, 12], 'Flat back, pull your elbows towards your hips.'),
  tripod: db('Tripod dumbbell row', '-4d22ZCWoZw', [8, 12], 'Rest your free hand on something solid.', { hold: 'One dumbbell', each: true }),
  pullover: db('Dumbbell pullover', 'QgN_xgPCRnc', [8, 12], 'You can lie on the floor if you have no bench.', { hold: 'One dumbbell, both hands' }),
  revrow: db('Reverse grip dumbbell row', 'Prdsequ4UnU', [8, 12], 'Palms facing forward, elbows close to your sides.'),
  curl: db('Dumbbell bicep curl', '6DeLZ6cbgWQ', [10, 15], 'Do not swing the weight.'),
  hammer: db('Dumbbell hammer curl', 'BRVDS6HVR9Q', [10, 15], 'Palms face each other throughout.'),

  deadlift: db('Dumbbell deadlift', 'plb5jEO4Unw', [8, 10], 'Keep the dumbbells close to your legs and your back flat.'),
  hipthrust: db('Dumbbell hip thrust', '29OfN4ztW_g', [10, 15], 'Shoulders on a sofa or bench. Squeeze at the top.', { hold: 'One dumbbell on your hips' }),
  sidebend: db('Dumbbell side bends', 'dL9ZzqtQI5c', [10, 15], 'Bend sideways only, without leaning forward.', { hold: 'One dumbbell', each: true }),

  onearm: db('One arm dumbbell row', 'dFzUjzfih7k', [8, 10], 'Support yourself on a bench or chair.', { hold: 'One dumbbell', each: true }),
  arnold: db('Dumbbell Arnold press', '6Z15_WdXmVw', [8, 10], 'Turn your palms from facing you to facing forward as you press.'),
  csrow: db('Chest supported dumbbell row', 'H75im9fAUMc', [8, 12], 'Keep your chest on the bench.', { bench: true }),
  pinwheel: db('Dumbbell pinwheel curl', 'ADE3aBSwVUo', [8, 12], 'Curl across your body towards the opposite shoulder.', { each: true }),
  ohtri: db('Overhead dumbbell tricep extension', '-Vyt2QdsR7E', [8, 12], 'Keep your elbows pointing up.', { hold: 'One dumbbell, both hands' }),
  shrug: db('Dumbbell shrug', 'cJRVVxmytaM', [12, 15], 'Straight up and down, no rolling.'),
};

export const BODYWEIGHT = ['pushup', 'pullup', 'situp'];

// Plate sizes in kg. There are four of each: one per end on two matching dumbbells.
const PLATES = [2.5, 1.25, 0.5];

/** Every way to load one dumbbell, lightest first: the plates on each end and their total. */
export const LOADS = PLATES
  .reduce((sets, plate) => sets.flatMap((set) => [set, [...set, plate]]), [[]])
  .map((perEnd) => ({ perEnd, kg: 2 * perEnd.reduce((a, b) => a + b, 0) }))
  .sort((a, b) => a.kg - b.kg);

// The exercises from the Muscle & Strength "5 Day Dumbbell Workout Split", regrouped so that
// everything in a session uses the same load. Rear lunges, frog squats, split squats and the
// second squat are left out to go easy on the knees; planks are left out because the plan is
// push-ups, pull-ups, sit-ups and dumbbells only.
// https://www.muscleandstrength.com/workouts/5-day-dumbbell-only-workout-split
export const WORKOUTS = [
  { name: 'Legs', load: 'heavy', list: ['goblet', 'sldl', 'calf', 'hipthrust'] },
  { name: 'Chest & back', load: 'medium', list: ['bench', 'row', 'pullover', 'incline', 'tripod', 'sidebend'] },
  { name: 'Shoulders & arms', load: 'light', list: ['ohp', 'curl', 'kickback', 'lateral', 'crunch'] },
  { name: 'Legs & shrugs', load: 'heavy', list: ['deadlift', 'hipthrust', 'shrug', 'calf'] },
  { name: 'Chest & back', load: 'medium', list: ['floorpress', 'onearm', 'revrow', 'csrow', 'sidebend'] },
  { name: 'Shoulders & arms', load: 'light', list: ['arnold', 'hammer', 'ohtri', 'pinwheel', 'lateral'] },
];

// First load for each kind of session, in kg of plates per dumbbell.
export const START_KG = { heavy: 5, medium: 3.5, light: 1 };

// What to do instead when there is no bench.
export const NO_BENCH = { bench: 'floorpress', incline: null, csrow: null };
