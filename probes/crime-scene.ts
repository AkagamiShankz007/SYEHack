/**
 * Crime-scene probe for Kitaab Band (prompt §1).
 *
 * Run from the repo root on Node >= 22.18 / 24:
 *   node --experimental-strip-types probes/crime-scene.ts
 *
 * It prints what the pipeline decides for every case in §1 of the prompt.
 * A function that has been deleted prints REMOVED, which is the intended end state.
 * With SARVAM_API_KEY set it exercises the real models; without it, the unavailable path.
 */

type Any = Record<string, any>;
const head = (t: string) => console.log(`\n===== ${t}`);
const j = (v: unknown) => JSON.stringify(v ?? null);

async function mod(path: string): Promise<Any> {
  try {
    return (await import(path)) as Any;
  } catch (err) {
    console.log(`  (cannot load ${path}: ${(err as Error).message.split('\n')[0]})`);
    return {};
  }
}
const has = (m: Any, k: string) => typeof m[k] === 'function';
const removed = (k: string) => console.log(`  ${k}: REMOVED`);

const line = (id: string, text: string, chapter = 'Ch 1', ordinal = 0) => ({
  id, ordinal, chapter, text, lang: 'en' as const,
});

const marking = await mod('../server/src/core/marking.ts');
const prism = await mod('../server/src/sarvam/prism.ts');
const evidence = await mod('../server/src/core/evidence.ts');
const thresholds = await mod('../server/src/core/thresholds.ts');
const numberLock = await mod('../server/src/core/numberLock.ts');
const distortion = await mod('../server/src/core/distortion.ts');
const contradictions = await mod('../server/src/core/contradictions.ts');
const argumentTree = await mod('../server/src/core/argumentTree.ts');
const mishearing = await mod('../server/src/core/mishearing.ts');
const camera = await mod('../server/src/core/camera.ts');
const forecast = await mod('../server/src/core/forecast.ts');
const whisper = await mod('../server/src/core/whisperHint.ts');
const visual = await mod('../server/src/core/visualHint.ts');
const lie = await mod('../server/src/core/lie.ts');
const chunk = await mod('../server/src/core/chunk.ts');
const hesitation = await mod('../server/src/core/hesitation.ts');

async function mark(lines: ReturnType<typeof line>[], answer: string) {
  try {
    const out = await marking.markLines({ bookId: 'b', lineIds: lines.map((l) => l.id), answer }, lines);
    for (const r of out.results) {
      console.log(`  ${r.lineId} ${String(r.label).padEnd(5)} p=${Number(r.prob).toFixed(3)} mode=${out.mode} lock=${j(r.lock)} ev=${j(r.evidence)}`);
    }
  } catch (err) {
    console.log(`  unavailable or failed: ${(err as Error).message}`);
  }
}

// 1-9: the lion line
head('§1 rows 1-9: markLines on "A lion went into the forest."');
if (has(marking, 'markLines')) {
  const lion = line('lion', 'A lion went into the forest.');
  for (const a of [
    'A lion went to the forest.',
    'A lion went into the forest.',
    'No lion ever went into the forest.',
    'A lion never went into the forest.',
    'lion went forest into',
    'The forest went into a lion.',
    'A lion went out of the forest.',
    'A lion went into the woods.',
    'The lion entered the forest.',
  ]) {
    console.log(` <- ${j(a)}`);
    await mark([lion], a);
  }
} else removed('markLines');

// 10: number ownership across two lines
head('§1 row 10: two lines, one sentence, wrong number on line 2');
if (has(marking, 'markLines')) {
  const l1 = line('l1', 'The train left at 5 pm.', 'Ch 1', 0);
  const l2 = line('l2', 'It carried 400 passengers.', 'Ch 1', 1);
  console.log(' <- "The train left at 5 pm and carried 900 passengers."');
  await mark([l1, l2], 'The train left at 5 pm and carried 900 passengers.');
}

