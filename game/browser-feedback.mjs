// Feedback is optional. The engine never reads the audio clock or haptic result.
export const browserFeedback = {
  clock: () => performance.now(),
  openAudio() {
    const Context = globalThis.AudioContext || globalThis.webkitAudioContext;
    return Context ? new Context() : null;
  },
  vibrate(pattern) {
    try { globalThis.navigator?.vibrate?.(pattern); } catch { /* Unsupported or disallowed. */ }
  }
};
