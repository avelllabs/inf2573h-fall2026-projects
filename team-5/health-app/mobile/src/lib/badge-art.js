/** Original approved artwork copied from frontend/forme-review-20261203/badges.js.
 * Rendering never records a workout, changes progress, or grants a reward.
 * These immutable design identities are not entitlement rules; workout-milestones.ts
 * owns the native saved-receipt projection. The prototype's implemented flags
 * remain provenance metadata and are never consulted by the native renderer. */
export const BADGES = Object.freeze([
  { id: 'first_session', title: 'First session', criterion: 'Save a workout with at least one completed working set.', metric: 'sessions', target: 1, implemented: true },
  { id: 'squat_30', title: 'Squat starter', criterion: 'Save 30 completed working-set squat repetitions in total.', metric: 'squats', target: 30, implemented: true },
  { id: 'squat_50', title: 'Finding rhythm', criterion: 'Save 50 completed working-set squat repetitions in total.', metric: 'squats', target: 50, implemented: true },
  { id: 'squat_100', title: 'Growing stronger', criterion: 'Save 100 completed working-set squat repetitions in total.', metric: 'squats', target: 100, implemented: true },
  { id: 'session_3', title: 'Back again', criterion: 'Save 3 workouts, each with at least one completed working set.', metric: 'sessions', target: 3, implemented: false },
  { id: 'session_5', title: 'Making room', criterion: 'Save 5 workouts, each with at least one completed working set.', metric: 'sessions', target: 5, implemented: false },
  { id: 'session_10', title: 'A familiar rhythm', criterion: 'Save 10 workouts, each with at least one completed working set.', metric: 'sessions', target: 10, implemented: false },
  { id: 'movement_3', title: 'New paths', criterion: 'Save a completed working set for each of 3 different catalog movements.', metric: 'distinctMovements', target: 3, implemented: false },
  { id: 'movement_6', title: 'Room to explore', criterion: 'Save a completed working set for each of 6 different catalog movements.', metric: 'distinctMovements', target: 6, implemented: false },
  { id: 'sets_10', title: 'Small steps', criterion: 'Save 10 completed working sets in total.', metric: 'workingSets', target: 10, implemented: false },
  { id: 'sets_25', title: 'Building practice', criterion: 'Save 25 completed working sets in total.', metric: 'workingSets', target: 25, implemented: false },
  { id: 'sets_50', title: 'A growing collection', criterion: 'Save 50 completed working sets in total.', metric: 'workingSets', target: 50, implemented: false },
  { id: 'session_20', title: 'A little light', criterion: 'Save 20 workouts, each with at least one completed working set.', metric: 'sessions', target: 20, implemented: false },
  { id: 'session_30', title: 'Time for yourself', criterion: 'Save 30 workouts, each with at least one completed working set.', metric: 'sessions', target: 30, implemented: false },
  { id: 'session_50', title: 'Coming full circle', criterion: 'Save 50 workouts, each with at least one completed working set.', metric: 'sessions', target: 50, implemented: false },
  { id: 'session_100', title: 'Your own orbit', criterion: 'Save 100 workouts, each with at least one completed working set.', metric: 'sessions', target: 100, implemented: false },
  { id: 'squat_200', title: 'Steady ground', criterion: 'Save 200 completed working-set squat repetitions in total.', metric: 'squats', target: 200, implemented: false },
  { id: 'squat_300', title: 'Taking root', criterion: 'Save 300 completed working-set squat repetitions in total.', metric: 'squats', target: 300, implemented: false },
  { id: 'squat_500', title: 'A wider view', criterion: 'Save 500 completed working-set squat repetitions in total.', metric: 'squats', target: 500, implemented: false },
  { id: 'squat_750', title: 'Layers of practice', criterion: 'Save 750 completed working-set squat repetitions in total.', metric: 'squats', target: 750, implemented: false },
  { id: 'squat_1000', title: 'A quiet horizon', criterion: 'Save 1000 completed working-set squat repetitions in total.', metric: 'squats', target: 1000, implemented: false },
  { id: 'movement_10', title: 'Different directions', criterion: 'Save a completed working set for each of 10 different catalog movements.', metric: 'distinctMovements', target: 10, implemented: false },
  { id: 'movement_15', title: 'Open water', criterion: 'Save a completed working set for each of 15 different catalog movements.', metric: 'distinctMovements', target: 15, implemented: false },
  { id: 'movement_20', title: 'Connecting stars', criterion: 'Save a completed working set for each of 20 different catalog movements.', metric: 'distinctMovements', target: 20, implemented: false },
  { id: 'movement_30', title: 'A world of movement', criterion: 'Save a completed working set for each of 30 different catalog movements.', metric: 'distinctMovements', target: 30, implemented: false },
  { id: 'sets_75', title: 'Piece by piece', criterion: 'Save 75 completed working sets in total.', metric: 'workingSets', target: 75, implemented: false },
  { id: 'sets_100', title: 'A bridge forward', criterion: 'Save 100 completed working sets in total.', metric: 'workingSets', target: 100, implemented: false },
  { id: 'sets_150', title: 'Woven together', criterion: 'Save 150 completed working sets in total.', metric: 'workingSets', target: 150, implemented: false },
  { id: 'sets_250', title: 'Built with care', criterion: 'Save 250 completed working sets in total.', metric: 'workingSets', target: 250, implemented: false },
  { id: 'sets_500', title: 'A place to grow', criterion: 'Save 500 completed working sets in total.', metric: 'workingSets', target: 500, implemented: false },
].map(badge => Object.freeze({ ...badge, category: { sessions: 'Showing up', squats: 'Squat practice', distinctMovements: 'Exploration', workingSets: 'Working sets' }[badge.metric] })));

