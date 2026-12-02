/* The microphone is one button. Speech becomes text through the browser's own speech
   recognition (Chrome and Edge). Where the browser has none, the button is not shown. */

type Recognition = {
  lang: string; continuous: boolean; interimResults: boolean;
  start(): void; stop(): void; abort(): void;
  onresult: ((e: { resultIndex: number; results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }> }) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
};

const Ctor: (new () => Recognition) | undefined = typeof window !== 'undefined'
  ? ((window as any).SpeechRecognition ?? (window as any).webkitSpeechRecognition)
  : undefined;

export const canListen = !!Ctor;

export interface MicHandlers {
  /** Words still being heard; replaced as they firm up. */
  onPartial: (text: string) => void;
  /** Finished words, to add to the text box. */
  onFinal: (text: string) => void;
  onEnd: (error?: string) => void;
}

const MIC_ERRORS: Record<string, string> = {
  'not-allowed': 'The microphone was not allowed. You can type instead.',
  'service-not-allowed': 'The microphone was not allowed. You can type instead.',
  'audio-capture': 'No microphone was found.',
  network: 'Speech recognition needs an internet connection in this browser.',
};

export function listen(h: MicHandlers): () => void {
  if (!Ctor) { h.onEnd('This browser cannot turn speech into text. Chrome and Edge can.'); return () => {}; }
  const rec = new Ctor();
  rec.lang = navigator.language || 'en-US';
  rec.continuous = true;
  rec.interimResults = true;
  let failed: string | undefined;
  rec.onresult = e => {
    let partial = '';
    for (let i = e.resultIndex; i < e.results.length; i++) {
      const r = e.results[i];
      if (r.isFinal) h.onFinal(r[0].transcript);
      else partial += r[0].transcript;
    }
    h.onPartial(partial);
  };
  rec.onerror = e => { if (e.error !== 'no-speech' && e.error !== 'aborted') failed = MIC_ERRORS[e.error] ?? 'The microphone stopped: ' + e.error + '.'; };
  rec.onend = () => { h.onPartial(''); h.onEnd(failed); };
  rec.start();
  return () => rec.stop();
}
