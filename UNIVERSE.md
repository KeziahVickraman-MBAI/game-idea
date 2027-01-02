# Party universe: build spec v2

Grows the existing Sameish app into one place for a whole night of games. Sameish stays as the first game. Keep the current stack, room system, look and tests, and extend them. `BUILD.md` still applies to Sameish, privacy and ads unless this file says otherwise.

**Working title:** Roomful. Keep the name in one config file. A person must check for clashes before launch.

## 1. The idea

Most party apps are a menu of games. This one is a host. You say who's in the room and what the mood is, and it runs the night.

**Promise:** one link, everyone in, no arguing about what to play next.

## 2. The night

### Setup (under 30 seconds)

1. Host starts a room. People join by link, code or QR, as they do now.
2. **Who's here?** New people, friends, close friends, couple, family, coworkers.
3. **What's the mood?** Loud, clever, deep, or surprise us.
4. **How long?** 15, 30 or 45 minutes.
5. The app shows the line-up. The host can swap or remove any game, or ignore it and pick one game.

### Shape

Every night follows warm up, peak, wind down.

| Who | Warm up | Peak | Wind down |
| --- | --- | --- | --- |
| New people | Sameish | Charades, Crack It | Deep, level 1 only |
| Friends | Charades | Sameish, Crack It | Deep, levels 1 to 2 |
| Close friends | Sameish | Charades | Deep, levels 1 to 3 |
| Couple | Crack It | Charades | Deep, levels 1 to 3 |
| Family | Charades | Crack It, Sameish | Deep, level 1 |
| Coworkers | Sameish | Crack It, Charades | Deep, level 1 |

- Mood shifts the balance: loud adds Charades, clever adds Sameish and Crack It, deep gives Deep more time.
- Never offer a game the current group size can't play.
- Between games, show a short bridge screen with what's next, "Skip", and "Call it a night".
- The night has an end. Nothing starts by itself after it.

### Scoring

Each game keeps its own scores. Do not add them into one total: Deep has no score and Crack It is played as a team. The recap celebrates moments, not a single winner.

## 3. Launch games

### Sameish (exists, 3 to 8 players)

Works as now. In a night, use a 4-round version: Match, Hide, Bluff, Match. Keep the 7-round version for solo launch.

### Charades (2 to 8 players)

- **Act it:** the actor's phone shows a word and everyone else guesses aloud.
- **Heads up:** the guesser holds their phone facing out and everyone else gives clues. Use a rotated, very large word.
- Turns last 45 seconds. Big "Got it" and "Pass" buttons. Everyone gets one turn per game.
- Offer two teams at 4 or more players. Otherwise the group chases a shared target.
- Tilt controls are optional. Ask for motion access only when chosen, and always keep the buttons.
- Other phones show the timer and score, never the word. In Heads up, the guesser must not see the word afterwards until the turn ends.
- Packs: everyday actions, animals, places, jobs, feelings, impossible things. Use no film, TV, song or brand names.

### Deep (2 to 8 players)

Conversation with just enough game to get people talking.

- One person is in the spotlight and sees a question with three choices: **Answer**, **Swap**, **Pass**. Passing is instant, private in tone and never commented on.
- **Guess first** (friends and closer): others quickly type what they think the person will say, then the person answers aloud, then the guesses appear.
- No timer and no points. The spotlight person taps when done. Each person gets one turn per round.
- **Level 1** is light and safe with strangers. **Level 2** is personal. **Level 3** is for people who know each other well.
- Moving up a level needs everyone to tap yes privately. If anyone says no, the app simply says "Staying here" and never shows who or how many.
- Nothing said aloud is recorded. Typed guesses are deleted when the game ends.

### Crack It (2 to 8 players, cooperative)

Everyone has different clues and nobody can solve it alone. You have to talk.

