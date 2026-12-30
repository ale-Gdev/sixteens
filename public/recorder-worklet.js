// Hands raw microphone samples to the page, each block stamped with the audio clock.
class Recorder extends AudioWorkletProcessor {
  process(inputs) {
    const channel = inputs[0]?.[0]
    if (channel) this.port.postMessage({ at: currentTime, samples: channel.slice() })
    return true
  }
}
registerProcessor('recorder', Recorder)