// A family of original cast shapes, developed from the app's MilestoneArt shield.
const shapes = {
  round: 'M60 9A51 51 0 1 1 59.999 111A51 51 0 0 1 60 9Z',
  seed: 'M51 8Q60 3 69 8L103 28Q111 33 111 42V83Q111 92 103 97L69 117Q60 122 51 117L17 97Q9 92 9 83V42Q9 33 17 28Z',
  cushion: 'M34 10Q60 3 86 10Q105 16 110 35Q118 61 110 87Q105 106 86 112Q60 120 34 112Q15 106 10 87Q2 61 10 35Q15 16 34 10Z',
  peak: 'M60 6Q84 17 106 19V62Q106 96 60 123Q14 96 14 62V19Q36 17 60 6Z',
  pebble: 'M60 7C89 7 109 29 109 61S87 116 60 116S11 93 11 61S31 7 60 7Z',
  blossom: 'M60 7C70 7 75 15 81 17C88 17 99 14 104 24C110 32 105 41 108 47C112 53 118 59 115 69C113 79 103 81 101 88C99 95 99 105 90 110C81 115 74 109 68 114C63 118 57 118 52 114C46 109 39 115 30 110C21 105 21 95 19 88C17 81 7 79 5 69C2 59 8 53 12 47C15 41 10 32 16 24C21 14 32 17 39 17C45 15 50 7 60 7Z',
  arch: 'M60 8C87 8 108 29 108 56V91Q108 103 97 107L69 118Q60 122 51 118L23 107Q12 103 12 91V56C12 29 33 8 60 8Z',
  compass: 'M60 5Q64 5 68 9L111 52Q120 61 111 70L68 113Q60 121 52 113L9 70Q0 61 9 52L52 9Q56 5 60 5Z',
  leaf: 'M60 6C85 12 108 32 108 61C108 89 85 111 60 122C35 111 12 89 12 61C12 32 35 12 60 6Z',
  octagon: 'M36 8H84L112 36V88L84 116H36L8 88V36Z',
  tablet: 'M27 8H93Q111 8 111 26V96Q111 114 93 114H27Q9 114 9 96V26Q9 8 27 8Z',
  scallop: 'M60 5L72 10L85 9L94 20L106 25L108 39L116 50L112 63L116 76L107 87L104 100L91 105L81 115L67 113L60 120L53 113L39 115L29 105L16 100L13 87L4 76L8 63L4 50L12 39L14 25L26 20L35 9L48 10Z',
  portal: 'M31 10H89L110 31V94L89 115H31L10 94V31Z',
  medallion: 'M60 5L80 11L95 25L109 40L115 60L109 80L95 95L80 109L60 115L40 109L25 95L11 80L5 60L11 40L25 25L40 11Z',
  quatrefoil: 'M38 12Q60 1 82 12Q105 11 107 35Q120 61 107 87Q105 111 82 112Q60 124 38 112Q15 111 13 87Q0 61 13 35Q15 11 38 12Z',
  crownless: 'M60 5L91 15L113 40L108 80L88 110L60 120L32 110L12 80L7 40L29 15Z',
  crest: 'M30 9H90L108 25V72Q104 98 60 121Q16 98 12 72V25Z',
  lens: 'M60 4Q108 24 113 60Q108 99 60 121Q12 99 7 60Q12 24 60 4Z',
  capsule: 'M60 5C87 5 105 22 105 45V80C105 103 87 119 60 119S15 103 15 80V45C15 22 33 5 60 5Z',
  fan: 'M60 7C84 7 106 21 114 46L108 93Q60 130 12 93L6 46C14 21 36 7 60 7Z',
  bevel: 'M26 7H94L113 26V98L94 117H26L7 98V26Z',
  rosette: 'M60 5Q70 15 82 11Q87 24 101 25Q101 40 113 48Q106 61 113 74Q101 82 101 97Q87 98 82 111Q70 107 60 119Q50 107 38 111Q33 98 19 97Q19 82 7 74Q14 61 7 48Q19 40 19 25Q33 24 38 11Q50 15 60 5Z',
};

