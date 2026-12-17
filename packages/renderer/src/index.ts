import { SCHEMA_VERSION } from '@signalfolio/schema';

export const RENDERER_INFO = {
  schemaVersion: SCHEMA_VERSION,
  modes: ['recruiter', 'immersive'] as const,
};

export * from './security.js';
export * from './seo.js';
export * from './render-html.js';
export * from './cinematic-helpers.js';
export * from './render-cinematic.js';
