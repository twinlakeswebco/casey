# Audio Transposer

A standalone React/Vite tool for the Casey Keown Music page. Audio files are decoded, pitch/tempo processed, previewed and exported entirely on the user's device. No server, account or API is required.

## Development

From this directory:

```sh
npm ci
npm run dev
npm test
npm run build
```

The production build goes to **../transposer/** and is committed so existing static hosting serves the app at /music/transposer/ without a build step. The original music page links to the app. Use a secure origin (HTTPS or localhost), because Web Audio's AudioWorklet requires it.

## Cloudflare Pages

Standalone static project: root directory `music/transposer`, no build command, output directory `.`. Alternatively publish the entire repository as static files, and the tool remains at `/music/transposer/`. The Vite build uses relative paths to work on either host. No backend or domain changes are required.

## Browser checks

Run `npm run test:browser` after building (install Chromium via `npx playwright install chromium` or set CHROMIUM_PATH to a compatible binary). Tests use synthetic stereo tones rather than copyrighted music. The audio processor works with mono/stereo files, up to 15 minutes and 80 MB. WAV output is 16-bit PCM; MP3 uses 192 kbps. Input is decoded at 44.1 kHz. The Adjusted preview renders the current settings, and the same rendered audio is reused for export.

Browser decode format support varies. Key selection is optional and manual, and pitch is adjusted in semitone steps. Larger key shifts can create audible artifacts.
