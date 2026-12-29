import { Icon } from '../components/Icon.tsx';
import { useEffect, useRef, useState } from 'react';
import { API_BASE } from '../lib/apiBase.ts';
import { registerActiveAudio, registerAudioStopListener } from '../lib/audioControl.ts';
import type { JourneyNode } from '../lib/journeyProgress.ts';
import { VOICE_PROFILES, type UiLang } from '../i18n/catalogue.ts';

interface QuizQuestion {
  q: string;
  options: string[];
  answerIndex: number;
}

interface GeneratedQuizData {
  mode: string;
  summary: string;
  ideas: string[];
  quiz: QuizQuestion[];
}

interface ChapterQuizProps {
  bookId: string;
  bookTitle: string;
  node: JourneyNode;
  lang: UiLang;
  hearts: number;
  startInQuiz?: boolean;
  onExit: () => void;
  onComplete: (chapterId: string, earnedXp: number) => void;
}

function buildFallbackQuiz(node: JourneyNode): GeneratedQuizData {
  const sentences = node.lines.map((l) => l.text.trim()).filter((s) => s.length >= 16);
  const summary = sentences.slice(0, 2).join(' ') || node.fullText.slice(0, 220);
  const ideas = sentences.slice(0, 4);

  const quiz: QuizQuestion[] = [];
  if (sentences.length >= 2) {
    const correct = sentences[0].length > 90 ? `${sentences[0].slice(0, 88)}…` : sentences[0];
    quiz.push({
      q: `Which statement actually happened in "${node.title}"?`,
      options: [
        correct,
        'The characters sailed across the ocean to a snowy mountain.',
        'A clockmaker built a flying bicycle in the village square.',
        'Everyone forgot the story and moved to another country.',
      ],
      answerIndex: 0,
    });
  }
  if (sentences.length >= 3) {
    const mid = sentences[Math.floor(sentences.length / 2)];
    const correct = mid.length > 90 ? `${mid.slice(0, 88)}…` : mid;
    quiz.push({
      q: 'What happened next in this part?',
      options: [
        'They found a hidden treasure map inside a bakery.',
        correct,
        'A thunderstorm cancelled the entire journey for a year.',
        'Nothing happened and the chapter ended immediately.',
      ],
      answerIndex: 1,
    });
  }
  if (quiz.length === 0) {
    quiz.push({
      q: `What was the main focus of "${node.title}"?`,
      options: [
        summary.slice(0, 90),
        'A recipe for cooking pasta at midnight.',
        'Sports scores from an unrelated tournament.',
        'Weather warnings for a distant desert.',
      ],
      answerIndex: 0,
    });
  }

  return { mode: 'local-fallback', summary, ideas, quiz };
}

