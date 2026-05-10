const config = Object.freeze({
  jwt: process.env.DUOLINGO_JWT,
  learningLang: process.env.LEARNING_LANGUAGE || 'ja',
  uiLang: process.env.UI_LANGUAGE || 'en',
  deckName: process.env.DECK_NAME || 'Duolingo',
  outputDir: process.env.OUTPUT_DIR || '.',
  userAgent:
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) ' +
    'AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
});

if (!config.jwt) {
  console.error('Error: DUOLINGO_JWT is not set (via .env or environment variable).');
  process.exit(1);
}

const payload = JSON.parse(
  Buffer.from(config.jwt.split('.')[1], 'base64').toString(),
);
const userId = payload.sub;

export default config;
export { userId };
