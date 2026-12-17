/** Original, schematic motion studies. Coordinates are authored for Form, not copied teaching media.
 * These diagrams communicate direction and equipment; technique cues remain the instructional source.
 */
export type Point = readonly [number, number];
export type MotionPose = {
  shoulder: Point; hip: Point; leftElbow: Point; leftHand: Point; rightElbow: Point; rightHand: Point;
  leftKnee: Point; leftFoot: Point; rightKnee: Point; rightFoot: Point;
};
export type MotionScene = 'floor'|'mat'|'bench'|'inclineBench'|'seat'|'rack'|'pullup'|'pulldown'|'cable'|'highCable'|'legPress'|'legExtension'|'legCurl'|'chestPress'|'shoulderPress'|'highRow'|'abduction'|'step'|'treadmill'|'bike'|'elliptical'|'rower'|'stairs'|'wall'|'hamstringWall'|'bandAnchor';
export type ExerciseMotion = {
  kind: 'repetition'|'hold'|'cycle'; durationMs: number;
  phaseLabelsEn: readonly [string,string]; phaseLabelsZh: readonly [string,string];
  scene: MotionScene; view?: 'front'|'side'; load?: 'dumbbells'|'singleDumbbell'|'barbell'|'backBarbell'|'kettlebell'|'band'|'rope';
  grip?: 'neutral'|'supinated'; keyframes: readonly MotionPose[];
};

function pose(shoulder:Point,hip:Point,leftElbow:Point,leftHand:Point,rightElbow:Point,rightHand:Point,leftKnee:Point,leftFoot:Point,rightKnee:Point,rightFoot:Point):MotionPose {
  return {shoulder,hip,leftElbow,leftHand,rightElbow,rightHand,leftKnee,leftFoot,rightKnee,rightFoot};
}
const stand = pose([156,78],[156,134],[154,106],[155,133],[164,106],[165,133],[151,171],[148,210],[164,171],[170,210]);
const squatTop = pose([154,78],[154,134],[174,100],[198,94],[179,104],[203,98],[151,171],[149,210],[163,171],[172,210]);
const squatLow = pose([158,105],[124,151],[177,119],[201,112],[184,124],[208,117],[165,175],[149,210],[186,173],[172,210]);
const lungeTop = pose([148,78],[148,134],[159,103],[151,127],[135,104],[142,130],[147,170],[161,210],[124,176],[103,210]);
const lungeLow = pose([149,104],[148,160],[162,129],[154,152],[137,129],[146,154],[186,162],[187,210],[117,191],[89,210]);
const hingeTop = pose([156,78],[156,134],[161,105],[165,133],[165,108],[169,136],[153,172],[153,210],[165,172],[170,210]);
const hingeLow = pose([188,129],[136,150],[180,157],[174,184],[188,160],[183,187],[157,175],[153,210],[170,175],[170,210]);
const floorPushTop = pose([115,130],[169,151],[112,166],[112,206],[125,166],[125,206],[207,178],[248,207],[214,181],[255,207]);
const floorPushLow = pose([112,167],[172,180],[86,184],[112,206],[99,187],[125,206],[212,193],[248,207],[218,196],[255,207]);
const seated = pose([140,83],[140,139],[150,111],[162,132],[157,112],[173,133],[182,141],[186,206],[192,146],[199,206]);
const benchLow = pose([105,150],[168,150],[102,177],[112,142],[119,179],[128,144],[204,168],[215,211],[209,174],[226,211]);
const benchHigh = pose([105,150],[168,150],[108,121],[110,84],[121,121],[123,84],[204,168],[215,211],[209,174],[226,211]);
const inclineLow = pose([113,106],[154,151],[97,130],[112,101],[112,139],[127,110],[194,160],[210,211],[204,165],[220,211]);
const inclineHigh = pose([113,106],[154,151],[130,86],[152,58],[140,94],[160,65],[194,160],[210,211],[204,165],[220,211]);
const overheadLow = pose([157,84],[157,138],[120,87],[120,58],[194,87],[194,58],[144,173],[140,210],[171,173],[177,210]);
const overheadHigh = pose([157,84],[157,138],[135,55],[143,27],[180,55],[172,27],[144,173],[140,210],[171,173],[177,210]);
const rowLow = pose([190,115],[140,146],[184,143],[176,170],[197,148],[187,175],[155,177],[150,210],[175,176],[187,210]);
const rowHigh = pose([190,115],[140,146],[153,118],[157,146],[165,123],[168,150],[155,177],[150,210],[175,176],[187,210]);
const seatedPullStart = pose([146,83],[146,139],[173,95],[200,103],[178,102],[205,110],[186,146],[201,207],[191,153],[214,207]);
const seatedPullEnd = pose([146,83],[146,139],[126,110],[154,118],[133,117],[161,125],[186,146],[201,207],[191,153],[214,207]);
const quadruped = pose([186,155],[127,156],[188,181],[188,206],[198,182],[198,207],[127,203],[85,207],[140,204],[98,208]);
const bridgeLow = pose([91,192],[154,194],[111,201],[139,206],[115,208],[142,211],[187,154],[220,207],[197,163],[232,209]);
const bridgeHigh = pose([91,192],[147,159],[110,201],[137,207],[115,207],[142,211],[189,153],[220,207],[196,161],[232,209]);
const walkingA = pose([156,79],[156,134],[136,103],[149,124],[184,100],[199,77],[130,166],[111,208],[180,171],[195,210]);
const walkingB = pose([156,79],[156,134],[178,101],[193,78],[143,106],[155,128],[177,169],[194,210],[135,166],[112,208]);
const runningA = pose([168,75],[155,128],[143,98],[160,78],[194,89],[212,68],[185,150],[216,177],[130,154],[147,190]);
const runningB = pose([168,75],[155,128],[194,89],[212,68],[143,98],[160,78],[130,154],[147,190],[185,150],[216,177]);
const curlLow = pose([156,78],[156,134],[139,108],[132,140],[176,108],[182,140],[146,171],[142,210],[168,171],[174,210]);
const curlHigh = pose([156,78],[156,134],[139,108],[149,78],[176,108],[164,78],[146,171],[142,210],[168,171],[174,210]);

