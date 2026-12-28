import { useContext, useState } from 'react'
import { presentWinter, uploadWinter, winterApi } from '../../data/chat'
import { preparePhoto, maxPhotoBytes } from '../../chat/preparePhoto'
import { useVoiceDraft } from '../useVoiceDraft'
import { VoiceDraftControls } from '../VoiceDraftControls'
import { doneField } from '../finishInput'
import { Frame, Voice } from './Stories'
import { Winter, type WinterPreview } from './Winter'
import { NextOpeningContext, type Gift, type Shot, type Stats } from './model'

type Response = { draft: Partial<Gift>; stats: Stats; locked: boolean }
function initial({ draft, stats }: Response): Gift {
  return {
    revision: 0, scheduled: false, openAt: 0, offset: new Date().getTimezoneOffset(),
    album: [], voice: '', music: '', notes: [], greeting: '', letter: '', signature: '', finale: '', wish: '',
    fireworksTitle: '', fireworksMessage: '',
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
  const arm = useContext(NextOpeningContext)
  const [gift, set] = useState(() => initial(data))
  const [assets] = useState(() => new Map<string, Blob>())
  const [busy, wait] = useState(false)
  const [error, fail] = useState('')
  const [notice, info] = useState('')
  const [preview, show] = useState<WinterPreview>(false)
  const [albumOpen, setAlbumOpen] = useState(false)
  const [together, present] = useState(false)
  const [archived, archive] = useState(data.locked)
  const [arming, setArming] = useState(false)
  const [confirm, ask] = useState(false)
  const [lines, editLines] = useState(() => gift.yearLines?.join('\n') ?? '')
  const [notes, write] = useState(() => gift.notes.join(gift.notes.some(n => n.includes('\n')) ? '\n---\n' : '\n'))
  const update = (patch: Partial<Gift>) => {
    set(current => ({ ...current, ...patch }))
    setArming(false); ask(false); info('Есть несохранённые изменения'); fail('')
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
    setArming(false)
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
    // Break only pairs separated by a move or deletion.
    update({ album: album.map((shot, i) => shot.paired &&
      (!i || album[i - 1].paired || album[i - 1].kind === 'video' ||
        ((patch === null || typeof patch === 'number') && gift.album[gift.album.indexOf(shot) - 1] !== album[i - 1]))
      ? { ...shot, paired: false } : shot) })
  }
  const complete = gift.album.length > 0 && gift.notes.some(n => n.trim()) && !!gift.letter.trim() && !!gift.wish.trim()
  async function save(scheduled: boolean, start?: 'now' | 'next') {
    setArming(start === 'next')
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
      const saved = initial(result)
      set(saved)
      if (start === 'next' && arm) await arm(saved.revision)
      if (start === 'now') present(true)
      info(scheduled ? 'Время вручения сохранено' : 'Сохранено в черновиках')
    } catch (e) { info(''); fail((e as Error).message) } finally { wait(false) }
  }
  const field = (key: 'greeting' | 'letter' | 'signature' | 'finale' | 'wish' | 'fireworksTitle' | 'fireworksMessage' | 'albumTitle' | 'albumReveal' | 'albumFuture', label: string, limit: number) =>
    <label className="admin-field"><span>{label}</span>
      {limit > 80 ? <textarea maxLength={limit} value={gift[key] ?? ''} onChange={e => update({ [key]: e.target.value })} />
        : <input {...doneField} maxLength={limit} value={gift[key] ?? ''} onChange={e => update({ [key]: e.target.value })} />}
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
  // Unmount the editor's players before the first showing. Remounting them
  // with newly uploaded IDs would download the entire album behind the door.
  if (together) return <Winter gift={gift} assets={assets} preview onDone={() => present(false)} onClose={() => {
        present(false)
        window.dispatchEvent(new Event('forever:winter-home'))
      }}
      onArchive={async (reply, defer) => {
        await presentWinter(gift.revision, reply, defer)
        archive(true)
        present(false)
        window.dispatchEvent(new Event('forever:winter-home'))
      }} />
  return <div className="admin-form ny-editor">
    <p>{archived ? 'Подарок вручён. Повтор доступен в «Памяти».' : gift.scheduled ? 'Вручение назначено на ' + new Date(gift.openAt).toLocaleString('ru-RU') : 'Черновик виден только тебе'}</p>
    {!archived && <>
      {arm && !gift.scheduled && <>
        <button className="pill-btn" disabled={blocked || !complete} onClick={() => save(false, 'next')}>
          {arming && busy ? 'Готовим показ…' : 'Показать при следующем открытии'}
        </button>
        <small>{complete ? 'Сохраним черновик. Показ начнётся один раз на этом устройстве. Для открытия нужен интернет.' : 'Для показа добавь хотя бы один кадр, записку, письмо и своё желание.'}</small>
        {arming && error && <p className="set-error" role="alert">{error}</p>}
      </>}
      <fieldset className="admin-form" disabled={busy || gift.scheduled}>
        {field('greeting', 'Обращение у домика', 80)}
        <details onToggle={event => setAlbumOpen(event.currentTarget.open)}><summary>Альбом · {gift.album.length} / 24</summary>
          {field('albumTitle', 'Заголовок альбома', 80)}
          {gift.album.map((shot, i) => <div key={shot.mediaId} className="ny-edit-shot">
            {albumOpen ? <Frame shot={shot} assets={assets} /> : <span />}
            <div className="admin-form">
              <label className="admin-field"><span>Кадр {i + 1}</span><input {...doneField} maxLength={80} placeholder="Дата и место" value={shot.label ?? ''} onChange={e => change(i, { label: e.target.value })} /></label>
              <label className="admin-field"><span>Подпись</span><textarea maxLength={240} value={shot.caption} onChange={e => change(i, { caption: e.target.value })} /></label>
              {gift.album[i - 1]?.kind === 'image' && !gift.album[i - 1].paired && !gift.album[i + 1]?.paired &&
                <label><input type="checkbox" checked={!!shot.paired} onChange={e => change(i, { paired: e.target.checked })} /> Вместе с предыдущим фото</label>}
              {shot.kind === 'video' && <label className="admin-field"><span>Отрывок, сек. (1–60)</span><input type="number" min="1" max="60" placeholder="Целиком" value={shot.previewSeconds ?? ''} onChange={e => change(i, { previewSeconds: e.target.valueAsNumber || undefined })} /></label>}
              {shot.kind === 'video' && <label className="admin-field"><span>Масштаб видео, % (100–150)</span>
                <input type="number" min="100" max="150" placeholder="100" value={shot.zoomPercent ?? ''}
                  onChange={e => change(i, { zoomPercent: e.target.value === '' ? undefined : e.target.valueAsNumber })} />
              </label>}
            </div>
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
          {field('albumReveal', 'Фраза после последней подписи', 80)}
          {field('albumFuture', 'Пустой снимок на 2027 год', 240)}
          {!!gift.album.length && <button className="pill-btn ghost" disabled={blocked} onClick={() => show('album')}>Посмотреть альбом</button>}
        </details>
        <details><summary>Баночка · {gift.notes.length} записок</summary>
          <label className="admin-field"><span>До 24 записок по 300 знаков. По одной на строке. Для записок с абзацами ставь между ними три дефиса (---) на отдельной строке.</span>
            <textarea value={notes} onChange={e => {
              const value = e.target.value
              write(value)
              const separator = /^---$/m
              const multiline = separator.test(value) || data.draft.notes?.some(n => n.includes('\n'))
              update({ notes: value.split(multiline ? separator : '\n').map(n => n.trim()).filter(Boolean) })
            }} />
          </label>
          {!!gift.notes.length && <button className="pill-btn ghost" disabled={blocked} onClick={() => show('notes')}>Посмотреть баночку</button>}
        </details>
        <details><summary>Письмо, голос и музыка</summary>
          {field('letter', 'Письмо', 6000)}{field('signature', 'Подпись', 80)}
          {audio('voice')}
          <VoiceDraftControls voice={voice} disabled={busy} />
          {audio('music')}
          <small>Без своего файла звучит зимняя музыка. Она меняется вместе со сценами.</small>
          <button className="pill-btn ghost" disabled={blocked} onClick={() => show('letter')}>Посмотреть письмо</button>
        </details>
        <details><summary>Желание и финал</summary>
          {field('wish', 'Твоя звезда · время открытия выберете вдвоём', 500)}
          <button className="pill-btn ghost" disabled={blocked} onClick={() => show('wish')}>Посмотреть «Две звезды»</button>
          {field('finale', 'Перед касанием сердца', 450)}
          {field('fireworksTitle', 'Заголовок на фоне салюта', 80)}
          {field('fireworksMessage', 'Фраза под заголовком', 80)}
          <button className="pill-btn ghost" disabled={blocked} onClick={() => show('house')}>Посмотреть финал</button>
        </details>
        <details><summary>Наш год</summary>
          <label className="admin-field"><span>История · до 6 фраз по 80 знаков, каждая с новой строки. Перед рукописной частью поставь « | » с пробелами.</span>
            <textarea value={lines} onChange={e => {
              editLines(e.target.value)
              update({ yearLines: e.target.value.split('\n').map(line => line.trim()).filter(Boolean) })
            }} />
          </label>
          <label className="admin-field"><span>Вместе с какого дня</span>
            <input type="date" max="2026-12-31" value={gift.yearStart ?? ''} onChange={e => update({ yearStart: e.target.value })} />
          </label>
          <small>Считаем дни к 1 января 2027 года. Если оставить поле пустым, используем дату с главного экрана.</small>
          <button className="pill-btn ghost" disabled={blocked} onClick={() => show('stats')}>Посмотреть «Наш год»</button>
        </details>
        <label className="admin-field"><span>Вручение по времени устройства · {Intl.DateTimeFormat().resolvedOptions().timeZone}</span>
          <input type="datetime-local" value={local(gift.openAt)} onChange={e => {
            const date = new Date(e.target.value)
            const openAt = date.getTime() || 0
            update({ openAt, offset: date.getTimezoneOffset() || 0 })
          }} />
        </label>
      </fieldset>
      <button disabled={blocked} className="pill-btn" onClick={() => save(false)}>{gift.scheduled ? 'Отменить вручение и вернуть в черновики' : 'Сохранить черновик'}</button>
      {notice && <small role="status">{notice}</small>}
      {!arming && error && <p className="set-error" role="alert">{error}</p>}
    </>}
    <button className="pill-btn ghost" disabled={blocked} onClick={() => show(true)}>Предпросмотр подарка</button>
    {!archived && !gift.scheduled && gift.openAt > 0 && <>
      {confirm && <p>Подарок откроется {new Date(gift.openAt).toLocaleString('ru-RU')}. После этого редактирование закроется.</p>}
      <button className="pill-btn ghost" disabled={blocked} onClick={() => confirm ? save(true) : ask(true)}>{confirm ? 'Подтвердить вручение' : 'Назначить вручение'}</button>
      {confirm && <button onClick={() => ask(false)}>Отмена</button>}
    </>}
    {!archived && !gift.scheduled && <>
      <button className="pill-btn ghost" disabled={blocked || !complete}
        onClick={() => save(false, 'now')}>Показать вместе на этом телефоне</button>
      <small>Показ начнётся сразу. Подарок станет доступен вам обоим, когда в финале вы нажмёте «Сохранить в Памяти».</small>
    </>}
    {preview && <Winter gift={gift} assets={assets} preview={preview} onDone={() => show(false)} onClose={() => show(false)} />}
  </div>
}
