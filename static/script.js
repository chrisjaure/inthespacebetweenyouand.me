const messageWindow = document.querySelector(".message-window");
const scrollToLatest = document.querySelector("#scroll-to-latest");

const prefersReducedMotion = window.matchMedia(
  "(prefers-reduced-motion: reduce)"
).matches;

function updateScrollToLatest() {
  const scrollBottom = messageWindow.scrollTop + messageWindow.clientHeight;
  const isNearBottom =
    messageWindow.scrollHeight <= scrollBottom + window.innerHeight / 1.5;
  const hasOverflow =
    messageWindow.scrollHeight > messageWindow.clientHeight;

  scrollToLatest.style.display = hasOverflow ? "block" : "none";
  scrollToLatest.classList.toggle("hidden", isNearBottom);
}

// Content height changes after first paint (webfont swap, viewport resize),
// so re-check then instead of only once at script run.
updateScrollToLatest();
document.fonts?.ready.then(updateScrollToLatest);
window.addEventListener("load", updateScrollToLatest);
window.addEventListener("resize", updateScrollToLatest);
messageWindow.addEventListener("scroll", updateScrollToLatest, {
  passive: true,
});

scrollToLatest.addEventListener("click", () => {
  Array.from(document.querySelectorAll(".message"))
    .pop()
    ?.scrollIntoView({
      behavior: prefersReducedMotion ? "instant" : "smooth",
      block: "end",
    });
});

// --- Conversation drawer -----------------------------------------------------
// The drawer itself is a native <details> (see template.html), so it opens
// and navigates with JavaScript disabled. This layer only adds the
// native-app behaviors details cannot do alone: tap the scrim to close,
// and Esc to close with focus returned to the hamburger.
const conversationMenu = document.querySelector("#conversation-menu");
const menuButton = conversationMenu?.querySelector(".menu-button");

if (conversationMenu && menuButton) {
  conversationMenu.addEventListener("toggle", () => {
    menuButton.setAttribute(
      "aria-label",
      conversationMenu.open ? "Close conversations" : "Open conversations",
    );
  });
  conversationMenu
    .querySelector(".drawer-scrim")
    ?.addEventListener("click", () => {
      conversationMenu.open = false;
    });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && conversationMenu.open) {
      conversationMenu.open = false;
      menuButton.focus();
    }
  });
}

