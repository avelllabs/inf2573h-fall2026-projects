export type SleepText = { en: string; zh: string };
export type SleepArticle = {
  id: string;
  illustration: 'rhythm' | 'room' | 'caffeine' | 'quality' | 'hours' | 'support';
  title: SleepText;
  summary: SleepText;
  paragraphs: readonly SleepText[];
  tryThis: SleepText;
  source: { publisher: string; title: string; url: string };
  checkedOn: string;
};

/** Original short educational summaries and translations, checked against primary sources.
 * No copied article text/media, diagnostic scoring or automatic personal sleep target. */
export const sleepArticles: readonly SleepArticle[] = [
  {
    id: 'steady-rhythm', illustration: 'rhythm',
    title: { en: 'Give your body a familiar rhythm', zh: '给身体一个熟悉的节奏' },
    summary: { en: 'Light and regular timing help your body recognise day and night.', zh: '光线与规律的作息，帮助身体分辨白天和夜晚。' },
    paragraphs: [
      { en: 'Your body has internal clocks that follow a roughly daily rhythm. Light, darkness and the timing of your routine help those clocks stay in step.', zh: '身体有接近一天为周期的内部时钟。光线、黑暗和日常作息的时间，都在帮助这些时钟保持节奏。' },
      { en: 'People naturally differ in when they feel sleepy. Work, care responsibilities and travel can also shape a routine. Start with a timing cue that fits your life rather than comparing your bedtime with someone else’s.', zh: '每个人自然感到困倦的时间可能不同；工作、照护和旅行也会影响作息。可以先找到适合自己生活的时间提示，不必拿别人的就寝时间作标准。' },
    ],
    tryThis: { en: 'Notice your usual wake-up time and the light around you. Choose one familiar cue you can repeat tomorrow.', zh: '留意平常起床的时间和周围的光线，选一个明天也能重复的小提示。' },
    source: { publisher: 'NIH · NHLBI', title: 'Your Sleep/Wake Cycle', url: 'https://www.nhlbi.nih.gov/health/sleep/sleep-wake-cycle' }, checkedOn: '2026-10-11',
  },
  {
    id: 'room-to-unwind', illustration: 'room',
    title: { en: 'Make a little room to unwind', zh: '留一点慢下来的空间' },
    summary: { en: 'A quieter, darker and comfortably cool space can support rest.', zh: '安静、较暗、温度舒适偏凉的环境，有助于休息。' },
    paragraphs: [
      { en: 'A calm transition can make the space before sleep feel less busy. Quiet activities and gentler light are useful options; the routine can be simple and personal.', zh: '平缓的过渡可以让睡前这段时间少一点忙乱。安静的活动和柔和的光线都是可选办法，过程可以很简单，也可以按自己的喜好安排。' },
      { en: 'NHLBI suggests a quiet, cool and dark bedroom. You do not need a perfect room or new equipment: reduce one avoidable source of light or sound if you can. A dim night light is fine when needed.', zh: 'NHLBI 建议让卧室安静、凉爽、较暗。不需要把房间布置得完美，也不必购买设备；条件允许时，减少一个不必要的光源或噪音就好。需要时可以保留微弱的夜灯。' },
    ],
    tryThis: { en: 'Pick one quiet activity for your wind-down, such as reading a few pages.', zh: '选一件安静的小事作为睡前过渡，比如读几页书。' },
    source: { publisher: 'NIH · NHLBI', title: 'Healthy Sleep Habits', url: 'https://www.nhlbi.nih.gov/health/sleep-deprivation/healthy-sleep-habits' }, checkedOn: '2026-10-11',
  },
  {
    id: 'caffeine-awareness', illustration: 'caffeine',
    title: { en: 'Get to know your caffeine', zh: '认识自己接触的咖啡因' },
    summary: { en: 'Coffee is only one source, and sensitivity differs.', zh: '咖啡不是唯一来源，每个人的敏感程度也不同。' },
    paragraphs: [
      { en: 'Caffeine occurs in coffee, tea, chocolate and some other ingredients; it is also added to some foods. A drink’s name alone does not tell you its caffeine content.', zh: '咖啡、茶、巧克力和某些其他原料天然含有咖啡因，一些食品也会添加咖啡因。单看饮品名称，并不能知道具体含量。' },
      { en: 'Health Canada lists sleep difficulty among caffeine’s possible effects. If you notice you are sensitive, consider having less or choosing a caffeine-free option. General intake limits are not a personal sleep target, and circumstances such as pregnancy can change the guidance.', zh: '加拿大卫生部将入睡困难列为咖啡因可能产生的影响之一。如果你发现自己比较敏感，可以考虑减少摄入或选择无咖啡因的替代品。一般摄入上限不是个人睡眠目标，怀孕等情况也会改变适用建议。' },
    ],
    tryThis: { en: 'Look at the label or official information for one drink you often have.', zh: '查看一种常喝饮品的标签或官方资料，了解其中的咖啡因。' },
    source: { publisher: 'Health Canada', title: 'Caffeine in Foods', url: 'https://www.canada.ca/en/health-canada/services/food-nutrition/food-safety/food-additives/caffeine-foods.html' }, checkedOn: '2026-10-11',
  },
  {
    id: 'quality-and-hours', illustration: 'quality',
    title: { en: 'Notice how rest feels, too', zh: '也留意休息后的感受' },
    summary: { en: 'Hours are useful, but they are not the whole picture.', zh: '时长很有用，但不是睡眠的全部。' },
    paragraphs: [
      { en: 'Sleep quality includes how continuous and refreshing your sleep feels. Trouble falling asleep, repeated waking or feeling sleepy after enough time asleep are worth noticing alongside the number of hours.', zh: '睡眠质量也包括睡得是否连贯、醒来后是否恢复精神。难以入睡、反复醒来，或睡了足够时间仍感困倦，都值得与时长一起留意。' },
      { en: 'Forme records the hours you enter; it cannot measure sleep stages or tell why you feel tired. If you regularly have sleep difficulties, a healthcare professional can help you explore them. A simple diary may support that conversation.', zh: 'Forme 记录你填写的时长，不能测量睡眠分期，也不能判断疲倦的原因。如果经常遇到睡眠困难，可以与医疗专业人员讨论；简单的睡眠日记也许能帮助你描述情况。' },
    ],
    tryThis: { en: 'After waking, notice both the time you slept and how rested you feel.', zh: '醒来后，除了睡了多久，也留意自己感觉休息得怎么样。' },
    source: { publisher: 'CDC', title: 'About Sleep', url: 'https://www.cdc.gov/sleep/about/index.html' }, checkedOn: '2026-10-11',
  },
  {
    id: 'personal-sleep-space', illustration: 'hours',
    title: { en: 'A reference, not a nightly score', zh: '把时长当参考，不是每晚的评分' },
    summary: { en: 'Adult sleep guidance offers context for a personal routine.', zh: '成人睡眠建议，为个人作息提供参考。' },
    paragraphs: [
      { en: 'The Public Health Agency of Canada gives a general reference of 7–9 hours for adults aged 18–64 and 7–8 hours for adults aged 65 and over. These adult ranges do not apply to children and teens.', zh: '加拿大公共卫生署提供的一般参考是：18–64 岁成人每晚 7–9 小时，65 岁及以上成人每晚 7–8 小时。这些成人范围不适用于儿童和青少年。' },
      { en: 'A single short or long night does not explain your health. Forme lets you choose or remove your own target; it does not set one from this article. If your needs or sleep difficulties concern you, discuss them with a healthcare professional.', zh: '单独一晚的长短不能解释健康状况。你可以在 Forme 自己选择或移除目标，文章不会替你设置。如果你对睡眠需要或持续困难感到担心，可以与医疗专业人员讨论。' },
    ],
    tryThis: { en: 'Think about the space your routine leaves for rest, without grading last night.', zh: '想想日常安排给休息留了多少空间，不必给昨晚打分。' },
    source: { publisher: 'Public Health Agency of Canada', title: 'Are Canadian adults getting enough sleep?', url: 'https://www.canada.ca/en/public-health/services/publications/healthy-living/canadian-adults-getting-enough-sleep-infographic.html' }, checkedOn: '2026-10-11',
  },
  {
    id: 'when-to-get-support', illustration: 'support',
    title: { en: 'You can ask for sleep support', zh: '睡眠困难，也可以寻求支持' },
    summary: { en: 'Ongoing difficulty deserves a conversation, not self-blame.', zh: '持续的困难值得被讨论，不必责怪自己。' },
    paragraphs: [
      { en: 'Difficulty falling asleep, staying asleep or waking earlier than you want can affect how you feel during the day. These experiences can have different causes; an app’s hours total cannot diagnose them.', zh: '难以入睡、睡不安稳或过早醒来，都可能影响白天的状态。这些体验可能有不同原因，应用里的时长总计不能据此诊断。' },
      { en: 'If the problem keeps happening or affects daily life, speak with a healthcare professional. You can describe when it happens and what you notice during the day. You do not need to wait for a perfect set of records before asking for help.', zh: '如果情况反复出现或影响日常生活，可以与医疗专业人员沟通。描述发生的时间和白天的感受就有帮助，不需要等记录齐全了才寻求支持。' },
    ],
    tryThis: { en: 'Write down one question you would like to ask if sleep keeps troubling you.', zh: '如果睡眠持续困扰你，写下一个想向专业人员询问的问题。' },
    source: { publisher: 'NIH · NHLBI', title: 'Insomnia: Symptoms', url: 'https://www.nhlbi.nih.gov/health/insomnia/symptoms' }, checkedOn: '2026-10-11',
  },
];
