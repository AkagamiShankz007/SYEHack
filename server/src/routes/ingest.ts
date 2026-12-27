import type { IncomingMessage, ServerResponse } from 'node:http';
import { handleIngest as handleIntake } from './intake.ts';

/** Legacy POST/GET /api/ingest alias — delegates directly to the lossless /api/intake handler. */
export async function handleIngest(req: IncomingMessage, res: ServerResponse): Promise<void> {
  return handleIntake(req, res);
}
