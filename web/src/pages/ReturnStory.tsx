import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { HintResult, MarkResult } from '../../../packages/contracts/index.ts';
import { API_BASE } from '../lib/apiBase.ts';
import { getDeviceId } from '../lib/deviceId.ts';
import { buildChaptersFromActiveBook } from '../lib/journeyProgress.ts';

const STOP_WORDS = new Set([
  'the', 'and', 'for', 'are', 'but', 'not', 'you', 'all', 'can', 'had', 'her', 'was',
  'one', 'our', 'out', 'day', 'get', 'has', 'him', 'his', 'how', 'man', 'new', 'now',
  'old', 'see', 'two', 'way', 'who', 'did', 'its', 'let', 'put', 'say', 'she', 'too',
  'use', 'that', 'with', 'have', 'this', 'will', 'your', 'from', 'they', 'know', 'want',
  'been', 'good', 'much', 'some', 'time', 'very', 'when', 'come', 'here', 'just', 'like',
  'long', 'make', 'many', 'more', 'only', 'over', 'such', 'take', 'than', 'them', 'well',
  'were', 'what', 'into', 'also', 'then', 'about', 'after', 'could', 'other', 'their',
  'there', 'these', 'would', 'which', 'being', 'while', 'where', 'before', 'because',
  'story', 'about', 'said', 'went', 'told',
]);

// Light synonym clusters so general meaning matches without needing exact wording.
const SYNONYM_GROUPS: string[][] = [
  ['rabbit', 'hare', 'bunny'],
  ['lion', 'king', 'beast', 'predator'],
  ['forest', 'jungle', 'woods'],
  ['afraid', 'scared', 'frightened', 'fear', 'terrified'],
  ['smart', 'clever', 'wise', 'intelligent', 'trick', 'tricked', 'plan', 'idea'],
  ['well', 'water', 'pond', 'pit', 'reflection', 'image', 'shadow', 'mirror'],
  ['eat', 'ate', 'eating', 'kill', 'killed', 'hunt', 'hungry', 'food', 'meal', 'dinner'],
  ['angry', 'mad', 'furious', 'roar', 'roared', 'rage'],
  ['happy', 'glad', 'relieved', 'safe', 'saved', 'peace', 'joy', 'smile', 'smiled'],
  ['kind', 'kindness', 'help', 'helped', 'helping', 'gentle', 'nice', 'care'],
  ['boy', 'child', 'kid', 'young', 'lad'],
  ['woman', 'lady', 'grandmother', 'elder'],
  ['house', 'home', 'village', 'town'],
  ['lantern', 'lamp', 'light', 'glow'],
  ['storm', 'rain', 'dark', 'clouds', 'night', 'muddy'],
  ['milk', 'warm', 'cup', 'drink', 'thank', 'thanked'],
  ['moral', 'lesson', 'meaning', 'taught', 'understood'],
  ['die', 'died', 'fell', 'fall', 'jump', 'jumped', 'drown', 'drowned'],
  ['other', 'another', 'second', 'rival', 'enemy'],
  ['walk', 'walked', 'go', 'gone', 'travel', 'journey', 'path', 'road'],
];

const SYNONYM_LOOKUP = new Map<string, number>();
SYNONYM_GROUPS.forEach((group, groupId) => {
  for (const w of group) SYNONYM_LOOKUP.set(w, groupId);
});

function cleanWord(raw: string): string {
  return raw.toLowerCase().replace(/[^a-z0-9\u0900-\u0D7F]/gi, '');
}

function stemWord(w: string): string {
  if (w.length <= 3) return w;
  return w
    .replace(/(ing|edly|ingly|ment|ness|tion|sion)$/, '')
    .replace(/(ies)$/, 'y')
    .replace(/(ed|es|er|ly|s)$/, '');
}