- The group must put 5 to 7 coloured objects in the right order. Each phone shows only that player's clues, such as "Red is somewhere left of blue".
- Any player can move objects on a shared board that updates live. Submitting needs everyone to tap ready.
- Three puzzles, rising in difficulty, 2 to 4 minutes each. Two wrong submissions allowed.
- Use shape and label as well as colour.
- **The generator must prove each puzzle is fair** with a solver: exactly one solution with all clues, and more than one solution if any single player's clues are removed.
- If someone leaves, share their clues among the others.

## 4. What makes it a universe

### Callbacks

The night remembers small moments and brings them back.

- Sameish and Charades results can be reused: "Who matched with Ana twice?"
- In Deep, after an answer, the speaker may tap **"Use this later"** and type a few words. It is off by default and only the speaker sees the choice.
- Later, a bonus question can use it. The speaker can withdraw it at any time.
- Delete callbacks when the night ends.

### Recap

A final card with group highlights, such as the pair most in sync, the best Charades run and whether you cracked all three. Never include Deep answers or who passed. "Copy" and "Save image" buttons where the browser allows them.

## 5. Platform

Build one shared shell so that new games are cheap to add. Each game is a module that declares:

- id, name, minimum and maximum players, expected minutes, moods, suitable groups
- server state machine, allowed messages and who may send them
- a private view per player, so secrets never reach the wrong phone
- what happens on join, leave, reconnect and host change
- optional highlights and callbacks for the recap

Move Sameish onto this first without changing how it plays. All its tests must still pass. Existing room links, the daily and the archive must keep working.

Home page: lead with "Start a night", then "Pick one game", then the daily.

## 6. Content

Ship only reviewed content. Drafts go in `content/review/` with a status, and a person approves them. Targets for launch: 300 Charades words, 60 Deep questions per level, and the Sameish targets from `BUILD.md`.

**Deep starters, level 1**
1. What's something small that made your week better?
2. What could you talk about for an hour with no preparation?
3. What's a place you'd go back to tomorrow?
4. What were you obsessed with at age ten?
5. What's an opinion you hold far too strongly?

**Level 2**
1. What's something people often get wrong about you?
2. When did you last change your mind about something that mattered?
3. Whose approval do you still want?
4. What are you quietly proud of?
5. What do you wish you'd started earlier?

**Level 3**
1. What's something you find hard to ask for?
2. What have you forgiven that you never mentioned?
3. What do you hope we'd say about you when you're not here?
4. What part of your life feels unfinished?
5. What's something you've wanted to tell someone in this room?

**Charades starters:** parallel parking, a cat ignoring you, assembling furniture, a slow wifi day, walking into a spider web, trying not to sneeze, a very proud penguin, looking for your glasses, a haunted vending machine, the last person at a party.

Avoid prompts about sex, self-harm, abuse, trauma, drinking games, religion, politics or anyone's body. The whole product should suit ages 13 and up.

## 7. Look

Keep Sameish's chunky lettering and flat, loud colour. Give each game its own colour and a simple shape character, so the set feels like one family. Deep is calmer: fewer colours, slower motion, no sound effects. The shared shell never changes.

## 8. Fix first

- Home says 3 to 8 players, while How to play mentions starting with one or two. Make the rules, copy and behaviour agree.
- Test typing with the on-screen keyboard at small heights.
- Add enough reviewed prompts that a group doesn't see repeats within three games.

## 9. Milestones

1. **U1:** fixes above, shared shell, Sameish moved onto it, all old tests green.
2. **U2:** Charades.
3. **U3:** Crack It, with the solver tested on at least 1,000 generated puzzles per player count.
4. **U4:** Deep, including private level voting.
5. **U5:** night builder, bridge screens, callbacks, recap, new home page.
6. **U6:** full audit, polish and content review files.

**Human gate:** three groups play a full night. Watch for the moment people stop looking at their phones and look at each other. If a game never causes that, fix or cut it.

## 10. Later, not now

Trivia about the room, 30-second debates on random topics, packs made by users, big-screen mode, accounts, native apps, playing with strangers online. Meeting strangers online needs moderation and safety work of its own, so this version is for people already together.
