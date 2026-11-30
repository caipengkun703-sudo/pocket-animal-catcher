// Port for a rewarded-video host. The host owns the video; only AdService owns receipts.
export function createRewardedPlatform({adapter, online = () => true, connectivity} = {}) {
  const offline = '当前无网络，广告暂不可用。';
  const unavailable = scene => !online() ? offline : !adapter ? '广告暂不可用，可继续游戏。' : adapter.unavailable?.(scene);
  return {
    kind: adapter?.kind ?? 'unavailable',
    unavailable,
    async play(request) {
      if (unavailable(request.scene)) return 'load-failed';
      const controller = new AbortController();
      let disconnected = false;
      let started = false;
      const cancel = () => controller.abort();
      const disconnect = () => { disconnected = true; cancel(); };
      let finishAbort;
      const aborted = new Promise(resolve => { finishAbort = () => resolve(disconnected ? (started ? 'play-failed' : 'load-failed') : 'closed'); });
      controller.signal.addEventListener('abort', finishAbort, {once:true});
      request.signal.addEventListener('abort', cancel, {once:true});
      connectivity?.addEventListener('offline', disconnect);
      try {
        if (request.signal.aborted) cancel();
        else if (!online()) disconnect();
        if (controller.signal.aborted) return await aborted;
        const result = await Promise.race([aborted, adapter.play({...request, signal:controller.signal, onState:async value => {
          if (controller.signal.aborted) return;
          await request.onState(value);
          if (value === 'playing') started = true;
        }})]);
        if (result === 'completed' && (!online() || disconnected)) return started ? 'play-failed' : 'load-failed';
        return result;
      } finally {
        request.signal.removeEventListener('abort', cancel);
        connectivity?.removeEventListener('offline', disconnect);
        controller.signal.removeEventListener('abort', finishAbort);
      }
    }
  };
}
