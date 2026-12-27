import { useState } from 'react'
import { uploadWinter, winterApi } from '../../data/chat'
import { preparePhoto, maxPhotoBytes } from '../../chat/preparePhoto'
import { useVoiceDraft } from '../useVoiceDraft'
import { VoiceDraftControls } from '../VoiceDraftControls'
import { doneField } from '../finishInput'
import { Frame, Voice } from './Stories'
import { Winter } from './Winter'
import type { Gift, Shot, Stats } from './model'

type Response = { draft: Partial<Gift>; stats: Stats; locked: boolean }
function initial({ draft, stats }: Response): Gift {
  return {
    revision: 0, scheduled: false, openAt: 0, unlockAt: 0, offset: new Date().getTimezoneOffset(),
    album: [], voice: '', music: '', notes: [], greeting: '', letter: '', signature: '', finale: '', wish: '',
    ...draft, stats,
  }
}
function local(at: number) {
  return at ? new Date(at - new Date(at).getTimezoneOffset() * 60000).toISOString().slice(0, 16) : ''
}

export function WinterEditor() {
  const [data, load] = useState<Response>()
  const [loading, wait] = useState(false)
  const [error, fail] = useState('')
  if (data) return <Editor data={data} />
  return <>
    <button className="pill-btn ghost" disabled={loading} onClick={async () => {
      wait(true)
      try { load(await winterApi<Response>(true)) } catch (e) { fail((e as Error).message) } finally { wait(false) }
    }}>{loading ? 'Открываем…' : 'Открыть мастерскую'}</button>
    {error && <p role="alert">{error}</p>}
  </>
}

