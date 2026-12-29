// video: YouTube id. start: first weight in kg. hold: how the weight is held.
// range: reps from the Muscle & Strength 5-day dumbbell split.
const db = (name, video, start, range, tip, extra = {}) =>
  ({ name, video, start, range, tip, hold: 'each hand', ...extra });

export const EXERCISES = {
  pushup: { name: 'Push-ups', video: 'IODxDxX7oi4', tip: 'Body in a straight line, chest close to the floor. Rest 90 seconds between sets.' },
  pullup: { name: 'Pull-ups', video: 'eGo4IYlbE5g', tip: 'Start from a full hang. Rest 2 minutes between sets.' },
  situp: { name: 'Sit-ups', video: 'jDwoBqPH0jk', tip: 'Curl up slowly without pulling on your neck. Rest 60 seconds between sets.' },

  bench: db('Dumbbell bench press', 'G9nf-QZeYWI', 6, [8, 10], 'Lower slowly to chest level, then press up.', { bench: true }),
  incline: db('Incline dumbbell bench press', 'gl8H4QLXKTo', 6, [8, 10], 'Set the bench to about 30 degrees.', { bench: true }),
  floorpress: db('Dumbbell floor press', 'uUGDRwge4F8', 6, [8, 12], 'Lie on the floor and pause when your elbows touch down.'),
  ohp: db('Standing dumbbell press', 'qEwKCR5JCog', 4, [8, 10], 'Squeeze your glutes so your lower back does not arch.'),
  lateral: db('Dumbbell lateral raise', 'pgrWjBfaFe8', 2, [8, 12], 'Raise to shoulder height with soft elbows.'),
  kickback: db('Dumbbell tricep kickback', '6SS6K3lAwZ8', 2, [8, 12], 'Keep your upper arm still.'),

  goblet: db('Dumbbell goblet squat', 'gCESNsDsbqk', 8, [8, 10], 'Only go as deep as is comfortable. If your knees hurt, stop and tap “Couldn’t”.', { hold: 'one dumbbell, both hands' }),
  sldl: db('Dumbbell stiff leg deadlift', 'uMlKNyFFOLI', 6, [8, 10], 'Push your hips back and keep your back flat.'),
  calf: db('Dumbbell calf raise', 'jlDvVeOcP5M', 6, [12, 20], 'Pause at the top, lower slowly.'),
  crunch: db('Weighted crunch', '_nzyLUvtgvs', 2, [12, 20], 'Lift your shoulders, not your whole back.', { hold: 'one dumbbell, both hands' }),

  row: db('Dumbbell bent over row', 'fFmwY2dA2ds', 6, [8, 12], 'Flat back, pull your elbows towards your hips.'),
  tripod: db('Tripod dumbbell row', '-4d22ZCWoZw', 6, [8, 12], 'Rest your free hand on something solid.', { hold: 'one dumbbell', each: true }),
  pullover: db('Dumbbell pullover', 'QgN_xgPCRnc', 6, [8, 12], 'You can lie on the floor if you have no bench.', { hold: 'one dumbbell, both hands' }),
  revrow: db('Reverse grip dumbbell row', 'Prdsequ4UnU', 6, [8, 12], 'Palms facing forward, elbows close to your sides.'),
  curl: db('Dumbbell bicep curl', '6DeLZ6cbgWQ', 4, [10, 15], 'Do not swing the weight.'),
  hammer: db('Dumbbell hammer curl', 'BRVDS6HVR9Q', 4, [10, 15], 'Palms face each other throughout.'),

  deadlift: db('Dumbbell deadlift', 'plb5jEO4Unw', 8, [8, 10], 'Keep the dumbbells close to your legs and your back flat.'),
  hipthrust: db('Dumbbell hip thrust', '29OfN4ztW_g', 8, [10, 15], 'Shoulders on a sofa or bench. Squeeze at the top.', { hold: 'one dumbbell on your hips' }),
  sidebend: db('Dumbbell side bends', 'dL9ZzqtQI5c', 6, [10, 15], 'Bend sideways only, without leaning forward.', { hold: 'one dumbbell', each: true }),

  onearm: db('One arm dumbbell row', 'dFzUjzfih7k', 8, [8, 10], 'Support yourself on a bench or chair.', { hold: 'one dumbbell', each: true }),
  arnold: db('Dumbbell Arnold press', '6Z15_WdXmVw', 4, [8, 10], 'Turn your palms from facing you to facing forward as you press.'),
  csrow: db('Chest supported dumbbell row', 'H75im9fAUMc', 6, [8, 12], 'Keep your chest on the bench.', { bench: true }),
  pinwheel: db('Dumbbell pinwheel curl', 'ADE3aBSwVUo', 4, [8, 12], 'Curl across your body towards the opposite shoulder.', { each: true }),
  ohtri: db('Overhead dumbbell tricep extension', '-Vyt2QdsR7E', 4, [8, 12], 'Keep your elbows pointing up.', { hold: 'one dumbbell, both hands' }),
  shrug: db('Dumbbell shrug', 'cJRVVxmytaM', 8, [12, 15], 'Straight up and down, no rolling.'),
};

export const BODYWEIGHT = ['pushup', 'pullup', 'situp'];

// Muscle & Strength "5 Day Dumbbell Workout Split". Rear lunges, frog squats, split
// squats and the second squat day are left out for the knees; planks are left out
// because the plan is push-ups, pull-ups, sit-ups and dumbbells only.
// https://www.muscleandstrength.com/workouts/5-day-dumbbell-only-workout-split
export const WORKOUTS = [
  { name: 'Chest, shoulders & triceps', list: ['bench', 'ohp', 'lateral', 'incline', 'kickback', 'floorpress'] },
  { name: 'Legs & core', list: ['goblet', 'sldl', 'calf', 'crunch'] },
  { name: 'Back & biceps', list: ['row', 'curl', 'pullover', 'tripod', 'hammer', 'revrow'] },
  { name: 'Legs & core', list: ['deadlift', 'hipthrust', 'calf', 'sidebend'] },
  { name: 'Complete upper body', list: ['onearm', 'arnold', 'ohtri', 'incline', 'shrug', 'csrow', 'pinwheel'] },
];

// What to do instead when there is no bench.
export const NO_BENCH = { bench: 'floorpress', incline: null, csrow: null };
