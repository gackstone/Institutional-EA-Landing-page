/* Shared registration destination for all public conversion actions. */
window.IEARegistration = Object.freeze({
  url: "https://portal.arcadefx.live/register",
});

(function () {
  "use strict";

  const registrationUrl = window.IEARegistration.url;
  const actionSelector = [
    '[data-registration-cta]',
    '[data-pricing-link]',
    '[data-link="windows"]',
    '[data-link="macos"]',
    '[data-link="android"]',
    '[data-link="ios"]',
  ].join(",");

  function routeRegistrationActions() {
    document.querySelectorAll(actionSelector).forEach((link) => {
      link.href = registrationUrl;
      link.removeAttribute("target");
      link.removeAttribute("rel");
      link.removeAttribute("download");
      link.removeAttribute("aria-disabled");
      link.removeAttribute("aria-busy");
      link.removeAttribute("tabindex");
      link.classList.remove("is-disabled", "is-loading", "is-paywalled");
      link.classList.add("is-registration-link");
    });
  }

  routeRegistrationActions();
  document.addEventListener("DOMContentLoaded", routeRegistrationActions);
})();
