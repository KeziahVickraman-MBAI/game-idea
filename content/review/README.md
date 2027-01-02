# Drafts waiting for a person

Nothing here is used by the game. Every line has a status: `draft`, or `rejected` if someone said no.

Run this in a terminal. It shows one draft at a time, and you press a key:

```
npm run review               # everything
npm run review -- charades   # or match, hide, bluff, deep
```

**y** puts it in the game, **n** rejects it, **s** leaves it for later and **q** stops. Your choices are saved as you go. Afterwards run `npm test` and commit the `content` folder.

To change the wording first, edit the line in this folder.

On 2 January 2027:

| | In the game | Waiting | Target |
| --- | --- | --- | --- |
| Charades words | 10 | 295 | 300 |
| Deep questions, each level | 5 | 55 | 60 |
| Sameish Match | 12 | 48 | 60 |
| Sameish Hide | 10 | 20 | 30 |
| Sameish Bluff | 10 | 30 | 40 |

## What to look for

- **Everything** should suit a 13 year old sitting with their parents. Nothing about sex, self-harm, abuse, trauma, drinking games, religion, politics or anyone's body.
- **Charades:** can you act it without talking? Say no to film, TV, song and brand names. A word pack such as Animals appears in the game once it has 15 approved words.
- **Deep:** level 1 must be safe between strangers. Be strictest with level 3: would you be glad to be asked it?
- **Match drafts** list likely answers with other wordings that should count as the same. Wrong ones change scores, so check them. Bots also pick from these.
- **Hide drafts:** check the lists for facts. The long ones matter most, because big groups need them.
