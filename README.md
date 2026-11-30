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
- Several saved lessons, kept in your browser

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