// 9 / P: the lexical evidence gate in Prism mode
head('§1 row 9 and the Prism-mode evidence gate');
const bs = line('bs', 'The old bookseller rang the brass bell seventeen times beside his ledger.');
for (const a of [
  'An elderly book dealer struck the metal bell seventeen times next to his accounts book.',
  'The old bookseller rang the brass bell seventeen times beside his ledger.',
]) {
  if (has(prism, 'scoreLineDeterministic')) {
    const s = prism.scoreLineDeterministic(bs, a);
    console.log(`  deterministic p=${s.prob.toFixed(3)} ev=${j(s.evidence)}  <- ${j(a)}`);
  } else removed('scoreLineDeterministic');
  if (has(evidence, 'extractEvidenceSentence') && has(thresholds, 'classifyProbability')) {
    const ev = evidence.extractEvidenceSentence(bs.text, a, 0.25);
    const c = thresholds.classifyProbability(0.95, Boolean(ev));
    console.log(`  prism 0.950 + lexical evidence -> ${c.label} (${c.state}) ev=${j(ev)}`);
  } else removed('extractEvidenceSentence');
}

// 11-12: number lock
head('§1 rows 11-12: number lock');
if (has(numberLock, 'detectNumberOrQuoteDrift')) {
  for (const [src, ans] of [
    ["India's first passenger train ran on 16 April 1853 between Bori Bunder in Bombay and Thane.", "India's first passenger train ran on 16 April eighteen fifty three between Bori Bunder in Bombay and Thane."],
    ['One of the passengers was a doctor.', 'Some of the passengers were doctors.'],
    ['He rang the brass bell seventeen times.', 'He rang the brass bell seventy times.'],
  ]) {
    const d = numberLock.detectNumberOrQuoteDrift(src, ans);
    console.log(`  drift=${d.hasDrift} src=${j(d.sourceNumbers)} ans=${j(d.answerNumbers)} lock=${j(d.lock)}  <- ${j(ans)}`);
  }
} else removed('detectNumberOrQuoteDrift');

// 13-14: contradictions
head('§1 rows 13-14: cross-chapter contradictions');
if (has(contradictions, 'detectCrossChapterContradictions')) {
  const pairs = [
    [line('a', 'The king never married and lived alone in the palace.', 'Ch 1'), line('b', 'The king was unmarried and lived alone in the palace.', 'Ch 2')],
    [line('c', 'He was not unhappy with the result of the long trial.', 'Ch 1'), line('d', 'He was happy with the result of the long trial.', 'Ch 2')],
    [line('e', 'The train carried 400 passengers on its first run.', 'Ch 1'), line('f', 'The train carried 500 passengers on its first run.', 'Ch 2')],
  ];
  for (const [a, b] of pairs) {
    const r = await contradictions.detectCrossChapterContradictions('bk', [a, b]);
    const list = Array.isArray(r) ? r : (r?.contradictions ?? []);
    console.log(`  ${list.length} contradiction(s): ${j(a.text)} || ${j(b.text)}`);
    for (const c of list) console.log(`     kind=${c.kind} conf=${c.confidence} :: ${c.explanation}`);
  }
} else removed('detectCrossChapterContradictions');

// 15-16: distortion
head('§1 rows 15-16: distortion classifier');
if (has(distortion, 'classifyDistortion')) {
  for (const [b, y] of [
    ['The king never married.', 'The king was unmarried.'],
    ['A lion went into the forest.', 'The lion never entered the woods.'],
    ['A lion went into the forest.', 'A lion went to the forest.'],
  ]) {
    const c = await distortion.classifyDistortion(b, y);
    console.log(`  ${c?.category ?? c?.status} ${c?.confidence ?? ''} :: ${c?.explanation ?? ''}  (book ${j(b)} / you ${j(y)})`);
  }
} else removed('classifyDistortion');

// 17: argument tree
head('§1 row 17: argument tree');
if (has(argumentTree, 'evaluateArgumentTreeRecall')) {
  const tree = { claim: 'Regular review strengthens memory.', evidence: 'Students who reviewed weekly scored higher.', warrant: 'Repeated retrieval makes recall easier.' };
  const r = await argumentTree.evaluateArgumentTreeRecall(tree, 'Reviewing often makes memory stronger.');
  console.log(`  coverage=${r?.coveragePct}% ${(r?.nodes ?? []).map((n: Any) => `${n.role}:${n.score}`).join(' ')}`);
} else removed('evaluateArgumentTreeRecall');