function motion(scene:MotionScene,keyframes:readonly MotionPose[],en:readonly [string,string],zh:readonly [string,string],options:Partial<ExerciseMotion>={}):ExerciseMotion {
  return {scene,keyframes,kind:'repetition',durationMs:4600,phaseLabelsEn:en,phaseLabelsZh:zh,...options};
}
function hold(scene:MotionScene,p:MotionPose,en:string,zh:string,options:Partial<ExerciseMotion>={}):ExerciseMotion {
  return motion(scene,[p,p],[en,en],[zh,zh],{kind:'hold',durationMs:6000,...options});
}

/** Deliberate per-ID coverage: an unknown exercise never receives an unrelated fallback movement. */
export const exerciseMotionById:Readonly<Record<string,ExerciseMotion>> = {
  bodyweight_squat: motion('floor',[squatTop,squatLow],['Stand tall','Lower with control'],['站稳','控制下蹲']),
  reverse_lunge: motion('floor',[lungeTop,lungeLow],['Stable stance','Step back and lower'],['稳定站姿','后撤并下蹲']),
  glute_bridge: motion('mat',[bridgeLow,bridgeHigh],['Hips lowered','Lift through the hips'],['髋部放低','抬起髋部']),
  push_up: motion('mat',[floorPushTop,floorPushLow],['Long body line','Lower together'],['身体保持直线','整体下降']),
  knee_push_up: motion('mat',[
    {...floorPushTop,leftKnee:[198,205],leftFoot:[228,181],rightKnee:[210,208],rightFoot:[239,184]},
    {...floorPushLow,leftKnee:[198,205],leftFoot:[228,181],rightKnee:[210,208],rightFoot:[239,184]},
  ],['Knees supported','Bend the elbows'],['膝盖着地','屈肘下降']),
  wall_push_up: motion('wall',[
    pose([166,98],[142,149],[193,111],[221,112],[197,119],[221,124],[125,178],[116,211],[141,182],[131,211]),
    pose([192,116],[156,158],[193,144],[221,112],[202,151],[221,124],[135,182],[116,211],[147,186],[131,211]),
  ],['Hands on wall','Lean toward the wall'],['双手扶墙','身体靠近墙面']),
  front_plank: hold('mat',pose([117,170],[177,182],[111,204],[145,206],[122,210],[157,212],[212,195],[250,208],[220,198],[258,212]),'Hold a long line · breathe','保持直线 · 自然呼吸'),
  side_plank: hold('mat',pose([110,156],[168,170],[105,207],[138,207],[133,137],[158,154],[210,186],[250,208],[218,190],[255,211]),'Hold with hips lifted','髋部抬起并保持'),
  bird_dog: motion('mat',[quadruped,pose([186,155],[127,156],[215,153],[247,150],[198,182],[198,207],[127,203],[85,207],[94,153],[59,152])],['Hands and knees','Opposite arm and leg'],['四点支撑','伸展对侧手脚']),
  dead_bug: motion('mat',[
    pose([93,191],[153,194],[102,161],[109,131],[115,164],[121,134],[160,152],[199,152],[172,157],[211,157]),
    pose([93,191],[153,194],[66,182],[40,176],[115,164],[121,134],[160,152],[199,152],[190,191],[233,201]),
  ],['Arms and knees raised','Reach opposite limbs'],['抬起手臂和膝盖','伸展对侧手脚']),
  crunch: motion('mat',[
    pose([95,192],[152,197],[125,181],[148,172],[127,191],[151,181],[182,164],[215,208],[196,170],[229,211]),
    pose([109,172],[152,197],[138,164],[157,155],[139,175],[161,165],[182,164],[215,208],[196,170],[229,211]),
  ],['Shoulders rested','Lift the shoulders'],['肩部落地','抬起肩部']),
  step_up: motion('step',[
    pose([145,86],[145,142],[126,111],[143,128],[172,100],[188,81],[177,151],[198,174],[142,177],[138,210]),
    pose([186,48],[186,104],[180,76],[157,89],[207,74],[222,53],[192,139],[198,174],[158,137],[153,174]),
  ],['Place the whole foot','Rise onto the step'],['全脚掌踩稳','踏上台阶']),
  standing_calf_raise: motion('floor',[stand,{...stand,shoulder:[156,67],hip:[156,123],leftElbow:[154,95],leftHand:[155,122],rightElbow:[164,95],rightHand:[165,122],leftKnee:[151,160],rightKnee:[164,160],leftFoot:[148,199],rightFoot:[170,199]}],['Heels lowered','Raise the heels'],['脚跟放低','提起脚跟']),
  pull_up: motion('pullup',[
    pose([156,100],[156,154],[134,70],[128,35],[178,70],[185,35],[147,184],[128,210],[165,186],[145,212]),
    pose([156,60],[156,115],[117,66],[128,35],[195,66],[185,35],[150,153],[128,179],[165,156],[145,184]),
  ],['Controlled hang','Pull chest toward bar'],['控制悬垂','胸部向上靠近横杠'],{view:'front'}),
  dumbbell_goblet_squat: motion('floor',[
    {...squatTop,leftElbow:[166,105],leftHand:[169,88],rightElbow:[175,106],rightHand:[169,89]},
    {...squatLow,leftElbow:[171,134],leftHand:[178,117],rightElbow:[182,139],rightHand:[179,118]},
  ],['Weight close to chest','Sit between the hips'],['哑铃靠近胸部','坐入双髋之间'],{load:'singleDumbbell'}),
  dumbbell_chest_press: motion('bench',[benchLow,benchHigh],['Weights beside chest','Press over the chest'],['哑铃在胸部两侧','向胸部上方推起'],{load:'dumbbells'}),
  dumbbell_incline_press: motion('inclineBench',[inclineLow,inclineHigh],['Back on inclined pad','Press up and together'],['背部贴住斜板','向上推起'],{load:'dumbbells'}),
  dumbbell_shoulder_press: motion('seat',[overheadLow,overheadHigh],['Weights at shoulders','Press overhead'],['哑铃置于肩部','推举过头'],{load:'dumbbells',view:'front'}),
  dumbbell_lateral_raise: motion('floor',[curlLow,pose([156,78],[156,134],[118,83],[85,91],[193,83],[226,91],[146,171],[142,210],[168,171],[174,210])],['Arms beside body','Raise to shoulder level'],['手臂在身体两侧','抬至肩部高度'],{load:'dumbbells',view:'front'}),
  dumbbell_hammer_curl: motion('floor',[curlLow,curlHigh],['Palms face inward','Curl with elbows still'],['掌心相对','固定肘部弯举'],{load:'dumbbells',view:'front',grip:'neutral'}),
  dumbbell_biceps_curl: motion('floor',[curlLow,curlHigh],['Palms face upward','Curl with elbows still'],['掌心向上','固定肘部弯举'],{load:'dumbbells',view:'front',grip:'supinated'}),
  dumbbell_single_arm_row: motion('floor',[
    {...rowLow,leftElbow:[168,143],leftHand:[158,174]},
    {...rowHigh,leftElbow:[168,143],leftHand:[158,174]},
  ],['Support on front thigh','Pull one elbow back'],['一手支撑前侧大腿','单侧肘部向后拉'],{load:'singleDumbbell'}),
  dumbbell_triceps_extension: motion('floor',[
    pose([156,83],[156,137],[143,54],[157,74],[172,54],[158,74],[146,173],[142,210],[168,173],[174,210]),
    pose([156,83],[156,137],[143,54],[156,24],[172,54],[157,24],[146,173],[142,210],[168,173],[174,210]),
  ],['Weight behind head','Extend the elbows'],['哑铃位于头后','伸直肘部'],{load:'singleDumbbell',view:'front'}),
  dumbbell_farmer_carry: motion('floor',[
    {...walkingA,leftElbow:[148,106],leftHand:[145,137],rightElbow:[172,106],rightHand:[175,137]},
    {...walkingB,leftElbow:[148,106],leftHand:[145,137],rightElbow:[172,106],rightHand:[175,137]},
  ],['Tall posture','Small controlled steps'],['身体直立','小步稳定行走'],{load:'dumbbells',kind:'cycle',durationMs:2400}),
  dumbbell_romanian_deadlift: motion('floor',[hingeTop,hingeLow],['Stand tall','Hinge with soft knees'],['站直','微屈膝髋部后推'],{load:'dumbbells'}),
  barbell_back_squat: motion('rack',[
    {...squatTop,leftElbow:[128,92],leftHand:[136,75],rightElbow:[170,105],rightHand:[169,80]},
    {...squatLow,leftElbow:[135,118],leftHand:[148,103],rightElbow:[180,136],rightHand:[177,111]},
  ],['Bar across upper back','Lower under control'],['杠铃置于上背','控制下蹲'],{load:'backBarbell'}),
  barbell_deadlift: motion('floor',[
    pose([189,134],[136,156],[186,166],[181,196],[196,170],[191,199],[165,177],[155,210],[182,177],[175,210]),
    hingeTop,
  ],['Bar over mid-foot','Stand with the bar close'],['杠铃位于脚掌中部上方','贴近身体站起'],{load:'barbell'}),
  barbell_bench_press: motion('bench',[benchLow,benchHigh],['Bar toward mid-chest','Press the bar up'],['杠铃下降至胸部中段','向上推起杠铃'],{load:'barbell'}),
  barbell_bent_over_row: motion('floor',[rowLow,rowHigh],['Hinge and brace','Row toward lower ribs'],['髋部后推并稳定躯干','拉向下侧肋部'],{load:'barbell'}),
  barbell_overhead_press: motion('rack',[overheadLow,overheadHigh],['Bar at shoulder level','Press above the shoulders'],['杠铃置于肩部','向肩部上方推起'],{load:'barbell',view:'front'}),
  barbell_romanian_deadlift: motion('floor',[hingeTop,hingeLow],['Stand tall','Move hips back'],['站直','髋部向后推'],{load:'barbell'}),
  cable_lat_pulldown: motion('pulldown',[
    {...overheadHigh,shoulder:[157,92],hip:[157,145]},
    {...overheadLow,shoulder:[157,92],hip:[157,145],leftHand:[119,93],rightHand:[194,93],leftElbow:[120,121],rightElbow:[194,121]},
  ],['Reach to the high bar','Pull toward upper chest'],['握住上方横杆','下拉至上胸'],{view:'front'}),
  cable_single_arm_row: motion('cable',[
    {...stand,leftElbow:[145,108],leftHand:[138,133],rightElbow:[194,89],rightHand:[222,96]},
    {...stand,leftElbow:[145,108],leftHand:[138,133],rightElbow:[139,112],rightHand:[168,119]},
  ],['Stable stance','Pull one elbow back'],['稳定站姿','单侧肘部向后拉']),
  cable_triceps_pressdown: motion('highCable',[
    {...stand,leftElbow:[168,111],leftHand:[194,95],rightElbow:[178,115],rightHand:[200,103]},
    {...stand,leftElbow:[168,111],leftHand:[178,144],rightElbow:[178,115],rightHand:[188,148]},
  ],['Elbows close to body','Straighten the elbows'],['肘部靠近身体','向下伸直肘部']),
  cable_pallof_press: motion('cable',[
    {...stand,leftElbow:[135,104],leftHand:[160,102],rightElbow:[188,100],rightHand:[164,105]},
    {...stand,leftElbow:[151,98],leftHand:[176,116],rightElbow:[184,92],rightHand:[181,120]},
  ],['Hands at chest · resist turning','Press forward · stay square'],['双手于胸前 · 抵抗转动','向前推 · 躯干保持朝前'],{view:'front'}),
  machine_leg_press: motion('legPress',[
    pose([101,116],[136,159],[111,147],[139,163],[122,143],[149,159],[166,124],[208,133],[177,132],[220,141]),
    pose([101,116],[136,159],[111,147],[139,163],[122,143],[149,159],[181,130],[226,95],[191,139],[237,104]),
  ],['Knees bent comfortably','Press the platform away'],['舒适屈膝','向外推开踏板']),
  machine_leg_extension: motion('legExtension',[
    {...seated,leftElbow:[136,112],leftHand:[142,143],rightElbow:[149,113],rightHand:[155,145]},
    {...seated,leftElbow:[136,112],leftHand:[142,143],rightElbow:[149,113],rightHand:[155,145],leftFoot:[239,139],rightFoot:[249,148]},
  ],['Knees bent','Extend the lower legs'],['屈膝起始','伸直小腿']),
  machine_seated_leg_curl: motion('legCurl',[
    {...seated,leftFoot:[239,139],rightFoot:[249,148]},
    {...seated,leftFoot:[167,195],rightFoot:[180,205]},
  ],['Legs extended comfortably','Curl heels underneath'],['舒适伸膝','脚跟向下向内勾']),
  machine_chest_press: motion('chestPress',[
    {...seated,leftElbow:[115,110],leftHand:[141,105],rightElbow:[126,119],rightHand:[152,114]},
    {...seated,leftElbow:[169,94],leftHand:[199,100],rightElbow:[178,104],rightHand:[210,111]},
  ],['Handles beside chest','Press forward'],['把手于胸部两侧','向前推出']),
  machine_close_grip_shoulder_press: motion('shoulderPress',[
    {...overheadLow,leftElbow:[138,101],leftHand:[142,72],rightElbow:[177,101],rightHand:[173,72]},
    {...overheadHigh,leftElbow:[144,55],leftHand:[148,26],rightElbow:[172,55],rightHand:[169,26]},
  ],['Use the close handles','Press up with back supported'],['握住内侧把手','背部贴垫向上推'],{view:'front'}),
  machine_high_row: motion('highRow',[seatedPullStart,seatedPullEnd],['Chest against the pad','Pull elbows back'],['胸部贴住靠垫','肘部向后拉']),
  machine_hip_abduction: motion('abduction',[
    pose([158,75],[158,132],[130,99],[132,130],[187,99],[185,130],[145,172],[145,211],[173,172],[173,211]),
    pose([158,75],[158,132],[130,99],[132,130],[187,99],[185,130],[120,157],[107,198],[196,157],[208,198]),
  ],['Thighs against pads','Open through the hips'],['大腿外侧贴垫','髋部向外打开'],{view:'front'}),
  treadmill_walk_3mph: motion('treadmill',[walkingA,walkingB],['Natural step','Alternate legs'],['自然迈步','双腿交替'],{kind:'cycle',durationMs:2400}),
  stationary_bike_50w: motion('bike',[
    pose([184,91],[144,134],[196,116],[218,115],[202,122],[225,120],[185,139],[178,183],[149,170],[193,206]),
    pose([184,91],[144,134],[196,116],[218,115],[202,122],[225,120],[148,170],[193,206],[185,139],[178,183]),
  ],['Smooth pedal stroke','Keep a steady rhythm'],['平顺踩踏','保持稳定节奏'],{kind:'cycle',durationMs:2400}),
  elliptical_moderate: motion('elliptical',[
    pose([156,77],[156,132],[181,93],[202,70],[173,103],[194,113],[137,168],[127,203],[184,168],[197,204]),
    pose([156,77],[156,132],[174,103],[194,113],[181,93],[202,70],[182,168],[197,204],[138,168],[127,203]),
  ],['Glide forward','Alternate arms and legs'],['向前滑动','手脚交替'],{kind:'cycle',durationMs:3000}),
  rowing_ergometer_under_100w: motion('rower',[
    pose([193,111],[158,153],[216,128],[240,143],[221,136],[245,151],[191,132],[227,185],[200,140],[236,192]),
    pose([168,111],[133,158],[191,128],[215,143],[196,136],[220,151],[178,171],[227,185],[188,177],[236,192]),
    pose([111,107],[133,158],[141,120],[171,136],[151,127],[181,144],[178,171],[227,185],[188,177],[236,192]),
    pose([111,107],[133,158],[110,136],[139,149],[121,143],[149,155],[178,171],[227,185],[188,177],[236,192]),
  ],['Slide forward · arms long','Legs, body, then arms'],['前滑 · 手臂伸展','先腿，再躯干，再手臂'],{kind:'cycle',durationMs:5200}),
  stair_climber_general: motion('stairs',[
    pose([158,67],[158,124],[181,87],[207,85],[180,99],[212,96],[191,133],[205,166],[155,163],[148,203]),
    pose([158,67],[158,124],[181,87],[207,85],[180,99],[212,96],[156,163],[148,203],[191,133],[205,166]),
  ],['Place the foot on a step','Step with a tall posture'],['脚掌踩稳台阶','直立交替踏步'],{kind:'cycle',durationMs:2600}),
  brisk_level_walk: motion('floor',[walkingA,walkingB],['Natural arm swing','Comfortable stride'],['自然摆臂','舒适步幅'],{kind:'cycle',durationMs:2300}),
  jogging_self_selected: motion('floor',[runningA,runningB],['Relaxed stride','Light, controlled steps'],['放松步幅','轻盈可控的步伐'],{kind:'cycle',durationMs:1800}),
  jump_rope: motion('floor',[
    {...stand,leftElbow:[129,105],leftHand:[115,132],rightElbow:[184,105],rightHand:[199,132]},
    pose([156,67],[156,121],[129,94],[115,121],[184,94],[199,121],[144,158],[146,197],[169,158],[169,197]),
  ],['Soft landing','Small jump · turn wrists'],['轻柔落地','小跳 · 手腕转绳'],{kind:'cycle',load:'rope',view:'front',durationMs:1700}),
  cat_cow: motion('mat',[
    {...quadruped,shoulder:[185,155],hip:[127,157]},
    {...quadruped,shoulder:[185,153],hip:[127,155]},
  ],['Gently extend','Gently round'],['轻柔伸展','轻柔拱背'],{durationMs:6500}),
  child_pose: hold('mat',pose([157,171],[112,178],[187,190],[217,206],[192,198],[228,211],[141,202],[88,210],[150,207],[97,214]),'Reach forward · breathe comfortably','向前延伸 · 自然呼吸'),
  kneeling_hip_flexor_stretch: hold('mat',pose([147,91],[147,146],[165,110],[182,137],[162,119],[184,148],[184,159],[190,211],[118,205],[79,209]),'Tall trunk · gentle forward shift','躯干直立 · 轻轻前移'),
  standing_calf_stretch: hold('wall',pose([177,94],[150,146],[199,106],[221,106],[201,119],[221,119],[175,174],[186,211],[121,179],[90,211]),'Rear heel grounded · breathe','后侧脚跟着地 · 自然呼吸'),
  supine_hamstring_stretch: hold('hamstringWall',pose([86,194],[147,196],[108,205],[136,209],[112,209],[143,214],[161,153],[174,111],[190,199],[237,205]),'Rest the heel · gentle stretch','脚跟靠墙 · 轻柔拉伸'),
  kettlebell_swing: motion('floor',[
    {...hingeLow,leftElbow:[160,158],leftHand:[143,185],rightElbow:[169,162],rightHand:[147,187]},
    {...hingeTop,leftElbow:[188,89],leftHand:[220,100],rightElbow:[194,96],rightHand:[224,104]},
  ],['Hinge as bell returns','Drive with the hips'],['壶铃回落时屈髋','髋部发力摆起'],{load:'kettlebell',durationMs:3000}),
  bear_crawl: motion('mat',[
    pose([184,129],[127,133],[194,166],[207,206],[179,164],[166,204],[123,170],[100,208],[142,171],[129,207]),
    pose([184,129],[127,133],[176,164],[166,204],[198,165],[207,206],[142,171],[129,207],[123,170],[100,208]),
  ],['Knees hover low','Opposite hand and foot'],['膝盖低位悬空','对侧手脚交替'],{kind:'cycle',durationMs:3200}),
  jumping_jack: motion('floor',[
    {...stand,leftElbow:[135,105],leftHand:[133,137],rightElbow:[180,105],rightHand:[183,137],leftKnee:[150,172],leftFoot:[151,210],rightKnee:[166,172],rightFoot:[166,210]},
    pose([157,78],[157,134],[123,61],[143,30],[191,61],[171,30],[128,169],[104,209],[185,169],[211,209]),
  ],['Feet together','Open legs and raise arms'],['双脚并拢','打开双腿并抬臂'],{view:'front',kind:'cycle',durationMs:2600}),
  band_standing_row: motion('bandAnchor',[
    {...stand,leftElbow:[183,90],leftHand:[209,101],rightElbow:[191,98],rightHand:[217,109]},
    {...stand,leftElbow:[138,109],leftHand:[162,117],rightElbow:[148,117],rightHand:[172,125]},
  ],['Band anchored securely','Pull elbows back'],['弹力带固定牢靠','肘部向后拉']),
  band_lateral_walk: motion('floor',[
    pose([151,95],[151,145],[124,119],[147,120],[179,119],[157,120],[135,172],[124,210],[171,172],[180,210]),
    pose([170,95],[170,145],[143,119],[166,120],[198,119],[176,120],[143,172],[132,210],[200,172],[213,210]),
  ],['Maintain a shallow squat','Small sideways step'],['保持浅蹲','横向小步移动'],{view:'front',load:'band',kind:'cycle',durationMs:3800}),
};

