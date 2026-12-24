import { expect, test } from 'claude-code/testing'

import { langOf, WORDS } from './words'

test("words: the language setting decides, else the machine's locale", () => {
  for (const setting of ['czech', 'Čeština', 'cs', 'cs-CZ', 'česky']) expect(langOf(setting, 'en-US'), setting).toBe('cs')
  for (const setting of ['english', 'german', 'Deutsch']) expect(langOf(setting, 'cs-CZ'), setting).toBe('en')
  for (const setting of [undefined, null, '', '  ', 5]) {
    expect(langOf(setting, 'cs-CZ'), String(setting)).toBe('cs')
    expect(langOf(setting, 'en-US'), String(setting)).toBe('en')
    expect(langOf(setting, ''), String(setting)).toBe('en')
  }
})

test('words: Czech counts take the form of 1, of 2 to 4 and of 5 and more', () => {
  const { run, quiet, done, fail } = WORDS.cs.counts
  expect([1, 2, 4, 5, 12, 22].map(run)).toEqual(['1 pracuje', '2 pracují', '4 pracují', '5 pracuje', '12 pracuje', '22 pracuje'])
  expect([1, 3, 5].map(quiet)).toEqual(['1 spí', '3 spí', '5 spí'])
  expect([1, 2, 5].map(done)).toEqual(['1 má hotovo', '2 mají hotovo', '5 má hotovo'])
  expect([1, 4, 6].map(fail)).toEqual(['1 skončil chybou', '4 skončili chybou', '6 skončilo chybou'])
  expect([1, 2, 5].map(WORDS.cs.calls)).toEqual(['1 příkaz', '2 příkazy', '5 příkazů'])
  expect([1, 3, 6].map(WORDS.cs.errors)).toEqual(['1 chyba', '3 chyby', '6 chyb'])
  expect(WORDS.cs.steps(2, 5)).toBe('2 z 5')
})

test('words: the empty list names the id that stays right after a /clear', () => {
  for (const s of [WORDS.en, WORDS.cs]) {
    expect(s.none).toContain(' echo $SAVVY_PROGRESS_PARENT ')
    // The pane shows the text as it is
    expect(s.none).not.toContain('`')
  }
})
