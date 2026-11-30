# My Classroom

An AI classroom for any subject. A teacher plans a short lesson, teaches it one part at a time and checks your answers. Two AI classmates join in:

- **Ada**, a sharp student who points out details you may have missed.
- **Bo**, a curious student who asks simple questions and sometimes smart ones.

You can start from:

- a topic, such as data structures, Python or AI agents
- a PDF, book chapter or course notes
- your own project idea, to practise making engineering choices

## How it runs

The whole app is one file, `classroom.html`. It runs as a [Claude artifact](https://claude.ai). The AI features use the artifact runtime, which charges them to the signed-in viewer's Claude plan. There are no API keys in this project.

If you open the file directly from your computer, you can see the screen, but the teacher and classmates do not work.

## Features

- Lesson plan of 4 to 8 parts, built for your level
- Answer checks: "Got it", "Partly there" or "Not yet"
- PDF page selection, up to 30,000 characters per lesson
- Optional voice, where the viewer supports it
- Microphone buttons to speak your topic and your answers, where the viewer supports it
- Under each message, the reported model and an estimate of the tokens
- A table of recent requests, with totals for the visit and the lesson
- Lesson history saved in your own private GitHub repo
- "New question" and "Start this part over" buttons
- A Home button that stays at the top of the screen during a lesson

## Set up lesson history

1. Create a **private** GitHub repo named `my-classroom-history`, with a README so that it has a `main` branch. Keep it private: lesson files hold your answers and any study material you add.
2. In Claude, open Settings, then Connectors, and add a custom connector named exactly `GitHub` with the URL `https://api.githubcopilot.com/mcp/`. Sign in to GitHub when asked. See [Claude's connector guide](https://claude.com/docs/connectors/custom/remote-mcp).
3. Open the classroom, press **Load history from GitHub**, and allow it.

The page declares only three GitHub tools: `get_me`, `get_file_contents` and `create_or_update_file`. It cannot delete files. The connector itself can do much more when you use it in a normal Claude chat.

Each lesson is one JSON file in `lessons/`. Each save is one commit. If a lesson changed somewhere else since you opened it, the page saves your version as a copy. To remove a lesson, delete its file on GitHub.

The page does not check whether the history repo is private, so check that yourself.

## About the token numbers

The artifact runtime does not report real token counts, so the app estimates them at about 4 characters per token. The estimate is rougher for languages other than English. It leaves out hidden platform text and any model thinking, so real use is higher.

For models, the app asks for the balanced tier for the teacher and for Haiku 5.5 for the classmates. It shows what the runtime reports back. For the teacher, that is the tier, not the exact model version.

## Limits

- The teacher and classmates can be wrong. Check important facts.
- Code you paste is reviewed by reading it. It is not run.
- Lessons are saved only while the GitHub connector is working. Without it, they are lost when you reload or close the page.
- PDFs made of scanned images have no readable text.

## Code map

Everything is in `classroom.html`:

| Section | What it does |
|---|---|
| `<style>` | Colors, layout, light and dark themes |
| HTML under `<style>` | The start screen and the classroom screen |
| `render`, `renderDesk`, `messageNode` | Draw the screen from the saved data |
| `makeLesson`, `teachPart`, `grade` | The teacher's requests |
| `classmatePrompt`, `classmate` | Ada and Bo |
| `toPassages`, `readPages` | Long material and PDFs |
| `speak` | Voice |
| `setUpMic` | Microphone |
| `connectGitHub`, `saveOne`, `openFromGitHub` | Lesson history on GitHub |
| `newQuestion` | A fresh question for the current part |
| `ask`, `record`, `renderUsage` | Every request to Claude, and the token estimates |

## Edit it yourself

1. Open `classroom.html` in any code editor.
2. Make one small change, such as a color in `:root` or the text of a button. The dark theme colors are set separately, just below.
3. Open the file in a browser to check how it looks. The AI, voice and microphone do not work from a local file.
4. To use your change with the AI, publish the file as a Claude artifact. In Claude Code, ask it to publish `classroom.html`, and give it your artifact link if you want to keep the same one. The page needs the `sample`, `tts` and `dictation` capabilities, and the `mcp` capability for the three GitHub tools listed above.
5. Save your work with Git: `git add -A`, then `git commit -m "describe your change"`, then `git push`.

Good first exercises:

- Change a classmate's personality in `classmatePrompt`.
- Change how many parts a lesson can have in `makeLesson`.
- Add a third classmate.
