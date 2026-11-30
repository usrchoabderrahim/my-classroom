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
- A microphone button to speak your answer, where the viewer supports it
- Under each message, the reported model and an estimate of the tokens
- A table of recent requests, with totals for the visit and the lesson
- Several saved lessons, kept in your browser

## About the token numbers

The artifact runtime does not report real token counts, so the app estimates them at about 4 characters per token. The estimate is rougher for languages other than English. It leaves out hidden platform text and any model thinking, so real use is higher.

For models, the app asks for the balanced tier for the teacher and for Haiku 5.5 for the classmates. It shows what the runtime reports back. For the teacher, that is the tier, not the exact model version.

## Limits

- The teacher and classmates can be wrong. Check important facts.
- Code you paste is reviewed by reading it. It is not run.
- Lessons are saved only in the browser you use.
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
| `ask`, `record`, `renderUsage` | Every request to Claude, and the token estimates |

## Edit it yourself

1. Open `classroom.html` in any code editor.
2. Make one small change, such as a color in `:root` or the text of a button. The dark theme colors are set separately, just below.
3. Open the file in a browser to check how it looks. The AI, voice and microphone do not work from a local file.
4. To use your change with the AI, publish the file as a Claude artifact. In Claude Code, ask it to publish `classroom.html`, and give it your artifact link if you want to keep the same one. The page needs the `sample`, `tts` and `dictation` capabilities.
5. Save your work with Git: `git add -A`, then `git commit -m "describe your change"`.

Good first exercises:

- Change a classmate's personality in `classmatePrompt`.
- Change how many parts a lesson can have in `makeLesson`.
- Add a third classmate.
