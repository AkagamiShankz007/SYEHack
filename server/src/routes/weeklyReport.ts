import type { IncomingMessage, ServerResponse } from 'node:http';
import { buildWeeklyRetentionReport } from '../core/weeklyReport.ts';

/** GET /api/report/weekly — measured weekly retention report card (F38). */
export async function handleWeeklyReport(
  _req: IncomingMessage,
  res: ServerResponse,
): Promise<void> {
  res.writeHead(200, {
    'Content-Type': 'application/json',
    'Access-Control-Allow-Origin': '*',
  });
  res.end(JSON.stringify(buildWeeklyRetentionReport()));
}