function wordMatches(targetRaw: string, userTokens: Set<string>, userStems: Set<string>, userGroups: Set<number>): boolean {
  const t = cleanWord(targetRaw);
  if (!t) return false;
  if (userTokens.has(t)) return true;

  const ts = stemWord(t);
  if (ts.length >= 3 && userStems.has(ts)) return true;

  const groupId = SYNONYM_LOOKUP.get(t) ?? SYNONYM_LOOKUP.get(ts);
  if (groupId !== undefined && userGroups.has(groupId)) return true;

  // Prefix match for slight typos or verb forms (e.g., "reflec" matches "reflection")
  if (t.length >= 5) {
    const prefix = t.slice(0, 4);
    for (const u of userTokens) {
      if (u.length >= 4 && u.startsWith(prefix)) return true;
    }
  }
  return false;
}

function buildUserWordIndex(text: string): {
  tokens: Set<string>;
  stems: Set<string>;
  groups: Set<number>;
} {
  const tokens = new Set<string>();
  const stems = new Set<string>();
  const groups = new Set<number>();

  for (const raw of text.split(/\s+/)) {
    const w = cleanWord(raw);
    if (!w) continue;
    tokens.add(w);
    const s = stemWord(w);
    if (s) stems.add(s);
    const g = SYNONYM_LOOKUP.get(w) ?? SYNONYM_LOOKUP.get(s);
    if (g !== undefined) groups.add(g);
  }
  return { tokens, stems, groups };
}

function splitIntoSentences(text: string): string[] {
  const raw = text
    .split(/(?<=[.!?।])\s+|\n+/)
    .map((s) => s.trim())
    .filter(Boolean);
  return raw.length > 0 ? raw : [text.trim()].filter(Boolean);
}

