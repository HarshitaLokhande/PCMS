# How We Build PCMS (read this first)

This file explains the working method in simple words. Any AI assistant that reads it, plus the documents in `docs/`, can help with the project.

---

## 1. Who does what

| Who | Does |
| --- | --- |
| **You** | Open the project, paste prompts into Cursor, accept the changes, run the app and the tests, check the results, and make the git commits from VS Code. |
| **Cursor** | Writes and edits the code in your folder. It follows `AGENTS.md` and the files in `docs/`. |
| **Claude (or another AI)** | Plans each day, writes the prompts, tells you what to check, reviews important code you paste, explains errors, and writes the commit messages. It cannot see your folder, so you paste code or errors when asked. |

Cursor writes code. **You** are the one who runs and checks it. Do not trust "all tests pass" from Cursor until you have run the test command yourself and seen it.

---

## 2. One-time setup (before Day 1)

1. Node.js installed. In a terminal run `node -v`. It should show 18 or higher (20 or 22 is best).
2. Git set up with your GitHub details (run once):
   ```
   git config --global user.name "Your Name"
   git config --global user.email "your-github-email@example.com"
   ```
3. The project folder `PCMS` has `client/`, `server/`, `docs/` and `AGENTS.md`. The folder `server/src/` has `controllers`, `middleware`, `models`, `routes` and `services`.
4. A MongoDB Atlas account (free). The exact steps are in the Day 1 package.
5. Cursor installed. **Open the `PCMS` root folder in Cursor** (File, Open Folder), not only `server`.

---

## 3. How to use Cursor (simple)

1. Open the chat panel in Cursor (shortcut Ctrl+L, or the chat icon). Choose **Agent** mode in the box at the bottom of the chat. If your screen looks different, ask for help and describe what you see.
2. Start a **new chat for every task**. Long chats make Cursor forget and make mistakes.
3. Paste one prompt. Press Enter. Cursor shows the files it wants to create or change.
4. Read the list of files. If it only touches the files you expected, click **Accept** (or **Keep**) for them. If it wants to delete or rewrite `docs/` or `AGENTS.md`, click **Reject**.
5. If Cursor asks to run a terminal command (for example `npm install`), you may allow it. Read the command first. Do not allow anything that deletes folders.
6. Run the check steps given in the prompt's "Check" box, using the terminal in VS Code or Cursor.
7. If something is wrong, do **not** keep asking Cursor to fix random things. Copy the exact error and the file name, and ask the planning AI (see section 8).

**Prompt rules:** one prompt does one small task. A prompt always names the `docs/` files to follow, using `@docs/filename.md`. Type `@` in the chat and pick the file from the list, so Cursor attaches it.

---

## 4. How testing works

- Tests are written by Cursor, because each prompt asks for them. **You run them.**
- In the terminal, from the `server` folder: `npm test`. A good result shows `PASS` for every file and `0 failed`.
- Tests use a **temporary in-memory database**, never your real Atlas database. The first run downloads a small MongoDB program and can take a minute. That is normal.
- After each prompt, the prompt has a **Check** box. Do the check before the next prompt. If a check fails, stop and fix it before moving on. A bug found now costs minutes. The same bug found on Day 11 costs hours.
- The full test list per day is in `docs/testing_roadmap.md`.

---

## 5. Database: how it is created and connected

- **You create the database server once**, on MongoDB Atlas (free tier). Then you copy its connection string into `server/.env` as `MONGODB_URI`. Cursor never sees `.env`. Do not paste real passwords into prompts.
- **Collections are created automatically.** Mongoose creates a collection the first time the app saves a document, and it creates the indexes when the app starts. Nobody creates collections by hand.
- **The connection is made when the server starts.** Cursor writes a `connectDB()` function. When you run `npm run dev` in `server`, you should see a line like `MongoDB connected`. If you see a connection error, see section 8.
- **Demo data** comes from a seed script: `npm run seed` in `server`. It fills the database with the demo users, programmes and drives. You can run it again to reset the demo data.
- **Two databases:** the real one on Atlas (for running the app) and the temporary one used by tests. They never mix.

---

