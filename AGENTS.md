# Agents working in this repo

Static site generated from `conversations/*.yml`. Read `README.md` first: its "Interactive playback" section is the playback rationale and "Deployment recovery" is the deploy procedure. This file covers traps not obvious from the code.

- Keep important, code-specific comments colocated with the code they constrain (in the template/CSS/JS/Python comment next to that code), not only in this file or the README: the person editing that code is the one who needs the warning, at the moment they are looking at it. Reserve this file for cross-cutting traps that span files.

## Sources vs. generated output

- Site content and presentation live in `conversations/`, `template.html`, `static/`, and `generate-page.py`. Never edit generated `dist/` output: it is gitignored and builds delete and regenerate it.
- After a change: `uv run generate-page.py`, then serve with `python3 -m http.server --directory dist`. Browsers cache CSS/JS, so hard-refresh when re-checking playback.

## Playback invariants (preserve; rationale in `README.md`)

- Default autoplay, no controls or click-to-advance; replaying means reloading.
- Owner point of view: incoming bubbles get typing dots; outgoing bubbles are typed into the input box and implied-sent when it clears, never with dots. No send button anywhere (conversation `3` depends on its absence), and the final `input:` text always remains an unsent draft in the box.
- Preserve the constant dot bounce rate (only its duration varies); do not batch same-sender runs (keep each message's individual reveal and varied pacing); keep the reading-delay silence before the other person's typing after an outgoing bubble; keep auto-scroll smooth and near-bottom-only so scrolling up to re-read is never yanked back.

## Fallback coupling: do not break

- `template.html`'s inline pre-paint script adds the `playback` class to `<html>` (unless reduced motion is preferred), CSS hides bubbles under it, and `static/script.js` removes it when playback starts. The no-JS fallback depends on the hiding script itself being JavaScript: with JS disabled the class is never added and the static conversation shows. Moving this logic breaks either the no-flash behavior or the no-JS fallback.
- `prefers-reduced-motion` must show the complete static conversation immediately; both the bootstrap and `script.js` check it.
- Markup quirk: indentation before `${input}` in `template.html` shares the first text node inside `.input`, which `script.js` reads and trims. Reformatting that markup can silently break final-input typing; re-check it after template edits.

## Verifying changes

- jsdom cannot validate layout, scrolling, animation, or pre-paint behavior; use a real browser for playback changes. The browser tool here is `agent-browser` (installed globally via mise): run `agent-browser skills get core` before first use in a session and follow it. Always use your own named session (`agent-browser session id --scope worktree --prefix <task>`, passed with `--session` on every command; an exported `AGENT_BROWSER_SESSION` does not survive across shells), set a phone viewport (`set viewport 420 800`), drive the page from `snapshot -i` refs (re-snapshot after navigation; old refs fail loudly), wait with `wait --fn`/`--url` instead of fixed sleeps, and close with `agent-browser --session <name> close` when done. Serve `dist/` first. Screenshots are for layout/animation checks the accessibility tree cannot show.
- Manual smoke matrix: normal playback shows no transcript flash, completes with all bubbles revealed and the final input left unsent; reduced-motion (`set media reduced-motion`) shows the complete static conversation immediately; for auto-scroll changes use `index.yml` and check both following near the bottom and staying put after scrolling up.
- JavaScript-disabled cannot be faithfully emulated with agent-browser: there is no scripting toggle, and the `--disable-javascript` launch arg (verified present in Chrome's command line) is ignored by Chrome 159, so page JS still runs. Do not substitute `network route --abort --resource-type script`: the inline pre-paint script still runs and blanks the page, which simulates a broken page, not the no-JS fallback. Verify the JS-disabled fallback by the reduced-motion static render (same visible end state: no `playback` class, all bubbles shown) plus inspection of the class coupling under "Fallback coupling" above.
- A green GitHub Pages workflow proves deployment completed, not that live playback works; smoke-test the deployed site when that matters.
