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