function Editor({ data }: { data: Response }) {
  const [gift, set] = useState(() => initial(data))
  const [assets] = useState(() => new Map<string, Blob>())
  const [busy, wait] = useState(false)
  const [error, fail] = useState('')
  const [notice, info] = useState('')
  const [preview, show] = useState(false)
  const [confirm, ask] = useState(false)
  const [notes, write] = useState(() => gift.notes.join('\n'))
  const update = (patch: Partial<Gift>) => {
    set(current => ({ ...current, ...patch }))
    ask(false); info('Есть несохранённые изменения'); fail('')
  }
  function stage(blob: Blob) {
    if (blob.size > maxPhotoBytes) throw new Error('Файл больше 25 МБ')
    const id = crypto.randomUUID()
    assets.set(id, blob)
    return id
  }
  function attach(field: 'voice' | 'music', blob: Blob) {
    try {
      if (blob.type.startsWith('audio/x-m4a')) blob = blob.slice(0, blob.size, 'audio/mp4')
      const id = stage(blob)
      assets.delete(gift[field])
      update({ [field]: id })
    } catch (e) { fail((e as Error).message) }
  }
  const voice = useVoiceDraft(blob => attach('voice', blob), fail)
  const blocked = busy || voice.seconds !== null

  async function add(files: File[]) {
    if (files.length + gift.album.length > 24) return fail('В альбом помещается 24 кадра')
    wait(true)
    const album = [...gift.album]
    try {
      for (const file of files) {
        const video = file.type.startsWith('video/')
        const mediaId = stage(video ? file : await preparePhoto(file))
        album.push({ mediaId, caption: '', kind: video ? 'video' : 'image' })
        update({ album: [...album] })
      }
    } catch (e) { fail((e as Error).message) } finally { wait(false) }
  }
  function change(index: number, patch: Partial<Shot> | number | null) {
    const album = [...gift.album]
    if (patch === null) assets.delete(album.splice(index, 1)[0].mediaId)
    else if (typeof patch === 'number') album.splice(index + patch, 0, album.splice(index, 1)[0])
    else album[index] = { ...album[index], ...patch }
    update({ album })
  }
  async function save(scheduled: boolean) {
    wait(true); fail(''); ask(false)
    try {
      const ids = new Map<string, string>()
      for (const [id, blob] of assets) {
        info('Загружаем файлы · ' + (ids.size + 1) + ' / ' + assets.size)
        ids.set(id, (await uploadWinter(blob, id)).mediaId)
      }
      const resolve = (id: string) => ids.get(id) ?? id
      const result = await winterApi<Response>(true, {
        ...gift, scheduled, voice: resolve(gift.voice), music: resolve(gift.music),
        album: gift.album.map(item => ({ ...item, mediaId: resolve(item.mediaId) })),
      })
      assets.clear()
      set(initial(result))
      info(scheduled ? 'Время вручения сохранено' : 'Сохранено в черновиках')
    } catch (e) { info(''); fail((e as Error).message) } finally { wait(false) }
  }
  const field = (key: 'greeting' | 'letter' | 'signature' | 'finale' | 'wish', label: string, limit: number) =>
    <label className="admin-field"><span>{label}</span>
      {limit > 80 ? <textarea maxLength={limit} value={gift[key]} onChange={e => update({ [key]: e.target.value })} />
        : <input {...doneField} maxLength={limit} value={gift[key]} onChange={e => update({ [key]: e.target.value })} />}
    </label>
  const audio = (key: 'voice' | 'music') => <div className="admin-form">
    <label className="admin-field"><span>{key === 'voice' ? 'Голос к письму' : 'Фоновая музыка · свой файл'}</span>
      <input type="file" accept="audio/mpeg,audio/mp4,audio/wav,audio/ogg,audio/webm,.m4a" onChange={e => {
        if (e.target.files?.[0]) attach(key, e.target.files[0])
        e.target.value = ''
      }} />
    </label>
    {gift[key] && <><Voice key={gift[key]} id={gift[key]} assets={assets} />
      <button className="pill-btn small ghost" onClick={() => { assets.delete(gift[key]); update({ [key]: '' }) }}>Убрать запись</button></>}
  </div>
  return <div className="admin-form ny-editor">
    <p>{data.locked ? 'Подарок вручён. Повтор доступен в «Памяти».' : gift.scheduled ? 'Вручение назначено на ' + new Date(gift.openAt).toLocaleString('ru-RU') : 'Черновик виден только тебе'}</p>
    {!data.locked && <>
      <fieldset className="admin-form" disabled={busy || gift.scheduled}>
        {field('greeting', 'Обращение у домика', 80)}
        <details><summary>Альбом · {gift.album.length} / 24</summary>
          {gift.album.map((shot, i) => <div key={shot.mediaId} className="ny-edit-shot">
            <Frame shot={shot} assets={assets} />
            <label className="admin-field"><span>Кадр {i + 1}</span><input {...doneField} maxLength={240} placeholder="Подпись" value={shot.caption} onChange={e => change(i, { caption: e.target.value })} /></label>
            <div className="admin-actions">
              <button disabled={!i} aria-label="Раньше" onClick={() => change(i, -1)}>↑</button>
              <button disabled={i === gift.album.length - 1} aria-label="Позже" onClick={() => change(i, 1)}>↓</button>
              <button onClick={() => change(i, null)}>Убрать</button>
            </div>
          </div>)}
          <label className="admin-field"><span>Фото и видео до 25 МБ каждое</span>
            <input type="file" multiple accept="image/*,video/mp4,video/webm,video/quicktime" onChange={e => {
              void add(Array.from(e.target.files ?? [])); e.target.value = ''
            }} />
          </label>
        </details>
        <details><summary>Баночка · {gift.notes.length} записок</summary>
          <label className="admin-field"><span>По одной на строке · до 24 записок по 300 знаков</span>
            <textarea value={notes} onChange={e => { write(e.target.value); update({ notes: e.target.value.split('\n').map(n => n.trim()).filter(Boolean) }) }} />
          </label>
        </details>
        <details><summary>Письмо, голос и музыка</summary>
          {field('letter', 'Письмо', 6000)}{field('signature', 'Подпись', 80)}
          {audio('voice')}
          <VoiceDraftControls voice={voice} disabled={busy} />
          {audio('music')}
        </details>
        <details><summary>Желание и финал</summary>
          {field('wish', 'Твоя звезда · откроется через год', 500)}
          {field('finale', 'Перед касанием сердца', 450)}
        </details>
        <label className="admin-field"><span>Вручение по времени устройства · {Intl.DateTimeFormat().resolvedOptions().timeZone}</span>
          <input type="datetime-local" value={local(gift.openAt)} onChange={e => {
            const date = new Date(e.target.value)
            const openAt = date.getTime() || 0
            update({ openAt, offset: date.getTimezoneOffset() || 0, unlockAt: openAt ? date.setFullYear(date.getFullYear() + 1) : 0 })
          }} />
        </label>
      </fieldset>
      <button disabled={blocked} className="pill-btn" onClick={() => save(false)}>{gift.scheduled ? 'Отменить вручение и вернуть в черновики' : 'Сохранить черновик'}</button>
      {notice && <small role="status">{notice}</small>}
      {error && <p className="set-error" role="alert">{error}</p>}
    </>}
    <button className="pill-btn ghost" disabled={blocked} onClick={() => show(true)}>Предпросмотр подарка</button>
    {!data.locked && !gift.scheduled && gift.openAt > 0 && <>
      {confirm && <p>Подарок откроется {new Date(gift.openAt).toLocaleString('ru-RU')}. После этого редактирование закроется.</p>}
      <button className="pill-btn ghost" disabled={blocked} onClick={() => confirm ? save(true) : ask(true)}>{confirm ? 'Подтвердить вручение' : 'Назначить вручение'}</button>
      {confirm && <button onClick={() => ask(false)}>Отмена</button>}
    </>}
    {preview && <Winter gift={gift} assets={assets} preview onDone={() => show(false)} onClose={() => show(false)} />}
  </div>
}
