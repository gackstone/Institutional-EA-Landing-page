(() => {
  "use strict";

  const screens = Array.from(document.querySelectorAll("[data-demo-device]"));
  if (!screens.length) return;

  const laptop = screens.find((screen) => screen.dataset.demoDevice === "laptop");
  const phone = screens.find((screen) => screen.dataset.demoDevice === "phone");
  const bridgeLabels = Array.from(document.querySelectorAll(".demo-bridge-state"));
  const phoneState = document.querySelector(".demo-phone-state");
  const activity = document.querySelector(".demo-activity-title");
  const cursor = document.querySelector(".demo-cursor");
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  const visibleScreens = new Set();
  let timer = 0;
  let step = 0;

  const sequence = [
    { name: "start", duration: 3800, cursor: "translate(98px, 117px)", bridge: "STARTING", phone: "Demo started on desktop", activity: "Demo session started" },
    { name: "bridge", duration: 2800, bridge: "SYNCING", phone: "Read-only bridge syncing", activity: "Bridge status synced" },
    { name: "synced", duration: 3700, bridge: "SYNCED", phone: "Chart synced · read only", activity: "Illustrative chart synced" },
    { name: "pause", duration: 3600, cursor: "translate(98px, 147px)", bridge: "PAUSED", phone: "Demo paused on desktop", activity: "Demo paused safely" },
    { name: "resume", duration: 4400, cursor: "translate(98px, 117px)", bridge: "SYNCED", phone: "Demo resumed · read only", activity: "Demo session resumed" },
    { name: "stop", duration: 3500, cursor: "translate(98px, 177px)", bridge: "STOPPED", phone: "Demo stopped · resetting", activity: "Demo stopped and reset" },
    { name: "reset", duration: 2500, bridge: "WAITING", phone: "Waiting for desktop demo", activity: "Demo session ready" },
  ];

  function setStep(index) {
    const current = sequence[index];
    screens.forEach((screen) => { screen.dataset.demoState = current.name; });
    if (laptop) laptop.dataset.demoState = current.name;
    if (phone) phone.dataset.demoState = current.name;
    bridgeLabels.forEach((label) => { label.textContent = current.bridge; });
    if (phoneState) phoneState.textContent = current.phone;
    if (activity) activity.textContent = current.activity;
    if (cursor && current.cursor) cursor.style.transform = current.cursor;
  }

  function stopTimer() {
    window.clearTimeout(timer);
    timer = 0;
  }

  function advance() {
    stopTimer();
    if (reducedMotion.matches || visibleScreens.size === 0) return;
    step = (step + 1) % sequence.length;
    setStep(step);
    timer = window.setTimeout(advance, sequence[step].duration);
  }

  function startIfVisible() {
    if (visibleScreens.size > 0 && !reducedMotion.matches && !timer) {
      step = 0;
      setStep(step);
      timer = window.setTimeout(advance, sequence[step].duration);
    }
  }

  if (reducedMotion.matches) {
    screens.forEach((screen) => { screen.dataset.demoState = "paused"; });
    bridgeLabels.forEach((label) => { label.textContent = "STATIC DEMO"; });
    if (phoneState) phoneState.textContent = "Static demo · motion reduced";
    if (activity) activity.textContent = "Illustrative view · read only";
    return;
  }

  if ("IntersectionObserver" in window) {
    const observer = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) visibleScreens.add(entry.target);
        else visibleScreens.delete(entry.target);
      });
      if (visibleScreens.size) startIfVisible();
      else stopTimer();
    }, { threshold: 0.15, rootMargin: "40px" });
    screens.forEach((screen) => observer.observe(screen));
    window.addEventListener("pagehide", () => { stopTimer(); observer.disconnect(); }, { once: true });
  } else {
    screens.forEach((screen) => visibleScreens.add(screen));
    startIfVisible();
    window.addEventListener("pagehide", stopTimer, { once: true });
  }
})();
