# inthespacebetweenyouand.me

Edit a conversation in `conversations/`, then push to `main`: CI builds and deploys the site.

## Generating new pages

Dependencies are managed with [uv](https://docs.astral.sh/uv/): they are declared in `pyproject.toml` and pinned in `uv.lock` (PyYAML is currently the only one).

Build every conversation in `conversations/` into `dist/` (`index.yml` becomes `dist/index.html`, `1.yml` becomes `dist/1/index.html`, and so on), copying assets and hand-made pages from `static/` through untouched. `uv run` syncs the locked environment automatically:

```bash
uv run generate-page.py
```

To render a single conversation to stdout (or to a file with `--output`):

```bash
uv run generate-page.py conversations/index.yml
uv run generate-page.py conversations/index.yml --output dist/output.html
```

To set up the environment explicitly, or after changing dependencies (`uv add <pkg>` / `uv remove <pkg>` updates `pyproject.toml` and `uv.lock`):

```bash
uv sync
```

## Interactive playback: goals and decisions

Conversations play back as an unfolding phone conversation by default on every page; no URL parameter is required (an existing `?play=1` link keeps working, the parameter is ignored). Playback is implemented in `static/script.js` / `static/style.css` against the bubbles already in the generated HTML; the YAML format and `generate-page.py` are unchanged. The decisions below are the goals future changes should preserve unless deliberately revisited.

### Goals

- Playback should feel like witnessing a real conversation unfold on the phone owner's screen, in real time, not like a slideshow or a media player.
- Sent messages and unsent drafts must be visually distinguishable: what leaves the input box becomes a bubble; what stays in the box was never sent.
- Timing should read as human: nobody types at a constant rate, sends follow-ups instantly, or starts replying before reading.
- Playback is the only mode for readers who can run it. The fully static, all-at-once page remains only as the fallback for `prefers-reduced-motion` and for JavaScript disabled (see Fallbacks below).

### Point of view and the input box

- The reader is the phone owner. Incoming bubbles (left) are the other person; outgoing bubbles (right) are the owner.
- Incoming bubbles are preceded by a typing indicator (`● ● ●` on their side): that is a signal the owner receives about the other person.
- Outgoing bubbles never get a typing indicator. Instead the text is typed character by character into the input box at the bottom, pauses briefly, the box clears, and the bubble appears on the right. The typing indicator is never shown for your own messages because you are the one typing.
- There is no send button anywhere, and sending is implied by the box clearing. This is deliberate: the missing button is part of the story of conversation `3` (`mistakes`), and `1`/`3` end on drafts stuck in the box. Adding a button would change those stories.
- The final `input:` text of every conversation is always typed into the box at the end and left there, never sent and never turned into a bubble. In all current stories that last text is an unsent reply or thought, and playback keeps that distinction legible.

### Timing: natural, varied, per message

- Every bubble is typed individually, including consecutive bubbles from the same sender (a YAML list under one role). Nobody sends a follow-up instantly; each bubble is a separate act of typing.
- Typing pace varies per message and within a message. Incoming indicator duration scales with text length at a per-message pace plus a randomized thinking base. Input-box typing uses a per-message pace with faster bursts inside words, pauses at word boundaries, longer pauses after punctuation, and occasional mid-message hesitations. A single uniform per-keystroke jitter reads as robotic noise; bursty, word-shaped timing reads as typing.
- The typing indicator's bounce rate is constant (see `typingBounce` in `static/style.css`). Only how long the indicator shows varies, never how fast the dots bounce.
- After the owner finishes typing an outgoing message in the box, there is a short decision beat (250-500ms) before the box clears and the bubble lands.
- A small randomized beat (150-350ms) separates bubbles in general.
- Reading delay: when the other person replies to an outgoing bubble, their typing indicator does not appear immediately. There is a silent interval first (no dots, nothing happening), scaled to the owner's last message: a reaction beat plus reading time per character. They need time to read before they can start typing. This applies only to owner-to-other switches: from the owner's point of view, incoming bubbles are read as they land, so no symmetric delay is modelled. Same-sender runs have no reading delay.
- Playback starts after a short randomized delay, and the final `input:` text is typed after its own randomized pause, so the draft's appearance is not mechanical either.
- All timing constants live in `typingDuration()`, `readingDelay()`, and `typeIntoInput()` in `static/script.js`; tune there, not in the bounce animation.

### Controls and scrolling

- Autoplay only: no pause, restart, progress, speed controls, scrubbing, or click-to-advance, by design. The feature is a story being told, not a media player, and controls would clutter that. Replaying means reloading the page.
- Auto-scroll is smooth (`behavior: "smooth"`), never an instant jump. Once a long conversation (especially `index.yml`, the three-word story) overflows the window, instant jumps on every new bubble/indicator are jarring; the new content should glide into view.
- Auto-scroll only follows while the viewer is already near the bottom (within 180px). If someone scrolls up to re-read, playback must not yank them back down when the next bubble arrives; the existing scroll-to-latest button returns them.
- The transcript is anchored to the bottom of the message window in every mode (playback, reduced-motion, and no-JS): the newest bubble always lands just above the input box, so viewers watching outgoing text type into the box do not have to look up to a top-anchored transcript and back down. When a conversation overflows the window this changes nothing visible; it only moves the empty space above the first bubble instead of below the last one.
- Before a conversation overflows, each insertion shifts already-visible bubbles up by the inserted height, and there is no scroll range for smooth scrolling to animate. Playback therefore keeps native smooth scrolling as the only insertion animator in both regimes: for the duration of playback `static/script.js` pads the top of the message window by one viewport (a spacer), so scroll range always exists and each insertion grows the range by its own height for the smooth scroll to glide through. A scroll floor keeps the spacer itself unreachable (pre-overflow the viewer cannot scroll up, as before; post-overflow scrolling stops at the first bubble), the scrollbar is hidden and pointer scrolling is disabled while the spacer is present, and at the end of playback the spacer is removed and distance-from-bottom preserved, restoring the static bottom-anchored geometry.

### Navigation between conversations

- Every page carries a thin app bar at the top of the phone frame with a single hamburger button. It is the only site chrome on the page: no persistent list of links, because the list would grow with every new conversation and would read as a website index rather than part of the phone.
- The button opens a drawer that slides in from the left over the conversation (messages dimmed behind a scrim), in the style of a native messaging app's menu pane. Rows are 52px, title-only (YAML has no preview text to show), and the drawer scrolls if the list outgrows the screen.
- `generate-page.py` builds the drawer from every file in `conversations/`, so adding a YAML file adds a row automatically. Order is the root story (`index.yml`) first, then the rest in natural sort order (2 before 10). The current conversation is shown as a non-link row marked with `aria-current="page"` and a red edge bar (the incoming-bubble colour, reused as the site's one accent).
- The drawer toggle is a native `<details>` element, so opening it and navigating work with JavaScript disabled. `script.js` only layers on what `<details>` cannot do: tap the scrim to close, and Esc to close with focus returned to the button. With JavaScript disabled the scrim tap does nothing; the hamburger toggles it closed again.
- Opening the drawer does not pause playback (there is deliberately no pause anywhere in this design); selecting a conversation navigates and the new page's playback starts from the top, like any reload.

### Fallbacks and known limitations

- `prefers-reduced-motion`: playback is disabled entirely and the static page is shown immediately.
- A small pre-paint script in `template.html` hides bubbles before first paint (unless reduced motion is preferred) so the full transcript never flashes before playback starts; `script.js` removes that class as soon as it takes over. Because the hiding is done by that inline script, JavaScript-disabled readers never hide anything and get the full static conversation.
- Screen readers: the typing dots are `aria-hidden`, but newly revealed bubbles are not announced. Per-bubble announcements are a known gap.
- Playback timing is derived from role, order, and text length only. There is no per-conversation timing data in YAML and no generator support for it; that was deliberately kept out of scope.

## Deployment recovery

The deploy workflow has separate `build` and `deploy` jobs. If a run fails in the `deploy` job (for example, "No artifacts named github-pages were found"), re-run **failed jobs only**. Never "Re-run all jobs" for a run whose build job already uploaded its artifact: that uploads a second artifact with the same name into the same run, which `deploy-pages` rejects. If in doubt, start a fresh run with **Run workflow** or a new push.