export function ChapterQuiz({
  bookId,
  bookTitle,
  node,
  lang,
  hearts,
  startInQuiz = false,
  onExit,
  onComplete,
}: ChapterQuizProps) {
  const [phase, setPhase] = useState<'read' | 'loading' | 'quiz' | 'retell' | 'done'>(
    startInQuiz ? 'loading' : 'read',
  );
  const [quizData, setQuizData] = useState<GeneratedQuizData | null>(null);
  const [qIdx, setQIdx] = useState(0);
  const [pickedOpt, setPickedOpt] = useState<number | null>(null);
  const [feedback, setFeedback] = useState<null | {
    kind: 'good' | 'miss';
    title: string;
    detail: string;
  }>(null);
  const [score, setScore] = useState(0);
  const [retell, setRetell] = useState('');
  const [retellFeedback, setRetellFeedback] = useState<string | null>(null);
  const [audioBusy, setAudioBusy] = useState(false);
  const [audioNote, setAudioNote] = useState<string | null>(null);
  const [recording, setRecording] = useState(false);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const unregisterAudioRef = useRef<(() => void) | null>(null);
  const audioTokenRef = useRef(0);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);

  function stopQuizAudio() {
    audioTokenRef.current += 1;
    if (audioRef.current) {
      try {
        audioRef.current.pause();
        audioRef.current.currentTime = 0;
        audioRef.current.src = '';
      } catch {
        // Ignore.
      }
      audioRef.current = null;
    }
    if (unregisterAudioRef.current) {
      unregisterAudioRef.current();
      unregisterAudioRef.current = null;
    }
    setAudioBusy(false);
  }

  async function loadQuiz() {
    stopQuizAudio();
    setPhase('loading');
    try {
      const res = await fetch(`${API_BASE}/api/generate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text: node.fullText,
          lineIds: node.lines.map((l) => l.id),
        }),
      });
      if (res.ok) {
        const data = (await res.json()) as {
          mode?: string;
          summary?: string;
          ideas?: string[];
          quiz?: QuizQuestion[];
        };
        if (Array.isArray(data.quiz) && data.quiz.length > 0) {
          setQuizData({
            mode: data.mode ?? 'sarvam-105b',
            summary: data.summary ?? '',
            ideas: data.ideas ?? [],
            quiz: data.quiz.slice(0, 3),
          });
          setPhase('quiz');
          return;
        }
      }
    } catch {
      // Smooth local fallback.
    }
    setQuizData(buildFallbackQuiz(node));
    setPhase('quiz');
  }

  useEffect(() => {
    if (startInQuiz) void loadQuiz();
    const unregisterStop = registerAudioStopListener(stopQuizAudio);
    return () => {
      unregisterStop();
      stopQuizAudio();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [startInQuiz]);

  async function listenOrStop() {
    if (audioRef.current || audioBusy) {
      stopQuizAudio();
      return;
    }
    const token = audioTokenRef.current + 1;
    audioTokenRef.current = token;
    setAudioBusy(true);
    setAudioNote(null);
    try {
      const res = await fetch(`${API_BASE}/api/audio`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text: node.fullText.slice(0, 450),
          lang,
          speaker: VOICE_PROFILES[lang].bulbulVoiceId,
        }),
      });
      if (audioTokenRef.current !== token) return;
      const data = (await res.json().catch(() => ({}))) as { audioBase64?: string; mimeType?: string };
      if (audioTokenRef.current !== token) return;
      if (!res.ok || !data.audioBase64) {
        setAudioNote('Voice is taking a break, so enjoy reading at your own pace!');
        setAudioBusy(false);
        return;
      }
      const audio = new Audio(`data:${data.mimeType ?? 'audio/mpeg'};base64,${data.audioBase64}`);
      if (audioTokenRef.current !== token) {
        audio.src = '';
        return;
      }
      audioRef.current = audio;
      unregisterAudioRef.current = registerActiveAudio(audio);
      audio.onended = () => {
        stopQuizAudio();
      };
      await audio.play();
    } catch {
      if (audioTokenRef.current === token) {
        setAudioNote('Audio is offline right now.');
        setAudioBusy(false);
      }
    }
  }

  async function toggleMic() {
    if (recording && recorderRef.current) {
      recorderRef.current.stop();
      setRecording(false);
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia) {
      setRetellFeedback('Mic is not available here, so typing works great!');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const rec = new MediaRecorder(stream);
      chunksRef.current = [];
      rec.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunksRef.current.push(ev.data);
      };
      rec.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(chunksRef.current, { type: rec.mimeType || 'audio/webm' });
        try {
          const buf = new Uint8Array(await blob.arrayBuffer());
          let bin = '';
          for (let i = 0; i < buf.length; i += 1) bin += String.fromCharCode(buf[i]);
          const res = await fetch(`${API_BASE}/api/stt`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ audioBase64: btoa(bin), mimeType: blob.type || 'audio/webm' }),
          });
          const data = (await res.json().catch(() => ({}))) as { transcript?: string };
          if (data.transcript) setRetell(data.transcript);
          else setRetellFeedback('Could not hear clearly, so try typing below!');
        } catch {
          setRetellFeedback('Voice typing is offline, so type below!');
        }
      };
      recorderRef.current = rec;
      rec.start();
      setRecording(true);
    } catch {
      setRetellFeedback('Mic is blocked, so type a short summary below!');
    }
  }

  function checkChoice() {
    if (!quizData || pickedOpt === null) return;
    const current = quizData.quiz[qIdx];
    const correct = pickedOpt === current.answerIndex;
    if (correct) {
      setScore((s) => s + 1);
      setFeedback({
        kind: 'good',
        title: 'Nice! You remembered that!',
        detail: current.options[current.answerIndex],
      });
    } else {
      setFeedback({
        kind: 'miss',
        title: 'Good try! Here’s the answer:',
        detail: current.options[current.answerIndex],
      });
    }
  }

  function nextFromFeedback() {
    setFeedback(null);
    setPickedOpt(null);
    if (!quizData) return;
    if (qIdx + 1 < quizData.quiz.length) setQIdx((i) => i + 1);
    else setPhase('retell');
  }

  async function submitRetell() {
    if (retell.trim()) {
      try {
        await fetch(`${API_BASE}/api/mark`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            bookId,
            lineIds: node.lines.slice(0, 5).map((l) => l.id),
            answer: retell.trim(),
          }),
        });
      } catch {
        // Offline-friendly finish.
      }
    }
    setPhase('done');
  }

  const totalBarSteps = (quizData?.quiz.length ?? 2) + 2;
  const currentBarStep =
    phase === 'read' ? 1 : phase === 'loading' ? 1.5 : phase === 'quiz' ? 2 + qIdx : phase === 'retell' ? totalBarSteps - 0.3 : totalBarSteps;
  const pct = Math.min(100, Math.round((currentBarStep / totalBarSteps) * 100));

  if (phase === 'done') {
    const colors = ['var(--kb-accent-primary)', 'var(--kb-recall-amber)', 'var(--kb-recall-ink)'];
    return (
      <div className="kbj-shell">
        <div className="kbj-screen" style={{ justifyContent: 'center', alignItems: 'center', textAlign: 'center' }}>
          <div className="kbj-sparkles" aria-hidden="true">
            {Array.from({ length: 12 }, (_, i) => (
              <span
                key={i}
                className="kbj-sparkle"
                style={{
                  background: colors[i % colors.length],
                  left: `${18 + ((i * 6) % 64)}%`,
                  bottom: '10px',
                  animationDelay: `${i * 50}ms`,
                }}
              />
            ))}
            <span className="kbj-pop"><Icon name="party-popper" size={64} color="var(--kb-accent-primary)" /></span>
          </div>
          <h1 style={{ margin: 0, fontSize: '30px', fontWeight: 800 }}>Chapter Finished!</h1>
          <p style={{ margin: 0, color: 'var(--kb-text-secondary)', fontSize: '16px' }}>
            {bookTitle} · {node.title}
          </p>
          <div className="kbj-card kbj-pop" style={{ width: '100%', display: 'flex', justifyContent: 'space-around' }}>
            <div>
              <div style={{ fontSize: '12px', color: 'var(--kb-text-muted)', fontWeight: 800 }}>EARNED</div>
              <div style={{ fontSize: '26px', fontWeight: 800, color: 'var(--kb-accent-primary)' }}>+30 XP</div>
            </div>
            <div>
              <div style={{ fontSize: '12px', color: 'var(--kb-text-muted)', fontWeight: 800 }}>QUIZ</div>
              <div style={{ fontSize: '26px', fontWeight: 800 }}>
                {score}/{quizData?.quiz.length ?? 0}
              </div>
            </div>
          </div>
          {quizData?.summary ? (
            <div className="kbj-card" style={{ width: '100%', textAlign: 'left' }}>
              <div style={{ fontSize: '12px', fontWeight: 800, color: 'var(--kb-text-muted)', marginBottom: '6px' }}>
                QUICK RECAP
              </div>
              <p style={{ margin: 0, fontFamily: 'var(--kb-font-serif)', fontSize: '15px', lineHeight: 1.5 }}>
                {quizData.summary}
              </p>
            </div>
          ) : null}
          <button
            type="button"
            className="kbj-btn"
            style={{ marginTop: '8px' }}
            onClick={() => onComplete(node.id, 30)}
          >
            Back to Path →
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="kbj-shell">
      <div className="kbj-topbar">
        <button type="button" className="kbj-icon-btn" aria-label="Close" onClick={onExit}>
          <Icon name="x" size={20} />
        </button>
        <div className="kbj-progress-track">
          <div className="kbj-progress-fill" style={{ width: `${pct}%` }} />
        </div>
        <span className="kbj-stat-pill" style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}><Icon name="heart-red" size={14} /> {hearts}</span>
      </div>

      <div className="kbj-screen">
        {phase === 'read' ? (
          <>
            <div style={{ fontSize: '13px', fontWeight: 800, color: 'var(--kb-text-muted)', textTransform: 'uppercase', letterSpacing: '0.06em' }}>
              {bookTitle}
            </div>
            <h1 style={{ margin: 0, fontSize: '24px', fontWeight: 800 }}>{node.title}</h1>
            <button
              type="button"
              className={`kbj-btn ${audioBusy ? 'kbj-btn--danger' : 'kbj-btn--ink'}`}
              onClick={() => void listenOrStop()}
            >
              {audioBusy ? <><Icon name="square" size={16} /> Stop audio</> : <><Icon name="volume-2" size={16} /> Listen to this part</>}
            </button>
            {audioNote ? (
              <div style={{ fontSize: '14px', color: 'var(--kb-text-secondary)', textAlign: 'center' }}>
                {audioNote}
              </div>
            ) : null}
            <div className="kbj-card" style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
              {node.lines.map((l) => (
                <p
                  key={l.id}
                  style={{
                    margin: 0,
                    fontFamily: 'var(--kb-font-serif)',
                    fontSize: '19px',
                    lineHeight: 1.65,
                  }}
                >
                  {l.text}
                </p>
              ))}
            </div>
            <button type="button" className="kbj-btn" onClick={() => void loadQuiz()}>
              <Icon name="sparkles" size={16} /> I finished reading, so quiz me!
            </button>
          </>
        ) : null}

        {phase === 'loading' ? (
          <div className="kbj-card" style={{ textAlign: 'center', padding: '40px 20px' }}>
            <div style={{ marginBottom: '10px' }}><Icon name="sparkles" size={44} /></div>
            <div style={{ fontSize: '18px', fontWeight: 800 }}>Making your quiz…</div>
            <div style={{ fontSize: '14px', color: 'var(--kb-text-secondary)', marginTop: '6px' }}>
              Based on what you just read
            </div>
          </div>
        ) : null}

        {phase === 'quiz' && quizData ? (
          <>
            <div style={{ fontSize: '13px', fontWeight: 800, color: 'var(--kb-text-muted)', textTransform: 'uppercase', letterSpacing: '0.06em' }}>
              Quiz · Question {qIdx + 1} of {quizData.quiz.length}
            </div>
            <h1 style={{ margin: 0, fontSize: '22px', fontWeight: 800, lineHeight: 1.3 }}>
              {quizData.quiz[qIdx].q}
            </h1>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
              {quizData.quiz[qIdx].options.map((opt, idx) => {
                const selected = pickedOpt === idx;
                return (
                  <button
                    key={opt}
                    type="button"
                    className="kbj-btn kbj-btn--secondary"
                    style={{
                      justifyContent: 'flex-start',
                      textAlign: 'left',
                      fontWeight: 600,
                      fontSize: '15px',
                      lineHeight: 1.4,
                      minHeight: '58px',
                      borderColor: selected ? 'var(--kb-accent-primary)' : undefined,
                      background: selected ? 'var(--kb-bg-raised)' : undefined,
                    }}
                    disabled={feedback !== null}
                    onClick={() => setPickedOpt(idx)}
                  >
                    {opt}
                  </button>
                );
              })}
            </div>
            {feedback === null ? (
              <div style={{ marginTop: 'auto', paddingTop: '12px' }}>
                <button
                  type="button"
                  className="kbj-btn"
                  disabled={pickedOpt === null}
                  onClick={checkChoice}
                >
                  Check answer
                </button>
              </div>
            ) : null}
          </>
        ) : null}

        {phase === 'retell' ? (
          <>
            <div style={{ fontSize: '13px', fontWeight: 800, color: 'var(--kb-text-muted)', textTransform: 'uppercase', letterSpacing: '0.06em' }}>
              One last fun step
            </div>
            <h1 style={{ margin: 0, fontSize: '24px', fontWeight: 800 }}>
              In your own words, what happened?
            </h1>
            <p style={{ margin: 0, fontSize: '15px', color: 'var(--kb-text-secondary)' }}>
              No need to memorize word for word, just share the gist!
            </p>
            <button
              type="button"
              className={`kbj-btn ${recording ? 'kbj-btn--danger' : 'kbj-btn--secondary'}`}
              onClick={() => void toggleMic()}
            >
              {recording ? <><Icon name="square" size={16} /> Stop speaking</> : <><Icon name="mic" size={16} /> Speak a quick summary</>}
            </button>
            <textarea
              rows={3}
              className="kbj-input"
              placeholder="Or type a short sentence…"
              value={retell}
              onChange={(e) => setRetell(e.target.value)}
            />
            {retellFeedback ? (
              <div style={{ fontSize: '14px', color: 'var(--kb-text-secondary)' }}>{retellFeedback}</div>
            ) : null}
            <div style={{ display: 'flex', gap: '10px', marginTop: 'auto', paddingTop: '10px' }}>
              <button
                type="button"
                className="kbj-btn kbj-btn--secondary"
                style={{ width: '38%' }}
                onClick={() => setPhase('done')}
              >
                Skip
              </button>
              <button
                type="button"
                className="kbj-btn"
                style={{ width: '62%' }}
                onClick={() => void submitRetell()}
              >
                Finish →
              </button>
            </div>
          </>
        ) : null}
      </div>

      {feedback ? (
        <div className={`kbj-feedback kbj-feedback--${feedback.kind}`}>
          <div
            style={{
              fontSize: '20px',
              fontWeight: 800,
              color: feedback.kind === 'good' ? 'var(--kb-accent-primary)' : 'var(--kb-state-error)',
            }}
          >
            {feedback.kind === 'good' ? <Icon name="check-circle-2" size={20} color="#22c55e" /> : <Icon name="heart-red" size={20} />}{' '}
            {feedback.title}
          </div>
          <div style={{ fontSize: '15px', lineHeight: 1.4 }}>{feedback.detail}</div>
          <button
            type="button"
            className={`kbj-btn ${feedback.kind === 'miss' ? 'kbj-btn--danger' : ''}`}
            onClick={nextFromFeedback}
          >
            Continue →
          </button>
        </div>
      ) : null}
    </div>
  );
}
