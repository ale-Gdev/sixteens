# Sixteens

**It hears your rhymes and your flow. It never writes a word for you.**

Sixteens is a writing page for rappers. Type a verse and every syllable that rhymes lights up in the
color of its vowel. Press Play and a mumble voice performs your flow over a beat, so you can hear
where the words sit before you ever say them. Then record a take and see how close to the pocket you
landed.

![A verse in Sixteens with its rhymes lit up, and the first bar laid out on sixteen pads](docs/screenshot.png)

No account, nothing uploaded, and no AI in the app. Your words and your takes stay in your browser.

## Run it

You need Node 22.12 or newer.

```
npm install
npm run dev
```

`npm test` runs the tests. `npm run build` makes the site in `dist/`.

## What it does

- **Hears rhymes by sound, not spelling.** "Never finished", "weathered image" and "test the limit"
  light up as one chain. Solid colors are strong rhymes; underlines are looser echoes.
- **Lays each bar on sixteen pads.** Drag a syllable to move where it lands. Switch the whole verse to
  off the beat or triplets.
- **Mumbles your flow.** The voice is made from your own words' vowels, on your beat, at your tempo.
- **Finds words that fit.** Select a phrase and it finds words for each piece of it: for "cold coffee",
  "old" and "gold", then "copy" and "hobby".
- **Learns how you say it.** If it reads a word wrong, tell it what the word sounds like.
- **Checks your pocket.** Record a take and it tells you how tight you were and which words were early
  or late.
- **Shares.** A link that holds the whole verse, a picture of the lit-up page, or a WAV of the mumble.

## How it works

Everything runs in the browser. There is no server to call.

| Part | What it does | Where |
|---|---|---|
| Sounds | Looks up 125,000 pronunciations from the CMU dictionary, with slang added and a spelling-based guess for the rest | [`src/engine/dictionary.ts`](src/engine/dictionary.ts) |
| Syllables | Splits each word by sound, then lines the pieces up with the letters you typed | [`src/engine/verse.ts`](src/engine/verse.ts) |
| Rhymes | Scores how strongly each syllable is echoed nearby, the end-rhyme scheme, and the longest chain | [`src/engine/rhyme.ts`](src/engine/rhyme.ts) |
| Flow | Places a line on 16 steps (12 for triplets) so stressed syllables take the strong beats | [`src/engine/flow.ts`](src/engine/flow.ts) |
| Mumble | A small formant synthesizer. Each vowel is built from the resonances a mouth makes for it | [`src/audio/voice.ts`](src/audio/voice.ts) |
| Beats | Drums, bass and keys made with Web Audio. No samples | [`src/audio/beats.ts`](src/audio/beats.ts) |
| Pocket check | Finds where syllables start in a take and lines them up with the plan | [`src/audio/pocket.ts`](src/audio/pocket.ts) |

`npm run dict` rebuilds the two dictionary files in `public/dict/`.

## What it gets wrong

- It hears a general American accent. Yours may rhyme things it does not. That is what "Said
  differently?" is for.
- The pocket check needs headphones. If the beat leaks into the mic, it cannot tell you from the drums.
- One line is one bar. A line too long for the bar gets a note asking you to break it.

## Deploying with AWS Amplify

The site is static, so [`amplify.jsonc`](amplify.jsonc) only says how to build it and what to publish.
It was written with the AWS Amplify skill from the
[Agent Toolkit for AWS](https://github.com/aws/agent-toolkit-for-aws). Details are in
[`docs/agent-toolkit.md`](docs/agent-toolkit.md).

```
aws login
aws amplifygen3 deploy
```

## Credits

MIT licensed. The dictionary, word list and typefaces have their own licenses, listed in
[`public/credits.txt`](public/credits.txt).