const art = {
  first_session: { shape: 'round', color: ['#4B7180', '#173C4A'], motif: 'sun' },
  squat_30: { shape: 'seed', color: ['#7D9788', '#335A4D'], motif: 'sprout' },
  squat_50: { shape: 'cushion', color: ['#7B94AD', '#324E6D'], motif: 'waves' },
  squat_100: { shape: 'peak', color: ['#BC945D', '#795734'], motif: 'mountain' },
  session_3: { shape: 'pebble', color: ['#F6ECD4', '#CDBD97'], motif: 'path', light: true },
  session_5: { shape: 'blossom', color: ['#557684', '#183F4D'], motif: 'flower' },
  session_10: { shape: 'arch', color: ['#618E97', '#244F5C'], motif: 'orbit' },
  movement_3: { shape: 'compass', color: ['#7C9380', '#3C5B4F'], motif: 'compass' },
  movement_6: { shape: 'leaf', color: ['#F5E6C8', '#C9B586'], motif: 'branch', light: true },
  sets_10: { shape: 'octagon', color: ['#8594A2', '#40566B'], motif: 'steps' },
  sets_25: { shape: 'tablet', color: ['#527A86', '#214552'], motif: 'weave' },
  sets_50: { shape: 'scallop', color: ['#C5A16D', '#896436'], motif: 'arches' },
  session_20: { shape: 'portal', color: ['#C59880', '#7F5243'], motif: 'lantern', metal: 'copper' },
  session_30: { shape: 'medallion', color: ['#F4ECDB', '#D7CBB0'], motif: 'sundial', light: true, metal: 'silver' },
  session_50: { shape: 'quatrefoil', color: ['#70928C', '#315850'], motif: 'circles', metal: 'gold' },
  session_100: { shape: 'crownless', color: ['#385865', '#132F3D'], motif: 'astrolabe', metal: 'silver' },
  squat_200: { shape: 'crest', color: ['#85A398', '#3E6658'], motif: 'terraces', metal: 'silver' },
  squat_300: { shape: 'lens', color: ['#E0CCAA', '#B69564'], motif: 'cedar', light: true, metal: 'copper' },
  squat_500: { shape: 'bevel', color: ['#48677D', '#1F3D54'], motif: 'summit', metal: 'gold' },
  squat_750: { shape: 'fan', color: ['#B88C72', '#765345'], motif: 'contours', metal: 'copper' },
  squat_1000: { shape: 'rosette', color: ['#315F67', '#163D49'], motif: 'horizon', metal: 'silver' },
  movement_10: { shape: 'round', color: ['#BEC9CA', '#84999F'], motif: 'pinwheel', light: true, metal: 'silver' },
  movement_15: { shape: 'crest', color: ['#4D7C86', '#244C5B'], motif: 'sail', metal: 'gold' },
  movement_20: { shape: 'compass', color: ['#355269', '#132D42'], motif: 'constellation', metal: 'silver' },
  movement_30: { shape: 'medallion', color: ['#EDE2CD', '#C8BA9B'], motif: 'labyrinth', light: true, metal: 'copper' },
  sets_75: { shape: 'bevel', color: ['#749D91', '#355D4D'], motif: 'mosaic', metal: 'gold' },
  sets_100: { shape: 'arch', color: ['#E5CC99', '#BA965D'], motif: 'bridge', light: true, metal: 'gold' },
  sets_150: { shape: 'quatrefoil', color: ['#B88973', '#7D5147'], motif: 'knot', metal: 'copper' },
  sets_250: { shape: 'seed', color: ['#B8C5C6', '#7C929A'], motif: 'honeycomb', light: true, metal: 'silver' },
  sets_500: { shape: 'capsule', color: ['#345D65', '#153943'], motif: 'vault', metal: 'gold' },
};

