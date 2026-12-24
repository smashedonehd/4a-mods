import type { IconState, StyleId, Subject } from '../types'

// Claude Code's `language` setting decides; with none, the machine's locale does
export const langOf = (setting: unknown, locale: string): 'cs' | 'en' =>
  (typeof setting === 'string' && setting.trim() ? /^(cs|cz|če|ces)/i.test(setting.trim()) : /^cs/i.test(locale)) ? 'cs' : 'en'

// 1, 2 to 4, and 0 or 5 and more take three forms in Czech
const cz = (n: number, one: string, few: string, many: string): string => `${n} ${n === 1 ? one : n > 1 && n < 5 ? few : many}`

type Words = {
  title: string
  about: string
  opened: string
  none: string
  counts: Record<IconState, (n: number) => string>
  states: Record<IconState, string>
  steps: (done: number, total: number) => string
  back: string
  swap: string
  close: string
  style: string
  subject: string
  styles: Record<StyleId, string>
  subjects: Record<Subject, string>
  notKept: (error: string) => string
  reading: string
  cut: string
  older: string
  brief: string
  incoming: string
  chat: (name?: string) => string
  you: string
  picture: string
  unread: string
  agent: string
  whole: (isBrief: boolean) => string
  less: string
  calls: (n: number) => string
  errors: (n: number) => string
  plan: string
  message: string
  send: string
  notDelivered: (reason: string) => string
  noReason: string
  notSent: (error: string) => string
}

export const WORDS: Record<'cs' | 'en', Words> = {
  en: {
    title: 'CLI agents',
    about: "Show the CLI workers, each one's transcript, Code Mode steps included, and message them",
    opened: 'CLI agents pane opened.',
    none: "No CLI workers yet. Start one with SAVVY_PROGRESS_PARENT set to what `echo $SAVVY_PROGRESS_PARENT` prints in this chat's shell (see the cli-agents README); savvy-progress lists it and it shows here. Sessions Claude starts in the Desktop app with start_session show up by themselves.",
    counts: { run: n => `${n} working`, quiet: n => `${n} asleep`, done: n => `${n} done`, fail: n => `${n} failed` },
    states: { run: 'Working', quiet: 'Asleep', done: 'Done', fail: 'Failed' },
    steps: (done, total) => `${done} of ${total}`,
    back: '‹ All agents',
    swap: 'Swap icon',
    close: 'Close the icons',
    style: 'Style',
    subject: 'Subject',
    styles: { orbs: 'Light orbs', neon: 'Neon', blocks: 'Building blocks', signs: 'Solid signs' },
    subjects: { cabin: 'Cabin', van: 'Van', sheet: 'Document', terminal: 'Terminal' },
    notKept: error => `Icon not saved: ${error}`,
    reading: 'Reading the transcript…',
    cut: '⋯ part of the transcript left out',
    older: 'Older messages',
    brief: 'Brief',
    incoming: 'Message',
    chat: name => (name ? `from the chat ${name}` : 'from another chat'),
    you: 'You',
    picture: 'Picture',
    unread: 'sent',
    agent: 'Agent',
    whole: isBrief => (isBrief ? 'Whole brief ▾' : 'Whole message ▾'),
    less: 'Show less ▴',
    calls: n => `${n} ${n === 1 ? 'command' : 'commands'}`,
    errors: n => `${n} ${n === 1 ? 'error' : 'errors'}`,
    plan: 'Steps',
    message: 'Message this agent',
    send: 'send',
    notDelivered: reason => `Not delivered: ${reason}`,
    noReason: 'no reason given',
    notSent: error => `Not sent: ${error}`,
  },
  cs: {
    title: 'CLI agenti',
    about: 'Ukáže CLI agenty a přepis práce každého z nich, i s kroky Code Mode, a pošle jim zprávu',
    opened: 'Panel CLI agentů je otevřený.',
    none: 'Zatím tu není žádný CLI agent. Spusť ho s proměnnou SAVVY_PROGRESS_PARENT nastavenou na hodnotu, kterou v tomhle chatu vypíše `echo $SAVVY_PROGRESS_PARENT` (viz README modu cli-agents); savvy-progress ho zapíše a objeví se tady. Chaty, které Claude spustí v desktopové aplikaci přes start_session, se tu ukážou samy.',
    counts: {
      run: n => cz(n, 'pracuje', 'pracují', 'pracuje'),
      quiet: n => cz(n, 'spí', 'spí', 'spí'),
      done: n => cz(n, 'má hotovo', 'mají hotovo', 'má hotovo'),
      fail: n => cz(n, 'skončil chybou', 'skončili chybou', 'skončilo chybou'),
    },
    states: { run: 'Pracuje', quiet: 'Spí', done: 'Hotovo', fail: 'Skončil chybou' },
    steps: (done, total) => `${done} z ${total}`,
    back: '‹ Všichni agenti',
    swap: 'Vyměnit ikonu',
    close: 'Zavřít výběr ikon',
    style: 'Styl',
    subject: 'Motiv',
    styles: { orbs: 'Světelné koule', neon: 'Neon', blocks: 'Stavebnice', signs: 'Plné znaky' },
    subjects: { cabin: 'Chatka', van: 'Dodávka', sheet: 'Dokument', terminal: 'Terminál' },
    notKept: error => `Ikona se neuložila: ${error}`,
    reading: 'Čtu přepis…',
    cut: '⋯ část přepisu vynechána',
    older: 'Starší zprávy',
    brief: 'Zadání',
    incoming: 'Zpráva',
    chat: name => (name ? `z chatu ${name}` : 'z jiného chatu'),
    you: 'Ty',
    picture: 'Obrázek',
    unread: 'odesláno',
    agent: 'Agent',
    whole: isBrief => (isBrief ? 'Celé zadání ▾' : 'Celá zpráva ▾'),
    less: 'Sbalit ▴',
    calls: n => cz(n, 'příkaz', 'příkazy', 'příkazů'),
    errors: n => cz(n, 'chyba', 'chyby', 'chyb'),
    plan: 'Kroky',
    message: 'Napiš tomuto agentovi',
    send: 'odeslat',
    notDelivered: reason => `Nedoručeno: ${reason}`,
    noReason: 'důvod chybí',
    notSent: error => `Neodesláno: ${error}`,
  },
}