// --- Interactive playback (the default mode) -------------------------------
// Bubbles are revealed turn by turn as a conversation unfolding on the
// phone owner's screen. With prefers-reduced-motion the page stays
// fully static; with JavaScript disabled it also stays static (the
// pre-paint hiding script in template.html never runs).
// Autoplay only: no controls and no click-to-advance. Incoming bubbles
// are preceded by a typing indicator (the other person typing).
// Outgoing bubbles are typed into the input box character by character,
// then the box clears as the bubble appears (the phone owner sending).
// Every bubble, including same-sender runs, gets its own full typing
// beat with randomized duration. The final input text is typed into
// the box and never sent: it stays there, unsent.
if (!prefersReducedMotion) {
  document.documentElement.classList.remove("playback");
  const inputEl = document.querySelector(".input");
  const inputTextNode = Array.from(inputEl.childNodes).find(
    (node) => node.nodeType === Node.TEXT_NODE,
  );
  // Trim template indentation whitespace sharing this text node.
  const finalInputText = inputTextNode ? inputTextNode.nodeValue.trim() : "";

  const groups = Array.from(
    messageWindow.querySelectorAll(".incoming, .outgoing"),
  ).map((el) => ({
    el,
    role: el.classList.contains("incoming") ? "incoming" : "outgoing",
    bubbles: Array.from(el.querySelectorAll(".message")),
  }));
  let typingEl = null;

  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const jitter = (min, max) => min + Math.random() * (max - min);

  // Incoming typing-indicator time. Each message gets its own pace
  // (50-105ms per character, plus a randomized thinking base), so some
  // replies are dashed off and some are laboured.
  function typingDuration(text) {
    const ms = jitter(200, 500) + text.length * jitter(45, 90);
    return Math.min(3400, Math.max(750, ms));
  }

  // Time for the other person to read the owner's last bubble and
  // react before their typing indicator appears: a reaction beat plus
  // reading time scaled by length.
  function readingDelay(text) {
    const ms = jitter(250, 650) + text.length * jitter(8, 18);
    return Math.min(2000, Math.max(400, ms));
  }

  // Type text into the input box the way people actually type: a
  // per-message pace, bursts within words, pauses at word boundaries
  // and after punctuation, and the occasional hesitation mid-message.
  async function typeIntoInput(text) {
    if (!inputTextNode) return;
    const pace = jitter(48, 115); // this message's own speed
    for (const ch of text) {
      inputTextNode.nodeValue += ch;
      let delay = pace * jitter(0.6, 1.45);
      if (ch === " ") delay += jitter(40, 160);
      else if (".,?!…".includes(ch)) delay += jitter(150, 400);
      else if (Math.random() < 0.025) delay += jitter(200, 600);
      await sleep(delay);
    }
  }

  // One "following" definition for auto-scroll and spacer resync,
  // so the two cannot drift apart.
  const NEAR_BOTTOM_PX = 180;

  function scrollToBottom() {
    // Glide to the newest content instead of jumping: an instant
    // scrollTop assignment makes each typing indicator and bubble
    // teleport into view once the window overflows. Only follow the
    // conversation while the viewer is already near the bottom; if
    // they have scrolled up to re-read, leave them there (the
    // scroll-to-latest button brings them back).
    const distanceFromBottom =
      messageWindow.scrollHeight -
      (messageWindow.scrollTop + messageWindow.clientHeight);
    if (distanceFromBottom > NEAR_BOTTOM_PX) return;
    messageWindow.scrollTo({
      top: messageWindow.scrollHeight,
      behavior: "smooth",
    });
    updateScrollToLatest();
  }

  // Playback-only spacer: bottom anchoring shifts content up by each
  // insertion's height, but pre-overflow there is no scroll range for
  // smooth scrolling to animate. A viewport-tall in-flow spacer at the
  // top of the content creates that range for the whole playback, so
  // native smooth scrolling is the only insertion animator throughout.
  // It must be a child element, not padding on the window: padding sets
  // a floor on the flex item's border-box size and pushes the input out
  // of the frame (min-height: 0 in style.css lets the window flex to
  // its normal size regardless). A scroll floor keeps the spacer
  // unreachable; the clamp only stops decreases, which only user
  // scrolls produce, so it never fights a programmatic smooth scroll.
  // As first child the spacer takes the CSS margin-top:auto anchor
  // (0 when overflowing); removing it at teardown restores the static
  // bottom-anchored geometry, with scrollTop preserving distance from
  // the bottom.
  let spacerEl = null;
  let spacerHeight = 0;
  let spacerTopPadding = 0;
  let spacerPrevScrollTop = 0;
  let spacerEnabled = false;

  function spacerFloor() {
    const maxScroll = Math.max(
      0,
      messageWindow.scrollHeight - messageWindow.clientHeight,
    );
    // The first bubble's top sits below spacer plus the window's
    // own padding-top (captured at activation, refreshed on resize).
    return Math.min(spacerHeight + spacerTopPadding, maxScroll);
  }

  function clampSpacerScroll() {
    const y = messageWindow.scrollTop;
    if (y < spacerPrevScrollTop && y < spacerFloor()) {
      messageWindow.scrollTop = spacerFloor();
    } else {
      spacerPrevScrollTop = y;
    }
  }

  function syncSpacer() {
    if (!spacerEnabled || !spacerEl) return;
    const w = messageWindow;
    const distBefore = Math.max(
      0,
      w.scrollHeight - w.clientHeight - w.scrollTop,
    );
    spacerTopPadding = parseFloat(getComputedStyle(w).paddingTop) || 0;
    const newHeight = w.clientHeight;
    const delta = newHeight - spacerHeight;
    if (!delta) return;
    spacerHeight = newHeight;
    spacerEl.style.height = `${newHeight}px`;
    // Following stays bottom-aligned; scrolled up preserves visual
    // position (content shifts by delta in scroll coordinates).
    w.scrollTop =
      distBefore <= NEAR_BOTTOM_PX
        ? w.scrollHeight - w.clientHeight
        : Math.max(0, w.scrollTop + delta);
    spacerPrevScrollTop = w.scrollTop;
  }

  function activateSpacer() {
    messageWindow.classList.add("playback-spacer");
    spacerTopPadding = parseFloat(getComputedStyle(messageWindow).paddingTop) || 0;
    spacerHeight = messageWindow.clientHeight;
    spacerEl = document.createElement("div");
    spacerEl.className = "playback-spacer-gap";
    spacerEl.setAttribute("aria-hidden", "true");
    spacerEl.style.height = `${spacerHeight}px`;
    messageWindow.prepend(spacerEl);
    spacerEnabled = true;
    spacerPrevScrollTop = messageWindow.scrollTop;
    messageWindow.addEventListener("scroll", clampSpacerScroll, {
      passive: true,
    });
    window.addEventListener("resize", syncSpacer);
    // Webfont swap can change clientHeight after activation
    // (input height); resync the spacer once fonts settle.
    document.fonts?.ready.then(syncSpacer);
  }

  function deactivateSpacer() {
    if (!spacerEnabled) return;
    spacerEnabled = false;
    messageWindow.removeEventListener("scroll", clampSpacerScroll);
    window.removeEventListener("resize", syncSpacer);
    const w = messageWindow;
    const distBefore = Math.max(
      0,
      w.scrollHeight - w.clientHeight - w.scrollTop,
    );
    spacerEl?.remove();
    spacerEl = null;
    spacerHeight = 0;
    w.classList.remove("playback-spacer");
    w.scrollTop = Math.max(0, w.scrollHeight - w.clientHeight - distBefore);
    spacerPrevScrollTop = w.scrollTop;
  }

  function showTyping(role) {
    typingEl = document.createElement("div");
    typingEl.className = role;
    const bubble = document.createElement("div");
    bubble.className = "message typing";
    bubble.setAttribute("aria-hidden", "true");
    for (let i = 0; i < 3; i++) bubble.append(document.createElement("span"));
    typingEl.append(bubble);
    messageWindow.append(typingEl);
    scrollToBottom();
  }

  function hideTyping() {
    typingEl?.remove();
    typingEl = null;
  }

  function hideAll() {
    for (const group of groups) {
      group.el.style.display = "none";
      for (const bubble of group.bubbles) {
        bubble.style.display = "none";
        bubble.classList.remove("revealed");
      }
    }
    if (inputTextNode) inputTextNode.nodeValue = "";
    updateScrollToLatest();
  }

  async function play() {
    await sleep(jitter(400, 700));
    let prevRole = null;
    let prevText = "";
    for (const group of groups) {
      group.el.style.display = "";
      // Every bubble is typed individually, even when the same sender
      // sends several in a row: nobody sends a follow-up instantly.
      for (const bubble of group.bubbles) {
        if (group.role === "incoming") {
          // After the owner sends, the other person needs a moment to
          // read it before their typing indicator appears: silence
          // first (no dots, nothing happening), then they type.
          if (prevRole === "outgoing") {
            await sleep(readingDelay(prevText));
          }
          showTyping(group.role);
          await sleep(typingDuration(bubble.textContent));
          hideTyping();
        } else {
          // Phone owner: watch the text appear in the input box, pause
          // as if deciding, then it clears and the bubble lands.
          await typeIntoInput(bubble.textContent);
          await sleep(jitter(250, 500));
          if (inputTextNode) inputTextNode.nodeValue = "";
        }
        bubble.style.display = "";
        bubble.classList.add("revealed");
        scrollToBottom();
        prevRole = group.role;
        prevText = bubble.textContent;
        // Brief randomized beat before the next bubble starts typing.
        await sleep(jitter(150, 350));
      }
    }
    await sleep(jitter(500, 900));
    await typeIntoInput(finalInputText);
    deactivateSpacer();
  }

  hideAll();
  activateSpacer();
  play();
}
