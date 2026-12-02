# Design

The screen is a small classroom seen from the back row: a chalkboard at the front, the teacher beside it, classmates at their desks, and your own desk closest to you. Your desk is where you write.

## Palette

| Name | Light | Dark | Used for |
|---|---|---|---|
| Board | `#23403A` | `#1B332E` | The chalkboard |
| Chalk | `#EEF0E8` | `#E6E9E0` | Writing on the board |
| Wall | `#D9E2DD` | `#151B19` | The page ground |
| Oak | `#B98552` | `#7C5734` | Desks |
| Ink | `#18211E` | `#E8ECE9` | Text off the board |
| Chalk yellow | `#E9C04A` | `#E9C04A` | Whose turn it is, and the main button. Nowhere else. |

Each person also has one shirt colour, so you can tell who spoke at a glance in the conversation list: teacher blue `#2F5E8C`, Ada teal `#13786A`, Bo orange `#C9622A`, Cy berry `#A2345C`, Dee green `#4F7D2B`, you navy `#26324F`.

## Type

- **Atkinson Hyperlegible** for everything you read. It was drawn for low-vision readers, which suits a tool for learning.
- **Kalam** only on the board, for part titles and the question you have to answer. It looks written in chalk.

## Motion

Motion only shows state: a mouth moves while that person's voice is playing or their words are arriving, and the next classmate's desk counts down before they ask. Nothing loops on its own. With reduced motion turned on, the mouths stay still.

## Rules

- Chalk yellow marks the speaker and the one main action. No other accent.
- One radius scale: 4px for controls, 10px for desks and the board frame.
- No shadows except the board's frame, which sits on the wall.
