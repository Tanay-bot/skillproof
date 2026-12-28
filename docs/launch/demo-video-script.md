# 60-second demo video script

Format: 1920x1080, 30 fps. Screen recording of a terminal and the leaderboard
page. No voice needed: use on-screen text and captions. The 30-second GIF in
the README (`docs/assets/demo.gif`) is the silent, shorter sibling of this
video.

Record with a real run if you have a key (`--adapter claude-code`). If the
recording uses the offline simulator, keep the "Simulated run" line in frame
and say so in the caption. Do not cut the line out.

## Shot list

### 0:00-0:10 - The hook

- **Picture:** A terminal with a skill folder open: `SKILL.md` and a README
  that says "makes your agent 10x better at X". Then the text fades to a
  blank scorecard outline.
- **On-screen text:** "A skill is a claim." / "Who checks the claim?"
- **Caption (optional):** "1.45M skills listed. About 11,870 graded. Stars
  do not tell you what works."

### 0:10-0:25 - The command

- **Picture:** Terminal, dark ink background (same palette as the docs).
  Type: `npx @tanay-bot/skillproof check owner/skill`. Show the short
  progress lines: fetched, static scan (risk level), running N runs with
  the adapter.
- **On-screen text:** "One command. No sign-up."
- **Caption:** "It pulls the skill, scans it without running it, then runs
  real tasks without and with the skill."
- **Tip:** v0.1.0 is on npm as `@tanay-bot/skillproof`, so the command above
  works from any folder. To avoid network setup while recording, run
  `node dist/cli/index.js check owner/skill` from a clone and say "from
  source" in the caption.

### 0:25-0:45 - The scorecard

- **Picture:** The scorecard appears. Highlight each block as you talk in
  text: Impact line, CI, run count; Cost line; Risk line; Score and grade.
- **On-screen text:** "Impact: does the agent do better?" / "Cost: what does
  the gain take?" / "Risk: what can it touch?" / "Raw runs. Recompute it
  yourself."
- **Caption:** "If the 95% interval includes zero, the result is no clear
  effect. We say that."
- **Tip:** Zoom to 115-125% so the mono text is readable on a phone.

### 0:45-0:55 - The badge

- **Picture:** Cut to the result page at `/s/<owner>/<skill>`: badge, raw runs
  table, then the README line being pasted. Show the badge on a light and a
  dark background.
- **On-screen text:** "One line of markdown." / "The badge links to the raw
  runs and its date."
- **Caption:** "Every badge carries its date because a result is a snapshot."

### 0:55-1:00 - Call to action

- **Picture:** Leaderboard page with filters, then the terminal prompt.
- **On-screen text:** "Check your skill in 60 seconds." /
  `npx @tanay-bot/skillproof check owner/skill` /
  `https://github.com/Tanay-bot/skillproof`
- **Caption:** "Free and open source. v0.1."

## Narration-free option

Use only on-screen text and captions (same text as above). Add a quiet
captions track (`.srt`) with the caption lines. Keep music out or very low;
this is a tool demo, not an ad.

## Recording tips

- Terminal: 14-16 pt mono font, 110-120 columns, dark theme with the palette
  from `docs/DESIGN.md` (ink `#0B0F14`, green `#2BD68F`, text `#ECE7DA`).
- Hide desktop notifications, tabs and personal paths. Check the home folder
  does not show in the prompt.
- Record a real run, or keep the "Simulated run" notice visible. Never edit
  numbers in post.
- Use a 16:9 canvas. Add margins. Do not shake or zoom quickly.
- Export H.264 MP4, 1080p, under 20 MB. Upload the same file to X and
  YouTube. For YouTube, add the captions file.
- Show the real date, model name and run count from the output. If a viewer
  can see the numbers, they can recompute them.
- Before publishing, watch it once on a phone. If the scorecard text is not
  readable at phone size, zoom in more.
