"""Camera handoff in a real recorder with two synthetic lenses and a private microphone track."""
import os
from playwright.sync_api import expect
from paired import pair, button

PROBE = """async () => {
  const audio = new AudioContext()
  const dest = audio.createMediaStreamDestination()
  const tone = audio.createConstantSource()
  tone.offset.value = .025
  tone.connect(dest)
  tone.start()
  window.testAudio = audio
  window.lenses = []
  window.opens = 0
  window.mode = 'normal'
  window.copies = 0
  window.paints = 0
  const draw = CanvasRenderingContext2D.prototype.drawImage
  CanvasRenderingContext2D.prototype.drawImage = function(v,...args) {
    if (v instanceof HTMLVideoElement && this.canvas.width===640) copies++
    return draw.call(this,v,...args)
  }
  window.recorders = []
  window.MediaRecorder = class extends MediaRecorder {
    constructor(stream, options) { super(stream, options); recorders.push(this) }
  }
  navigator.mediaDevices.getUserMedia = async options => {
    opens++
    if (mode === 'exclusive' && lenses.some(t=>t.readyState==='live'))
      throw new DOMException('Busy','NotReadableError')
    if (mode === 'single') throw new DOMException('Missing','OverconstrainedError')
    if (mode === 'slow') await new Promise(resolve => window.finishOpen=resolve)
    const cam = document.createElement('canvas'), ctx = cam.getContext('2d')
    cam.width=480; cam.height=360
    const lens = cam.captureStream(12).getVideoTracks()[0]
    lenses.push(lens)
    const drawFrame = () => {
      if (lens.readyState==='ended') return clearInterval(timer)
      paints++
      ctx.fillStyle='red'
      ctx.fillRect(0,0,240,360)
      ctx.fillStyle='blue'
      ctx.fillRect(240,0,240,360)
      ctx.fillStyle='white'
      ctx.fillRect(236, Math.floor(performance.now()/10)%360, 8, 8)
    }
    const timer=setInterval(drawFrame, 1000/12)
    drawFrame()
    const mic=options.audio ? dest.stream.getAudioTracks()[0].clone() : null
    tracks.push(lens)
    if (mic) tracks.push(mic)
    return new MediaStream(mic ? [lens,mic] : [lens])
  }
}"""


with pair(webkit=bool(os.getenv('WEBKIT'))) as (page, partner):
    page.evaluate(PROBE)
    view = page.get_by_label('Предпросмотр камеры')
    flip = button(page, 'Сменить камеру')
    button(page, 'Видеокружок').click()
    expect(view).to_have_attribute('data-mirrored', 'true')
    button(page, 'Запись').click()
    page.wait_for_function('copies >= 10')
    expect(page.locator('.record-bar time')).not_to_have_text('0:00,0')
    page.evaluate('copies=paints=0')
    page.wait_for_timeout(1000)
    copies, paints = page.evaluate('[copies, paints]')
    print('Frames copied / camera draws', copies, paints)
    if view.evaluate('v=>!!v.requestVideoFrameCallback'):
        assert 0 < copies <= paints + 2
    page.evaluate("window.original = recorders[0].stream.getTracks(); window.mode='slow'")
    flip.click()
    page.wait_for_function('!!window.finishOpen')
    assert page.evaluate("lenses[0].readyState==='live'")
    before = page.evaluate('copies')
    page.wait_for_function('n=>copies>n+3', arg=before)
    page.evaluate('finishOpen()')
    expect(view).not_to_have_attribute('data-mirrored', 'true')
    expect(flip).to_be_enabled()
    assert page.evaluate("lenses[0].readyState==='ended' && lenses[1].readyState==='live'")
    page.wait_for_timeout(1100)
    button(page, 'Пауза').click()
    page.evaluate("window.mode='exclusive'")
    before = page.evaluate('copies')
    flip.click()
    expect(view).to_have_attribute('data-mirrored', 'true')
    expect(flip).to_be_enabled()
    assert page.evaluate('copies') == before
    button(page, 'Продолжить').click()
    page.wait_for_function('n=>copies>n+6', arg=before)
    page.evaluate("window.mode='single'")
    flip.click()
    page.get_by_text('Вторая камера недоступна').wait_for()
    assert page.evaluate("""recorders.length===1 && original.length===2 &&
      original.every(t=>t.readyState==='live' && recorders[0].stream.getTracks().includes(t))
      && original.includes(tracks[1]) && lenses.at(-1).readyState==='live'""")
    print('Delayed switch, pause, exclusive device, unavailable lens and continuous mic OK')
    button(page, 'Отправить кружок').click()
    page.wait_for_function("tracks.concat(original).every(t=>t.readyState==='ended')")
    partner.wait_for_function("document.querySelector('.circle-bubble video')?.currentTime > 0")
    video = partner.locator('.circle-bubble video').last
    colors = video.evaluate("""async v => {
      v.pause()
      const c=document.createElement('canvas'), ctx=c.getContext('2d',{willReadFrequently:true})
      c.width=c.height=64
      const samples=[]
      for (let i=0; i<60; i++){
        const seeked=new Promise(resolve=>v.addEventListener('seeked',resolve,{once:true}))
        v.currentTime=.2+i*.12
        await Promise.race([seeked,new Promise(resolve=>setTimeout(resolve,300))])
        ctx.drawImage(v,0,0,64,64)
        const [r,,b]=ctx.getImageData(16,32,1,1).data
        const color=r>b?'red':'blue'
        if(samples.at(-1)!==color)samples.push(color)
        if(samples.length===3 || v.currentTime>=v.duration-.05)break
      }
      return samples
    }""")
    assert colors == ['blue', 'red', 'blue'], colors
    print('Recipient sees front / back / front with correct mirroring')
    page.evaluate("window.mode='normal'; window.finishOpen=null")
    button(page, 'Видеокружок').click()
    button(page, 'Запись').click()
    page.evaluate("window.mode='slow'")
    flip.click()
    page.wait_for_function('!!window.finishOpen')
    count = page.evaluate('lenses.length')
    button(page, 'Удалить запись').click()
    page.evaluate('finishOpen()')
    page.wait_for_function("n=>lenses.length>n && tracks.every(t=>t.readyState==='ended')", arg=count)
    page.evaluate("window.mode='normal'")
    button(page, 'Видеокружок').hover()
    page.mouse.down()
    page.locator('.quick-hint').wait_for()
    page.wait_for_function("document.querySelector('.circle-bubble video')?.paused")
    page.wait_for_timeout(950)
    page.mouse.up()
    expect(partner.locator('.circle-bubble')).to_have_count(2)
    page.wait_for_function("tracks.every(t=>t.readyState==='ended')")
    print('Hold to record, background loop pause and release to send OK')
    page.evaluate('testAudio.close()')
    print('Closing mid-switch releases late camera and microphone OK')