interface SpeechRecognitionLike {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((ev: { results: ArrayLike<{ 0: { transcript: string }; isFinal: boolean }> }) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

function getSpeechRecognitionCtor(): (new () => SpeechRecognitionLike) | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as {
    SpeechRecognition?: new () => SpeechRecognitionLike;
    webkitSpeechRecognition?: new () => SpeechRecognitionLike;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

function stripMarkdownSymbols(raw: string): string {
  return raw
    .replace(/^#+\s*/g, '')
    .replace(/[*_`~]+/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function isHeadingSentence(raw: string): boolean {
  const trimmed = raw.trim();
  if (/^#+\s*/.test(trimmed)) return true;
  if (/^\*\*.+\*\*$/.test(trimmed)) return true;
  const cleaned = stripMarkdownSymbols(trimmed);
  const words = cleaned.split(/\s+/).filter(Boolean);
  return words.length <= 7 && !/[.!?।]$/.test(cleaned);
}

/**
 * Build a genuinely helpful memory nudge from a hidden story sentence
 * (skips markdown/headings and nudges with key concepts instead of echoing opening words).
 */
function buildLocalHint(sentence: string, hintCount: number): string {
  const cleaned = stripMarkdownSymbols(sentence);
  const rawWords = cleaned.split(/\s+/).filter(Boolean);

  // Pull out concrete, distinctive words (prefer numbers, proper nouns, and longer nouns/verbs).
  const scored = new Map<string, { display: string; score: number }>();
  rawWords.forEach((rw, idx) => {
    const plain = rw.replace(/^[^a-zA-Z0-9\u0900-\u0D7F]+|[^a-zA-Z0-9\u0900-\u0D7F]+$/g, '');
    const lower = plain.toLowerCase();
    if (!lower || lower.length < 4 || STOP_WORDS.has(lower)) return;
    const isNumber = /\d/.test(plain);
    const isProper = idx > 0 && plain[0] === plain[0].toUpperCase() && plain[0] !== plain[0].toLowerCase();
    const score = (isNumber ? 4 : 0) + (isProper ? 2.5 : 0) + Math.min(2, plain.length / 5);
    const existing = scored.get(lower);
    if (!existing || score > existing.score) {
      scored.set(lower, { display: isProper || isNumber ? plain : lower, score });
    }
  });

  const keys = [...scored.values()]
    .sort((a, b) => b.score - a.score)
    .slice(0, 3)
    .map((k) => k.display);

  if (keys.length >= 2) {
    const pair = `${keys[0]} and ${keys[1]}`;
    const templates = [
      `Think about the part with ${pair}.`,
      `What happened involving ${pair}?`,
      `Recall the detail about ${pair}.`,
    ];
    return templates[hintCount % templates.length];
  }

  if (keys.length === 1) {
    return `Think about what happened with ${keys[0]}.`;
  }

  return 'Recall the very next thing that happened in this part of the story.';
}

export function ReturnStory() {
  const { bookId, bookTitle, chapters } = useMemo(() => buildChaptersFromActiveBook(), []);
  const [chapterIdx, setChapterIdx] = useState(0);
  const activeNode = chapters[chapterIdx] ?? chapters[0];
  const sessionId = `${getDeviceId()}-${bookId}`;

  const [typedText, setTypedText] = useState('');
  const [serverRevealedIds, setServerRevealedIds] = useState<Set<string>>(() => new Set());
  const [revealAll, setRevealAll] = useState(false);
  const [checking, setChecking] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  // Voice & 5-second stall hint state
  const [listening, setListening] = useState(false);
  const [silenceSec, setSilenceSec] = useState(0);
  const [hintText, setHintText] = useState<string | null>(null);
  const [hintLoading, setHintLoading] = useState(false);
  const hintCountRef = useRef(0);

  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const stallTimerRef = useRef<number | null>(null);
  const silenceMonitorRef = useRef<number | null>(null);
  const lastActivityRef = useRef<number>(Date.now());
  const hintShownForCurrentStallRef = useRef(false);
  const baseTextBeforeMicRef = useRef('');

  // Flatten chapter lines into sentences while tracking their parent lineId for Prism marking.
  const storyItems = useMemo(() => {
    const items: Array<{ lineId: string; text: string; contentWords: string[] }> = [];
    if (!activeNode) return items;
    for (const line of activeNode.lines) {
      for (const s of splitIntoSentences(line.text)) {
        const contentWords = s
          .split(/\s+/)
          .map(cleanWord)
          .filter((w) => w.length >= 3 && !STOP_WORDS.has(w));
        items.push({ lineId: line.id, text: s, contentWords });
      }
    }
    return items;
  }, [activeNode]);

  const userIndex = useMemo(() => buildUserWordIndex(typedText), [typedText]);

  // Compute which sentences & individual words are unblurred right now.
  const matchState = useMemo(() => {
    const sentences = storyItems.map((item) => {
      const serverCleared = serverRevealedIds.has(item.lineId);
      const words = item.text.split(/\s+/).filter(Boolean);
      const matchedFlags = words.map((w) => wordMatches(w, userIndex.tokens, userIndex.stems, userIndex.groups));
      const uniqueContent = new Set(item.contentWords);
      let matchedContentCount = 0;
      for (const cw of uniqueContent) {
        if (wordMatches(cw, userIndex.tokens, userIndex.stems, userIndex.groups)) {
          matchedContentCount += 1;
        }
      }
      const ratio = uniqueContent.size > 0 ? matchedContentCount / uniqueContent.size : 0;
      // Meaning-level reveal: capture the general gist (≥35% of key words or ≥2 key words)
      const sentenceCleared =
        revealAll ||
        serverCleared ||
        (uniqueContent.size === 0 && userIndex.tokens.size >= 4) ||
        matchedContentCount >= 2 ||
        (uniqueContent.size <= 3 && matchedContentCount >= 1) ||
        ratio >= 0.35;

      return {
        ...item,
        words,
        matchedFlags,
        sentenceCleared,
      };
    });

    const clearedCount = sentences.filter((s) => s.sentenceCleared).length;
    const pct = sentences.length > 0 ? Math.round((clearedCount / sentences.length) * 100) : 0;
    // Skip title/heading lines when choosing the next sentence to hint.
    const nextHidden =
      sentences.find((s) => !s.sentenceCleared && !isHeadingSentence(s.text) && s.contentWords.length >= 2) ??
      sentences.find((s) => !s.sentenceCleared && !isHeadingSentence(s.text)) ??
      sentences.find((s) => !s.sentenceCleared) ??
      null;

    return { sentences, clearedCount, total: sentences.length, pct, nextHidden };
  }, [storyItems, serverRevealedIds, revealAll, userIndex]);

  const nextHiddenRef = useRef(matchState.nextHidden);
  nextHiddenRef.current = matchState.nextHidden;

  const stopVoiceResources = useCallback(() => {
    if (stallTimerRef.current !== null) {
      window.clearInterval(stallTimerRef.current);
      stallTimerRef.current = null;
    }
    if (silenceMonitorRef.current !== null) {
      window.clearInterval(silenceMonitorRef.current);
      silenceMonitorRef.current = null;
    }
    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        // Ignore already-stopped errors.
      }
      recognitionRef.current = null;
    }
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      try {
        mediaRecorderRef.current.stop();
      } catch {
        // Ignore.
      }
    }
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((tr) => tr.stop());
      mediaStreamRef.current = null;
    }
    if (audioCtxRef.current) {
      void audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
    setListening(false);
    setSilenceSec(0);
  }, []);

  useEffect(() => {
    return () => {
      stopVoiceResources();
    };
  }, [stopVoiceResources]);

  const triggerHint = useCallback(async () => {
    const target = nextHiddenRef.current;
    if (!target) {
      setHintText('You already remembered the whole story! Tap "Show whole story" or move to the next part.');
      return;
    }
    const cleanTargetText = stripMarkdownSymbols(target.text);
    const localCue = buildLocalHint(cleanTargetText, hintCountRef.current);
    hintCountRef.current += 1;

    setHintLoading(true);
    try {
      const res = await fetch(`${API_BASE}/api/hint`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          lineId: target.lineId,
          bookId,
          text: cleanTargetText,
          stallMs: 5200,
          sessionId,
        }),
      });
      if (res.ok) {
        const data = (await res.json()) as HintResult;
        const rawHint = data.payload?.text ?? data.payload?.caption ?? '';
        const cleanedServerHint = rawHint ? stripMarkdownSymbols(rawHint) : '';
        const lowerHint = cleanedServerHint.toLowerCase();
        const lowerStart = cleanTargetText.toLowerCase().slice(0, 18);
        // Only show server hint if it's genuinely clean and not just echoing raw markdown or the opening words.
        if (cleanedServerHint && !lowerHint.startsWith(lowerStart) && cleanedServerHint.length >= 6) {
          setHintText(cleanedServerHint);
          setHintLoading(false);
          return;
        }
      }
    } catch {
      // Fall back to clean local concept nudge when offline.
    }
    setHintText(localCue);
    setHintLoading(false);
  }, [bookId, sessionId]);

  function resetActivity() {
    lastActivityRef.current = Date.now();
    hintShownForCurrentStallRef.current = false;
    setSilenceSec(0);
  }

  function startStallTicker() {
    if (stallTimerRef.current !== null) window.clearInterval(stallTimerRef.current);
    lastActivityRef.current = Date.now();
    hintShownForCurrentStallRef.current = false;
    setSilenceSec(0);

    stallTimerRef.current = window.setInterval(() => {
      const elapsedSec = (Date.now() - lastActivityRef.current) / 1000;
      setSilenceSec(Math.floor(elapsedSec));
      if (elapsedSec >= 5 && !hintShownForCurrentStallRef.current && nextHiddenRef.current) {
        hintShownForCurrentStallRef.current = true;
        void triggerHint();
      }
    }, 500);
  }

  async function startSpeaking() {
    setStatusMsg(null);
    setHintText(null);
    baseTextBeforeMicRef.current = typedText.trim();

    const SpeechCtor = getSpeechRecognitionCtor();
    let startedLive = false;

    // 1. Start live speech recognition when browser supports it so words unblur as you speak.
    if (SpeechCtor) {
      try {
        const rec = new SpeechCtor();
        rec.continuous = true;
        rec.interimResults = true;
        rec.lang = 'en-IN';
        rec.onresult = (ev) => {
          let spoken = '';
          for (let i = 0; i < ev.results.length; i += 1) {
            spoken += `${ev.results[i][0].transcript} `;
          }
          const combined = [baseTextBeforeMicRef.current, spoken.trim()].filter(Boolean).join(' ');
          setTypedText(combined);
          resetActivity();
        };
        rec.onerror = () => {
          // Keep UI running smoothly; MediaRecorder fallback may still capture audio.
        };
        rec.onend = () => {
          if (recognitionRef.current === rec) {
            recognitionRef.current = null;
          }
        };
        rec.start();
        recognitionRef.current = rec;
        startedLive = true;
      } catch {
        startedLive = false;
      }
    }

    // 2. Also open mic stream for real silence detection (>5s stall hint) and Saaras STT fallback.
    if (typeof navigator !== 'undefined' && navigator.mediaDevices?.getUserMedia) {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        mediaStreamRef.current = stream;

        // Monitor volume so speaking resets the 5s stall timer naturally.
        try {
          const ctx = new AudioContext();
          audioCtxRef.current = ctx;
          const src = ctx.createMediaStreamSource(stream);
          const analyser = ctx.createAnalyser();
          analyser.fftSize = 512;
          src.connect(analyser);
          const data = new Uint8Array(analyser.fftSize);
          silenceMonitorRef.current = window.setInterval(() => {
            analyser.getByteTimeDomainData(data);
            let sum = 0;
            for (let i = 0; i < data.length; i += 1) {
              const v = (data[i] - 128) / 128;
              sum += v * v;
            }
            const rms = Math.sqrt(sum / data.length);
            if (rms > 0.03) {
              resetActivity();
            }
          }, 250);
        } catch {
          // Web Audio optional — transcript activity still resets timer.
        }

        // If browser has no live SpeechRecognition, record audio and transcribe via Saaras v4 on stop.
        if (!startedLive) {
          const recorder = new MediaRecorder(stream);
          audioChunksRef.current = [];
          recorder.ondataavailable = (ev) => {
            if (ev.data.size > 0) audioChunksRef.current.push(ev.data);
          };
          recorder.onstop = async () => {
            const blob = new Blob(audioChunksRef.current, { type: recorder.mimeType || 'audio/webm' });
            if (blob.size === 0) return;
            setStatusMsg('Turning your voice into text…');
            try {
              const buf = new Uint8Array(await blob.arrayBuffer());
              let bin = '';
              for (let i = 0; i < buf.length; i += 1) bin += String.fromCharCode(buf[i]);
              const res = await fetch(`${API_BASE}/api/stt`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ audioBase64: btoa(bin), mimeType: blob.type || 'audio/webm' }),
              });
              const data = (await res.json().catch(() => ({}))) as { transcript?: string; message?: string };
              if (res.ok && data.transcript) {
                setTypedText((prev) => [prev.trim(), data.transcript!.trim()].filter(Boolean).join(' '));
                setStatusMsg(null);
              } else {
                setStatusMsg(data.message ?? 'Voice note could not be transcribed — you can type freely.');
              }
            } catch {
              setStatusMsg('Offline — voice transcription unavailable right now. Type freely instead!');
            }
          };
          recorder.start();
          mediaRecorderRef.current = recorder;
        }
      } catch {
        if (!startedLive) {
          setStatusMsg('Microphone permission denied — you can type what you remember instead.');
          return;
        }
      }
    } else if (!startedLive) {
      setStatusMsg('Microphone not available in this browser — type what you remember instead.');
      return;
    }

    setListening(true);
    startStallTicker();
  }

  function stopSpeaking() {
    stopVoiceResources();
    if (typedText.trim().length > 0) {
      void checkWithServer(typedText.trim());
    }
  }

  async function checkWithServer(answerText: string) {
    if (!activeNode || !answerText.trim()) return;
    setChecking(true);
    setStatusMsg(null);
    try {
      const res = await fetch(`${API_BASE}/api/mark`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          bookId,
          lineIds: activeNode.lines.map((l) => l.id),
          answer: answerText.trim(),
        }),
      });
      if (res.ok) {
        const data = (await res.json()) as { results?: MarkResult[] };
        const revealed = (data.results ?? [])
          .filter((r) => r.label === 'ink' || r.label === 'amber')
          .map((r) => r.lineId);
        if (revealed.length > 0) {
          setServerRevealedIds((prev) => {
            const next = new Set(prev);
            for (const id of revealed) next.add(id);
            return next;
          });
        }
      }
    } catch {
      // Friendly local meaning-based reveal already updated the story.
    } finally {
      setChecking(false);
    }
  }

  function switchChapter(nextIdx: number) {
    stopVoiceResources();
    setChapterIdx(nextIdx);
    setTypedText('');
    setServerRevealedIds(new Set());
    setRevealAll(false);
    setHintText(null);
    setStatusMsg(null);
  }

  const finished = matchState.pct >= 65 || revealAll;

  return (
    <div className="kbj-screen">
      {/* Simple header + progress */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
        <h1 style={{ margin: 0, fontSize: '24px', fontWeight: 800 }}>Tell the story back</h1>
        <p style={{ margin: 0, fontSize: '14px', color: 'var(--kb-text-secondary)', lineHeight: 1.45 }}>
          Say or type what you remember in your own words. No need to be exact — the story unblurs as you go!
        </p>
      </div>

      {/* Chapter selector pills */}
      {chapters.length > 1 ? (
        <div className="kbj-chip-row">
          {chapters.map((ch, idx) => (
            <button
              key={ch.id}
              type="button"
              className={`kbj-chip ${idx === chapterIdx ? 'kbj-chip--selected' : ''}`}
              onClick={() => switchChapter(idx)}
            >
              {ch.title}
            </button>
          ))}
        </div>
      ) : null}

      {/* Reveal progress bar */}
      <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
        <div className="kbj-progress-track" aria-label="Story revealed progress">
          <div className="kbj-progress-fill" style={{ width: `${matchState.pct}%` }} />
        </div>
        <span style={{ fontSize: '13px', fontWeight: 800, color: 'var(--kb-text-secondary)', minWidth: '48px', textAlign: 'right' }}>
          {matchState.pct}%
        </span>
      </div>

      {/* Blurred story that smoothly unblurs as you speak or type */}
      <div className="kbj-story-box" aria-label={`${bookTitle} — ${activeNode?.title ?? ''}`}>
        <div style={{ fontSize: '12px', fontFamily: 'var(--kb-font-sans)', fontWeight: 800, color: 'var(--kb-text-muted)', marginBottom: '10px', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
          {bookTitle} · {activeNode?.title}
        </div>
        {matchState.sentences.map((s, sIdx) => (
          <p key={`${s.lineId}-${sIdx}`} className="kbj-story-sentence">
            {s.words.map((word, wIdx) => {
              const isClear = s.sentenceCleared || s.matchedFlags[wIdx];
              const isFreshWord = !s.sentenceCleared && s.matchedFlags[wIdx];
              return (
                <span key={wIdx}>
                  <span
                    className={`kbj-blur-word ${isClear ? 'kbj-blur-word--clear' : ''} ${isFreshWord ? 'kbj-blur-word--fresh' : ''}`}
                  >
                    {word}
                  </span>{' '}
                </span>
              );
            })}
          </p>
        ))}
      </div>

      {/* Live 5-second stall hint banner */}
      {hintText ? (
        <div className="kbj-hint-card" role="status">
          <span style={{ fontSize: '22px' }}>💡</span>
          <span style={{ flex: 1 }}>{hintText}</span>
          <button
            type="button"
            className="kbj-icon-btn"
            style={{ width: '32px', height: '32px', fontSize: '14px' }}
            aria-label="Close hint"
            onClick={() => setHintText(null)}
          >
            ✕
          </button>
        </div>
      ) : null}

      {/* Simple speaking / typing input */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
        <textarea
          id="kb-return-story-input"
          name="returnStory"
          rows={3}
          className="kbj-input"
          value={typedText}
          onChange={(e) => {
            setTypedText(e.target.value);
            resetActivity();
          }}
          placeholder="Example: A clever rabbit tricked a lion into looking inside a well..."
          style={{ resize: 'vertical', lineHeight: 1.5 }}
        />

        {listening ? (
          <div style={{ fontSize: '13px', fontWeight: 700, color: 'var(--kb-accent-primary)', textAlign: 'center' }}>
            {silenceSec >= 3 && silenceSec < 5
              ? `Still thinking? A gentle hint appears in ${5 - silenceSec}s…`
              : '🎙️ Listening… speak naturally — words unblur as you talk'}
          </div>
        ) : null}

        {statusMsg ? (
          <div style={{ fontSize: '13px', color: 'var(--kb-text-secondary)', textAlign: 'center' }}>
            {statusMsg}
          </div>
        ) : null}

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
          {listening ? (
            <button type="button" className="kbj-btn kbj-btn--danger" onClick={stopSpeaking}>
              ⏹ Stop mic
            </button>
          ) : (
            <button type="button" className="kbj-btn" onClick={() => void startSpeaking()}>
              🎙️ Speak
            </button>
          )}
          <button
            type="button"
            className="kbj-btn kbj-btn--secondary"
            disabled={hintLoading}
            onClick={() => void triggerHint()}
          >
            {hintLoading ? 'Thinking…' : '💡 Hint'}
          </button>
        </div>

        <button
          type="button"
          className="kbj-btn kbj-btn--ink"
          disabled={!typedText.trim() || checking}
          onClick={() => void checkWithServer(typedText)}
        >
          {checking ? 'Checking story…' : '✨ Reveal matching story'}
        </button>

        {!revealAll ? (
          <button
            type="button"
            className="kbj-btn kbj-btn--secondary"
            onClick={() => {
              stopVoiceResources();
              setRevealAll(true);
              setHintText(null);
            }}
          >
            👀 Show whole story
          </button>
        ) : null}
      </div>

      {/* Friendly completion card */}
      {finished ? (
        <div className="kbj-card kbj-pop" style={{ borderColor: 'var(--kb-accent-primary)', textAlign: 'center', display: 'flex', flexDirection: 'column', gap: '10px' }}>
          <div style={{ fontSize: '36px' }}>🎉</div>
          <div style={{ fontSize: '18px', fontWeight: 800 }}>
            {revealAll ? 'Here is the whole story!' : 'Great memory! You recalled the story.'}
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: chapterIdx + 1 < chapters.length ? '1fr 1fr' : '1fr', gap: '10px' }}>
            <button type="button" className="kbj-btn kbj-btn--secondary" onClick={() => switchChapter(chapterIdx)}>
              🔄 Try again
            </button>
            {chapterIdx + 1 < chapters.length ? (
              <button type="button" className="kbj-btn" onClick={() => switchChapter(chapterIdx + 1)}>
                Next part →
              </button>
            ) : null}
          </div>
        </div>
      ) : null}
    </div>
  );
}
