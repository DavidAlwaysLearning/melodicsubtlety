/* Phones: music store links open in the same tab, so the app launches without leaving a blank tab behind.
   Computers keep opening them in a new window. Runs on its own, before the menu code, and also catches
   links the menu adds later (checked again at tap time). */
(function () {
  var stores = ["open.spotify.com", "music.apple.com", "music.amazon.com", "music.youtube.com", "soundcloud.com"];
  var redirects = ["/spotify/", "/apple/", "/youtube-music/"];
  /* David's YouTube channel (not single videos): opens the app on phones like the stores. */
  var channels = ["/channel/ucdqz1e9ur4phyneylnmjdg", "/@melodicsubtlety", "/@relaxinginstrumentalvideos"];

  function isChannel(url) {
    var host = url.hostname.toLowerCase().replace(/^(www|m)\./, "");
    if (host !== "youtube.com") return false;
    var path = url.pathname.toLowerCase().replace(/_/g, "").replace(/\/+$/, "");
    for (var i = 0; i < channels.length; i++) {
      if (path === channels[i] || path.indexOf(channels[i] + "/") === 0) return true;
    }
    return false;
  }

  function isPhone() {
    var ua = navigator.userAgent || "";
    if (/iPhone|iPad|iPod|Android/i.test(ua)) return true;
    if (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1) return true; /* iPadOS */
    return !!(window.matchMedia && window.matchMedia("(pointer: coarse)").matches);
  }

  function isMusicLink(a) {
    var raw = a.getAttribute("href");
    if (!raw) return false;
    var url;
    try { url = new URL(raw, location.href); } catch (err) { return false; }
    var host = url.hostname.toLowerCase();
    if (stores.indexOf(host) !== -1) return true;
    if (isChannel(url)) return true;
    if (url.origin !== location.origin) return false;
    var path = url.pathname.replace(/index\.html$/, "");
    if (path.charAt(path.length - 1) !== "/") path += "/";
    return redirects.indexOf(path) !== -1;
  }

  function sameTab(a) {
    if (a.getAttribute("target") === "_blank" && isMusicLink(a)) a.removeAttribute("target");
  }

  function sweep() {
    if (!isPhone()) return;
    var links = document.querySelectorAll("a[target=_blank]");
    for (var i = 0; i < links.length; i++) sameTab(links[i]);
  }

  /* Tap time, capture phase: runs before the browser follows the link and leaves other click handlers alone. */
  document.addEventListener("click", function (event) {
    if (!isPhone()) return;
    var a = event.target && event.target.closest ? event.target.closest("a[href]") : null;
    if (a) sameTab(a);
  }, true);

  /* After the menu code below has built its links (and on sites where it re-adds new-window targets). */
  setTimeout(sweep, 0);
  window.addEventListener("load", sweep);

  /* YouTube channel taps: Meta Pixel "YouTubeTap" (where the pixel is installed) and GoatCounter event "youtube". */
  document.addEventListener("click", function (event) {
    var a = event.target && event.target.closest ? event.target.closest("a[href]") : null;
    if (!a) return;
    var url;
    try { url = new URL(a.getAttribute("href"), location.href); } catch (err) { return; }
    if (!isChannel(url)) return;
    try { if (typeof window.fbq === "function") window.fbq("trackCustom", "YouTubeTap"); } catch (err) {}
    try {
      if (window.goatcounter && typeof window.goatcounter.count === "function") {
        window.goatcounter.count({ path: "youtube", title: "youtube", event: true });
      }
    } catch (err) {}
  }, true);

  /* Spotify, Apple Music, and Amazon Music taps. Capture phase, click and middle-click.
     Never calls preventDefault, so the store still opens. GoatCounter gets
     prefix-slug (spotify-halcyon, apple-melodic-subtlety-solo-piano, amazon-artist)
     and the current page as referrer, matching score-download referrers. */
  var storeHosts = {
    "open.spotify.com": "spotify",
    "music.apple.com": "apple",
    "music.amazon.com": "amazon"
  };

  function kebabCase(value) {
    var text = String(value || "");
    try {
      if (text.normalize) text = text.normalize("NFKD").replace(/[\u0300-\u036f]/g, "");
    } catch (err) {}
    return text.toLowerCase().replace(/&/g, " and ").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  }

  function cleanStoreLabel(text) {
    return String(text || "")
      .replace(/\s+/g, " ")
      .trim()
      .replace(/^\s*listen on\s+/i, "")
      .replace(/\s+on\s+(spotify|apple music|amazon music)\s*$/i, "")
      .replace(/^(spotify|apple music|amazon music)$/i, "")
      .trim();
  }

  function trackItem(a) {
    var li = a.closest ? a.closest("li") : null;
    if (!li) return null;
    if (li.closest && (li.closest(".tracks") || li.closest("ol.tracks"))) return li;
    if (li.querySelector && li.querySelector(".track-links, .song-links")) return li;
    return null;
  }

  function trackNameFromItem(li) {
    var source = li.querySelector(".track-title, .track-name, .piece");
    if (!source) {
      var kids = li.children;
      for (var i = 0; i < kids.length; i++) {
        if (kids[i].querySelector && kids[i].querySelector(".track-links, .song-links, a[href]")) {
          source = kids[i];
          break;
        }
      }
    }
    if (!source) source = li;
    var clone = source.cloneNode(true);
    var drop = clone.querySelectorAll(".track-links, .song-links, a, script, style");
    for (var j = 0; j < drop.length; j++) {
      if (drop[j].parentNode) drop[j].parentNode.removeChild(drop[j]);
    }
    return (clone.textContent || "").replace(/\s+/g, " ").trim();
  }

  function albumNameFromUrl(url) {
    /* Apple Music puts the album or track name in the path: /album/melodic-subtlety-solo-piano/211036753 */
    var match = url.pathname.match(/\/album\/([^/]+)\/\d+/i);
    if (!match || !match[1]) return "";
    try { return decodeURIComponent(match[1]).replace(/-/g, " "); } catch (err) { return match[1].replace(/-/g, " "); }
  }

  function albumNameFromPage() {
    var heading = document.querySelector("h1");
    return heading ? (heading.textContent || "").replace(/\s+/g, " ").trim() : "";
  }

  function storeSlug(a, url) {
    var item = trackItem(a);
    if (item) {
      var track = kebabCase(trackNameFromItem(item));
      if (track) return track;
    }
    var aria = a.getAttribute("aria-label");
    if (aria) {
      var ariaSlug = kebabCase(cleanStoreLabel(aria) || aria);
      if (ariaSlug) return ariaSlug;
    }
    var path = (url.pathname || "").toLowerCase();
    if (/\/artists?\//.test(path)) return "artist";

    var text = (a.textContent || "").replace(/\s+/g, " ").trim();
    if (!text) {
      var img = a.querySelector ? a.querySelector("img[alt]") : null;
      if (img) text = img.getAttribute("alt") || "";
    }
    var textSlug = kebabCase(cleanStoreLabel(text));
    if (textSlug) return textSlug;

    var albumSlug = kebabCase(albumNameFromUrl(url) || albumNameFromPage());
    if (albumSlug) return albumSlug;
    return "album";
  }

  function onStoreTap(event) {
    if (event.type === "auxclick" && event.button !== 1) return;
    var a = event.target && event.target.closest ? event.target.closest("a[href]") : null;
    if (!a || a.hasAttribute("data-goatcounter-click")) return;
    var url;
    try { url = new URL(a.getAttribute("href"), location.href); } catch (err) { return; }
    var prefix = storeHosts[url.hostname.toLowerCase()];
    if (!prefix) return;
    var slug = storeSlug(a, url);
    if (!slug) return;
    var name = prefix + "-" + slug;
    try {
      if (window.goatcounter && typeof window.goatcounter.count === "function") {
        window.goatcounter.count({
          path: name,
          title: name,
          referrer: window.location.pathname,
          event: true
        });
      }
    } catch (err) {}
  }

  document.addEventListener("click", onStoreTap, true);
  document.addEventListener("auxclick", onStoreTap, true);
})();

/* Site menu. Same destinations on every page: About, Scores, Subscribe, then the eight albums.
   About, Scores, and Subscribe are the canonical Lackadaisical Perfection pages and open in a new tab.
   The only page-specific mark is "You're here" on this album. */
(function () {
  var pages = [
    { href: "https://lackadaisicalperfection.com/about/", label: "About", blank: true },
    { href: "https://lackadaisicalperfection.com/scores/", label: "Scores", blank: true },
    { href: "https://lackadaisicalperfection.com/subscribe/", label: "Subscribe", blank: true }
  ];

  function reducedMotion() {
    return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  }

  var streaming = document.querySelectorAll('a[href*="music.apple.com"], a[href*="open.spotify.com"], a[href*="music.amazon.com"]');
  for (var i = 0; i < streaming.length; i++) {
    streaming[i].target = "_blank";
    streaming[i].rel = "noopener";
  }

  var button = document.createElement("button");
  button.type = "button";
  button.className = "nav-toggle";
  button.setAttribute("aria-label", "Open menu");
  button.setAttribute("aria-expanded", "false");
  button.setAttribute("aria-controls", "site-menu");

  var img = document.createElement("img");
  img.src = "/assets/david-with-lp.jpg";
  img.srcset = "/assets/david-with-lp.jpg 1x, /assets/david-with-lp@2x.jpg 2x";
  img.width = 160;
  img.height = 160;
  img.alt = "";
  img.decoding = "async";
  button.appendChild(img);

  var list = document.createElement("ul");
  list.setAttribute("role", "list");
  pages.forEach(function (page) {
    var item = document.createElement("li");
    var link = document.createElement("a");
    link.href = page.href;
    link.textContent = page.label;
    if (page.blank) {
      link.target = "_blank";
      link.rel = "noopener";
    }
    if (page.ariaLabel) link.setAttribute("aria-label", page.ariaLabel);
    item.appendChild(link);
    list.appendChild(item);
  });

  var menu = document.createElement("nav");
  menu.id = "site-menu";
  menu.className = "site-menu";
  menu.setAttribute("aria-label", "Pages");
  menu.hidden = true;
  menu.appendChild(list);

  /* Newest first. Domains are each repo's CNAME. The current site is a muted "You're here" row. */
  var albums = [
    { href: "https://lackadaisicalperfection.com/", title: "Lackadaisical Perfection", cover: "lackadaisical-perfection" },
    { href: "https://pianoreveries.com/", title: "Piano Reveries and Phantasies", cover: "piano-reveries" },
    { href: "https://smittenwiththemuses.com/", title: "Smitten with the Muses", cover: "smitten-with-the-muses" },
    { href: "https://whereintheworldisdiane.com/", title: "Where In The World Is Diane", cover: "where-in-the-world-is-diane" },
    { href: "https://cleancalmpiano.com/", title: "Clean Calm Piano", cover: "clean-calm-piano" },
    { href: "https://tantalizingproof.com/", title: "Tantalizing Proof", cover: "tantalizing-proof" },
    { href: "https://pianoincolors.com/", title: "Piano In Colors", cover: "piano-in-colors" },
    { href: "https://melodicsubtlety.com/", title: "Melodic Subtlety", cover: "melodic-subtlety" }
  ];

  function siteHost() {
    var host = (location.hostname || "").replace(/^www\./i, "").toLowerCase();
    var known = false;
    for (var i = 0; i < albums.length; i++) {
      if (albumHost(albums[i].href) === host) known = true;
    }
    if (known) return host;
    return "melodicsubtlety.com";
  }

  function albumHost(href) {
    try {
      return new URL(href).hostname.replace(/^www\./i, "").toLowerCase();
    } catch (err) {
      return "";
    }
  }

  var albumsWrap = document.createElement("div");
  albumsWrap.className = "menu-albums";

  var albumsLabel = document.createElement("p");
  albumsLabel.className = "menu-albums-label";
  albumsLabel.id = "menu-albums-label";
  albumsLabel.textContent = "Albums";
  albumsWrap.appendChild(albumsLabel);

  var albumsList = document.createElement("ul");
  albumsList.setAttribute("role", "list");
  albumsList.setAttribute("aria-labelledby", "menu-albums-label");

  var hereHost = siteHost();
  albums.forEach(function (album) {
    var item = document.createElement("li");
    var here = albumHost(album.href) === hereHost;
    var row = document.createElement(here ? "div" : "a");
    if (here) {
      row.className = "is-here";
      row.setAttribute("aria-current", "page");
    } else {
      row.href = album.href;
      row.target = "_blank";
      row.rel = "noopener";
    }

    var thumb = document.createElement("img");
    thumb.src = "/assets/albums/" + album.cover + ".jpg";
    thumb.srcset = "/assets/albums/" + album.cover + ".jpg 1x, /assets/albums/" + album.cover + "@2x.jpg 2x";
    thumb.width = 48;
    thumb.height = 48;
    thumb.alt = album.title.split(" \u2013 ")[0].split(" – ")[0] + " album cover";
    thumb.decoding = "async";

    var copy = document.createElement("span");
    copy.className = "album-copy";
    var title = document.createElement("span");
    title.className = "album-title";
    title.textContent = album.title;
    copy.appendChild(title);
    if (here) {
      var note = document.createElement("span");
      note.className = "here-note";
      note.textContent = "You're here";
      copy.appendChild(note);
    }

    row.appendChild(thumb);
    row.appendChild(copy);
    item.appendChild(row);
    albumsList.appendChild(item);
  });

  albumsWrap.appendChild(albumsList);
  menu.appendChild(albumsWrap);

  document.body.appendChild(button);
  document.body.appendChild(menu);

  var generation = 0;
  var open = false;

  function setOpenState(next) {
    open = next;
    button.setAttribute("aria-expanded", next ? "true" : "false");
    button.setAttribute("aria-label", next ? "Close menu" : "Open menu");
  }

  function finishClose(gen) {
    if (gen !== generation || open) return;
    menu.hidden = true;
    if ("inert" in menu) menu.inert = true;
  }

  function openMenu() {
    generation += 1;
    menu.hidden = false;
    if ("inert" in menu) menu.inert = false;
    if (reducedMotion()) {
      menu.classList.add("is-open");
    } else {
      menu.classList.remove("is-open");
      void menu.offsetWidth;
      menu.classList.add("is-open");
    }
    setOpenState(true);
  }

  function closeMenu(restoreFocus) {
    var gen = generation += 1;
    setOpenState(false);
    menu.classList.remove("is-open");
    if ("inert" in menu) menu.inert = true;
    if (reducedMotion()) {
      finishClose(gen);
    } else {
      var timer = setTimeout(function () { finishClose(gen); }, 400);
      menu.addEventListener("transitionend", function onEnd(event) {
        if (event.target !== menu || event.propertyName !== "opacity") return;
        menu.removeEventListener("transitionend", onEnd);
        clearTimeout(timer);
        finishClose(gen);
      });
    }
    if (restoreFocus) button.focus();
  }

  button.addEventListener("click", function (event) {
    event.stopPropagation();
    if (open) closeMenu(false);
    else openMenu();
  });

  document.addEventListener("click", function (event) {
    if (!open) return;
    if (menu.contains(event.target)) return;
    closeMenu(false);
  });

  document.addEventListener("keydown", function (event) {
    if (event.key !== "Escape" || !open) return;
    event.preventDefault();
    closeMenu(true);
  });
})();