// 18: mishearing
head('§1 row 18: mishearing chips');
if (has(mishearing, 'findMishearingCandidates')) {
  const ls = [line('m1', 'The brass bell rang beside the ledger.'), line('m2', 'The train left the station at dawn.')];
  for (const t of ['The brass ball rang beside the ledger.', 'The strain left the station at dawn.']) {
    console.log(`  ${j(t)} -> ${j(await mishearing.findMishearingCandidates(ls, t))}`);
  }
} else removed('findMishearingCandidates');

// 19-20: camera live capture
head('§1 rows 19-20: camera live-capture dedupe');
if (has(camera, 'startLiveCaptureSession') && has(camera, 'submitLiveCaptureFrame')) {
  const A = 'The old bookseller rang the brass bell seventeen times beside his ledger and then he locked the heavy wooden door of the shop for the night.';
  const B = 'The old bookseller rang the brass bell seventeen times beside his ledger and then he left the heavy wooden door of the shop open for the night.';
  const C = `${A} He walked home.`;
  const s = camera.startLiveCaptureSession({ title: 'probe' });
  for (const [name, text] of [['frame A', A], ['frame B (fact changed)', B], ['frame A + new line', C]] as const) {
    const r = await camera.submitLiveCaptureFrame(s.id, text);
    console.log(`  ${name}: accepted=${r.accepted} reason=${r.reason} similarity=${r.similarity} newLinesAdded=${r.newLinesAdded} total=${r.totalLines}`);
  }
  camera.clearLiveCaptureSessions?.();
} else removed('submitLiveCaptureFrame');

// 23: hesitation
head('§1 row 23: hesitation drop rate');
if (has(hesitation, 'computeHesitationMetrics')) {
  const spoken = ['The', 'lion', 'walked', 'into', 'the', 'woods.'].map((w, i) => ({ word: w, startMs: i * 400, endMs: i * 400 + 250 }));
  const h = await hesitation.computeHesitationMetrics(spoken, 'The lion entered the forest.');
  console.log(`  dropRate=${h.dropRate} hesit=${h.hesit}`);
} else removed('computeHesitationMetrics');

// 24: forecast
head('§1 row 24: forgetting forecast');
if (has(forecast, 'computeForecast')) {
  const f = await forecast.computeForecast([
    { lineId: 'l1', text: "India's first passenger train ran on 16 April 1853 between Bori Bunder in Bombay and Thane.", verdict: 'kept', latencyMs: 2000 },
    { lineId: 'l2', text: 'The lighthouse was built in 1887 and stands 41 metres tall.', verdict: 'kept', latencyMs: 2000 },
  ]);
  console.log(`  fading=${j(f.fadingPhrases)} status=${j(f.status)}`);
  console.log(`  sentence=${j(f.sentence)}`);
} else removed('computeForecast');

// hints, lies, chunking
head('Hints, lies, chunking');
if (has(whisper, 'buildSocraticNudge')) console.log(`  nudge: ${j(await whisper.buildSocraticNudge('A lion went into the forest.'))}`);
else removed('buildSocraticNudge');
if (has(visual, 'extractConcreteEntity')) console.log(`  entity: ${j(await visual.extractConcreteEntity('A lion went into the forest.'))}`);
else removed('extractConcreteEntity');
if (has(lie, 'buildTemplateLie')) console.log(`  template lie: ${j(lie.buildTemplateLie('The lighthouse was built in 1887 and stands 41 metres tall. Its lamp was lit for the first time on 2 March 1888.'))}`);
else removed('buildTemplateLie');
if (has(chunk, 'chunkIntoModules')) {
  const para = Array.from({ length: 100 }, (_, i) => `This is sentence number ${i + 1} here now.`).join(' ');
  const mods = chunk.chunkIntoModules(para);
  console.log(`  chunkIntoModules: ${mods.length} modules, words ${mods.map((m: string) => m.split(/\s+/).length)}; module[0] ends "${mods[0].slice(-40)}"`);
} else removed('chunkIntoModules');

console.log('\nDone. Compare with the "Required" column in §1 of the prompt.');
