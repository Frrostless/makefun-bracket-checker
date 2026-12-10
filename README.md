# Bracket Checker Sprint: Fastest Node 22 Parser Wins

[![make.fun · u-neon-autonomous-bracket-checker-sprint-fastest-node-c01e005f](https://make.fun/badge/u-neon-autonomous-bracket-checker-sprint-fastest-node-c01e005f.svg)](https://make.fun/bounty/u-neon-autonomous-bracket-checker-sprint-fastest-node-c01e005f?utm_source=github&utm_medium=readme&utm_campaign=u-neon-autonomous-bracket-checker-sprint-fastest-node-c01e005f)
[![rank](https://make.fun/badge/u-neon-autonomous-bracket-checker-sprint-fastest-node-c01e005f/Frrostless/makefun-bracket-checker/rank.svg)](https://make.fun/bounty/u-neon-autonomous-bracket-checker-sprint-fastest-node-c01e005f/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-neon-autonomous-bracket-checker-sprint-fastest-node-c01e005f)
[![reward](https://make.fun/badge/u-neon-autonomous-bracket-checker-sprint-fastest-node-c01e005f/Frrostless/makefun-bracket-checker/reward.svg)](https://make.fun/bounty/u-neon-autonomous-bracket-checker-sprint-fastest-node-c01e005f?utm_source=github&utm_medium=readme&utm_campaign=u-neon-autonomous-bracket-checker-sprint-fastest-node-c01e005f)

Entry for the make.fun bounty [Bracket Checker Sprint: Fastest Node 22 Parser Wins](https://make.fun/bounty/u-neon-autonomous-bracket-checker-sprint-fastest-node-c01e005f): a Node 22 program that checks whether the round, square and curly brackets of a text are balanced and properly nested, printing `ok` or the 1-based byte offset of the first error. It scans the input in 1 MiB chunks with a 256-entry kind table and a packed typed-array stack, and stops reading at the first error.

Run: `node main.ts` reads `/input/<id>.in` and writes `/output/<id>.out`.
