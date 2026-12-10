type AudioOutput = HTMLAudioElement & { setSinkId?: (id: string) => Promise<void> }
type AudioDevices = MediaDevices & { selectAudioOutput?: () => Promise<MediaDeviceInfo> }

// Output names are browser/device supplied. There is no universal speaker or
// earpiece device ID, and the empty ID restores the system's default route.
export async function switchAudioOutput(audio: AudioOutput, loud: boolean) {
  const devices = navigator.mediaDevices as AudioDevices | undefined
  if (!devices || !audio.setSinkId) throw new Error('Громкую связь на этом телефоне выбирает система')
  const outputs = (await devices.enumerateDevices()).filter(device => device.kind === 'audiooutput' && device.deviceId)
  const speaker = outputs.find(device => device.deviceId !== 'default' &&
    /loudspeaker|speakerphone|built.in speaker|phone speaker|speakers?\b|динамик|громк/i.test(device.label) &&
    !/earpiece|headset|headphone|разговорн|наушник/i.test(device.label))
  const earpiece = outputs.find(device => /earpiece|receiver|разговорн/i.test(device.label))
  if (!loud) {
    await audio.setSinkId(earpiece?.deviceId ?? '')
    return 'default'
  }
  if (speaker) {
    await audio.setSinkId(speaker.deviceId)
    return 'speaker'
  }
  if (devices.selectAudioOutput) {
    const device = await devices.selectAudioOutput()
    await audio.setSinkId(device.deviceId)
    return 'selected'
  }
  throw new Error('Громкую связь на этом телефоне выбирает система')
}
