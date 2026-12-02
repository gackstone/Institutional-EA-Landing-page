(function (global) {
  "use strict";

  const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1"]);
  global.IEABillingMockGuard = Object.freeze({
    isAllowedHost(hostname) {
      return LOCAL_HOSTS.has(String(hostname || "").toLowerCase());
    },
    isActive(hostname, override) {
      return LOCAL_HOSTS.has(String(hostname || "").toLowerCase()) && override?.enabled === true;
    },
  });
})(window);
