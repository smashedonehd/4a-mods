// What the displays are drawn from in the tests. PAGE: the usual states. HARD: what every display has to survive too
const week = { value: '72%', p: 0.72 }
export const PAGE = {
  now: {
    ask: 'Pick a picture',
    chats: 2,
    plan: { value: '4/6', p: 4 / 6, steps: 6, note: 'Ověřit, že se nabídka brzy otevře' },
    cache: { value: '60m', p: 1 }, context: { value: '110k', p: 110 / 250 }, week, fable: { value: '8%', p: 0.08 },
  },
  work: {
    chats: 1,
    plan: { value: '4/6', p: 4 / 6, steps: 6, note: 'Postavit nový regál do tří pokojů' },
    agents: { value: '15/22', p: 15 / 22, list: ['done', 'run', 'run', 'run'] },
    cache: { value: '47m', p: 47 / 60 }, context: { value: '36k', p: 36 / 250 }, week, fable: { value: '31%', p: 0.31 },
  },
  // The cache cools only while nobody sends anything, so this trouble comes mostly when it is the person's turn
  need: {
    ask: 'Pick a picture',
    chats: 2,
    alert: { say: 'Cache cools in 4 min', sub: 'then a send costs 2% of the week' },
    plan: { value: '3/6', p: 3 / 6, steps: 6, note: 'Postavit nový regál do tří pokojů' },
    cache: { value: '4m', p: 4 / 60, isAlert: true }, context: { value: '14k', p: 14 / 250 }, week: { value: '73%', p: 0.73 }, fable: { value: '84%', p: 0.84 },
  },
  done: {
    done: true,
    ask: 'Read the answer',
    plan: { value: '6/6', p: 1, steps: 6, note: 'Postavit nový regál do tří pokojů' },
    cache: { value: '58m', p: 58 / 60 }, context: { value: '92k', p: 92 / 250 }, week: { value: '74%', p: 0.74 },
  },
  empty: {
    ask: 'Write the first message',
    plan: { value: '0', p: 0, steps: 0, note: '' },
    cache: { value: 'cold', p: 0 }, context: { value: '250k', p: 1 }, week: { value: '–', p: 0 },
  },
}
const QUESTION = 'Který obrázek mám dát na začátek stránky: 10 Zelenou louku, 12 Moře, nebo jiné číslo?'
export const HARD = {
  // Questions are whole sentences: the text of the wrap-up box or of a question dialog
  asking: { ...PAGE.now, ask: QUESTION, agents: { value: '15/22', p: 15 / 22, list: ['done'] } },
  // The same question while something is wrong
  both: { ...PAGE.need, ask: QUESTION },
  // Everything is done and a question waits
  doneAsk: { ...PAGE.done, ask: 'Mám ten seznam celý vytisknout hned, nebo počkat, až si ho přečteš?' },
  // The most common picture of all: work goes on, no agents, no Fable limit, nobody else waits
  plain: {
    plan: { value: '1/3', p: 1 / 3, steps: 3, note: 'Opravit test' },
    cache: { value: '60m', p: 1 }, context: { value: '204k', p: 204 / 250 }, week,
  },
  // A trouble while work goes on
  busy: {
    chats: 1,
    alert: { say: 'Fix is quiet for 4 min', sub: 'it may be stuck' },
    plan: { value: '3/6', p: 3 / 6, steps: 6, note: 'Postavit nový regál do tří pokojů' },
    agents: { value: '12/22', p: 12 / 22, list: ['done', 'run', 'quiet', 'run'] },
    cache: { value: '51m', p: 51 / 60 }, context: { value: '88k', p: 88 / 250 }, week: { value: '73%', p: 0.73 }, fable: { value: '84%', p: 0.84 },
  },
  // The same with a long name of an agent: the number of minutes must never be cut
  stuck: {
    chats: 1,
    alert: { say: 'Zkontrolovat vyhledávání is quiet for 14 min', sub: 'it may be stuck' },
    plan: { value: '3/6', p: 3 / 6, steps: 6, note: 'Postavit nový regál do tří pokojů' },
    agents: { value: '12/22', p: 12 / 22, list: ['done', 'run', 'quiet', 'run'] },
    cache: { value: '51m', p: 51 / 60 }, context: { value: '88k', p: 88 / 250 }, week: { value: '73%', p: 0.73 }, fable: { value: '84%', p: 0.84 },
  },
  // Long words, many steps, two figures at their end though no trouble was called
  long: {
    chats: 12,
    plan: { value: '13/24', p: 13 / 24, steps: 24, note: 'Zkontrolovat nejzávažnější připomínky k vyhledávání a opravit překrývající se nadpisy v malém okně' },
    agents: { value: '128/160', p: 0.8, list: ['done', 'done', 'done', 'run', 'run', 'run', 'run', 'run', 'run', 'run', 'quiet', 'run'] },
    cache: { value: '59m', p: 59 / 60 }, context: { value: '0k', p: 0 }, week: { value: '100%', p: 1 },
  },
}
