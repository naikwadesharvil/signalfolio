import { SCHEMA_VERSION } from '@signalfolio/schema';

export const RENDERER_INFO = {
  schemaVersion: SCHEMA_VERSION,
  modes: ['recruiter', 'immersive'] as const,
};