## 6. Git: when to commit and what to type

Commit from VS Code (or its terminal) **after each prompt whose check passed**, and always at the end of the day. Small commits are safer.

In the terminal at the `PCMS` root:

```
git status
git add .
git commit -m "feat: short message"
git push
```

- Always run `git status` first. **`.env` must not appear in the list.** If it does, stop and ask for help before adding anything.
- First push only: `git push -u origin main`. After that, `git push` is enough.
- If the push is rejected: run `git pull --rebase`, then `git push`.
- Message starts: `feat:` for new work, `fix:` for a bug fix, `test:` for tests, `docs:` for documents.
- Never commit secrets, `node_modules/`, or build folders. The `.gitignore` handles this, but check `git status`.

---

## 7. The user interface without a designer

We do not need designs. We use a simple, consistent style, and we polish it at the end.

- **Tools:** React with Vite, Tailwind CSS, and a small set of our own shared components (Button, Input, Select, Card, Table, Badge, Modal) built once on Day 2. Every page must use these components, so all pages look the same.
- **Layout:** a left sidebar with a menu that depends on the role, a top bar with the user's name and a logout button, and a content area.
- **Colors:** one main color (blue), grey backgrounds, white cards. Status badges: green for good or final states, amber for waiting or review, red for rejected or blocked, grey for neutral.
- **Every screen has:** a title, a loading state, an empty state ("Nothing here yet"), and a clear error message.
- **Phone use:** the student screens and the volunteer queue screen must work on a phone.
- **Polish:** if the project is on schedule, one of the two spare days is used for UI polish. Until then the UI stays simple and tidy.

---

## 8. If something breaks

1. Copy the **exact error text** from the terminal or the browser console.
2. Note which prompt or step you were on.
3. Ask the planning AI: paste the error, the file name, and the file content if asked.
4. Do not try several fixes at once. Change one thing, run the check again.
5. If a Cursor change made things worse, use Cursor's **Restore checkpoint** or `git restore <file>` (or ask before running it) to go back, then try again.

Common problems:
- **MongoDB connection error:** the `MONGODB_URI` is wrong, the database password has a special character that needs encoding, or Atlas Network Access does not allow your address. The Day 1 package shows the settings.
- **Port already in use:** another copy of the server is still running. Close the old terminal, or change `PORT` in `.env`.
- **A test fails after a new prompt:** read the failing test name. It names the rule that broke.

---

## 9. Starting a fresh chat or using another AI

If this chat becomes too long or you hit a limit, open a new chat and send:

> I am building a MERN project called PCMS (placement cell management). I am attaching the project documents. Read `WORKFLOW.md` first, then the other files. We follow the day-by-day plan in `building_plan.md`. I am on Day __, task __. Here is my problem: ...

Attach: `WORKFLOW.md`, `AGENTS.md`, `building_plan.md`, `synopsis.md`, `srs.md`, `state_sequence.md`, `data_model.md`, `architecture.md`, `testing_roadmap.md`, `progress.md`, and the Day package you are working on. Also paste any error text.

---

## 10. What every Day package contains

When you say "lets begin Day N", you get one message with these parts:

1. **Context card:** a short summary you can paste to any AI (what is done, what today is, the rules that matter).
2. **Before you start:** things only you can do (accounts, settings, installs).
3. **What the planning AI does today** (not Cursor): the design decisions, reviews and documents for the day.
4. **Cursor prompts, in order.** Each prompt is followed by a **Check** box (what to run, what you should see) and a **Commit** line (when to commit and the exact message).
5. **Database notes** for the day (what gets created and when it is connected).
6. **UI notes** for the day.
7. **Day end:** the full list of "done when" items, the final commit, and the text to add to `progress.md`.
8. **If you get stuck:** what to paste to another AI.

---

## 11. Rules that never change

- One prompt, one small task, one new chat.
- Run the check after every prompt. Do not skip it.
- Never edit files in `docs/` in Cursor. Changes to documents are made by you with the planning AI and noted in `decisions.md`.
- Never put real secrets in prompts, `docs/` or any committed file.
- If you are unsure, ask before accepting.
