# My Classroom

An AI classroom for any subject. A teacher plans a short lesson, teaches it one part at a time on a chalkboard and checks your answers. One to four AI classmates sit at the desks next to yours:

- **Ada** spots what was missed. She speaks right after the teacher.
- **Bo** is new to the subject and asks the simple questions.
- **Cy** is a skeptic and asks how we know.
- **Dee** builds things and asks where it is used.

You can start from a topic, a PDF or your notes, or your own project idea.

The models are free ones from **NVIDIA** and **OpenRouter**, used with your own keys. The strongest model teaches, lighter models play the classmates, and when a model hits a limit the next one takes over.

## Run it

You need Node.js 22 or newer.

```bash
npm install
cp .env.example .env     # then paste one or both keys into .env
npm run dev              # opens the API on 127.0.0.1:8787 and the app on http://127.0.0.1:5173
```

You can also skip `.env` and paste keys in the app under **Settings**. To try the app without any key, run `npm run dev:mock`: it uses practice models with canned answers.

For a single server that serves the built app: `npm run build`, then `npm start`, then open http://127.0.0.1:8787.

### Free keys

| Provider | Where | Looks like |
|---|---|---|
| NVIDIA | [build.nvidia.com](https://build.nvidia.com) | `nvapi-…` |
| OpenRouter | [openrouter.ai/settings/keys](https://openrouter.ai/settings/keys) | `sk-or-…` |

One key is enough. With both, the class has more models to fall back on.

## How the models are chosen

When the server starts, and every 30 minutes, it asks each provider that has a key which free chat models it offers that day. It leaves out embedders, guards, detectors and other models that cannot hold a conversation. Free catalogs change every month, so there is no fixed list of model names.

Each model gets a strength score from its name:

- its size: a 550B model beats a 30B one
- for a mixture of experts such as `30b-a3b`, a size between its total and its active parameters
- a few known families whose names carry no size

The top third of the list is kept for the **teacher**, strongest first. The rest go to the **desks**. Each desk starts on a different light model, so classmates sound different. Settings shows which model sits in each seat.

## The fallback

Every call walks down its list until a model answers:

| What happened | What the class does |
|---|---|
| Rate limit (429) | Rests that model for the time the provider asked for, or 60 s, and tries the next |
| Daily free quota used up | Rests every model of that provider for an hour |
| Out of credit (402) | Rests that provider for 15 minutes |
| Key refused (401/403) | Rests that provider for 10 minutes |
| Model gone (404) | Rests that model for 30 minutes |
| Provider down (5xx), too slow, connection lost | Rests that model for 45 s |
| Empty reply, or broken JSON on a planning or grading task | Tries the next model at once; after two in a row, rests that model for 10 minutes |

If a model fails after it has started talking, its half reply is thrown away and the next model starts over. The status line says which model failed and which one took over, and each message shows the model that wrote it. OpenRouter's own free router, `openrouter/free`, is the very last try.

Reasoning models sometimes write their thinking inside `<think>` tags. That part is removed, so the class hears only the answer.

## Who speaks when

1. The teacher finishes talking.
2. Ada speaks to you at once: a detail you may have missed, and a question.
3. It is your turn. Answer the teacher's question, ask the teacher, or reply to Ada.
4. If you stay quiet for a minute, the next classmate asks the teacher a question, and the teacher answers. Then it is your turn again.

The quiet clock pauses while you are writing, using the microphone, listening to a voice, or on another tab. Free models have small daily limits, so:

- a classmate never sets off another classmate
- the teacher's answer to a classmate goes back to you
- quiet-time questions stop after 2 per part

You can change the wait, the limit, and whether Ada speaks first, in Settings. Each desk also has a button to call on that classmate yourself.

## Voice and microphone

- **Click any person** to hear their last words in this part. Click again to stop.
- **Read aloud** in the top bar reads every new message. The next speaker waits for the voice before them to finish.
- Voices come from your browser's speech engine, so they cost no tokens. Each person has their own voice, pitch and speed. Code is not read out; the voice says it is on the board.
- **The microphone** is one button on your desk and one on the start form. It uses the browser's speech recognition, which works in Chrome and Edge. Where the browser has none, the button is not shown.

## Your data

- **Keys** stay on your computer, in `.env` or in `data/keys.json`. Both are ignored by git. The browser only sees a masked key, for example `nvapi-…x9Qe`.
- **Calls** go from the local server to NVIDIA or OpenRouter. The server listens only on `127.0.0.1` and refuses requests from other websites.
- **Lessons** are saved in this browser (`localStorage`). Use **Export lessons** to keep a copy or move them to another computer, and **Import lessons** to load one.
- **Study material** you add is sent to the model provider as text. The PDF file itself is read in the browser and stays there.

## Project map

```
server/                 the local API (Node, Hono)
  index.ts              routes: /api/chat (streamed), /api/roster, /api/keys, /api/refresh
  config.ts             ports and keys (.env, data/keys.json)
  catalog.ts            lists the free models of each provider
  ranking.ts            scores models and splits them into teacher and student lists
  router.ts             the fallback: rests failed models and moves to the next
  think.ts              removes <think> blocks from streamed replies
  providers/            NVIDIA, OpenRouter (one OpenAI-style client) and the mock
src/                    the web app (React, Vite)
  store.ts              the room: lessons, turns, quiet clock, saving
  class/turns.ts        who speaks next (pure functions)
  class/personas.ts     the four classmates
  lesson/prompts.ts     every prompt the class sends
  lesson/material.ts    passages and PDF reading
  speech/               browser voices and microphone
  components/           board, teacher, desks, avatars, side column, settings
tests/                  ranking, fallback and turn rules (Vitest)
docs/DESIGN.md          palette, type and motion rules
```

## Scripts

| Command | What it does |
|---|---|
| `npm run dev` | API and app with live reload |
| `npm run dev:mock` | The same, with practice models and no keys |
| `npm test` | Unit tests |
| `npm run typecheck` | TypeScript check |
| `npm run build` then `npm start` | One server for the built app |

## Limits

- The teacher and classmates can be wrong. Check important facts.
- Free models change and have daily limits. With few models left, classmates may fall back to the teacher's models.
- Code you paste is reviewed by reading it. It is not run.
- PDFs made of scanned images have no readable text.

## Earlier version

Up to commit `8636d45` this was one HTML file that ran as a Claude artifact on the viewer's Claude plan, with lesson history in a private GitHub repo. This version runs anywhere Node runs, on free models with your own keys. History moved to the browser with export and import, and voices and the microphone moved to the browser's own speech features.
