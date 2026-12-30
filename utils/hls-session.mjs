// One session per source. The caller owns playback intent and the overall retry budget.
export function createHlsSession(Hls, { isCurrent, onMetadata, onReady, onFailure, onRecover, onFallback }) {
  const engine = new Hls();
  let disposed = false;
  let retriedNetwork = false;
  let retriedMedia = false;
  const active = () => !disposed && isCurrent();

  function attach(media, url) {
    if (onMetadata) {
      engine.on(Hls.Events.FRAG_PARSING_METADATA, (_, data) => {
        if (active()) onMetadata(data);
      });
    }
    engine.on(Hls.Events.MEDIA_ATTACHED, () => {
      if (active()) engine.loadSource(url);
    });
    engine.on(Hls.Events.MANIFEST_PARSED, () => {
      if (active()) onReady(engine);
    });
    engine.on(Hls.Events.ERROR, (_, data) => {
      if (!active() || !data?.fatal || !onFailure(data.type) || !active()) return;
      if (data.type === Hls.ErrorTypes.NETWORK_ERROR && !retriedNetwork) {
        retriedNetwork = true;
        onRecover();
        engine.startLoad();
      } else if (data.type === Hls.ErrorTypes.MEDIA_ERROR && !retriedMedia) {
        retriedMedia = true;
        onRecover();
        engine.recoverMediaError();
      } else {
        onFallback(data.type === Hls.ErrorTypes.MEDIA_ERROR);
      }
    });
    engine.attachMedia(media);
  }

  function destroy() {
    if (disposed) return;
    disposed = true;
    engine.destroy();
  }

  return { engine, attach, destroy };
}

export function listenForNativeHlsReady(media, onReady) {
  media.addEventListener('loadedmetadata', onReady, { once: true });
  return () => media.removeEventListener('loadedmetadata', onReady);
}
