/**
 * Prototype-only snapshot of exercise catalog 2026-10-09.1.
 * Names, equipment and cues: ../../data/exercises/catalog.json.
 * Exact artwork identities and woman seams: ../../mobile/src/lib/exercise-images.ts.
 * Multiple equipment names mean all are required. No equipment means no dedicated
 * catalog equipment; cues may still describe ordinary environmental support.
 * Cues preserve the catalog's English technique and safety wording.
 * Mode 'mixed' is presented as HIIT by the prototype, without changing identity.
 * Atlas assets: /assets/exercises-woman-0N.png, source size 1254 x 1254.
 * Match the app crop with a 2 px inset per cell; rows are not equal quarters.
 */

export const MOVEMENTS = [
  {
    "id": "bodyweight_squat",
    "name": "Bodyweight squat",
    "mode": "strength",
    "equipment": "No dedicated equipment",
    "atlas": 1,
    "row": 0,
    "column": 0,
    "cues": [
      "Keep the whole foot grounded and let the knees travel in the direction of the toes.",
      "Sit down between the hips to a controlled depth, then push the floor away to stand.",
      "Reduce depth or use support if balance or knee comfort changes."
    ]
  },
  {
    "id": "reverse_lunge",
    "name": "Reverse lunge",
    "mode": "strength",
    "equipment": "No dedicated equipment",
    "atlas": 1,
    "row": 0,
    "column": 1,
    "cues": [
      "Step one foot back while keeping the front foot fully supported.",
      "Lower under control and push through the front leg to return.",
      "Use a hand support and a shorter step before adding load."
    ]
  },
  {
    "id": "glute_bridge",
    "name": "Glute bridge",
    "mode": "strength",
    "equipment": "No dedicated equipment",
    "atlas": 1,
    "row": 0,
    "column": 2,
    "cues": [
      "Lie on your back with knees bent and feet planted.",
      "Raise the pelvis using the hips, then lower without dropping.",
      "Finish before the movement turns into lower-back arching."
    ]
  },
  {
    "id": "push_up",
    "name": "Push-up",
    "mode": "strength",
    "equipment": "No dedicated equipment",
    "atlas": 1,
    "row": 0,
    "column": 3,
    "cues": [
      "Set hands under or slightly wider than the shoulders and make a long body line.",
      "Lower the chest between the hands, then press the floor away.",
      "Use the knee or wall version if the hips sag or the wrists hurt."
    ]
  },
  {
    "id": "knee_push_up",
    "name": "Knee push-up",
    "mode": "strength",
    "equipment": "No dedicated equipment",
    "atlas": 1,
    "row": 1,
    "column": 0,
    "cues": [
      "Keep a straight line from the knees through the hips to the shoulders.",
      "Bend the elbows to lower your chest and press up evenly.",
      "Pad the knees and stop if shoulder or wrist pain appears."
    ]
  },
  {
    "id": "wall_push_up",
    "name": "Wall push-up",
    "mode": "strength",
    "equipment": "No dedicated equipment",
    "atlas": 1,
    "row": 1,
    "column": 1,
    "cues": [
      "Place palms on a solid wall and move the feet back a comfortable distance.",
      "Bring the body toward the wall as one unit, then push away.",
      "Keep the floor dry and do not use a movable surface."
    ]
  },
  {
    "id": "front_plank",
    "name": "Forearm plank",
    "mode": "strength",
    "equipment": "No dedicated equipment",
    "atlas": 1,
    "row": 1,
    "column": 2,
    "cues": [
      "Place elbows below shoulders and brace the abdomen.",
      "Hold the trunk level while breathing, then lower before form slips.",
      "Shorten the hold or support the knees; stop for back pain."
    ]
  },
  {
    "id": "side_plank",
    "name": "Side plank",
    "mode": "strength",
    "equipment": "No dedicated equipment",
    "atlas": 1,
    "row": 1,
    "column": 3,
    "cues": [
      "Place the lower elbow under the shoulder and stack the torso sideways.",
      "Lift the hips without rotating the chest toward the floor.",
      "Start with bent knees if needed; stop for shoulder pain."
    ]
  },
  {
    "id": "bird_dog",
    "name": "Bird dog",
    "mode": "strength",
    "equipment": "No dedicated equipment",
    "atlas": 1,
    "row": 2,
    "column": 0,
    "cues": [
      "Begin on hands and knees with hips and shoulders level.",
      "Reach the opposite arm and leg away without shifting the trunk, then switch.",
      "Use a shorter reach if the lower back arches."
    ]
  },
  {
    "id": "dead_bug",
    "name": "Dead bug",
    "mode": "strength",
    "equipment": "No dedicated equipment",
    "atlas": 1,
    "row": 2,
    "column": 1,
    "cues": [
      "Lie on your back with arms up and knees bent above the hips.",
      "Lower opposite limbs only as far as the trunk can stay steady.",
      "Keep the range small if the back lifts or discomfort appears."
    ]
  },
  {
    "id": "crunch",
    "name": "Abdominal crunch",
    "mode": "strength",
    "equipment": "No dedicated equipment",
    "atlas": 1,
    "row": 2,
    "column": 2,
    "cues": [
      "Lie with knees bent and allow the neck to stay relaxed.",
      "Bring the ribs slightly toward the pelvis, then return slowly.",
      "Do not pull the head with your hands or force through back pain."
    ]
  },
  {
    "id": "step_up",
    "name": "Low step-up",
    "mode": "strength",
    "equipment": "Low stable step",
    "atlas": 1,
    "row": 2,
    "column": 3,
    "cues": [
      "Put the whole lead foot on a low stable step.",
      "Stand up through that leg and step down slowly; practise both sides.",
      "Choose a lower step or hand support if you wobble."
    ]
  },
  {
    "id": "standing_calf_raise",
    "name": "Standing calf raise",
    "mode": "strength",
    "equipment": "No dedicated equipment",
    "atlas": 1,
    "row": 3,
    "column": 0,
    "cues": [
      "Stand tall with feet parallel and use a stable hand support.",
      "Rise onto the forefeet and lower the heels without bouncing.",
      "Keep the movement level and stop for Achilles or ankle pain."
    ]
  },
  {
    "id": "pull_up",
    "name": "Pull-up",
    "mode": "strength",
    "equipment": "Fixed pull-up bar",
    "atlas": 1,
    "row": 3,
    "column": 1,
    "cues": [
      "Take a secure overhand grip and begin without swinging.",
      "Pull the chest upward and lower yourself with control.",
      "Use appropriate assistance before attempting unassisted repetitions; no jumping dismount."
    ]
  },
  {
    "id": "dumbbell_goblet_squat",
    "name": "Dumbbell goblet squat",
    "mode": "strength",
    "equipment": "Dumbbells",
    "atlas": 1,
    "row": 3,
    "column": 2,
    "cues": [
      "Keep one dumbbell close to the chest and both feet grounded.",
      "Squat to a depth that keeps the trunk controlled, then stand.",
      "Use a lighter load if you must round the back to hold it."
    ]
  },
  {
    "id": "dumbbell_chest_press",
    "name": "Dumbbell chest press",
    "mode": "strength",
    "equipment": "Dumbbells · Stable exercise bench",
    "atlas": 1,
    "row": 3,
    "column": 3,
    "cues": [
      "Lie on a stable bench with feet supported and wrists stacked over forearms.",
      "Lower both weights evenly beside the chest, then press upward.",
      "Arrange help for difficult loads; do not drop weights beside others."
    ]
  },
  {
    "id": "dumbbell_incline_press",
    "name": "Incline dumbbell press",
    "mode": "strength",
    "equipment": "Dumbbells · Stable exercise bench",
    "atlas": 2,
    "row": 0,
    "column": 0,
    "cues": [
      "Lock the incline bench and keep head, back and feet supported.",
      "Press from the upper chest line and lower the weights smoothly.",
      "Use a comfortable shoulder range and a spotter for challenging loads."
    ]
  },
  {
    "id": "dumbbell_shoulder_press",
    "name": "Seated dumbbell shoulder press",
    "mode": "strength",
    "equipment": "Dumbbells · Stable exercise bench",
    "atlas": 2,
    "row": 0,
    "column": 1,
    "cues": [
      "Sit against the backrest with weights near shoulder height.",
      "Press overhead without lifting the ribs or arching the lower back.",
      "Stop short of a painful overhead position; lower the load first."
    ]
  },
  {
    "id": "dumbbell_lateral_raise",
    "name": "Dumbbell lateral raise",
    "mode": "strength",
    "equipment": "Dumbbells",
    "atlas": 2,
    "row": 0,
    "column": 2,
    "cues": [
      "Stand steady with softly bent elbows and weights beside the thighs.",
      "Lift the arms out to a comfortable height and lower slowly.",
      "Avoid momentum and shoulder shrugging; choose light weights."
    ]
  },
  {
    "id": "dumbbell_hammer_curl",
    "name": "Dumbbell hammer curl",
    "mode": "strength",
    "equipment": "Dumbbells",
    "atlas": 2,
    "row": 0,
    "column": 3,
    "cues": [
      "Keep palms facing each other and elbows near the sides.",
      "Bend the elbows to lift the weights, then lower under control.",
      "Do not swing the hips to complete a repetition."
    ]
  },
  {
    "id": "dumbbell_biceps_curl",
    "name": "Dumbbell biceps curl",
    "mode": "strength",
    "equipment": "Dumbbells",
    "atlas": 2,
    "row": 1,
    "column": 0,
    "cues": [
      "Stand tall with palms forward and upper arms beside the trunk.",
      "Curl with a steady wrist, then slowly extend the elbow again.",
      "Lower the weight if the back must lean to move it."
    ]
  },
  {
    "id": "dumbbell_single_arm_row",
    "name": "Single-arm dumbbell row",
    "mode": "strength",
    "equipment": "Dumbbells",
    "atlas": 2,
    "row": 1,
    "column": 1,
    "cues": [
      "Hinge forward with knees soft and hold a stable trunk.",
      "Pull the elbow toward the hip and lower without twisting the chest.",
      "Reduce load or add support if you cannot hold the back position."
    ]
  },
  {
    "id": "dumbbell_triceps_extension",
    "name": "Overhead dumbbell triceps extension",
    "mode": "strength",
    "equipment": "Dumbbells",
    "atlas": 2,
    "row": 1,
    "column": 2,
    "cues": [
      "Hold a manageable dumbbell securely overhead with the trunk steady.",
      "Bend and straighten the elbows while keeping upper arms fairly still.",
      "Use another triceps exercise if the overhead position hurts."
    ]
  },
  {
    "id": "dumbbell_farmer_carry",
    "name": "Dumbbell farmer carry",
    "mode": "strength",
    "equipment": "Dumbbells",
    "atlas": 2,
    "row": 1,
    "column": 3,
    "cues": [
      "Hold weights beside the body with a tall posture and a clear path.",
      "Walk with short controlled steps without leaning sideways.",
      "Set the weights down before grip or posture fails."
    ]
  },
  {
    "id": "dumbbell_romanian_deadlift",
    "name": "Dumbbell Romanian deadlift",
    "mode": "strength",
    "equipment": "Dumbbells",
    "atlas": 2,
    "row": 2,
    "column": 0,
    "cues": [
      "Hold the weights close to the legs with a small bend in the knees.",
      "Move hips back, then extend the hips to stand without leaning behind.",
      "End the lowering phase before the back position changes."
    ]
  },
  {
    "id": "barbell_back_squat",
    "name": "Barbell back squat",
    "mode": "strength",
    "equipment": "Barbell · Weight plates and collars · Rack with adjustable safeties",
    "atlas": 2,
    "row": 2,
    "column": 1,
    "cues": [
      "Set the rack and safeties before placing the bar across the upper back.",
      "Keep feet grounded while squatting and rise with hips and chest together.",
      "Learn rack use with qualified help and a light load before progressing."
    ]
  },
  {
    "id": "barbell_deadlift",
    "name": "Barbell deadlift",
    "mode": "strength",
    "equipment": "Barbell · Weight plates and collars",
    "atlas": 2,
    "row": 2,
    "column": 2,
    "cues": [
      "Position the bar near the mid-foot and brace before lifting.",
      "Push the floor away, keep the bar close, and lower through the hips.",
      "Do not jerk the bar or continue when the back position cannot be controlled."
    ]
  },
  {
    "id": "barbell_bench_press",
    "name": "Barbell bench press",
    "mode": "strength",
    "equipment": "Barbell · Weight plates and collars · Stable exercise bench · Rack with adjustable safeties",
    "atlas": 2,
    "row": 2,
    "column": 3,
    "cues": [
      "Use a stable bench, secure grip and correctly set rack protection.",
      "Lower to a comfortable chest position without bouncing, then press up.",
      "Arrange a spotter or appropriate safeties; avoid unprotected maximal attempts."
    ]
  },
  {
    "id": "barbell_bent_over_row",
    "name": "Barbell bent-over row",
    "mode": "strength",
    "equipment": "Barbell · Weight plates and collars",
    "atlas": 2,
    "row": 3,
    "column": 0,
    "cues": [
      "Hinge forward with a braced trunk and steady knees.",
      "Row toward the lower ribs and lower the bar without body heaving.",
      "Use a supported row if holding the hinge becomes uncomfortable."
    ]
  },
  {
    "id": "barbell_overhead_press",
    "name": "Standing barbell overhead press",
    "mode": "strength",
    "equipment": "Barbell · Weight plates and collars · Rack with adjustable safeties",
    "atlas": 2,
    "row": 3,
    "column": 1,
    "cues": [
      "Start with the bar at shoulder level and keep the rib cage over the pelvis.",
      "Press overhead through a controlled path, then return to the shoulders.",
      "Do not use a large backward lean to clear a heavy load."
    ]
  },
  {
    "id": "barbell_romanian_deadlift",
    "name": "Barbell Romanian deadlift",
    "mode": "strength",
    "equipment": "Barbell · Weight plates and collars",
    "atlas": 2,
    "row": 3,
    "column": 2,
    "cues": [
      "Begin standing with a soft knee bend and the bar close to the thighs.",
      "Send hips backward while lowering, then stand through hip extension.",
      "Use the hamstring range you can control rather than forcing the bar to the floor."
    ]
  },
  {
    "id": "cable_lat_pulldown",
    "name": "Lat pulldown",
    "mode": "strength",
    "equipment": "Lat pulldown station",
    "atlas": 2,
    "row": 3,
    "column": 3,
    "cues": [
      "Sit under the bar with the thigh pad secure and feet supported.",
      "Pull toward the upper chest and let the arms return under control.",
      "Keep the bar in front of the head and avoid rocking the torso."
    ]
  },
  {
    "id": "cable_single_arm_row",
    "name": "Standing single-arm cable row",
    "mode": "strength",
    "equipment": "Adjustable cable machine",
    "atlas": 3,
    "row": 0,
    "column": 0,
    "cues": [
      "Set the handle in front of the trunk and stand with a stable base.",
      "Draw the elbow back while keeping hips facing forward; return slowly.",
      "Reduce resistance if the body twists to move the stack."
    ]
  },
  {
    "id": "cable_triceps_pressdown",
    "name": "Cable triceps pressdown",
    "mode": "strength",
    "equipment": "Adjustable cable machine",
    "atlas": 3,
    "row": 0,
    "column": 1,
    "cues": [
      "Stand near the cable with elbows alongside the ribs.",
      "Straighten the elbows downward, then return without lifting the upper arms.",
      "Keep wrists comfortable and do not lean your body weight onto the handle."
    ]
  },
  {
    "id": "cable_pallof_press",
    "name": "Cable anti-rotation press",
    "mode": "strength",
    "equipment": "Adjustable cable machine",
    "atlas": 3,
    "row": 0,
    "column": 2,
    "cues": [
      "Stand sideways to a chest-height cable with hands at the chest.",
      "Press the hands forward while resisting trunk rotation, then return.",
      "Choose a lighter load if the hips turn or balance is lost."
    ]
  },
  {
    "id": "machine_leg_press",
    "name": "Seated machine leg press",
    "mode": "strength",
    "equipment": "Seated leg press",
    "atlas": 3,
    "row": 0,
    "column": 3,
    "cues": [
      "Keep the pelvis supported and whole feet against the plate.",
      "Press smoothly and return only as far as the pelvis remains stable.",
      "Avoid snapping the knees straight or letting the pelvis curl off the pad."
    ]
  },
  {
    "id": "machine_leg_extension",
    "name": "Seated leg extension",
    "mode": "strength",
    "equipment": "Leg extension machine",
    "atlas": 3,
    "row": 1,
    "column": 0,
    "cues": [
      "Line up the knee and machine pivot with the shin pad above the ankle.",
      "Extend the knees without kicking and lower the weight slowly.",
      "Follow the machine range settings and stop for knee pain."
    ]
  },
  {
    "id": "machine_seated_leg_curl",
    "name": "Seated leg curl",
    "mode": "strength",
    "equipment": "Seated leg curl machine",
    "atlas": 3,
    "row": 1,
    "column": 1,
    "cues": [
      "Sit supported with thighs restrained and knees aligned to the pivot.",
      "Curl the lower legs back and release slowly without lifting the hips.",
      "Adjust pads before loading; do not let the stack slam."
    ]
  },
  {
    "id": "machine_chest_press",
    "name": "Seated machine chest press",
    "mode": "strength",
    "equipment": "Chest press machine",
    "atlas": 3,
    "row": 1,
    "column": 2,
    "cues": [
      "Set handles near mid-chest and keep the back against the pad.",
      "Press forward with aligned wrists, then return under control.",
      "Avoid a start position that pulls the shoulders uncomfortably behind you."
    ]
  },
  {
    "id": "machine_close_grip_shoulder_press",
    "name": "Machine close-grip shoulder press",
    "mode": "strength",
    "equipment": "Shoulder press machine",
    "atlas": 3,
    "row": 1,
    "column": 3,
    "cues": [
      "Select the close handles and sit with the back fully supported.",
      "Press upward while keeping the ribs from lifting, then lower smoothly.",
      "Check the machine instructions; this cue set is for the close-grip variant."
    ]
  },
  {
    "id": "machine_high_row",
    "name": "Chest-supported high machine row",
    "mode": "strength",
    "equipment": "Chest-supported high-row machine",
    "atlas": 3,
    "row": 2,
    "column": 0,
    "cues": [
      "Adjust the chest pad and seat so handles are near shoulder height.",
      "Pull the elbows back with the chest supported and return slowly.",
      "Do not lift the chest away to finish a heavy repetition."
    ]
  },
  {
    "id": "machine_hip_abduction",
    "name": "Seated hip abduction",
    "mode": "strength",
    "equipment": "Seated hip abduction machine",
    "atlas": 3,
    "row": 2,
    "column": 1,
    "cues": [
      "Sit supported with outer thighs against the pads and feet secured.",
      "Move the thighs apart through a comfortable range and return slowly.",
      "Use the machine start-position lever rather than forcing the pads apart by hand."
    ]
  },
  {
    "id": "treadmill_walk_3mph",
    "name": "Level treadmill walk, 3.0–3.4 mph",
    "mode": "cardio",
    "equipment": "Treadmill",
    "atlas": 3,
    "row": 2,
    "column": 2,
    "cues": [
      "Start slowly with the safety clip attached before reaching the reference speed.",
      "Walk upright with natural steps; the reference assumes zero incline.",
      "Slow or stop the belt if balance changes; do not step off a moving belt."
    ]
  },
  {
    "id": "stationary_bike_50w",
    "name": "Stationary bike at 50 W",
    "mode": "cardio",
    "equipment": "Stationary bicycle",
    "atlas": 3,
    "row": 2,
    "column": 3,
    "cues": [
      "Adjust the saddle and pedal smoothly at a comfortable cadence.",
      "Use the watt display to match the 50 W reference instead of guessing from speed.",
      "Lower resistance if the hips rock or knees become uncomfortable."
    ]
  },
  {
    "id": "elliptical_moderate",
    "name": "Elliptical trainer, moderate effort",
    "mode": "cardio",
    "equipment": "Elliptical trainer",
    "atlas": 3,
    "row": 3,
    "column": 0,
    "cues": [
      "Keep feet supported on the pedals and posture upright.",
      "Find a smooth moderate rhythm without leaning heavily on the handles.",
      "Use fixed supports when mounting and stop if balance feels unsafe."
    ]
  },
  {
    "id": "rowing_ergometer_under_100w",
    "name": "Rowing ergometer, below 100 W",
    "mode": "cardio",
    "equipment": "Rowing ergometer",
    "atlas": 3,
    "row": 3,
    "column": 1,
    "cues": [
      "Secure the feet and begin the drive with the legs, then the trunk and arms.",
      "On the return, extend the arms before folding forward and bending the knees.",
      "Practise technique at low resistance; keep the back controlled."
    ]
  },
  {
    "id": "stair_climber_general",
    "name": "Stair treadmill / stepmill",
    "mode": "cardio",
    "equipment": "Stair treadmill / stepmill",
    "atlas": 3,
    "row": 3,
    "column": 2,
    "cues": [
      "Start at a slow setting and place each foot securely on a step.",
      "Stay tall and use the rails for balance without hanging body weight from them.",
      "Stop the machine before stepping off; reduce speed if foot placement slips."
    ]
  },
  {
    "id": "brisk_level_walk",
    "name": "Brisk level walking",
    "mode": "cardio",
    "equipment": "No dedicated equipment",
    "atlas": 3,
    "row": 3,
    "column": 3,
    "cues": [
      "Choose a firm level route and begin at an easy pace.",
      "Let the arms swing naturally; the reference pace is 3.5–3.9 mph.",
      "Use a slower pace on uneven ground; that changes the reference match."
    ]
  },
  {
    "id": "jogging_self_selected",
    "name": "Jogging at a comfortable self-selected pace",
    "mode": "cardio",
    "equipment": "No dedicated equipment",
    "atlas": 4,
    "row": 0,
    "column": 0,
    "cues": [
      "Start with walking and choose a pace you can control.",
      "Use relaxed steps and alternate with walking when needed.",
      "Stop for sharp pain or dizziness rather than forcing a target pace."
    ]
  },
  {
    "id": "jump_rope",
    "name": "Jump rope",
    "mode": "cardio",
    "equipment": "Jump rope",
    "atlas": 4,
    "row": 0,
    "column": 1,
    "cues": [
      "Use small jumps and turn the rope mainly with the wrists.",
      "Land softly and stop between bouts before technique becomes rushed.",
      "Choose a step-over alternative if repeated impact causes discomfort."
    ]
  },
  {
    "id": "cat_cow",
    "name": "Cat-cow",
    "mode": "mobility",
    "equipment": "No dedicated equipment",
    "atlas": 4,
    "row": 0,
    "column": 2,
    "cues": [
      "Begin on hands and knees with the hands below the shoulders.",
      "Gently alternate rounding and extending the spine in a comfortable range.",
      "Do not force the neck or lower back into end range."
    ]
  },
  {
    "id": "child_pose",
    "name": "Child pose",
    "mode": "mobility",
    "equipment": "No dedicated equipment",
    "atlas": 4,
    "row": 0,
    "column": 3,
    "cues": [
      "Kneel and move the hips back toward the heels with arms reaching ahead.",
      "Use a comfortable support for the head and breathe without strain.",
      "Avoid forcing deep knee or hip flexion if either joint hurts."
    ]
  },
  {
    "id": "kneeling_hip_flexor_stretch",
    "name": "Kneeling hip flexor stretch",
    "mode": "mobility",
    "equipment": "No dedicated equipment",
    "atlas": 4,
    "row": 1,
    "column": 0,
    "cues": [
      "Cushion the rear knee and place the other foot forward.",
      "Keep the trunk tall while gently shifting the pelvis forward.",
      "Stop at mild tension; do not arch the lower back to go farther."
    ]
  },
  {
    "id": "standing_calf_stretch",
    "name": "Standing calf stretch",
    "mode": "mobility",
    "equipment": "No dedicated equipment",
    "atlas": 4,
    "row": 1,
    "column": 1,
    "cues": [
      "Face a wall with one leg behind and the back heel grounded.",
      "Bend the front knee and shift forward gently without bouncing.",
      "Keep toes facing forward and release for heel or ankle pain."
    ]
  },
  {
    "id": "supine_hamstring_stretch",
    "name": "Supine hamstring stretch at a wall",
    "mode": "mobility",
    "equipment": "No dedicated equipment",
    "atlas": 4,
    "row": 1,
    "column": 2,
    "cues": [
      "Lie beside a wall corner and rest one heel against the wall.",
      "Gently extend that knee until you feel mild tension behind the thigh.",
      "Leave the knee slightly bent and stop before pain or tingling."
    ]
  },
  {
    "id": "kettlebell_swing",
    "name": "Two-hand kettlebell swing",
    "mode": "mixed",
    "equipment": "Kettlebell",
    "atlas": 4,
    "row": 1,
    "column": 3,
    "cues": [
      "Learn the hip hinge first and start with the bell in a clear space.",
      "Drive with the hips so the bell floats; guide it back into the hinge.",
      "Get qualified technique feedback before speed or load increases."
    ]
  },
  {
    "id": "bear_crawl",
    "name": "Bear crawl",
    "mode": "mixed",
    "equipment": "No dedicated equipment",
    "atlas": 4,
    "row": 2,
    "column": 0,
    "cues": [
      "Start on hands and feet with knees close to the floor.",
      "Take short opposite hand-and-foot steps while keeping the hips level.",
      "Use hands-and-knees practice if wrists or shoulders cannot support the load."
    ]
  },
  {
    "id": "jumping_jack",
    "name": "Jumping jack",
    "mode": "mixed",
    "equipment": "No dedicated equipment",
    "atlas": 4,
    "row": 2,
    "column": 1,
    "cues": [
      "Start with feet together and arms relaxed.",
      "Open the feet as the arms rise, then land softly back together.",
      "Use alternating side steps for a lower-impact version."
    ]
  },
  {
    "id": "band_standing_row",
    "name": "Standing resistance-band row",
    "mode": "strength",
    "equipment": "Resistance band and rated anchor",
    "atlas": 4,
    "row": 2,
    "column": 2,
    "cues": [
      "Anchor the band securely in front and stand with a stable base.",
      "Pull elbows back without leaning away and release the band slowly.",
      "Inspect the band and anchor before every set."
    ]
  },
  {
    "id": "band_lateral_walk",
    "name": "Lateral band walk",
    "mode": "strength",
    "equipment": "Resistance band and rated anchor",
    "atlas": 4,
    "row": 2,
    "column": 3,
    "cues": [
      "Place a loop band above the knees and bend the hips and knees slightly.",
      "Take small sideways steps while keeping knees aligned with the feet.",
      "Use a lighter band if knees collapse inward or balance is lost."
    ]
  }
];

export const ATLAS_BOUNDS = {
  "1": {
    "x": [
      0,
      313,
      627,
      940,
      1254
    ],
    "y": [
      0,
      313,
      627,
      927,
      1254
    ]
  },
  "2": {
    "x": [
      0,
      313,
      628,
      942,
      1254
    ],
    "y": [
      0,
      314,
      627,
      904,
      1254
    ]
  },
  "3": {
    "x": [
      0,
      314,
      626,
      940,
      1254
    ],
    "y": [
      0,
      314,
      628,
      941,
      1254
    ]
  },
  "4": {
    "x": [
      0,
      314,
      626,
      940,
      1254
    ],
    "y": [
      0,
      314,
      597,
      887,
      1254
    ]
  }
};
