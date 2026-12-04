// Profile pages (the /theme2020/users/{id}/profile frame): what someone's
// limiteds are worth and what their avatar is worth, as two more lines in the
// page's own Statistics, plus a note next to "Currently Wearing".
// Limiteds count at their Octomons value (RAP when Octomons has none);
// everything else they wear at its catalog price, Tix kept apart.
(() => {
  const m = location.pathname.match(/^\/theme2020\/users\/(\d+)\/profile\/?$/i);
  if (!m) return;
  const userId = Number(m[1]);
  const S = globalThis.KeroseneSettings;
  const V = globalThis.KeroseneValues;
  const IDS = { inv: "kero-worth-inventory", avatar: "kero-worth-avatar", pill: "kero-worth-wearing" }; // not "kerosene-": the theme engine clears those

  const h = (tag, props = {}, children = []) => {
    const n = Object.assign(document.createElement(tag), props);
    for (const c of [].concat(children)) if (c != null) n.append(c);
    return n;
  };
  const robux = (n) => [h("span", { className: "icon-robux-16x16" }), h("span", { className: "text-robux", textContent: ` ${V.fmt(n)}` })];

  async function octomons() {
    const res = await ext.runtime.sendMessage({ type: "get-values" }).catch(() => null);
    return res?.items || {};
  }

  async function inventoryWorth(vals) {
    try {
      const items = await S.fetchCollectibles(userId);
      let value = 0, rap = 0;
      for (const it of items) {
        rap += it.rap;
        value += vals[it.assetId]?.value || it.rap;
      }
      return { value, rap, count: items.length };
    } catch (err) {
      return { error: err.status === 403 ? "Private" : "Unavailable" };
    }
  }

  async function avatarWorth(vals) {
    try {
      const assets = await S.fetchWearing(userId);
      const rows = assets.length ? await S.fetchItemDetails(assets.map((a) => a.id)).catch(() => []) : [];
      const byId = new Map(rows.map((d) => [d.id, d]));
      let total = 0, tix = 0, limiteds = 0, unpriced = 0;
      for (const a of assets) {
        const d = byId.get(a.id);
        const v = vals[a.id];
        const limited = Boolean(v) || (d?.itemRestrictions || []).some((r) => r === "Limited" || r === "LimitedUnique");
        if (limited) {
          limiteds++;
          const worth = v?.value || v?.rap || d?.lowestPrice || 0;
          if (worth) total += worth; else unpriced++;
        } else if (!d) unpriced++;
        else if (d.priceStatus === "Free" || d.price === 0) continue; // free things are worth nothing
        else if (d.price > 0) total += d.price; // off-sale items keep their old list price
        else if (d.priceTickets > 0) tix += d.priceTickets;
        else unpriced++;
      }
      return { total, tix, count: assets.length, limiteds, unpriced };
    } catch {
      return { error: "Unavailable" };
    }
  }

  // ---------- on the page ----------
  function stat(id, label) {
    let li = document.getElementById(id);
    if (!li) {
      li = h("li", { className: "profile-stat", id }, [h("p", { className: "text-label", textContent: label }), h("p", { className: "text-lead", textContent: "…" })]);
      const list = document.querySelector(".profile-statistics .profile-stats-container");
      if (list) list.append(li);
      else {
        // no Statistics section on this page: a small one after "Currently Wearing"
        const box = document.getElementById("kero-worth-box") || h("div", { className: "section", id: "kero-worth-box" }, [
          h("div", { className: "container-header" }, h("h3", { textContent: "Worth" })),
          h("div", { className: "section-content" }, h("ul", { className: "profile-stats-container" })),
        ]);
        if (!box.isConnected) (document.querySelector(".profile-avatar") || document.body).after(box);
        box.querySelector("ul").append(li);
      }
    }
    return li;
  }
  function fill(li, nodes, title) {
    li.querySelector(".text-lead").replaceChildren(...[].concat(nodes));
    li.title = title || "";
  }

  function wearingNote(text, title) {
    const header = document.querySelector(".profile-avatar .container-header");
    if (!header) return;
    let pill = document.getElementById(IDS.pill);
    if (!pill) {
      pill = h("span", { id: IDS.pill });
      pill.style.cssText = "margin-left:8px;font-size:13px;font-weight:400;opacity:.8;vertical-align:2px";
      (header.querySelector("h3") || header).append(pill);
    }
    pill.textContent = text;
    pill.title = title;
  }

  async function show() {
    const inv = stat(IDS.inv, "Inventory Value");
    const av = stat(IDS.avatar, "Avatar Worth");
    const vals = await octomons();
    const [i, a] = await Promise.all([inventoryWorth(vals), avatarWorth(vals)]);

    if (i.error) fill(inv, i.error, i.error === "Private" ? "This inventory is private" : "Couldn't load the limiteds");
    else fill(inv, robux(i.value), `${i.count} limited${i.count === 1 ? "" : "s"} · RAP ${V.fmt(i.rap)} · values from Octomons where it has them`);

    if (a.error) {
      fill(av, a.error, "Couldn't load what they're wearing");
      return;
    }
    const parts = [`${a.count} item${a.count === 1 ? "" : "s"} worn`];
    if (a.limiteds) parts.push(`${a.limiteds} limited${a.limiteds === 1 ? "" : "s"} at value`);
    if (a.tix) parts.push(`plus ${V.fmt(a.tix)} Tix`);
    if (a.unpriced) parts.push(`${a.unpriced} without a price not counted`);
    const nodes = robux(a.total);
    if (a.tix) nodes.push(h("span", { textContent: ` + ${V.fmt(a.tix)} Tix` }));
    fill(av, nodes, parts.join(" · "));
    wearingNote(`· worth R$ ${V.fmt(a.total)}${a.tix ? ` + ${V.fmt(a.tix)} Tix` : ""}`, parts.join(" · "));
  }

  async function start() {
    const s = await S.load().catch(() => null);
    if (!s?.enabled || !s.showValues) return;
    show().catch(() => {});
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start, { once: true });
  else start();
})();
