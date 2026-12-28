// The texts around the display. Those in the pictures are English in every language: their letters are measured by a table of Latin widths
export type Lang = 'en' | 'ru' | 'he'
type Words = {
  about: string
  none: string
  chosen: (skin: string) => string
  show: string
  behind: string
  noToggles: string
  failed: (skin: string, why: string) => string
  unchanged: (why: string) => string
  waits: (what: string) => string
  isWaiting: (what: string) => string
  missing: (what: string) => string
  auto: (v: string) => string
  warm: (v: string) => string
  handoff: string
  offer: (v: string) => string
  plan: string
  cliAgents: string
  // By the id of the skin; what is not here goes by the name it has in the registry
  skins: Record<string, string>
}

export const WORDS: Record<Lang, Words> = {
  en: {
    about: 'The look of the band above the prompt.',
    none: 'No skin',
    chosen: skin => `${skin}, chosen`,
    show: 'Show the display',
    behind: 'The skins are open in the side panel: click its tab Toggles',
    noToggles: 'The skins are chosen in the pane of the mod Toggles: turn it on or update it',
    failed: (skin, why) => `The display ${skin} failed: ${why}`,
    unchanged: why => `The display was not changed: ${why}`,
    waits: what => `${what}: runs when this turn ends`,
    isWaiting: what => `${what}: already waiting for this turn to end`,
    missing: what => `${what}: its mod is off or not installed`,
    auto: v => `Auto handoff ${v}`,
    warm: v => (v === 'off' ? 'Stop keeping the cache warm' : `Keep the cache warm for ${v} h`),
    handoff: 'Handoff',
    offer: v => `Handoff at ${v}`,
    plan: 'Plan',
    cliAgents: 'CLI agents',
    skins: {},
  },
  ru: {
    about: 'Вид полосы над полем ввода.',
    none: 'Без скина',
    chosen: skin => `${skin}, выбрано`,
    show: 'Показать дисплей',
    behind: 'Скины открыты в боковой панели: нажми её вкладку Toggles',
    noToggles: 'Скины выбираются в панели мода Toggles: включи его или обнови',
    failed: (skin, why) => `Дисплей «${skin}» не нарисовался: ${why}`,
    unchanged: why => `Дисплей не изменён: ${why}`,
    waits: what => `${what}: запустится, когда закончится этот ход`,
    isWaiting: what => `${what}: уже ждёт конца этого хода`,
    missing: what => `${what}: этот мод выключен или не установлен`,
    auto: v => `Автоматический handoff: ${v === 'on' ? 'включить' : 'выключить'}`,
    warm: v => (v === 'off' ? 'Больше не держать кэш тёплым' : `Держать кэш тёплым ${v} ч`),
    handoff: 'Handoff',
    offer: v => `Handoff при ${v}`,
    plan: 'План',
    cliAgents: 'CLI-агенты',
    skins: {
      ferris: 'Колесо обозрения', numbers: 'Крупные цифры', sentence: 'Одно предложение', metro: 'Линия метро', rings: 'Кольца',
      flaps: 'Табло вылета', lcd: 'Будильник', hero: 'Одно главное', cockpit: 'Кабина пилота', board: 'Световое табло',
      wayfinding: 'Указатель в аэропорту', tide: 'Прилив', lighthouse: 'Маяк', daylight: 'День и ночь', frontPage: 'Первая полоса',
      chessClock: 'Шахматные часы', lift: 'Лифт', player: 'Плеер', neon: 'Неон', stainedGlass: 'Витраж',
      hourglass: 'Песочные часы', stage: 'Театр', pinball: 'Пинбол', radio: 'Старое радио', constellation: 'Созвездие',
    },
  },
  he: {
    about: 'המראה של הרצועה שמעל שורת ההקלדה.',
    none: 'ללא עיצוב',
    chosen: skin => `${skin}, נבחר`,
    show: 'הצגת התצוגה',
    behind: 'העיצובים פתוחים בחלונית הצד: לחצו על הלשונית Toggles',
    noToggles: 'העיצובים נבחרים בחלונית של המוד Toggles: הפעילו או עדכנו אותו',
    failed: (skin, why) => `התצוגה ${skin} נכשלה: ${why}`,
    unchanged: why => `התצוגה לא שונתה: ${why}`,
    waits: what => `${what}: ירוץ בסוף התור הזה`,
    isWaiting: what => `${what}: כבר ממתין לסוף התור הזה`,
    missing: what => `${what}: המוד כבוי או לא מותקן`,
    auto: v => `Handoff אוטומטי: ${v === 'on' ? 'הפעלה' : 'כיבוי'}`,
    warm: v => (v === 'off' ? 'להפסיק לשמור על המטמון חם' : `לשמור על המטמון חם ל-${v} שעות`),
    handoff: 'Handoff',
    offer: v => `Handoff ב-${v}`,
    plan: 'תוכנית',
    cliAgents: 'סוכני CLI',
    skins: {
      ferris: 'גלגל ענק', numbers: 'מספרים גדולים', sentence: 'משפט אחד', metro: 'קו מטרו', rings: 'טבעות',
      flaps: 'לוח המראות', lcd: 'שעון מעורר', hero: 'דבר אחד גדול', cockpit: 'תא הטייס', board: 'לוח אורות',
      wayfinding: 'שלט בשדה התעופה', tide: 'גאות', lighthouse: 'מגדלור', daylight: 'יום ולילה', frontPage: 'עמוד ראשון',
      chessClock: 'שעון שחמט', lift: 'מעלית', player: 'נגן מוזיקה', neon: 'ניאון', stainedGlass: 'ויטראז׳',
      hourglass: 'שעון חול', stage: 'תיאטרון', pinball: 'פינבול', radio: 'רדיו ישן', constellation: 'קבוצת כוכבים',
    },
  },
}
