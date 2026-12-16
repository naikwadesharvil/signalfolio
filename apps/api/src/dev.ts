if (process.env.NODE_ENV !== 'production' && process.env.ALLOW_DEMO_LOGIN === undefined) {
  process.env.ALLOW_DEMO_LOGIN = 'true';
}

await import('./index.js');

export {};
