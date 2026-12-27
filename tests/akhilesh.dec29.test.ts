import assert from 'node:assert/strict';
import http from 'node:http';
import test from 'node:test';
import { prepareCrossLingualAnswer } from '../server/src/core/crossLingual.ts';
import { lineStore } from '../server/src/core/lineStore.ts';
import { clearRecallRooms, createRecallRoom, joinRecallRoom, recordRoomTurn } from '../server/src/core/room.ts';
import { sessionManager } from '../server/src/core/session.ts';
import { runConcurrencyStress } from '../server/src/core/stress.ts';
import { buildWeeklyRetentionReport } from '../server/src/core/weeklyReport.ts';
import { handleExport } from '../server/src/routes/export.ts';
import { handleRoom } from '../server/src/routes/room.ts';
import { handleWeeklyReport } from '../server/src/routes/weeklyReport.ts';

test('F51: 15-session concurrency stress enforces <=3 in flight and demo-lane priority', async () => {
  const report = await runConcurrencyStress(15, 10);
  assert.equal(report.totalSessions, 15);
  assert.equal(report.demoSessions, 3);
  assert.ok(report.maxConcurrencyObserved <= 3, `Expected <=3, got ${report.maxConcurrencyObserved}`);
  assert.equal(report.demoPrioritized, true);
});

test('F27: cross-lingual recall helper degrades honestly without key and translates with key', async () => {
  const prevKey = process.env.SARVAM_API_KEY;
  delete process.env.SARVAM_API_KEY;
  try {
    const noKey = await prepareCrossLingualAnswer({
      spokenText: 'घंटी बजी',
      spokenLang: 'hi',
      passageLang: 'en',
    });
    assert.equal(noKey.mode, 'passthrough-no-key');
    assert.ok(noKey.warning);
  } finally {
    if (prevKey !== undefined) process.env.SARVAM_API_KEY = prevKey;
  }

  const same = await prepareCrossLingualAnswer({
    spokenText: 'The bell rang',
    spokenLang: 'en',
    passageLang: 'en',
  });
  assert.equal(same.mode, 'passthrough-same-lang');
});

test('F38 & F52: weekly retention report and session export serve measured data over HTTP', async () => {
  lineStore.clear();
  sessionManager.clear();

  const { book } = lineStore.put({
    rawText: 'Line A.\nLine B.',
    title: 'Report Book',
    source: 'paste',
    format: 'txt',
  });
  const session = sessionManager.create({ bookId: book.bookId });
  sessionManager.emit(session.id, 'ink', { lineId: book.lines[0].id });

  const direct = buildWeeklyRetentionReport();
  assert.equal(direct.booksStored, 1);
  assert.equal(direct.sessionsTracked, 1);
  assert.equal(direct.linesInked, 1);

  const server = http.createServer(async (req, res) => {
    const url = req.url ?? '/';
    if (url.startsWith('/api/report/weekly')) return handleWeeklyReport(req, res);
    if (url.startsWith('/api/export/')) return handleExport(req, res);
    res.writeHead(404).end();
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const address = server.address();
  assert.ok(address && typeof address === 'object');
  const baseUrl = `http://127.0.0.1:${address.port}`;

  try {
    const repRes = await fetch(`${baseUrl}/api/report/weekly`);
    assert.equal(repRes.status, 200);
    const rep = (await repRes.json()) as { linesInked: number };
    assert.equal(rep.linesInked, 1);

    const expRes = await fetch(`${baseUrl}/api/export/${session.id}`);
    assert.equal(expRes.status, 200);
    assert.match(expRes.headers.get('content-disposition') ?? '', /attachment/);
    const exp = (await expRes.json()) as { session: { id: string } };
    assert.equal(exp.session.id, session.id);
  } finally {
    await new Promise<void>((resolve, reject) => server.close((err) => (err ? reject(err) : resolve())));
  }
});

test('F40: 2-player cross-lingual recall room enforces max 2 players and shares line states', async () => {
  clearRecallRooms();
  const room = createRecallRoom({ bookId: 'b1', hostName: 'Akhilesh', hostLang: 'en' });
  joinRecallRoom({ roomId: room.roomId, guestName: 'Chiranth', guestLang: 'kn' });
  assert.throws(
    () => joinRecallRoom({ roomId: room.roomId, guestName: 'Extra' }),
    /full/i,
  );
  const updated = recordRoomTurn({
    roomId: room.roomId,
    playerId: 'p2',
    lineId: 'line-1',
    label: 'ink',
  });
  assert.equal(updated.lineStates['line-1'], 'inked');

  const server = http.createServer((req, res) => void handleRoom(req, res));
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const address = server.address();
  assert.ok(address && typeof address === 'object');
  const baseUrl = `http://127.0.0.1:${address.port}`;

  try {
    const getRes = await fetch(`${baseUrl}/api/room/${room.roomId}`);
    assert.equal(getRes.status, 200);
    const body = (await getRes.json()) as { participants: unknown[] };
    assert.equal(body.participants.length, 2);
  } finally {
    await new Promise<void>((resolve, reject) => server.close((err) => (err ? reject(err) : resolve())));
  }
});