export function getExerciseMotion(exerciseId:string):ExerciseMotion|undefined {
  return Object.prototype.hasOwnProperty.call(exerciseMotionById,exerciseId) ? exerciseMotionById[exerciseId] : undefined;
}

/** Monotone cubic interpolation keeps supported joints in place and avoids velocity
 * jumps between the rowing sequence's authored stages. It never overshoots a pose. */
function smoothCoordinate(values: readonly number[], index: number, blend: number): number {
  const from = values[index], to = values[index + 1], delta = to - from;
  if (delta === 0) return from;
  const tangent = (at: number) => {
    if (at === 0) return values[1] - values[0];
    if (at === values.length - 1) return values[at] - values[at - 1];
    const before = values[at] - values[at - 1], after = values[at + 1] - values[at];
    return before * after <= 0 ? 0 : 2 * before * after / (before + after);
  };
  const t2 = blend * blend, t3 = t2 * blend;
  return (2 * t3 - 3 * t2 + 1) * from + (t3 - 2 * t2 + blend) * tangent(index)
    + (-2 * t3 + 3 * t2) * to + (t3 - t2) * tangent(index + 1);
}

export function getExerciseMotionFrame(exerciseId:string,progress:number):MotionPose|undefined {
  const definition=getExerciseMotion(exerciseId);
  if(!definition)return undefined;
  const normalized=Number.isFinite(progress)?((progress%1)+1)%1:0;
  const wholeBlend=(1-Math.cos(normalized*2*Math.PI))/2;
  const position=wholeBlend*(definition.keyframes.length-1);
  const index=Math.min(Math.floor(position),definition.keyframes.length-2);
  const blend=position-index;
  const from=definition.keyframes[index],to=definition.keyframes[index+1];
  const result={} as MotionPose;
  for(const key of Object.keys(from) as (keyof MotionPose)[]) {
    result[key]=definition.keyframes.length > 2
      ? [smoothCoordinate(definition.keyframes.map(frame=>frame[key][0]),index,blend),smoothCoordinate(definition.keyframes.map(frame=>frame[key][1]),index,blend)]
      : [from[key][0]+(to[key][0]-from[key][0])*blend,from[key][1]+(to[key][1]-from[key][1])*blend];
  }
  if (['brisk_level_walk','treadmill_walk_3mph','dumbbell_farmer_carry'].includes(exerciseId)) {
    // The returning foot clears the floor; the stance foot stays on the belt/ground.
    const swing = Math.sin(normalized * Math.PI * 2);
    const leftLift = Math.max(0, swing) * 11, rightLift = Math.max(0, -swing) * 11;
    result.leftFoot = [result.leftFoot[0], result.leftFoot[1] - leftLift];
    result.rightFoot = [result.rightFoot[0], result.rightFoot[1] - rightLift];
    result.leftKnee = [result.leftKnee[0], result.leftKnee[1] - leftLift * 0.45];
    result.rightKnee = [result.rightKnee[0], result.rightKnee[1] - rightLift * 0.45];
  }
  if(exerciseId==='stationary_bike_50w') {
    // Pedals travel around a fixed crank, with opposing feet, rather than shuttling on a line.
    const angle=normalized*Math.PI*2-Math.PI/2;
    result.leftFoot=[184+19*Math.cos(angle),190+19*Math.sin(angle)];
    result.rightFoot=[184-19*Math.cos(angle),190-19*Math.sin(angle)];
    result.leftKnee=[157+22*Math.sin(angle+0.5),149+10*Math.sin(angle+0.5)];
    result.rightKnee=[157-22*Math.sin(angle+0.5),149-10*Math.sin(angle+0.5)];
  }
  return result;
}
