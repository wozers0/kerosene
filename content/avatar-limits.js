// Octane's avatar editor allows 10 hats and 10 accessories in all. With
// Kerosene on, the editor allows 40 of each: the avatar rules it loads say
// 40 hats, and its built-in accessory cap (avatarConstantService) is raised.
// Runs in the page's own world at document_start, before the editor loads;
// content/avatar-sandbox.js sets data-kero-hat-limit on <html> when Kerosene
// is on. Octane's server still decides what it saves.
(() => {
  const HAT = 8;
  const limit = () => Number(document.documentElement.dataset.keroHatLimit) || 0;

  // the rules the editor asks for (Angular's $http uses XMLHttpRequest)
  const open = XMLHttpRequest.prototype.open;
  XMLHttpRequest.prototype.open = function (method, url, ...rest) {
    if (/\/v1\/avatar-rules(\?|$)/.test(String(url))) {
      this.addEventListener("readystatechange", () => {
        const max = limit();
        if (this.readyState !== 4 || this.status !== 200 || !max) return;
        try {
          if (this.responseType === "json") {
            for (const t of this.response?.wearableAssetTypes || []) if (t.id === HAT) t.maxNumber = Math.max(t.maxNumber || 0, max);
            return;
          }
          const rules = JSON.parse(this.responseText);
          for (const t of rules.wearableAssetTypes || []) if (t.id === HAT) t.maxNumber = Math.max(t.maxNumber || 0, max);
          const text = JSON.stringify(rules);
          Object.defineProperty(this, "responseText", { configurable: true, get: () => text });
          Object.defineProperty(this, "response", { configurable: true, get: () => text });
        } catch { /* leave Octane's rules as they are */ }
      });
    }
    return open.call(this, method, url, ...rest);
  };

  // the editor's own "10 accessories in all", once Angular is up
  function raiseCap() {
    const max = limit();
    const root = document.querySelector(".ng-scope");
    const injector = root && window.angular?.element(root).injector?.();
    if (!injector || !max) return false;
    try {
      const c = injector.get("avatarConstantService");
      if (c?.assets) c.assets.maxAccessories = Math.max(c.assets.maxAccessories || 0, max);
      return true;
    } catch {
      return false;
    }
  }
  let tries = 0;
  const timer = setInterval(() => { if (raiseCap() || ++tries > 150) clearInterval(timer); }, 200);
  document.addEventListener("kerosene:hat-limit", raiseCap);
})();