// Warm cast gold, brushed silver and rose copper share the same restrained enamel vocabulary.
const metals = {
  gold: { rim: ['#FFF5D8', '#E4BE78', '#FFF1C5', '#A77B3F', '#DBB873'], edge: '#AA874E', depth: '#8D713F', shine: '#FFF7DF', engraving: '#6D512D', plate: ['#F9E8BE', '#D9BC81', '#F0DAA7'], ink: '#F8E7B8' },
  silver: { rim: ['#F8FCF9', '#B7C6CC', '#EDF4F2', '#758D98', '#C3CED0'], edge: '#8298A1', depth: '#617D88', shine: '#F9FFFF', engraving: '#3E5965', plate: ['#EAF1EC', '#B6C6C9', '#DEE8E4'], ink: '#F0F3E5' },
  copper: { rim: ['#FFEBDD', '#D1A087', '#F7D9C2', '#926252', '#D8AB8E'], edge: '#A16F57', depth: '#795348', shine: '#FFF1DF', engraving: '#704B3E', plate: ['#F4DDC5', '#C39D7E', '#EAD0B4'], ink: '#FCE6CE' },
};

const motifs = {
  sun: '<circle cx="60" cy="46" r="12"/><path d="M60 25v-5m0 52v-5M39 46h-5m52 0h-5M45 31l-4-4m34 34 4 4M45 61l-4 4m34-34 4-4M48 76l9 7 17-17"/>',
  sprout: '<path d="M60 82V53M60 61C39 66 36 47 39 37C56 36 65 47 60 61ZM60 52C55 34 68 27 84 29C87 44 76 57 60 52Z"/><path d="m47 48 13 13 14-24" stroke-width="1.2"/>',
  waves: '<path d="M30 49C40 22 50 22 60 49S80 76 90 49M30 62C40 35 50 35 60 62S80 89 90 62"/><path d="M39 79h42" stroke-width="1" opacity=".65"/>',
  mountain: '<path d="m27 76 20-32 14 18 15-33 20 47ZM39 57l8 7 7-8m15-11 7 7 6-7"/><circle cx="41" cy="33" r="5"/><path d="M27 82h69" stroke-width="1"/>',
  path: '<path d="M46 82C26 63 83 70 77 48C74 36 50 38 51 24" stroke-width="1.5" stroke-dasharray="2 5"/><ellipse cx="44" cy="77" rx="10" ry="6" transform="rotate(-20 44 77)"/><ellipse cx="77" cy="54" rx="10" ry="6" transform="rotate(18 77 54)"/><ellipse cx="52" cy="29" rx="9" ry="5" transform="rotate(-12 52 29)"/>',
  flower: '<path d="M60 52C40 28 58 18 65 27C70 33 68 42 60 52ZM60 52C76 25 92 39 85 49C81 55 71 55 60 52ZM60 52C91 56 82 76 71 71C65 69 61 61 60 52ZM60 52C66 83 44 83 44 71C43 64 50 57 60 52ZM60 52C31 65 25 45 36 41C43 38 52 44 60 52Z"/><circle cx="60" cy="52" r="6"/><path d="M60 76v9" stroke-width="1.4"/>',
  orbit: '<ellipse cx="60" cy="54" rx="31" ry="14" transform="rotate(-34 60 54)"/><ellipse cx="60" cy="54" rx="31" ry="14" transform="rotate(34 60 54)"/><circle cx="60" cy="54" r="7"/><circle cx="84" cy="36" r="4"/><path d="M51 85h18" stroke-width="1"/>',
  compass: '<circle cx="60" cy="54" r="26"/><path d="m69 35-4 24-14 14 4-24ZM60 22v5m0 54v5M28 54h5m54 0h5"/><circle cx="60" cy="54" r="3" stroke-width="1.3"/>',
  branch: '<path d="M60 84V32M60 47C45 47 38 40 39 30C52 29 61 37 60 47ZM60 58C76 58 83 51 82 41C69 40 60 48 60 58ZM60 72C44 72 37 65 38 55C51 54 60 62 60 72Z"/><path d="M60 34C70 31 74 24 71 18C62 19 58 25 60 34Z" stroke-width="1.8"/>',
  steps: '<path d="M29 78h21V62h21V46h21V30"/><path d="M29 83h68M34 72h10M55 56h10M76 40h10" stroke-width="1.3"/><circle cx="33" cy="49" r="4"/><circle cx="49" cy="33" r="4"/>',
  weave: '<path d="M37 31c0 34 46 12 46 46M49 25c0 34 46 12 46 46M25 43c0 34 46 12 46 46M83 31c0 34-46 12-46 46M71 25c0 34-46 12-46 46M95 43c0 34-46 12-46 46" stroke-width="2.2"/>',
  arches: '<path d="M30 79V53a30 30 0 0 1 60 0v26M40 79V53a20 20 0 0 1 40 0v26M50 79V53a10 10 0 0 1 20 0v26M26 84h68"/><path d="M60 15v-4m-3 2h6" stroke-width="1.3"/>',
  lantern: '<path d="M48 30h24l10 12-6 36H44l-6-36ZM38 42h44M46 78h28M60 21v9m-5-6h10"/><path d="m60 44 8 13-8 13-8-13Z"/><path d="M28 44h-4m72 0h-4M33 28l-3-3m57 3 3-3" stroke-width="1.2"/>',
  sundial: '<circle cx="60" cy="53" r="27"/><path d="M60 29v5m24 19h-5M60 77v-5M36 53h5m2-17 4 4m30-4-4 4m4 30-4-4m-30 4 4-4M60 53l9-17M60 53l-12 8"/><circle cx="60" cy="53" r="3"/><path d="M42 84h36" stroke-width="1"/>',
  circles: '<circle cx="48" cy="45" r="17"/><circle cx="72" cy="45" r="17"/><circle cx="60" cy="66" r="17"/><path d="M60 23v-5m-2.5 2.5h5" stroke-width="1.2"/>',
  astrolabe: '<circle cx="60" cy="55" r="28"/><ellipse cx="60" cy="55" rx="12" ry="28" transform="rotate(28 60 55)"/><path d="m32 55 56 0M60 27v56M37 39l46 32" stroke-width="1.4"/><path d="m82 22 2.5 5 5 2.5-5 2.5-2.5 5-2.5-5-5-2.5 5-2.5Z" fill="currentColor" fill-opacity=".12"/><circle cx="60" cy="55" r="4"/>',
  terraces: '<path d="M26 77h68M31 66h58M37 55h46M43 44h34M50 33h20"/><path d="M31 66v11m58-11v11M37 55v11m46-11v11M43 44v11m34-11v11M50 33v11m20-11v11" stroke-width="1.3"/><circle cx="60" cy="22" r="3"/>',
  cedar: '<path d="M60 24 43 45h10L36 64h14L31 82h58L70 64h14L67 45h10ZM60 24v62"/><path d="M60 51 48 61m12 7 16 11" stroke-width="1.2"/>',
  summit: '<path d="m26 79 22-31 12 17 17-29 18 43ZM37 64l11-3 6-4m13-3 10 6 7-4"/><path d="m53 22 2.5 6 6 2.5-6 2.5-2.5 6-2.5-6-6-2.5 6-2.5Z"/><path d="M31 84h58" stroke-width="1"/>',
  contours: '<path d="M27 48q33-40 66 0M27 57q33-40 66 0M27 66q33-40 66 0M31 75q29-35 58 0M38 83q22-26 44 0"/><path d="M60 28v53" stroke-width=".9" opacity=".55"/>',
  horizon: '<path d="M27 71h66M32 78h56M40 85h40M36 64a24 24 0 0 1 48 0"/><path d="M40 32q-9 13-5 22m18-30q-8 16-4 34m18-34q-8 16-4 34m18-26q-8 13-4 22" stroke-width="1.5"/><circle cx="90" cy="29" r="2.5"/>',
  pinwheel: '<path d="M60 54 41 25Q70 21 60 54ZM60 54 89 35Q93 64 60 54ZM60 54 79 83Q50 87 60 54ZM60 54 31 73Q27 44 60 54Z"/><circle cx="60" cy="54" r="4"/>',
  sail: '<path d="M59 25v47H31ZM66 38l23 28H66ZM27 77q11 9 22 0q11 9 22 0q11 9 22 0M36 85h48"/><path d="M52 42v22H39" stroke-width="1"/>',
  constellation: '<path d="m34 68 10-34 28 9 14 31-25 9-27-15M44 34l17 49m11-40-38 25" stroke-width="1.5"/><circle cx="34" cy="68" r="4"/><circle cx="44" cy="34" r="4"/><circle cx="72" cy="43" r="4"/><circle cx="86" cy="74" r="4"/><circle cx="61" cy="83" r="4"/><path d="M84 23v8m-4-4h8" stroke-width="1.1"/>',
  labyrinth: '<path d="M60 83H32V27h56v56H71V39H44v32h15V51h-4M60 27v12M32 55h12M71 60h17M60 83V71"/><path d="M27 89h66" stroke-width="1"/>',
  mosaic: '<path d="M33 28h22v22H33ZM65 28h22v22H65ZM33 60h22v22H33ZM65 60h22v22H65Z"/><path d="m33 28 22 22m10 0 22-22M33 82l22-22m10 0 22 22" stroke-width="1.3"/><circle cx="60" cy="55" r="3"/>',
  bridge: '<path d="M27 75h66M31 75V58q29-46 58 0v17M40 75V57m10 18V47m10 28V43m10 32V47m10 28V57"/><path d="M27 83h66M60 23v8m-4-4h8" stroke-width="1.2"/>',
  knot: '<path d="M60 25c-17 0-23 18-9 31l26 20c13 9 27-5 17-17L72 32C63 20 46 27 46 42v29c0 19 23 19 27 3l7-32c5-18-15-27-25-12L29 61c-11 14 5 29 18 18l27-24" stroke-width="2.1"/>',
  honeycomb: '<path d="m60 24 13 8v15l-13 8-13-8V32ZM34 47l13 8v15l-13 8-13-8V55ZM86 47l13 8v15l-13 8-13-8V55ZM60 70l13 8v8H47v-8Z"/><path d="M47 47 34 47m39 0h13M47 70h26" stroke-width="1.2"/>',
  vault: '<path d="M33 83V48a27 27 0 0 1 54 0v35M42 83V48a18 18 0 0 1 36 0v35M51 83V48a9 9 0 0 1 18 0v35M28 86h64"/><path d="M60 39V21M35 37l16 8m18 0 16-8M33 59h18m18 0h18M33 73h18m18 0h18" stroke-width="1.1"/>',
};

