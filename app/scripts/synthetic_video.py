import base64


def record_clip(page):
    video_uri = page.evaluate("""async () => {
      const canvas = document.createElement('canvas')
      canvas.width=320
      canvas.height=180
      const ctx = canvas.getContext('2d')
      const stream = canvas.captureStream(12)
      const recorder = new MediaRecorder(stream)
      const chunks = []
      recorder.ondataavailable = e => chunks.push(e.data)
      const result = new Promise(resolve => {
        recorder.onstop = () => {
          const reader = new FileReader()
          reader.onload = () => resolve(reader.result)
          reader.readAsDataURL(new Blob(chunks,{type:recorder.mimeType}))
        }
      })
      recorder.start()
      for (let i=0;i<20;i++) {
        ctx.fillStyle = i%2 ? 'pink':'plum'
        ctx.fillRect(0,0,320,180)
        await new Promise(resolve=>setTimeout(resolve,100))
      }
      recorder.stop()
      stream.getTracks().forEach(t=>t.stop())
      return result
    }""")
    video_type = video_uri[5:].split(';')[0]
    video_data = base64.b64decode(video_uri.split('base64,')[1])
    return video_type, video_data
