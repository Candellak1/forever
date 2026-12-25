"""Synthetic recording input for local tests. Never request hardware."""


def install_mic(page):
    page.add_init_script("""
          window.testMic = async () => {
            const ctx = new AudioContext()
            const out = ctx.createMediaStreamDestination()
            const osc = ctx.createOscillator()
            osc.connect(out)
            osc.start()
            window.fakeMic = out.stream
            return out.stream
          }
          Object.defineProperty(MediaDevices.prototype, 'getUserMedia', { value: window.testMic })""")
