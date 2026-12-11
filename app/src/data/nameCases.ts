import type { Member } from './chat'

export type ProfileName = Pick<Member, 'name' | 'gender'>

export function nameInCase({ name, gender }: ProfileName, grammaticalCase: 'genitive' | 'dative'): string | undefined {
  // Nicknames and multi-part names may have their own rules. Use a display label for them.
  const word = name.toLocaleLowerCase('ru-RU')
  if (!/^[а-яё]+$/.test(word)) return undefined

  const dative = grammaticalCase === 'dative'
  const ending = (count: number, suffix: string) => {
    const tail = name.slice(-count)
    return name.slice(0, -count) + (tail === tail.toLocaleUpperCase('ru-RU') ? suffix.toLocaleUpperCase('ru-RU') : suffix)
  }

  if (word.endsWith('ия')) return ending(2, 'ии')
  if (word.endsWith('а')) return ending(1, dative ? 'е' : /[гкхжчшщ]а$/.test(word) ? 'и' : 'ы')
  if (word.endsWith('я')) return ending(1, dative ? 'е' : 'и')
  if (word.endsWith('й') || (word.endsWith('ь') && gender === 'm')) return ending(1, dative ? 'ю' : 'я')
  if (word.endsWith('ь') && gender === 'f') return ending(1, 'и')
  if (gender === 'm' && /[бвгджзклмнпрстфхцчшщ]$/.test(word)) {
    if (word === 'павел') return ending(2, dative ? 'лу' : 'ла')
    if (word === 'лев') return ending(2, dative ? 'ьву' : 'ьва')
    if (word === 'пётр') return ending(3, dative ? 'етру' : 'етра')
    return ending(1, word.slice(-1) + (dative ? 'у' : 'а'))
  }
  return undefined
}

export function senderCaption(sender: ProfileName) {
  const name = nameInCase(sender, 'genitive')
  return name ? `от ${name}` : `Отправитель · ${sender.name}`
}