let serial = 0;
const safeId = value => String(value).replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 80) || 'forme-badge';
const safeSize = (value, fallback) => Number.isFinite(Number(value)) ? Math.max(12, Math.min(720, Number(value))) : fallback;
const number = value => Number.isFinite(Number(value)) ? String(Math.max(0, Math.round(Number(value)))) : '';
const labels = { sessions: 'SAVED SESSIONS', squats: 'SQUAT REPS', distinctMovements: 'MOVEMENTS', workingSets: 'WORKING SETS' };

/** Decorative vector only. The caller supplies accessible name, criteria and real earned state. */
export function badgeArt(badge, { size = 120, locked = false, reverse = false, uid = `forme-badge-${++serial}` } = {}) {
  const known = BADGES.find(item => item.id === badge?.id);
  const design = art[known?.id] || art.first_session;
  const metal = metals[design.metal || 'gold'];
  const shape = shapes[design.shape], width = safeSize(size, 120);
  const id = `${safeId(uid)}-${known?.id || 'unknown'}-${locked ? 'matte' : 'enamel'}-${reverse ? 'back' : 'front'}`;
  const gold = locked ? ['#F1EFE6', '#CED0C5', '#E5E5DB', '#959F9A', '#C7CEC6'] : metal.rim;
  const face = locked ? ['#EAECE5', '#BAC4BE'] : design.color;
  const motifInk = locked ? '#75837C' : design.light ? '#375460' : metal.ink;
  const target = known ? number(known.target) : '', label = known ? labels[known.metric] : 'FORME';
  // Diamond tips need narrower engraving; preserve the reviewed label baselines and sizes.
  const brandFit = design.shape === 'compass' ? 'textLength="30" lengthAdjust="spacingAndGlyphs"' : '';
  const paceFit = design.shape === 'compass' ? 'textLength="26" lengthAdjust="spacingAndGlyphs"' : design.shape === 'round' ? 'textLength="38" lengthAdjust="spacingAndGlyphs"' : '';
  const reverseArt = `<g text-anchor="middle" font-family="Georgia,serif"><text x="60" y="31" font-size="8" letter-spacing="3" ${brandFit} fill="${locked ? '#76817A' : metal.engraving}">FORME</text><circle cx="60" cy="61" r="27" fill="none" stroke="${locked ? '#AAB3A9' : metal.edge}" stroke-width=".7"/><circle cx="60" cy="61" r="24.5" fill="none" stroke="${metal.shine}" stroke-width=".65"/><text x="60" y="${target.length > 3 ? '69' : '71'}" font-size="${target.length > 3 ? '22' : '29'}" fill="${locked ? '#65766D' : metal.engraving}">${target}</text><text x="60" y="91" font-family="Arial,sans-serif" font-size="5" letter-spacing="0.6" fill="${locked ? '#65766D' : metal.engraving}">${label}</text><text x="60" y="100" font-family="Arial,sans-serif" font-size="4" letter-spacing="0.5" ${paceFit} fill="${locked ? '#75837B' : metal.engraving}">YOUR OWN PACE</text></g>`;
  const frontArt = `<g fill="none" stroke="${locked ? '#A3ADA4' : design.light ? '#A7946E' : '#112E35'}" stroke-width="3.3" stroke-linecap="round" stroke-linejoin="round" transform="translate(0 1.1)">${motifs[design.motif]}</g><g fill="none" stroke="${motifInk}" stroke-width="2.35" stroke-linecap="round" stroke-linejoin="round">${motifs[design.motif]}</g><text x="60" y="102" text-anchor="middle" font-family="Georgia,serif" font-size="${target.length > 3 ? '14' : '17'}" font-weight="700" fill="${motifInk}">${target}</text>`;
  const lock = locked ? '<g transform="translate(96 105)"><circle r="12" fill="#F2F1E8" stroke="#B9C1B6" stroke-width=".8"/><path d="M-4-1v-4a4 4 0 0 1 8 0v4" fill="none" stroke="#6B7C72" stroke-width="1.4"/><rect x="-6" y="-1" width="12" height="9" rx="2.4" fill="#6B7C72"/><circle cy="3" r="1.2" fill="#F2F1E8"/></g>' : '';
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${width * 1.16}" viewBox="0 0 120 140" aria-hidden="true" focusable="false"><defs>
    <linearGradient id="${id}-rim" x1="4%" y1="0%" x2="87%" y2="100%"><stop offset="0" stop-color="${gold[0]}"/><stop offset=".23" stop-color="${gold[1]}"/><stop offset=".46" stop-color="${gold[2]}"/><stop offset=".72" stop-color="${gold[3]}"/><stop offset="1" stop-color="${gold[4]}"/></linearGradient>
    <linearGradient id="${id}-face" x1="10%" y1="0%" x2="80%" y2="100%"><stop offset="0" stop-color="${face[0]}"/><stop offset=".63" stop-color="${face[1]}"/><stop offset="1" stop-color="${face[0]}"/></linearGradient>
    <linearGradient id="${id}-plate" x1="0%" y1="10%" x2="100%" y2="85%"><stop stop-color="${locked ? '#E5E7DB' : metal.plate[0]}"/><stop offset=".5" stop-color="${locked ? '#D1D8CD' : metal.plate[1]}"/><stop offset="1" stop-color="${locked ? '#E7E9DD' : metal.plate[2]}"/></linearGradient>
    <linearGradient id="${id}-sheen" x1="0%" y1="0%" x2="80%" y2="100%"><stop stop-color="#FFFFFF" stop-opacity=".28"/><stop offset=".42" stop-color="#FFFFFF" stop-opacity=".04"/><stop offset=".44" stop-color="#FFFFFF" stop-opacity="0"/><stop offset="1" stop-color="#FFFFFF" stop-opacity="0"/></linearGradient>
    <clipPath id="${id}-clip"><path d="${shape}" transform="translate(6 6) scale(.9)"/></clipPath>
  </defs><ellipse cx="60" cy="131" rx="36" ry="4.5" fill="#173844" opacity=".10"/><ellipse cx="60" cy="129.5" rx="25" ry="2" fill="#173844" opacity=".08"/>
  <path d="${shape}" transform="translate(0 3)" fill="${locked ? '#9AA79D' : metal.depth}"/>
  <path d="${shape}" fill="url(#${id}-rim)" stroke="${locked ? '#B0B9AE' : metal.edge}" stroke-width=".55"/>
  <path d="${shape}" transform="translate(3 3) scale(.95)" fill="none" stroke="${locked ? '#F5F5ED' : metal.shine}" stroke-width=".9" opacity=".8"/>
  <path d="${shape}" transform="translate(6 6) scale(.9)" fill="url(#${id}-${reverse ? 'plate' : 'face'})" stroke="${locked ? '#B0BDB2' : metal.edge}" stroke-width="1.2"/>
  <g clip-path="url(#${id}-clip)">${reverse ? '<path d="M25 40h16m38 0h16M19 52h10m62 0h10M18 65h10m64 0h10M24 78h15m42 0h15M32 111h56" stroke="#FFF5D7" stroke-width=".45" opacity=".7"/>' : ''}${reverse ? reverseArt : frontArt}${!locked && !reverse ? `<path d="${shape}" fill="url(#${id}-sheen)"/>` : ''}</g>
  <path d="${shape}" transform="translate(6 6) scale(.9)" fill="none" stroke="${locked ? '#EEF1E6' : metal.shine}" stroke-width=".65" opacity=".6"/>${lock}</svg>`;
}

/** Fixed keepsake case, never a random prize or an action that grants a badge. */
export function treasureArt({ size = 90, open = false } = {}) {
  const width = safeSize(size, 90), id = `forme-keepsake-${++serial}`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${width * .94}" viewBox="0 0 140 132" aria-hidden="true" focusable="false"><defs>
    <linearGradient id="${id}-blue" x1="0%" y1="0%" x2="90%" y2="100%"><stop stop-color="#507581"/><stop offset=".65" stop-color="#183D4B"/><stop offset="1" stop-color="#2C5661"/></linearGradient>
    <linearGradient id="${id}-gold" x1="0%" y1="0%" x2="90%" y2="100%"><stop stop-color="#FFF2CE"/><stop offset=".27" stop-color="#D9B574"/><stop offset=".46" stop-color="#FBE5B1"/><stop offset=".8" stop-color="#AC8346"/><stop offset="1" stop-color="#DCB779"/></linearGradient>
    <linearGradient id="${id}-lining" x1="0%" y1="0%" x2="0%" y2="100%"><stop stop-color="#DCC9A2"/><stop offset="1" stop-color="#F8ECD3"/></linearGradient>
  </defs><ellipse cx="70" cy="123" rx="49" ry="6" fill="#143745" opacity=".12"/>
  <path d="M18 67H122V105Q122 116 111 116H29Q18 116 18 105Z" fill="url(#${id}-blue)" stroke="#9E7F48" stroke-width="1.1"/>
  <path d="M23 110h94M22 79h96" fill="none" stroke="#8CA7AD" stroke-width=".8" opacity=".4"/>
  <path d="M29 71v43h11V71m60 0v43h11V71" fill="url(#${id}-gold)"/><path d="M31 74v35m71-35v35" stroke="#FFF0C9" stroke-width=".8" opacity=".7"/>
  ${open ? '<path d="M21 67Q70 57 119 67L112 82H28Z" fill="url(#' + id + '-lining)"/><ellipse cx="70" cy="70" rx="32" ry="6" fill="#C5AA77" opacity=".25"/>' : ''}
  <g transform="${open ? 'translate(0 -22) rotate(-7 70 61)' : 'translate(0 0)'}"><path d="M18 68V54Q18 27 47 27H93Q122 27 122 54V68Z" fill="url(#${id}-blue)" stroke="#AF925C" stroke-width="1.1"/><path d="M29 68V51Q29 38 40 31v37m60 0V31q11 7 11 20v17" fill="url(#${id}-gold)"/><path d="M24 54Q24 33 47 33H91" stroke="#D4DFD8" stroke-width="1.15" fill="none" opacity=".7"/><rect x="17" y="64" width="106" height="7" rx="2.5" fill="url(#${id}-gold)"/><path d="M22 65.5h96" stroke="#FFF0C7" stroke-width=".8"/></g>
  <rect x="58" y="70" width="24" height="26" rx="5" fill="url(#${id}-gold)" stroke="#A48044" stroke-width=".7"/><rect x="62" y="74" width="16" height="18" rx="3" fill="none" stroke="#FFF1CA" stroke-width=".6"/>
  ${open ? '<path d="m64 82 4 4 8-9" fill="none" stroke="#3E5B52" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>' : '<circle cx="70" cy="80" r="3" fill="#4C584B"/><path d="m68.5 81-1 6h5l-1-6" fill="#4C584B"/>'}
  <circle cx="34.5" cy="99" r="1.2" fill="#FFF2CB"/><circle cx="105.5" cy="99" r="1.2" fill="#FFF2CB"/></svg>`;
}
