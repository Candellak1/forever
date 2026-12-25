import type { KeyboardEvent } from 'react'

type Field = HTMLInputElement | HTMLTextAreaElement

// Только поля с явным завершением ввода. У чата свой фокус и обработка Enter.
export function finishInput() {
  const field = document.activeElement
  if ((field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement) && field.enterKeyHint === 'done') {
    field.blur()
  }
}

export const doneField = {
  enterKeyHint: 'done' as const,
  onKeyDown(event: KeyboardEvent<Field>) {
    if (event.nativeEvent.isComposing || event.shiftKey || (event.key !== 'Enter' && event.key !== 'Done')) return
    const field = event.currentTarget
    if (field instanceof HTMLTextAreaElement && matchMedia('(pointer: fine)').matches) return
    // В формах оставляем штатную отправку по Enter, включая проверку полей.
    if (field instanceof HTMLInputElement && field.form && field.form.querySelector('button[type="submit"]:enabled')) return
    event.preventDefault()
    field.blur()
  },
}

// Некоторые мобильные клавиатуры присылают только beforeinput без клавиши Enter.
export const doneText = {
  ...doneField,
  ref(field: HTMLTextAreaElement | null) {
    if (!field || matchMedia('(pointer: fine)').matches) return
    let shiftEnter = false
    const key = (event: globalThis.KeyboardEvent) => {
      shiftEnter = event.type === 'keydown' && event.key === 'Enter' && event.shiftKey
    }
    const before = (event: InputEvent) => {
      if (shiftEnter || event.isComposing || !['insertLineBreak', 'insertParagraph'].includes(event.inputType)) return
      event.preventDefault()
      field.blur()
    }
    field.addEventListener('keydown', key)
    field.addEventListener('keyup', key)
    field.addEventListener('beforeinput', before)
    return () => {
      field.removeEventListener('keydown', key)
      field.removeEventListener('keyup', key)
      field.removeEventListener('beforeinput', before)
    }
  },
}
