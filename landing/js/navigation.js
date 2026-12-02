(function () {
  "use strict";

  document.addEventListener("DOMContentLoaded", () => {
    const menuToggle = document.getElementById("menu-toggle");
    const mainNav = document.getElementById("main-nav");
    const dropdown = document.querySelector("[data-dropdown]");
    const dropdownTrigger = dropdown?.querySelector(".dropdown-trigger");

    const closeDropdown = () => {
      if (!dropdown || !dropdownTrigger) return;
      dropdown.classList.remove("is-open");
      dropdownTrigger.setAttribute("aria-expanded", "false");
    };
    const closeMenu = () => {
      if (!menuToggle || !mainNav) return;
      mainNav.classList.remove("is-open");
      menuToggle.setAttribute("aria-expanded", "false");
    };

    if (menuToggle && mainNav) {
      menuToggle.addEventListener("click", () => {
        const open = mainNav.classList.toggle("is-open");
        menuToggle.setAttribute("aria-expanded", String(open));
        if (!open) closeDropdown();
      });
      mainNav.querySelectorAll("a[href]").forEach((anchor) => anchor.addEventListener("click", () => {
        closeMenu();
        closeDropdown();
      }));
    }

    if (dropdown && dropdownTrigger) {
      dropdownTrigger.addEventListener("click", (event) => {
        event.stopPropagation();
        const open = dropdown.classList.toggle("is-open");
        dropdownTrigger.setAttribute("aria-expanded", String(open));
      });
      document.addEventListener("click", (event) => {
        if (!dropdown.contains(event.target)) closeDropdown();
      });
    }

    document.addEventListener("keydown", (event) => {
      if (event.key === "Escape") {
        closeDropdown();
        closeMenu();
      }
    });
  });
})();
