(function () {
  "use strict";

  var root = document.getElementById("wanted-app");
  var params = new URLSearchParams(location.search);
  var lang = (params.get("lang") || localStorage.getItem("evpoint-lang") || navigator.language || "ru").slice(0, 2).toLowerCase();
  if (lang === "kz") lang = "kk";
  if (!WANTED_MESSAGES[lang]) lang = "ru";

  var t = WANTED_MESSAGES[lang];
  var connectorTypes = ["GB/T", "CCS 2", "CHAdeMO", "NACS"];
  var googleMapsPromise;
  var STORAGE_KEY_MAP_STATE = "evpoint_wanted_map_state";
  var savedMapState = null;
  document.documentElement.lang = lang;

  function loadSavedMapState() {
    if (savedMapState && Number.isFinite(savedMapState.lat) && Number.isFinite(savedMapState.lng) && Number.isFinite(savedMapState.zoom)) {
      return savedMapState;
    }
    try {
      var raw = sessionStorage.getItem(STORAGE_KEY_MAP_STATE);
      if (raw) {
        var parsed = JSON.parse(raw);
        if (parsed && Number.isFinite(parsed.lat) && Number.isFinite(parsed.lng) && Number.isFinite(parsed.zoom)) {
          savedMapState = { lat: parsed.lat, lng: parsed.lng, zoom: parsed.zoom };
          return savedMapState;
        }
      }
    } catch (e) {}
    return null;
  }

  function saveMapState(lat, lng, zoom) {
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || !Number.isFinite(zoom)) return;
    savedMapState = { lat: lat, lng: lng, zoom: zoom };
    try {
      sessionStorage.setItem(STORAGE_KEY_MAP_STATE, JSON.stringify(savedMapState));
    } catch (e) {}
  }

  var currentSessionUser = null;
  WantedApi.session().then(function (session) {
    if (session && session.user) {
      currentSessionUser = session.user;
      updateHeaderAuth();
    }
  }).catch(function () {});

  if (typeof WantedApi.onAuthStateChanged === "function") {
    WantedApi.onAuthStateChanged(function (user) {
      currentSessionUser = user;
      updateHeaderAuth();
    });
  }

  function checkIsAuthor(item) {
    if (!item) return false;
    return Boolean(item.is_author);
  }

  function pluralVotes(count) {
    if (window.WantedCore && WantedCore.pluralVotes) {
      return WantedCore.pluralVotes(count, lang);
    }
    var l = (lang || "ru").slice(0, 2).toLowerCase();
    var n = Math.abs(Number(count) || 0);
    if (l === "kk" || l === "kz") return "дауыс";
    if (l === "en") return n === 1 ? "vote" : "votes";
    var mod10 = n % 10;
    var mod100 = n % 100;
    if (mod100 >= 11 && mod100 <= 14) return "голосов";
    if (mod10 === 1) return "голос";
    if (mod10 >= 2 && mod10 <= 4) return "голоса";
    return "голосов";
  }

  function getProposalShareData(item) {
    var votesCount = (item && item.votes_count != null) ? item.votes_count : 0;
    var url = location.origin + "/wanted/" + encodeURIComponent(item.id);
    var isSite = item && item.source_type === "site_offer";
    var template = isSite
      ? ((t && t.shareSiteTextTemplate) || "Здесь предлагают установить зарядную станцию для электромобилей.\nЕсли вам тоже нужна зарядка в этом месте — поддержите локацию своим голосом в evPoint.\nУже проголосовали: {votes_count} чел.")
      : ((t && t.shareTextTemplate) || "Предлагаю установить зарядную станцию для электромобилей в этом месте.\nУже проголосовали: {votes_count} чел.\nЕсли вам тоже нужна зарядка здесь — поддержите место своим голосом в evPoint:");
    var text = template.replace("{votes_count}", votesCount);
    var label = (isSite && item.site_name) ? (item.site_name + " (" + (item.place_label || "") + ")") : item.place_label;
    var title = label ? (label + " | evPoint.kz") : "evPoint.kz";
    return { title: title, text: text, url: url };
  }

  function sanitizeAnalyticsData(data) {
    data = data || {};
    var sanitized = {};
    var allowedKeys = ["proposal_id", "source_type", "location_type", "power_status", "preferred_charger_type", "count"];
    for (var key in data) {
      if (allowedKeys.indexOf(key) >= 0 && data[key] !== undefined) {
        sanitized[key] = data[key];
      }
    }
    return sanitized;
  }

  function track(name, data) {
    if (typeof window.gtag === "function") {
      window.gtag("event", name, sanitizeAnalyticsData(data));
    }
  }

  function esc(value) {
    return String(value == null ? "" : value).replace(/[&<>"']/g, function (char) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[char];
    });
  }

  function shareProposal(item) {
    track("wanted_share", {
      proposal_id: item.id,
      source_type: item.source_type || "driver_demand",
      location_type: item.location_type,
      power_status: item.power_status,
      preferred_charger_type: item.preferred_charger_type
    });
    var shareData = getProposalShareData(item);
    var fullText = shareData.text + "\n" + shareData.url;
    if (navigator.share) {
      navigator.share(shareData).catch(function () {});
    } else if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(fullText).then(function () {
        alert(t.shared);
      }).catch(function () {
        prompt(t.share, fullText);
      });
    } else {
      prompt(t.share, fullText);
    }
  }

  function languages() {
    var chevronSvg = '<svg class="lang-chevron" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 9 12 15 18 9"></polyline></svg>';
    return '<div class="lang-select-wrap" aria-label="Language">' +
      '<select class="lang-select" id="lang-select" aria-label="Language">' +
      '<option value="kk"' + (lang === "kk" ? " selected" : "") + '>ҚАЗ</option>' +
      '<option value="ru"' + (lang === "ru" ? " selected" : "") + '>РУС</option>' +
      '<option value="en"' + (lang === "en" ? " selected" : "") + '>ENG</option>' +
      '</select>' +
      chevronSvg +
      '</div>';
  }

  function renderUserAvatar(user) {
    var name = (user && (user.displayName || user.email)) || t.driver || "Водитель";
    if (user && user.photoURL) {
      return '<img class="user-avatar" src="' + esc(user.photoURL) + '" alt="' + esc(name) + '" referrerpolicy="no-referrer">';
    }
    var initial = (name.trim().charAt(0) || "U").toUpperCase();
    return '<span class="user-avatar-placeholder" aria-hidden="true">' + esc(initial) + '</span>';
  }

  function authControl(user) {
    if (!user) {
      return '<button type="button" class="topbar-auth-btn" id="topbar-login-btn">' +
        '<svg class="auth-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4"/><polyline points="10 17 15 12 10 7"/><line x1="15" y1="12" x2="3" y2="12"/></svg>' +
        '<span>' + esc(t.signIn || "Войти") + '</span>' +
        '</button>';
    }
    var name = user.displayName || user.email || t.driver || "Водитель";
    var chevronSvg = '<svg class="user-menu-chevron" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 9 12 15 18 9"></polyline></svg>';
    var logoutSvg = '<svg class="logout-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/></svg>';

    return '<div class="user-menu" id="user-menu">' +
      '<button type="button" class="user-menu-btn" id="user-menu-btn" aria-haspopup="true" aria-expanded="false" title="' + esc(name) + '">' +
      renderUserAvatar(user) +
      '<span class="user-display-name">' + esc(name) + '</span>' +
      chevronSvg +
      '</button>' +
      '<div class="user-dropdown" id="user-dropdown" hidden>' +
      '<div class="user-dropdown-info">' +
      '<strong class="user-dropdown-name">' + esc(name) + '</strong>' +
      (user.email && user.email !== name ? '<span class="user-dropdown-email">' + esc(user.email) + '</span>' : '') +
      '</div>' +
      '<a href="/wanted/my" class="user-dropdown-item" id="user-my-proposals-link">' +
      '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z"/></svg>' +
      '<span>' + esc(t.myProposals || "Мои предложения") + '</span>' +
      '</a>' +
      '<button type="button" class="user-dropdown-logout" id="user-logout-btn">' +
      logoutSvg +
      '<span>' + esc(t.signOut || "Выйти") + '</span>' +
      '</button>' +
      '</div>' +
      '</div>';
  }

  function header(back) {
    var left = back
      ? '<a class="back-link" href="/wanted/">← ' + t.back + "</a>"
      : '<a class="brand" href="/"><img class="brand-logo" src="/images/evpoint_logo.svg" alt="evPoint.kz" width="32" height="32">evPoint.kz</a>';
    return '<header class="topbar">' + left + '<div class="top-actions">' +
      languages() +
      '<div id="topbar-auth" class="topbar-auth">' + authControl(currentSessionUser) + '</div>' +
      "</div></header>";
  }

  function updateHeaderAuth() {
    var container = document.getElementById("topbar-auth");
    if (container) {
      container.innerHTML = authControl(currentSessionUser);
      bindHeaderAuth();
    }
  }

  function bindLanguages() {
    var select = document.getElementById("lang-select");
    if (select) {
      select.value = lang;
      select.onchange = function () {
        var newLang = select.value;
        localStorage.setItem("evpoint-lang", newLang);
        var url = new URL(location.href);
        url.searchParams.set("lang", newLang);
        location.href = url;
      };
    }
  }

  function bindHeaderAuth() {
    var loginBtn = document.getElementById("topbar-login-btn");
    if (loginBtn) {
      loginBtn.onclick = function (e) {
        e.preventDefault();
        openAuthSheet(function (session) {
          if (session && session.user) {
            currentSessionUser = session.user;
            updateHeaderAuth();
          }
        });
      };
    }

    var userMenuBtn = document.getElementById("user-menu-btn");
    var userDropdown = document.getElementById("user-dropdown");
    var userLogoutBtn = document.getElementById("user-logout-btn");
    var userMyProposalsLink = document.getElementById("user-my-proposals-link");
    if (userMyProposalsLink && userDropdown) {
      userMyProposalsLink.onclick = function () {
        userDropdown.hidden = true;
      };
    }
    if (userMenuBtn && userDropdown) {
      userMenuBtn.onclick = function (e) {
        e.preventDefault();
        e.stopPropagation();
        var isOpen = !userDropdown.hidden;
        userDropdown.hidden = isOpen;
        userMenuBtn.setAttribute("aria-expanded", String(!isOpen));
        userMenuBtn.classList.toggle("is-active", !isOpen);
      };
    }
    if (userLogoutBtn) {
      userLogoutBtn.onclick = function (e) {
        e.preventDefault();
        e.stopPropagation();
        if (userDropdown) userDropdown.hidden = true;
        WantedApi.signOut().then(function () {
          currentSessionUser = null;
          updateHeaderAuth();
          var path = location.pathname.replace(/\/+$/, "");
          if (path === "/wanted/new" || path === "/wanted/my") {
            navigate("/wanted/");
          }
        }).catch(function (err) {
          console.warn("Sign out error:", err);
        });
      };
    }
  }

  function bindHeader() {
    bindLanguages();
    bindHeaderAuth();
  }

  function choice(name, value, label, selected) {
    return '<label class="choice"><input type="radio" name="' + name + '" value="' + value + '" ' +
      (selected ? "checked" : "") + "><span>" + label + "</span></label>";
  }

  function multiChoice(name, value, label, checked) {
    return '<label class="choice"><input type="checkbox" name="' + name + '" value="' + value +
      '" ' + (checked ? "checked" : "") + '><span>' + label + "</span></label>";
  }

  function sourceBadge(source_type) {
    var isSite = source_type === "site_offer";
    return '<span class="source-badge ' + (isSite ? 'source-badge-site' : 'source-badge-driver') + '">' +
      esc(isSite ? (t.badgeSiteOffer || "Площадка от бизнеса") : (t.badgeDriverDemand || "Нужна зарядка")) +
      '</span>';
  }

  function loadGoogleMaps() {
    if (window.google && window.google.maps) return Promise.resolve(window.google.maps);
    if (googleMapsPromise) return googleMapsPromise;

    var config = window.EVPOINT_WANTED_CONFIG || {};
    var key = String(config.googleMapsApiKey || "").trim();
    if (!key || key.indexOf("PASTE_") === 0) {
      return Promise.reject(new Error("missing_google_maps_key"));
    }

    googleMapsPromise = new Promise(function (resolve, reject) {
      var callbackName = "__evpointGoogleMapsReady";
      var script = document.createElement("script");
      window[callbackName] = function () {
        delete window[callbackName];
        resolve(window.google.maps);
      };
      script.async = true;
      script.onerror = function () {
        delete window[callbackName];
        reject(new Error("google_maps_load_failed"));
      };
      script.src = "https://maps.googleapis.com/maps/api/js?" + new URLSearchParams({
        key: key,
        loading: "async",
        callback: callbackName,
        v: "weekly",
        language: lang,
        region: "KZ",
        auth_referrer_policy: "origin"
      });
      document.head.appendChild(script);
    });

    return googleMapsPromise;
  }

  function showMapError(element, error) {
    var missing = error && error.message === "missing_google_maps_key";
    element.innerHTML = '<div class="map-error"><strong>' +
      (missing ? t.mapKeyMissing : t.mapUnavailable) +
      '</strong><span>' + (missing ? "wanted/config.js" : "") + "</span></div>";
  }

  function createMap(id, center, zoom, ready) {
    var element = document.getElementById(id);
    if (!element) return;
    element.innerHTML = '<div class="map-loading">' + t.loading + "</div>";

    loadGoogleMaps().then(function () {
      element.innerHTML = "";
      var map = new google.maps.Map(element, {
        center: { lat: center[0], lng: center[1] },
        zoom: zoom,
        mapTypeControl: false,
        streetViewControl: false,
        fullscreenControl: false,
        clickableIcons: false,
        gestureHandling: "greedy"
      });
      ready(map);
    }).catch(function (error) {
      showMapError(element, error);
    });
  }

  function addLocationControl(map, onLocate) {
    if (!window.google || !google.maps || !google.maps.ControlPosition) return;
    var controlDiv = document.createElement("div");
    controlDiv.className = "gm-location-control";
    var btn = document.createElement("button");
    btn.type = "button";
    btn.className = "gm-location-btn";
    btn.title = t.useLocation;
    btn.setAttribute("aria-label", t.useLocation);
    btn.innerHTML = '<svg width="18" height="18" viewBox="0 0 24 24"><path fill="#666" d="M12 8c-2.21 0-4 1.79-4 4s1.79 4 4 4 4-1.79 4-4-1.79-4-4-4zm8.94 3A8.994 8.994 0 0 0 13 3.06V1h-2v2.06A8.994 8.994 0 0 0 3.06 11H1v2h2.06A8.994 8.994 0 0 0 11 20.94V23h2v-2.06A8.994 8.994 0 0 0 20.94 13H23v-2h-2.06zM12 19c-3.87 0-7-3.13-7-7s3.13-7 7-7 7 3.13 7 7-3.13 7-7 7z"/></svg>';
    btn.onclick = function (e) {
      e.preventDefault();
      onLocate(btn);
    };
    controlDiv.appendChild(btn);
    map.controls[google.maps.ControlPosition.RIGHT_BOTTOM].push(controlDiv);
    return btn;
  }

  function markerOptions(item, map) {
    var isSite = item && item.source_type === "site_offer";
    var markerSvg = isSite
      ? '<svg xmlns="http://www.w3.org/2000/svg" width="44" height="44" viewBox="0 0 44 44">' +
        '<circle cx="22" cy="22" r="11" fill="#007aff" stroke="#ffffff" stroke-width="3"/>' +
        '<rect x="18" y="17" width="8" height="10" rx="1.5" fill="#ffffff"/>' +
        '</svg>'
      : '<svg xmlns="http://www.w3.org/2000/svg" width="44" height="44" viewBox="0 0 44 44">' +
        '<circle cx="22" cy="22" r="10" fill="#EA6035" stroke="#ffffff" stroke-width="3"/>' +
        '</svg>';

    var title = (isSite && item.site_name) ? (item.site_name + " · " + (item.place_label || "")) : (item.place_label || t.placeStep);
    return {
      map: map,
      position: { lat: item.location.latitude, lng: item.location.longitude },
      title: title,
      icon: {
        url: "data:image/svg+xml;charset=UTF-8," + encodeURIComponent(markerSvg),
        scaledSize: new google.maps.Size(44, 44),
        anchor: new google.maps.Point(22, 22)
      }
    };
  }

  function pinMarkerOptions(position, map, draggable) {
    return {
      map: map,
      position: position,
      draggable: Boolean(draggable),
      zIndex: 1000,
      title: t.placeStep,
      icon: {
        url: "/wanted/marker-pin.png",
        scaledSize: new google.maps.Size(34, 45),
        anchor: new google.maps.Point(17, 45)
      }
    };
  }

  function createUserLocationMarker(map) {
    var userLocationSvg = '<svg xmlns="http://www.w3.org/2000/svg" width="36" height="36" viewBox="0 0 36 36">' +
      '<circle cx="18" cy="18" r="16" fill="#007aff" fill-opacity="0.22"/>' +
      '<circle cx="18" cy="18" r="8" fill="#007aff" stroke="#ffffff" stroke-width="2.5"/>' +
      '</svg>';

    return new google.maps.Marker({
      map: map,
      visible: false,
      clickable: false,
      zIndex: 500,
      icon: {
        url: "data:image/svg+xml;charset=UTF-8," + encodeURIComponent(userLocationSvg),
        scaledSize: new google.maps.Size(36, 36),
        anchor: new google.maps.Point(18, 18)
      }
    });
  }

  function statusPill(status) {
    return '<span class="status status-' + status + '">' + esc(t.statuses[status] || status) + "</span>";
  }

  function card(item) {
    var isSite = item.source_type === "site_offer";
    var title = isSite ? (item.site_name || item.place_label) : item.place_label;
    var chargerLabel = (!isSite && item.charger_type && item.charger_type !== "unknown" && (t.chargers[item.charger_type] || item.charger_type))
      ? (t.chargers[item.charger_type] || item.charger_type)
      : "";
    var placeInfo = isSite
      ? (esc(item.place_label) + " · " + esc(t.locations[item.location_type] || item.location_type))
      : (esc(t.locations[item.location_type] || item.location_type) + (chargerLabel ? " · " + esc(chargerLabel) : ""));

    return '<article class="proposal-card"><div class="card-top">' +
      '<div style="display:flex;align-items:center;gap:6px">' +
      statusPill(item.status) +
      sourceBadge(item.source_type) +
      '</div>' +
      "<strong>" + item.votes_count + " " + esc(pluralVotes(item.votes_count)) + "</strong></div><h3>" +
      esc(title) + "</h3><p>" + placeInfo + '</p><a href="/wanted/' +
      encodeURIComponent(item.id) + '">' + t.open + " →</a></article>";
  }

  function sheetCard(item) {
    var isSite = item.source_type === "site_offer";
    var title = isSite ? (item.site_name || item.place_label) : item.place_label;
    var isAuthor = checkIsAuthor(item);
    var hasVoted = Boolean(item.viewer_has_voted || (isAuthor && !isSite));
    var chevronSvg = '<svg class="sheet-chevron" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="9 18 15 12 9 6"></polyline></svg>';
    var shareSvg = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8"/><polyline points="16 6 12 2 8 6"/><line x1="12" y1="2" x2="12" y2="15"/></svg>';
    var chargerLabel = (!isSite && item.charger_type && item.charger_type !== "unknown" && (t.chargers[item.charger_type] || item.charger_type))
      ? (t.chargers[item.charger_type] || item.charger_type)
      : "";
    var placeInfo = isSite
      ? (esc(item.place_label) + " · " + esc(t.locations[item.location_type] || item.location_type))
      : (esc(t.locations[item.location_type] || item.location_type) + (chargerLabel ? " · " + esc(chargerLabel) : ""));

    var voteBtnText = isAuthor && !isSite
      ? ("✓ " + t.youAuthor)
      : (hasVoted ? ("✓ " + t.supported) : (t.addVote || t.support));
    var voteBtnClass = "sheet-vote-btn" + (hasVoted ? " voted" : "") + (isAuthor && !isSite ? " is-author" : "");
    var voteBtnAttr = (isAuthor && !isSite) ? ' disabled title="' + esc(t.cantRemoveAuthorVote) + '"' : '';

    return '<article class="sheet-proposal">' +
      '<div style="margin-bottom:8px">' + sourceBadge(item.source_type) + '</div>' +
      '<h3><a class="sheet-title-link" href="/wanted/' + encodeURIComponent(item.id) + '">' +
      '<span>' + esc(title) + '</span>' + chevronSvg + '</a></h3>' +
      '<p class="sheet-place-info">' + placeInfo + '</p>' +
      '<div class="sheet-vote-row">' +
      '<div class="sheet-vote-count">' +
      '<strong class="sheet-votes-num">' + item.votes_count + '</strong> ' +
      '<span class="sheet-votes-label">' + esc(pluralVotes(item.votes_count)) + '</span>' +
      '</div>' +
      '<button type="button" class="' + voteBtnClass + '" id="sheet-vote-btn"' + voteBtnAttr + '>' +
      voteBtnText +
      '</button>' +
      '<button type="button" class="sheet-share-btn" id="sheet-share-btn" aria-label="' + t.share + '" title="' + t.share + '">' +
      shareSvg +
      '</button>' +
      '</div>' +
      '</article>';
  }

  function isAppleDevice() {
    var ua = navigator.userAgent || "";
    var platform = navigator.platform || "";
    var isIOS = /iPad|iPhone|iPod/.test(ua) || (platform === "MacIntel" && navigator.maxTouchPoints > 1);
    var isMac = /Macintosh|MacIntel|MacPPC|Mac68K/.test(platform) || /Mac OS X/.test(ua);
    return isIOS || isMac;
  }

  function isInAppBrowser() {
    var ua = (navigator.userAgent || navigator.vendor || window.opera || "").toLowerCase();
    return /telegram|instagram|fban|fbav|fb_iab|vkclient|vkapp|whatsapp|micromessenger|bytedance|musical_ly|line\/|twitter|snapchat/i.test(ua) ||
      (/\bwv\b/.test(ua) && /chrome/i.test(ua));
  }

  function openAuthSheet(onSuccess, onCancel) {
    var existing = document.getElementById("auth-sheet");
    if (existing) existing.remove();

    var isApple = isAppleDevice();
    var inApp = isInAppBrowser();
    var closeSvg = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>';
    var sheetHtml = '<section id="auth-sheet" class="marker-sheet" role="dialog" aria-modal="true" aria-label="' + t.authSheetTitle + '">' +
      '<button class="sheet-backdrop" type="button" aria-label="' + t.close + '"></button>' +
      '<div class="sheet-panel">' +
      '<div class="sheet-handle" aria-hidden="true"></div>' +
      '<button class="sheet-close" type="button" aria-label="' + t.close + '">' + closeSvg + '</button>' +
      '<div class="auth-sheet-content">' +
      '<h3>' + t.authSheetTitle + '</h3>' +
      '<p>' + t.authSheetSubtitle + '</p>' +
      (inApp ? '<p class="inapp-hint" style="font-size:0.85rem;line-height:1.4;color:var(--muted);background:rgba(0,0,0,0.04);padding:8px 12px;border-radius:8px;margin-bottom:14px;text-align:left;">' + esc(t.authInAppBrowserHint) + '</p>' : '') +
      '<div class="auth-buttons">' +
      (isApple ? '<button type="button" class="social-btn social-btn-apple" id="auth-apple">' +
        '<svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor"><path d="M18.71 19.5c-.83 1.24-1.71 2.45-3.05 2.47-1.34.03-1.77-.79-3.29-.79-1.53 0-2 .77-3.27.82-1.31.05-2.3-1.32-3.14-2.53C4.25 17 2.94 12.45 4.7 9.39c.87-1.52 2.43-2.48 4.12-2.51 1.28-.02 2.5.87 3.29.87.78 0 2.26-1.07 3.81-.91.65.03 2.47.26 3.64 1.98-.09.06-2.17 1.28-2.15 3.81.03 3.02 2.65 4.03 2.68 4.04-.03.07-.42 1.44-1.38 2.83M13 3.5c.73-.83 1.94-1.46 2.94-1.5.13 1.17-.34 2.35-1.04 3.19-.69.85-1.83 1.51-2.95 1.42-.15-1.15.41-2.35 1.05-3.11z"/></svg>' +
        '<span>' + t.signInApple + '</span></button>' : '') +
      '<button type="button" class="social-btn social-btn-google" id="auth-google">' +
      '<svg width="20" height="20" viewBox="0 0 24 24"><path fill="#4285F4" d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17z"/><path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.1-6.72-4.93H1.25v3.15C3.26 21.36 7.34 24 12 24z"/><path fill="#FBBC05" d="M5.28 14.27c-.25-.72-.38-1.49-.38-2.27s.13-1.55.38-2.27V6.58H1.25C.45 8.18 0 9.99 0 12s.45 3.82 1.25 5.42l4.03-3.15z"/><path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.34 0 3.26 2.64 1.25 6.58l4.03 3.15c.95-2.83 3.6-4.98 6.72-4.98z"/></svg>' +
      '<span>' + t.signInGoogle + '</span></button>' +
      '</div>' +
      '<div id="auth-sheet-error" class="error-box" hidden></div>' +
      '</div>' +
      '</div></section>';

    document.body.insertAdjacentHTML("beforeend", sheetHtml);
    var sheet = document.getElementById("auth-sheet");
    var closeBtn = sheet.querySelector(".sheet-close");
    var backdrop = sheet.querySelector(".sheet-backdrop");
    var errorBox = document.getElementById("auth-sheet-error");

    function close(isCancelled) {
      sheet.classList.remove("is-open");
      setTimeout(function () {
        sheet.remove();
        if (isCancelled && typeof onCancel === "function") onCancel();
      }, 250);
    }

    closeBtn.onclick = function () { close(true); };
    backdrop.onclick = function () { close(true); };

    function handleAuth(provider) {
      if (errorBox) {
        errorBox.textContent = "";
        errorBox.hidden = true;
      }
      var buttons = sheet.querySelectorAll(".social-btn");
      for (var i = 0; i < buttons.length; i++) {
        buttons[i].disabled = true;
      }

      var promise = provider === "apple" ? WantedApi.signInWithApple() : WantedApi.signInWithGoogle();
      promise.then(function (session) {
        close(false);
        if (session && session.user) {
          currentSessionUser = session.user;
          updateHeaderAuth();
        }
        if (typeof onSuccess === "function") onSuccess(session);
      }).catch(function (error) {
        for (var j = 0; j < buttons.length; j++) {
          buttons[j].disabled = false;
        }
        if (errorBox) {
          var msg = (error && error.message) ? error.message : t.authUnavailable;
          if (inApp && (error && (error.code === "auth/popup-closed-by-user" || error.code === "auth/popup-blocked" || error.code === "auth/cancelled-popup-request"))) {
            msg = t.authInAppBrowserError || t.authPopupClosed;
          } else if (error && error.code === "auth/unauthorized-domain") {
            msg = t.authUnauthorizedDomain || "Домен не разрешен в Firebase Console -> Authentication -> Settings -> Authorized domains";
          } else if (error && error.code === "auth/popup-blocked") {
            msg = t.authPopupBlocked || "Всплывающее окно заблокировано браузером. Пожалуйста, разрешите всплывающие окна.";
          } else if (error && (error.code === "auth/popup-closed-by-user" || error.code === "auth/cancelled-popup-request")) {
            msg = t.authPopupClosed || "Окно авторизации было закрыто до завершения входа. Пожалуйста, попробуйте снова.";
          }
          errorBox.textContent = msg;
          errorBox.hidden = false;
        }
      });
    }

    var googleBtn = document.getElementById("auth-google");
    if (googleBtn) googleBtn.onclick = function () { handleAuth("google"); };

    var appleBtn = document.getElementById("auth-apple");
    if (appleBtn) appleBtn.onclick = function () { handleAuth("apple"); };

    requestAnimationFrame(function () {
      sheet.classList.add("is-open");
    });
  }

  function authGate(next) {
    WantedApi.session().then(function (session) {
      if (session && session.user) return next(session);
      openAuthSheet(next, function () {
        navigate("/wanted/");
      });
    }).catch(function () {
      openAuthSheet(next, function () {
        navigate("/wanted/");
      });
    });
  }

  function ensureAuth(next) {
    WantedApi.session().then(function (session) {
      if (session && session.user) return next(session);
      openAuthSheet(next);
    }).catch(function () {
      openAuthSheet(next);
    });
  }

  function renderList() {
    var closeSvg = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>';
    root.innerHTML = '<main class="map-page">' + header(false) +
      '<section class="map-intro"><div><h1>' + t.title +
      "</h1><p>" + t.subtitle + '</p></div><a class="primary cta" href="/wanted/new" id="propose">' +
      t.propose + '</a></section>' +
      '<div class="source-filter-tabs" id="source-filter-tabs" role="tablist">' +
      '<button type="button" class="source-filter-tab active" data-source="">' + esc(t.filterAll) + '</button>' +
      '<button type="button" class="source-filter-tab" data-source="driver_demand">' + esc(t.filterDriverDemand) + '</button>' +
      '<button type="button" class="source-filter-tab" data-source="site_offer">' + esc(t.filterSiteOffer) + '</button>' +
      '</div>' +
      '<section class="map-layout"><div id="map-progress" class="map-progress-bar" aria-hidden="true"></div><div id="wanted-map" class="big-map" aria-label="' +
      t.map + '"></div><aside id="results" class="results"><p class="loading">' +
      t.loading + '</p></aside></section><section id="marker-sheet" class="marker-sheet" role="dialog" aria-modal="true" aria-label="' +
      t.open + '" hidden><button class="sheet-backdrop" type="button" aria-label="' + t.close +
      '"></button><div class="sheet-panel"><div class="sheet-handle" aria-hidden="true"></div>' +
      '<button class="sheet-close" type="button" aria-label="' + t.close + '">' + closeSvg + '</button>' +
      '<div id="marker-sheet-content"></div></div></section></main>';

    bindHeader();
    track("wanted_map_open");

    function handlePropose(event) {
      if (event) event.preventDefault();
      track("wanted_create_started");
      WantedApi.session().then(function (session) {
        if (session && session.user) {
          navigate("/wanted/new");
        } else {
          openAuthSheet(function () {
            navigate("/wanted/new");
          });
        }
      }).catch(function () {
        openAuthSheet(function () {
          navigate("/wanted/new");
        });
      });
    }

    var proposeBtn = document.getElementById("propose");
    if (proposeBtn) proposeBtn.onclick = handlePropose;

    var resultsEl = document.getElementById("results");
    if (resultsEl) {
      resultsEl.addEventListener("click", function (event) {
        var btn = event.target.closest(".empty-add-btn");
        if (btn) {
          handlePropose(event);
        }
      });
    }

    var currentSourceFilter = "";
    var filterTabsContainer = document.getElementById("source-filter-tabs");
    if (filterTabsContainer) {
      filterTabsContainer.onclick = function (e) {
        var btn = e.target.closest(".source-filter-tab");
        if (!btn) return;
        filterTabsContainer.querySelectorAll(".source-filter-tab").forEach(function (tab) {
          tab.classList.toggle("active", tab === btn);
        });
        currentSourceFilter = btn.dataset.source || "";
        load();
      };
    }

    var sheet = document.getElementById("marker-sheet");
    var sheetContent = document.getElementById("marker-sheet-content");
    var sheetClose = sheet.querySelector(".sheet-close");
    var sheetCloseTimeout = null;

    function closeSheet() {
      sheet.classList.remove("is-open");
      clearTimeout(sheetCloseTimeout);
      sheetCloseTimeout = setTimeout(function () {
        if (!sheet.classList.contains("is-open")) {
          sheet.hidden = true;
        }
      }, 250);
    }

    function showSheet(item) {
      clearTimeout(sheetCloseTimeout);
      sheetContent.innerHTML = sheetCard(item);
      sheet.hidden = false;
      void sheet.offsetWidth;
      requestAnimationFrame(function () { sheet.classList.add("is-open"); });
      sheetClose.focus({ preventScroll: true });

      var voteBtn = document.getElementById("sheet-vote-btn");
      if (voteBtn) {
        voteBtn.onclick = function (e) {
          e.preventDefault();
          var isSite = item.source_type === "site_offer";
          if (checkIsAuthor(item) && !isSite) return;
          ensureAuth(function (session) {
            if (session && session.user) currentSessionUser = session.user;
            if (checkIsAuthor(item) && !isSite) {
              item.is_author = true;
              item.viewer_has_voted = true;
              voteBtn.textContent = "✓ " + t.youAuthor;
              voteBtn.classList.add("voted", "is-author");
              voteBtn.disabled = true;
              voteBtn.title = t.cantRemoveAuthorVote;
              return;
            }
            var target = !item.viewer_has_voted;
            voteBtn.disabled = true;
            WantedApi.vote(item.id, target).then(function (updated) {
              item.votes_count = updated.votes_count;
              item.viewer_has_voted = updated.viewer_has_voted;
              if (updated && updated.is_author) item.is_author = true;
              var inList = items.find(function (x) { return x.id === item.id; });
              if (inList) {
                inList.votes_count = updated.votes_count;
                inList.viewer_has_voted = updated.viewer_has_voted;
                if (item.is_author) inList.is_author = true;
                draw();
              }
              var countEl = sheetContent.querySelector(".sheet-votes-num");
              var labelEl = sheetContent.querySelector(".sheet-votes-label");
              if (countEl) countEl.textContent = item.votes_count;
              if (labelEl) labelEl.textContent = pluralVotes(item.votes_count);
              if (checkIsAuthor(item) && !isSite) {
                voteBtn.textContent = "✓ " + t.youAuthor;
                voteBtn.classList.add("voted", "is-author");
                voteBtn.disabled = true;
                voteBtn.title = t.cantRemoveAuthorVote;
              } else {
                voteBtn.textContent = item.viewer_has_voted ? "✓ " + t.supported : (t.addVote || t.support);
                voteBtn.classList.toggle("voted", item.viewer_has_voted);
                voteBtn.disabled = false;
              }
              track(item.viewer_has_voted ? "wanted_vote" : "wanted_vote_cancel", {
                proposal_id: item.id,
                source_type: item.source_type || "driver_demand",
                location_type: item.location_type,
                power_status: item.power_status,
                preferred_charger_type: item.preferred_charger_type
              });
            }).catch(function (err) {
              voteBtn.disabled = false;
              console.warn("Vote error:", err);
            });
          });
        };

        WantedApi.getVote(item.id).then(function (res) {
          if (res) {
            if (res.is_author) item.is_author = true;
            var isSite = item.source_type === "site_offer";
            var isAuthor = checkIsAuthor(item);
            if (isAuthor && !isSite) {
              item.viewer_has_voted = true;
              voteBtn.textContent = "✓ " + t.youAuthor;
              voteBtn.classList.add("voted", "is-author");
              voteBtn.disabled = true;
              voteBtn.title = t.cantRemoveAuthorVote;
            } else if (res.voted != null || res.viewer_has_voted != null || res.hasVoted != null) {
              var hasVoted = Boolean(res.voted || res.viewer_has_voted || res.hasVoted);
              item.viewer_has_voted = hasVoted;
              voteBtn.textContent = hasVoted ? "✓ " + t.supported : (t.addVote || t.support);
              voteBtn.classList.toggle("voted", hasVoted);
            }
          }
        }).catch(function () {});
      }

      var shareBtn = document.getElementById("sheet-share-btn");
      if (shareBtn) {
        shareBtn.onclick = function (e) {
          e.preventDefault();
          shareProposal(item);
        };
      }
    }

    sheetClose.onclick = closeSheet;
    sheet.querySelector(".sheet-backdrop").onclick = closeSheet;
    document.addEventListener("keydown", function (event) {
      if (event.key === "Escape" && !sheet.hidden) closeSheet();
    });

    var map = null;
    var userMarker = null;
    var cluster = null;
    var markers = [];
    var items = [];
    var requestNumber = 0;

    function updateMainLocation(lat, lng) {
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) return;
      if (userMarker) {
        userMarker.setPosition({ lat: lat, lng: lng });
        userMarker.setVisible(true);
      }
    }

    function clearMarkers() {
      if (cluster && typeof cluster.clearMarkers === "function") {
        cluster.clearMarkers();
      }
      markers.forEach(function (marker) { marker.setMap(null); });
      markers = [];
    }

    function draw() {
      clearMarkers();

      if (map) {
        var hasClusterer = Boolean(window.markerClusterer && window.markerClusterer.MarkerClusterer);
        items.forEach(function (item) {
          var opts = markerOptions(item, hasClusterer ? null : map);
          var marker = new google.maps.Marker(opts);
          marker.addListener("click", function () {
            document.getElementById("results").innerHTML = card(item);
            showSheet(item);
          });
          markers.push(marker);
        });

        if (hasClusterer) {
          if (!cluster) {
            cluster = new window.markerClusterer.MarkerClusterer({ map: map, markers: markers });
          } else {
            cluster.addMarkers(markers);
          }
        }
      }

      document.getElementById("results").innerHTML = items.length
        ? items.slice().sort(function (a, b) { return b.votes_count - a.votes_count; }).slice(0, 8).map(card).join("")
        : '<div class="empty"><button type="button" class="empty-add-btn" aria-label="' + esc(t.propose) + '">＋</button><p>' + esc(t.empty) + "</p></div>";
    }

    function boundsForRequest() {
      if (!map || !map.getBounds()) return null;
      var bounds = map.getBounds();
      return {
        south: bounds.getSouthWest().lat(),
        north: bounds.getNorthEast().lat(),
        west: bounds.getSouthWest().lng(),
        east: bounds.getNorthEast().lng()
      };
    }

    var progressEl = null;
    function setProgress(loading) {
      if (!progressEl) progressEl = document.getElementById("map-progress");
      if (progressEl) {
        progressEl.classList.toggle("is-active", Boolean(loading));
      }
    }

    function load() {
      var number = ++requestNumber;
      var filters = currentSourceFilter ? { source_type: currentSourceFilter } : {};
      setProgress(true);
      WantedApi.list(boundsForRequest(), filters).then(function (response) {
        if (number !== requestNumber) return;
        setProgress(false);
        items = response.items || [];
        draw();
      }).catch(function () {
        if (number === requestNumber) {
          setProgress(false);
          document.getElementById("results").innerHTML = '<p class="error-box">' + t.loadError + "</p>";
        }
      });
    }

    var debouncedLoad = WantedCore.debounce(load, 500);

    var initialSavedState = loadSavedMapState();
    var defaultCenter = initialSavedState ? [initialSavedState.lat, initialSavedState.lng] : [48.1, 67.7];
    var defaultZoom = initialSavedState ? initialSavedState.zoom : 5;

    createMap("wanted-map", defaultCenter, defaultZoom, function (createdMap) {
      map = createdMap;
      userMarker = createUserLocationMarker(map);
      if (!initialSavedState) {
        map.fitBounds({ south: 40.5, west: 46, north: 55.5, east: 88.5 }, 40);
      }

      function updateSavedMapPos() {
        if (!map) return;
        var c = map.getCenter();
        var z = map.getZoom();
        if (c && Number.isFinite(z)) {
          saveMapState(c.lat(), c.lng(), z);
        }
      }

      map.addListener("idle", function () {
        updateSavedMapPos();
        debouncedLoad();
      });
      load();

      addLocationControl(map, function (btn) {
        if (!navigator.geolocation) return alert(t.locateError);
        if (btn) btn.classList.add("is-loading");
        navigator.geolocation.getCurrentPosition(function (position) {
          if (btn) btn.classList.remove("is-loading");
          var lat = position.coords.latitude;
          var lng = position.coords.longitude;
          if (Number.isFinite(lat) && Number.isFinite(lng)) {
            updateMainLocation(lat, lng);
            map.panTo({ lat: lat, lng: lng });
            map.setZoom(13);
            saveMapState(lat, lng, 13);
          }
        }, function () {
          if (btn) btn.classList.remove("is-loading");
          alert(t.locateError);
        }, {
          enableHighAccuracy: true,
          timeout: 10000,
          maximumAge: 0
        });
      });

      if (navigator.geolocation) {
        navigator.geolocation.getCurrentPosition(function (position) {
          var lat = position.coords.latitude;
          var lng = position.coords.longitude;
          if (Number.isFinite(lat) && Number.isFinite(lng)) {
            updateMainLocation(lat, lng);
            if (!initialSavedState) {
              map.setCenter({ lat: lat, lng: lng });
              map.setZoom(12);
              saveMapState(lat, lng, 12);
            }
          }
        }, function () {}, {
          enableHighAccuracy: false,
          timeout: 7000,
          maximumAge: 300000
        });
      }
    });
  }

  function renderNew(session) {
    track("wanted_create_started");
    track("wanted_create_start");

    var lat = Number(params.get("lat"));
    var lng = Number(params.get("lng"));
    var initialValid = Number.isFinite(lat) && Number.isFinite(lng) && WantedCore.validCoordinate(lat, lng);
    var point = { latitude: initialValid ? lat : 43.2389, longitude: initialValid ? lng : 76.8897 };

    var selectedSource = null;
    var currentStep = 0; // 0 = source selection, 1..4 = wizard steps

    var state = {
      placeLabel: "",
      locationType: "residential",
      // driver
      reason: "",
      chargerType: "unknown",
      connectors: [],
      authorCommentDriver: "",
      // site
      siteName: "",
      siteRole: "owner",
      representativeConfirmed: false,
      parkingSpacesAvailable: "1",
      siteAccess: "24_7",
      powerStatus: "unknown",
      availablePower: "",
      preferredChargerType: "unknown",
      cooperationTypes: ["provide_site"],
      contactName: (session && session.user && (session.user.displayName || (session.user.email ? session.user.email.split("@")[0] : ""))) || "",
      contactPhone: "",
      contactEmail: (session && session.user && session.user.email) || "",
      authorCommentSite: ""
    };

    var map = null;
    var marker = null;
    var userMarker = null;
    var geocoder = null;

    function renderShell() {
      var isWizard = currentStep >= 1;
      var headHtml = isWizard
        ? '<div class="create-head"><p class="eyebrow">' + t.step + ' <span id="step-number">' + currentStep + '</span> / 4</p><div class="progress"><i style="width:' + (currentStep * 25) + '%"></i></div></div>'
        : '';

      root.innerHTML = '<main class="page create-page">' + header(true) + headHtml +
        '<div id="form-container"></div>' +
        '<dialog id="duplicate"><div class="dialog-body"><h2 id="dup-title">' +
        esc(t.duplicateTitle) + '</h2><p id="dup-desc" class="hint"></p><div id="duplicate-card"></div><div class="dialog-actions" id="dup-actions">' +
        '<button value="cancel" class="secondary" id="dup-cancel-btn">' + esc(t.duplicateContinue) + '</button>' +
        '<button id="support-duplicate" class="primary">' + esc(t.duplicateSupport) + '</button>' +
        "</div></div></dialog></main>";

      bindHeader();
      renderContent();
      window.scrollTo(0, 0);
      if (document.documentElement) document.documentElement.scrollTop = 0;
      if (document.body) document.body.scrollTop = 0;
    }

    function renderContent() {
      var container = document.getElementById("form-container");
      if (!container) return;

      if (currentStep === 0) {
        renderSourceSelector(container);
      } else if (selectedSource === "driver_demand") {
        renderDriverWizard(container);
      } else {
        renderSiteWizard(container);
      }
    }

    function renderSourceSelector(container) {
      container.innerHTML = '<section class="panel wizard">' +
        '<h2>' + esc(t.sourceTypeTitle) + '</h2>' +
        '<p class="hint">' + esc(t.sourceTypeSubtitle) + '</p>' +
        '<div class="source-selector-grid">' +
        '<button type="button" class="source-card ' + (selectedSource === "driver_demand" ? "is-selected" : "") + '" id="select-driver">' +
        '<div class="source-card-icon">🚗</div>' +
        '<h3>' + esc(t.driverDemandTitle) + '</h3>' +
        '<p>' + esc(t.driverDemandDesc) + '</p>' +
        '</button>' +
        '<button type="button" class="source-card ' + (selectedSource === "site_offer" ? "is-selected" : "") + '" id="select-site">' +
        '<div class="source-card-icon">🏢</div>' +
        '<h3>' + esc(t.siteOfferTitle) + '</h3>' +
        '<p>' + esc(t.siteOfferDesc) + '</p>' +
        '</button>' +
        '</div>' +
        '</section>';

      var selectDriver = document.getElementById("select-driver");
      var selectSite = document.getElementById("select-site");

      if (selectDriver) {
        selectDriver.onclick = function () {
          selectedSource = "driver_demand";
          track("wanted_source_selected", { source_type: "driver_demand" });
          currentStep = 1;
          renderShell();
        };
      }

      if (selectSite) {
        selectSite.onclick = function () {
          selectedSource = "site_offer";
          track("wanted_source_selected", { source_type: "site_offer" });
          currentStep = 1;
          renderShell();
        };
      }
    }

    function formatGeocodeAddress(result) {
      if (!result) return "";
      var components = result.address_components || [];
      function get(type) {
        for (var i = 0; i < components.length; i++) {
          if (components[i].types && components[i].types.indexOf(type) !== -1) {
            return components[i].long_name;
          }
        }
        return "";
      }

      var route = get("route");
      var streetNumber = get("street_number");
      var neighborhood = get("neighborhood") || get("sublocality_level_1") || get("sublocality");
      var premise = get("premise") || get("subpremise") || get("point_of_interest") || get("establishment");
      var city = get("locality") || get("sublocality") || get("administrative_area_level_2") || get("administrative_area_level_1");

      var street = "";
      if (route) {
        street = streetNumber ? (route + ", " + streetNumber) : route;
      } else if (neighborhood) {
        street = streetNumber ? (neighborhood + ", " + streetNumber) : neighborhood;
      } else if (premise) {
        street = premise;
      }

      if (city && street) {
        if (street.indexOf(city) === -1) {
          return city + ", " + street;
        }
        return street;
      }
      if (street) return street;
      if (city) return city;

      var formatted = result.formatted_address || "";
      var country = get("country");
      var postalCode = get("postal_code");

      if (country) {
        formatted = formatted.replace(new RegExp(",?\\s*" + country.replace(/[-/\\^$*+?.()|[\]{}]/g, "\\$&") + "\\b", "gi"), "");
      }
      if (postalCode) {
        formatted = formatted.replace(new RegExp("\\b" + postalCode + "\\b", "g"), "");
      }
      return formatted
        .replace(/,?\s*(Казахстан|Kazakhstan|Қазақстан)\b/gi, "")
        .replace(/\b\d{6}\b/g, "")
        .replace(/\s+,/g, ",")
        .replace(/,\s*,+/g, ",")
        .replace(/^\s*,\s*|\s*,\s*$/g, "")
        .trim();
    }

    function reverseGeocode(lat, lng) {
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) return;
      if (typeof google === "undefined" || !google.maps || !google.maps.Geocoder) return;
      if (!geocoder) {
        geocoder = new google.maps.Geocoder();
      }
      geocoder.geocode({ location: { lat: lat, lng: lng } }, function (results, status) {
        if (status === "OK" && results && results.length > 0) {
          var formatted = formatGeocodeAddress(results[0]);
          if (formatted) {
            state.placeLabel = formatted;
            var input = document.querySelector('input[name="placeLabel"]');
            if (input) input.value = formatted;
          }
        }
      });
    }

    function initPickMap() {
      createMap("pick-map", [point.latitude, point.longitude], initialValid ? 16 : 13, function (createdMap) {
        map = createdMap;
        userMarker = createUserLocationMarker(map);
        marker = new google.maps.Marker(pinMarkerOptions({ lat: point.latitude, lng: point.longitude }, map, true));

        if (initialValid && (!state.placeLabel || !state.placeLabel.trim())) {
          reverseGeocode(point.latitude, point.longitude);
        }

        marker.addListener("dragend", function (event) {
          point = { latitude: event.latLng.lat(), longitude: event.latLng.lng() };
          reverseGeocode(point.latitude, point.longitude);
        });

        map.addListener("click", function (event) {
          point = { latitude: event.latLng.lat(), longitude: event.latLng.lng() };
          marker.setPosition(event.latLng);
          reverseGeocode(point.latitude, point.longitude);
        });

        addLocationControl(map, function (btn) {
          locate(btn);
        });

        if (navigator.geolocation) {
          navigator.geolocation.getCurrentPosition(function (position) {
            var userLat = position.coords.latitude;
            var userLng = position.coords.longitude;
            if (Number.isFinite(userLat) && Number.isFinite(userLng)) {
              var userLatLng = { lat: userLat, lng: userLng };
              if (userMarker) {
                userMarker.setPosition(userLatLng);
                userMarker.setVisible(true);
              }
              if (!initialValid) {
                point = { latitude: userLat, longitude: userLng };
                if (marker) marker.setPosition(userLatLng);
                if (map) {
                  map.setCenter(userLatLng);
                  map.setZoom(16);
                }
                reverseGeocode(userLat, userLng);
              }
            }
          }, function () {}, {
            enableHighAccuracy: false,
            timeout: 7000,
            maximumAge: 300000
          });
        }
      });
    }

    function locate(button) {
      if (!navigator.geolocation) {
        alert(t.locateError);
        return;
      }
      if (button) button.classList.add("is-loading");
      navigator.geolocation.getCurrentPosition(function (position) {
        if (button) button.classList.remove("is-loading");
        var userLat = position.coords.latitude;
        var userLng = position.coords.longitude;
        if (Number.isFinite(userLat) && Number.isFinite(userLng)) {
          point = { latitude: userLat, longitude: userLng };
          var latLng = { lat: userLat, lng: userLng };
          if (userMarker) {
            userMarker.setPosition(latLng);
            userMarker.setVisible(true);
          }
          if (marker) marker.setPosition(latLng);
          if (map) {
            map.panTo(latLng);
            map.setZoom(16);
          }
          reverseGeocode(userLat, userLng);
        }
      }, function () {
        if (button) button.classList.remove("is-loading");
        alert(t.locateError);
      }, {
        enableHighAccuracy: true,
        timeout: 10000,
        maximumAge: 0
      });
    }

    function renderDriverWizard(container) {
      var locationsHtml = Object.keys(t.locations).map(function (key) {
        return choice("locationType", key, t.locations[key], state.locationType === key);
      }).join("");

      var chargersHtml = Object.keys(t.chargers).map(function (key) {
        return choice("chargerType", key, t.chargers[key], state.chargerType === key);
      }).join("");

      var connectorsHtml = ["GB/T", "CCS 2 (Type 2)", "CHAdeMO", "NACS"].map(function (name) {
        return multiChoice("connectors", name, name, state.connectors.indexOf(name) >= 0);
      }).join("");

      container.innerHTML = '<form id="proposal-form" class="panel wizard" novalidate>' +
        '<section class="wizard-step ' + (currentStep === 1 ? 'active' : '') + '" data-step="1">' +
        '<h2>' + t.placeStep + '</h2>' +
        '<p class="hint">' + t.placeHelp + '</p>' +
        '<div id="pick-map" class="pick-map"></div>' +
        '<button type="button" class="secondary locate" id="locate">⌖ ' + t.useLocation + '</button>' +
        '<label>' + t.address +
        '<input name="placeLabel" maxlength="160" value="' + esc(state.placeLabel) + '" placeholder="Алматы, улица…"></label>' +
        '</section>' +

        '<section class="wizard-step ' + (currentStep === 2 ? 'active' : '') + '" data-step="2">' +
        '<h2>' + t.locationStep + '</h2>' +
        '<div class="choices">' + locationsHtml + '</div>' +
        '</section>' +

        '<section class="wizard-step ' + (currentStep === 3 ? 'active' : '') + '" data-step="3">' +
        '<h2>' + t.reasonStep + '</h2>' +
        '<label><textarea name="reason" minlength="2" maxlength="500" required placeholder="' +
        t.reasonPlaceholder + '">' + esc(state.reason) + '</textarea></label>' +
        '</section>' +

        '<section class="wizard-step ' + (currentStep === 4 ? 'active' : '') + '" data-step="4">' +
        '<h2>' + t.chargerStep + '</h2>' +
        '<div class="choices horizontal">' + chargersHtml + '</div>' +
        '<fieldset class="connector-field"><legend>' + t.connectors + '</legend>' +
        '<div class="choices connector-choices">' + connectorsHtml + '</div></fieldset>' +
        '<label>' + t.comment +
        '<textarea name="authorComment" maxlength="500">' + esc(state.authorCommentDriver) + '</textarea></label>' +
        '</section>' +

        '<p class="error-box" id="error-box" hidden></p>' +
        '<div class="wizard-actions">' +
        '<button type="button" id="prev" class="secondary">' + t.prev + '</button>' +
        '<button type="button" id="next" class="primary" ' + (currentStep === 4 ? 'hidden' : '') + '>' + t.next + '</button>' +
        '<button type="submit" id="submit" class="primary" ' + (currentStep !== 4 ? 'hidden' : '') + '>' + t.submit + '</button>' +
        '</div></form>';

      bindWizardEvents("driver_demand");
    }

    function renderSiteWizard(container) {
      var locationsHtml = Object.keys(t.locations).map(function (key) {
        return choice("locationType", key, t.locations[key], state.locationType === key);
      }).join("");

      var siteRolesHtml = Object.keys(t.siteRoles || {}).map(function (key) {
        return choice("siteRole", key, t.siteRoles[key], state.siteRole === key);
      }).join("");

      var parkingSpacesHtml = Object.keys(t.parkingSpaces || {}).map(function (key) {
        return choice("parkingSpacesAvailable", key, t.parkingSpaces[key], state.parkingSpacesAvailable === key);
      }).join("");

      var siteAccessHtml = Object.keys(t.siteAccesses || {}).map(function (key) {
        return choice("siteAccess", key, t.siteAccesses[key], state.siteAccess === key);
      }).join("");

      var powerStatusHtml = Object.keys(t.powerStatuses || {}).map(function (key) {
        return choice("powerStatus", key, t.powerStatuses[key], state.powerStatus === key);
      }).join("");

      var availablePowerHtml = Object.keys(t.availablePowers || {}).map(function (key) {
        return choice("availablePower", key, t.availablePowers[key], state.availablePower === key);
      }).join("");

      var preferredChargersHtml = Object.keys(t.preferredChargers || {}).map(function (key) {
        return choice("preferredChargerType", key, t.preferredChargers[key], state.preferredChargerType === key);
      }).join("");

      var cooperationHtml = Object.keys(t.cooperationOptions || {}).map(function (key) {
        var isChecked = state.cooperationTypes.indexOf(key) >= 0;
        return multiChoice("cooperationTypes", key, t.cooperationOptions[key], isChecked);
      }).join("");

      container.innerHTML = '<form id="proposal-form" class="panel wizard" novalidate>' +
        // Step 1: Location & address
        '<section class="wizard-step ' + (currentStep === 1 ? 'active' : '') + '" data-step="1">' +
        '<h2>' + t.placeStep + '</h2>' +
        '<p class="hint">' + t.placeHelp + '</p>' +
        '<div id="pick-map" class="pick-map"></div>' +
        '<button type="button" class="secondary locate" id="locate">⌖ ' + t.useLocation + '</button>' +
        '<label>' + t.address +
        '<input name="placeLabel" maxlength="160" value="' + esc(state.placeLabel) + '" placeholder="Алматы, улица…"></label>' +
        '</section>' +

        // Step 2: Site details
        '<section class="wizard-step ' + (currentStep === 2 ? 'active' : '') + '" data-step="2">' +
        '<h2>' + esc(t.siteNameLabel) + '</h2>' +
        '<label>' + esc(t.siteNameLabel) +
        '<input name="siteName" maxlength="160" required value="' + esc(state.siteName) + '" placeholder="' + esc(t.siteNamePlaceholder) + '"></label>' +
        '<h3 class="subhead">' + esc(t.locationStep) + '</h3>' +
        '<div class="choices">' + locationsHtml + '</div>' +
        '<h3 class="subhead">' + esc(t.siteRoleLabel) + '</h3>' +
        '<div class="choices">' + siteRolesHtml + '</div>' +
        '<label class="checkbox-label">' +
        '<input type="checkbox" name="representativeConfirmed" ' + (state.representativeConfirmed ? 'checked' : '') + ' required>' +
        '<span>' + esc(t.representativeConfirmed) + '</span>' +
        '</label>' +
        '</section>' +

        // Step 3: Capacity & Power
        '<section class="wizard-step ' + (currentStep === 3 ? 'active' : '') + '" data-step="3">' +
        '<h2>' + esc(t.parkingSpacesQuestion) + '</h2>' +
        '<div class="choices">' + parkingSpacesHtml + '</div>' +
        '<h3 class="subhead">' + esc(t.siteAccessLabel) + '</h3>' +
        '<div class="choices">' + siteAccessHtml + '</div>' +
        '<h3 class="subhead">' + esc(t.powerStatusQuestion) + '</h3>' +
        '<div class="choices">' + powerStatusHtml + '</div>' +
        '<div id="available-power-group" ' + (state.powerStatus === "available" ? "" : "hidden") + '>' +
        '<h3 class="subhead">' + esc(t.availablePowerLabel) + '</h3>' +
        '<div class="choices">' + availablePowerHtml + '</div>' +
        '</div>' +
        '<h3 class="subhead">' + esc(t.preferredChargerLabel) + '</h3>' +
        '<div class="choices">' + preferredChargersHtml + '</div>' +
        '</section>' +

        // Step 4: Cooperation & Contacts
        '<section class="wizard-step ' + (currentStep === 4 ? 'active' : '') + '" data-step="4">' +
        '<h2>' + esc(t.cooperationLabel) + '</h2>' +
        '<p class="form-field-hint">' + esc(t.cooperationHint) + '</p>' +
        '<div class="choices">' + cooperationHtml + '</div>' +
        '<h3 class="subhead">' + esc(t.contactNameLabel) + '</h3>' +
        '<label>' + esc(t.contactNameLabel) +
        '<input name="contactName" maxlength="120" required value="' + esc(state.contactName) + '" placeholder="' + esc(t.contactNamePlaceholder) + '"></label>' +
        '<label>' + esc(t.contactPhoneLabel) +
        '<input type="tel" name="contactPhone" maxlength="50" required value="' + esc(state.contactPhone) + '" placeholder="' + esc(t.contactPhonePlaceholder) + '"></label>' +
        '<label>' + esc(t.contactEmailLabel) +
        '<input type="email" name="contactEmail" maxlength="120" value="' + esc(state.contactEmail) + '" placeholder="' + esc(t.contactEmailPlaceholder) + '"></label>' +
        '<label>' + esc(t.authorCommentSiteLabel) +
        '<textarea name="authorComment" maxlength="1000" placeholder="' + esc(t.authorCommentSitePlaceholder) + '">' + esc(state.authorCommentSite) + '</textarea>' +
        '<span class="form-field-hint">' + esc(t.authorCommentSiteHint) + '</span>' +
        '</label>' +
        '</section>' +

        '<p class="error-box" id="error-box" hidden></p>' +
        '<div class="wizard-actions">' +
        '<button type="button" id="prev" class="secondary">' + t.prev + '</button>' +
        '<button type="button" id="next" class="primary" ' + (currentStep === 4 ? 'hidden' : '') + '>' + t.next + '</button>' +
        '<button type="submit" id="submit" class="primary" ' + (currentStep !== 4 ? 'hidden' : '') + '>' + (t.submitSiteOffer || t.submit) + '</button>' +
        '</div></form>';

      bindWizardEvents("site_offer");
    }

    function syncStateFromForm(type) {
      var form = document.getElementById("proposal-form");
      if (!form) return;
      var data = new FormData(form);

      if (data.has("placeLabel")) state.placeLabel = data.get("placeLabel") || "";
      if (data.has("locationType")) state.locationType = data.get("locationType") || state.locationType;

      if (type === "driver_demand") {
        if (data.has("reason")) state.reason = data.get("reason") || "";
        if (data.has("chargerType")) state.chargerType = data.get("chargerType") || state.chargerType;
        state.connectors = data.getAll("connectors") || [];
        if (data.has("authorComment")) state.authorCommentDriver = data.get("authorComment") || "";
      } else {
        if (data.has("siteName")) state.siteName = data.get("siteName") || "";
        if (data.has("siteRole")) state.siteRole = data.get("siteRole") || state.siteRole;
        state.representativeConfirmed = form.representativeConfirmed ? form.representativeConfirmed.checked : false;
        if (data.has("parkingSpacesAvailable")) state.parkingSpacesAvailable = data.get("parkingSpacesAvailable") || state.parkingSpacesAvailable;
        if (data.has("siteAccess")) state.siteAccess = data.get("siteAccess") || state.siteAccess;
        if (data.has("powerStatus")) state.powerStatus = data.get("powerStatus") || state.powerStatus;
        if (data.has("availablePower")) state.availablePower = data.get("availablePower") || "";
        if (data.has("preferredChargerType")) state.preferredChargerType = data.get("preferredChargerType") || state.preferredChargerType;
        state.cooperationTypes = data.getAll("cooperationTypes") || [];
        if (data.has("contactName")) state.contactName = data.get("contactName") || "";
        if (data.has("contactPhone")) state.contactPhone = data.get("contactPhone") || "";
        if (data.has("contactEmail")) state.contactEmail = data.get("contactEmail") || "";
        if (data.has("authorComment")) state.authorCommentSite = data.get("authorComment") || "";
      }
    }

    function bindWizardEvents(type) {
      if (currentStep === 1) {
        initPickMap();
        var locateBtn = document.getElementById("locate");
        if (locateBtn) {
          locateBtn.onclick = function () { locate(locateBtn); };
        }
      }

      var form = document.getElementById("proposal-form");
      var errorBox = document.getElementById("error-box");
      var prevBtn = document.getElementById("prev");
      var nextBtn = document.getElementById("next");
      var submitBtn = document.getElementById("submit");

      if (type === "site_offer" && currentStep === 3) {
        var powerInputs = form.querySelectorAll('input[name="powerStatus"]');
        var powerGroup = document.getElementById("available-power-group");
        powerInputs.forEach(function (radio) {
          radio.onchange = function () {
            if (radio.value === "available") {
              if (powerGroup) powerGroup.hidden = false;
            } else {
              if (powerGroup) powerGroup.hidden = true;
              state.availablePower = "";
              form.querySelectorAll('input[name="availablePower"]').forEach(function (apRadio) {
                apRadio.checked = false;
              });
            }
          };
        });
      }

      if (prevBtn) {
        prevBtn.onclick = function () {
          syncStateFromForm(type);
          if (currentStep === 1) {
            currentStep = 0;
            renderShell();
          } else {
            currentStep--;
            renderShell();
          }
        };
      }

      if (nextBtn) {
        nextBtn.onclick = function () {
          syncStateFromForm(type);
          errorBox.hidden = true;

          // Step validation
          if (type === "driver_demand") {
            if (currentStep === 3 && (!state.reason.trim() || state.reason.trim().length < 2)) {
              errorBox.textContent = t.validation;
              errorBox.hidden = false;
              if (form.reason) {
                form.reason.focus();
                form.reason.scrollIntoView({ behavior: "smooth", block: "center" });
              }
              return;
            }
          } else {
            if (currentStep === 2) {
              if (!state.siteName.trim() || state.siteName.trim().length < 2) {
                errorBox.textContent = t.validation;
                errorBox.hidden = false;
                if (form.siteName) {
                  form.siteName.focus();
                  form.siteName.scrollIntoView({ behavior: "smooth", block: "center" });
                }
                return;
              }
              if (!state.representativeConfirmed) {
                errorBox.textContent = t.validation;
                errorBox.hidden = false;
                if (form.representativeConfirmed) {
                  form.representativeConfirmed.focus();
                  form.representativeConfirmed.scrollIntoView({ behavior: "smooth", block: "center" });
                }
                return;
              }
            }
            if (currentStep === 3) {
              if (!state.parkingSpacesAvailable || !state.siteAccess || !state.powerStatus) {
                errorBox.textContent = t.validation;
                errorBox.hidden = false;
                errorBox.scrollIntoView({ behavior: "smooth", block: "center" });
                return;
              }
            }
          }

          currentStep++;
          renderShell();
        };
      }

      if (form) {
        form.onsubmit = function (event) {
          event.preventDefault();
          syncStateFromForm(type);
          errorBox.hidden = true;

          var authorName = (session && session.user && (session.user.displayName || session.user.email)) || undefined;
          var rawPlaceLabel = (state.placeLabel || "").trim();
          var payloadInput;

          if (type === "site_offer") {
            payloadInput = {
              source_type: "site_offer",
              location: { latitude: point.latitude, longitude: point.longitude },
              place_label: rawPlaceLabel || state.siteName || (t.locations[state.locationType] || t.placeStep),
              location_type: state.locationType,
              site_name: state.siteName,
              site_role: state.siteRole,
              representative_confirmed: state.representativeConfirmed,
              parking_spaces_available: state.parkingSpacesAvailable,
              site_access: state.siteAccess,
              power_status: state.powerStatus,
              preferred_charger_type: state.preferredChargerType || "unknown",
              cooperation_types: state.cooperationTypes,
              contact_name: state.contactName,
              contact_phone: state.contactPhone,
              contact_email: state.contactEmail || undefined,
              author_comment: state.authorCommentSite || undefined
            };
            if (state.powerStatus === "available" && state.availablePower) {
              payloadInput.available_power = state.availablePower;
            }
          } else {
            payloadInput = {
              source_type: "driver_demand",
              location: { latitude: point.latitude, longitude: point.longitude },
              place_label: rawPlaceLabel || (t.locations[state.locationType] || t.placeStep),
              location_type: state.locationType,
              reason: state.reason,
              frequency: "unspecified",
              charger_type: state.chargerType,
              connectors: state.connectors,
              author_comment: state.authorCommentDriver,
              author_name: authorName
            };
          }

          var checked = WantedCore.validateProposal(payloadInput);
          if (!checked.valid) {
            errorBox.textContent = t.validation;
            errorBox.hidden = false;
            errorBox.scrollIntoView({ behavior: "smooth", block: "center" });
            return;
          }

          submitBtn.disabled = true;

          WantedApi.nearby(checked.value, checked.value.source_type).then(function (response) {
            var items = (response && response.items) || [];
            if (!items.length) {
              return publish(checked.value, type);
            }

            var item = items[0];
            var dialog = document.getElementById("duplicate");
            var dupTitle = document.getElementById("dup-title");
            var dupDesc = document.getElementById("dup-desc");
            var dupActions = document.getElementById("dup-actions");
            var dupCard = document.getElementById("duplicate-card");

            var action = item.duplicate_action;
            if (!action) {
              if (type === "driver_demand") {
                action = item.source_type === "site_offer" ? "support_site_offer" : "vote_existing_demand";
              } else {
                action = item.source_type === "site_offer" ? "verify_same_site" : "create_and_match_demand";
              }
            }

            dupCard.innerHTML = card(item);

            if (action === "vote_existing_demand") {
              dupTitle.textContent = t.nearbyVoteDemandTitle;
              dupDesc.textContent = t.nearbyVoteDemandText;
              dupActions.innerHTML = '<button type="button" class="secondary" id="dup-continue-btn">' + esc(t.nearbyCreateAnyway || t.duplicateContinue) + '</button>' +
                '<button type="button" class="primary" id="dup-support-btn">' + esc(t.nearbyVoteDemandAction || t.duplicateSupport) + '</button>';
              document.getElementById("dup-continue-btn").onclick = function () {
                dialog.close();
                publish(checked.value, type);
              };
              document.getElementById("dup-support-btn").onclick = function () {
                WantedApi.vote(item.id, true).then(function () { navigate("/wanted/" + item.id); });
              };
            } else if (action === "verify_same_site") {
              dupTitle.textContent = t.nearbyVerifySiteTitle;
              dupDesc.textContent = t.nearbyVerifySiteText;
              dupActions.innerHTML = '<button type="button" class="secondary" id="dup-continue-btn">' + esc(t.nearbyCreateAnyway || t.duplicateContinue) + '</button>' +
                '<button type="button" class="primary" id="dup-open-btn">' + esc(t.nearbyVerifySiteAction || t.open) + '</button>';
              document.getElementById("dup-continue-btn").onclick = function () {
                dialog.close();
                publish(checked.value, type);
              };
              document.getElementById("dup-open-btn").onclick = function () {
                navigate("/wanted/" + item.id);
              };
            } else if (action === "support_site_offer") {
              dupTitle.textContent = t.nearbySupportOfferTitle;
              dupDesc.textContent = t.nearbySupportOfferText;
              dupActions.innerHTML = '<button type="button" class="secondary" id="dup-continue-btn">' + esc(t.nearbyCreateAnyway || t.duplicateContinue) + '</button>' +
                '<button type="button" class="primary" id="dup-support-btn">' + esc(t.nearbySupportOfferAction || t.duplicateSupport) + '</button>';
              document.getElementById("dup-continue-btn").onclick = function () {
                dialog.close();
                publish(checked.value, type);
              };
              document.getElementById("dup-support-btn").onclick = function () {
                WantedApi.vote(item.id, true).then(function () { navigate("/wanted/" + item.id); });
              };
            } else if (action === "create_and_match_demand") {
              dupTitle.textContent = t.nearbyMatchDemandTitle;
              dupDesc.textContent = t.nearbyMatchDemandText;
              dupActions.innerHTML = '<button type="button" class="primary" id="dup-match-btn">' + esc(t.nearbyMatchDemandAction || t.next) + '</button>';
              document.getElementById("dup-match-btn").onclick = function () {
                dialog.close();
                publish(checked.value, type);
              };
            } else {
              dupTitle.textContent = t.duplicateTitle;
              dupDesc.textContent = "";
              dupActions.innerHTML = '<button type="button" class="secondary" id="dup-continue-btn">' + esc(t.duplicateContinue) + '</button>' +
                '<button type="button" class="primary" id="dup-support-btn">' + esc(t.duplicateSupport) + '</button>';
              document.getElementById("dup-continue-btn").onclick = function () {
                dialog.close();
                publish(checked.value, type);
              };
              document.getElementById("dup-support-btn").onclick = function () {
                WantedApi.vote(item.id, true).then(function () { navigate("/wanted/" + item.id); });
              };
            }

            try {
              dialog.showModal();
            } catch (e) {
              dialog.setAttribute("open", "");
            }
            submitBtn.disabled = false;
          }).catch(function () {
            publish(checked.value, type);
          });
        };
      }
    }

    function openCreatedModal(item, type) {
      var shareUrl = location.origin + "/wanted/" + encodeURIComponent(item.id);
      var copySvg = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="13" height="13" rx="2" ry="2"></rect><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path></svg>';
      var shareSvg = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8"/><polyline points="16 6 12 2 8 6"/><line x1="12" y1="2" x2="12" y2="15"/></svg>';

      var isSite = type === "site_offer";
      var title = isSite ? (t.thankYouSiteTitle || t.thankYouTitle) : t.thankYouTitle;
      var text = isSite ? (t.thankYouSiteText || t.thankYouText) : t.thankYouText;
      var placeName = isSite && item.site_name ? (item.site_name + " · " + item.place_label) : item.place_label;

      var dialogHtml = '<dialog id="created-dialog" class="created-modal">' +
        '<div class="dialog-body created-dialog-body">' +
        '<div class="created-icon-wrap"><span class="created-emoji">' + (isSite ? '🏢' : '🎉') + '</span></div>' +
        '<h2>' + esc(title) + '</h2>' +
        '<p class="created-place-name"><strong>' + esc(placeName) + '</strong></p>' +
        '<p class="created-desc">' + esc(text) + '</p>' +
        '<div class="created-actions">' +
        '<button type="button" id="created-copy-btn" class="primary created-action-btn">' +
        copySvg + '<span>' + esc(t.copyLink) + '</span>' +
        '</button>' +
        (navigator.share ? '<button type="button" id="created-share-btn" class="secondary created-action-btn">' +
        shareSvg + '<span>' + esc(t.shareInChats) + '</span>' +
        '</button>' : '') +
        '<button type="button" id="created-done-btn" class="created-done-btn">' +
        esc(t.gotIt) +
        '</button>' +
        '</div>' +
        '</div>' +
        '</dialog>';

      document.body.insertAdjacentHTML("beforeend", dialogHtml);
      var dialog = document.getElementById("created-dialog");
      try {
        dialog.showModal();
      } catch (e) {
        dialog.setAttribute("open", "");
      }

      function goToDetail() {
        if (dialog) {
          if (typeof dialog.close === "function") dialog.close();
          else dialog.removeAttribute("open");
          dialog.remove();
        }
        navigate("/wanted/" + encodeURIComponent(item.id));
      }

      var copyBtn = document.getElementById("created-copy-btn");
      if (copyBtn) {
        copyBtn.onclick = function () {
          if (navigator.clipboard && navigator.clipboard.writeText) {
            navigator.clipboard.writeText(shareUrl).then(function () {
              copyBtn.innerHTML = '<span>' + esc(t.copiedLink) + '</span>';
              copyBtn.classList.add("btn-copied");
            }).catch(function () {
              prompt(t.copyLink, shareUrl);
            });
          } else {
            prompt(t.copyLink, shareUrl);
          }
        };
      }

      var shareBtn = document.getElementById("created-share-btn");
      if (shareBtn) {
        shareBtn.onclick = function () {
          shareProposal(item);
        };
      }

      var doneBtn = document.getElementById("created-done-btn");
      if (doneBtn) doneBtn.onclick = goToDetail;

      dialog.addEventListener("cancel", function (e) {
        e.preventDefault();
        goToDetail();
      });
    }

    function publish(value, type) {
      var submitBtn = document.getElementById("submit");
      var errorBox = document.getElementById("error-box");
      WantedApi.create(value).then(function (item) {
        if (type === "site_offer") {
          track("wanted_created", {
            source_type: "site_offer",
            location_type: item.location_type,
            power_status: item.power_status,
            preferred_charger_type: item.preferred_charger_type
          });
          track("wanted_site_offer_created", {
            source_type: "site_offer",
            location_type: item.location_type,
            power_status: item.power_status,
            preferred_charger_type: item.preferred_charger_type
          });
        } else {
          track("wanted_created", {
            source_type: "driver_demand",
            location_type: item.location_type
          });
          track("wanted_create_success", {
            proposal_id: item.id,
            source_type: "driver_demand",
            location_type: item.location_type
          });
        }
        openCreatedModal(item, type);
      }).catch(function (error) {
        if (submitBtn) submitBtn.disabled = false;
        if (errorBox) {
          errorBox.hidden = false;
          errorBox.textContent = error.status === 401 ? t.authText : t.loadError;
        }
      });
    }

    renderShell();
  }

  function renderDetail(id) {
    root.innerHTML = '<main class="page detail-page">' + header(true) +
      '<div class="page-loader" role="status" aria-live="polite"><div class="loader-spinner" aria-hidden="true"></div><p class="loader-text">' + esc(t.detailLoading) + '</p></div></main>';
    bindHeader();

    WantedApi.get(id).then(function (item) {
      if (!item) {
        var loader = root.querySelector(".page-loader");
        if (loader) loader.innerHTML = '<p class="empty">' + esc(t.notFound) + '</p>';
        return;
      }

      var isSite = item.source_type === "site_offer";

      if (!loadSavedMapState() && item.location && Number.isFinite(item.location.latitude) && Number.isFinite(item.location.longitude)) {
        saveMapState(item.location.latitude, item.location.longitude, 14);
      }

      var isAuthor = checkIsAuthor(item);
      if (isAuthor && !isSite) item.viewer_has_voted = true;

      track("wanted_proposal_open", {
        proposal_id: id,
        source_type: item.source_type || "driver_demand",
        location_type: item.location_type,
        power_status: item.power_status,
        preferred_charger_type: item.preferred_charger_type
      });

      var titleText = isSite && item.site_name ? item.site_name : item.place_label;
      document.title = titleText + " — " + item.votes_count + " " + esc(pluralVotes(item.votes_count)) + " | evPoint.kz";
      var description = titleText + " · " + item.votes_count + " " + pluralVotes(item.votes_count) + ". " + (item.reason || item.author_comment || "");
      document.querySelector('meta[name="description"]')?.setAttribute("content", description);
      document.querySelector('meta[property="og:title"]')?.setAttribute("content", document.title);
      document.querySelector('meta[property="og:description"]')?.setAttribute("content", description);

      var authorName = isSite
        ? (t.badgeSiteOffer || "Площадка от бизнеса")
        : (item.author_name || t.driver || "Водитель");
      var authorSvg = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>';
      var authorHtml = '<span class="author-tag">' + authorSvg + '<span>' + esc(authorName) + '</span></span>';
      var shareSvg = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8"/><polyline points="16 6 12 2 8 6"/><line x1="12" y1="2" x2="12" y2="15"/></svg>';

      var detailsListHtml = "";
      if (isSite) {
        var siteParts = [];
        if (item.place_label) {
          siteParts.push('<div><dt>' + esc(t.address) + '</dt><dd>' + esc(item.place_label) + '</dd></div>');
        }
        if (item.location_type) {
          siteParts.push('<div><dt>' + esc(t.locationStep) + '</dt><dd>' + esc(t.locations[item.location_type] || item.location_type) + '</dd></div>');
        }
        if (item.parking_spaces_available) {
          siteParts.push('<div><dt>' + esc(t.parkingSpacesDetail) + '</dt><dd>' + esc((t.parkingSpaces && t.parkingSpaces[item.parking_spaces_available]) || item.parking_spaces_available) + '</dd></div>');
        }
        if (item.site_access) {
          siteParts.push('<div><dt>' + esc(t.siteAccessDetail) + '</dt><dd>' + esc((t.siteAccesses && t.siteAccesses[item.site_access]) || item.site_access) + '</dd></div>');
        }
        if (item.power_status) {
          siteParts.push('<div><dt>' + esc(t.powerStatusDetail) + '</dt><dd>' + esc((t.powerStatuses && t.powerStatuses[item.power_status]) || item.power_status) + '</dd></div>');
        }
        if (item.available_power) {
          siteParts.push('<div><dt>' + esc(t.availablePowerDetail) + '</dt><dd>' + esc((t.availablePowers && t.availablePowers[item.available_power]) || item.available_power) + '</dd></div>');
        }
        if (item.preferred_charger_type && item.preferred_charger_type !== "unknown") {
          siteParts.push('<div><dt>' + esc(t.preferredChargerDetail) + '</dt><dd>' + esc((t.preferredChargers && t.preferredChargers[item.preferred_charger_type]) || item.preferred_charger_type) + '</dd></div>');
        }
        if (item.author_comment) {
          siteParts.push('<div style="grid-column:1/-1"><dt>' + esc(t.comment) + '</dt><dd>' + esc(item.author_comment) + '</dd></div>');
        }
        detailsListHtml = '<dl>' + siteParts.join("") + '</dl>';
      } else {
        var preferredParts = [];
        if (item.charger_type && item.charger_type !== "unknown") {
          preferredParts.push(esc(t.chargers[item.charger_type] || item.charger_type));
        }
        if (item.connectors && item.connectors.length) {
          preferredParts.push(esc(item.connectors.join(", ")));
        }
        var preferredHtml = preferredParts.length
          ? "<div><dt>" + t.preferred + "</dt><dd>" + preferredParts.join(" · ") + "</dd></div>"
          : "";

        detailsListHtml = '<dl><div><dt>' + t.reason + "</dt><dd>" +
          esc(item.reason) + "</dd></div>" +
          preferredHtml +
          (item.author_comment ? ('<div style="grid-column:1/-1"><dt>' + esc(t.comment) + '</dt><dd>' + esc(item.author_comment) + '</dd></div>') : '') +
          '</dl>';
      }

      var voteBtnText = (isAuthor && !isSite)
        ? ("✓ " + t.youAuthor)
        : (item.viewer_has_voted ? ("✓ " + t.supported) : (isSite ? t.siteOfferCta : t.support));
      var voteBtnClass = "primary" + (item.viewer_has_voted ? " voted" : "") + ((isAuthor && !isSite) ? " is-author" : "");
      var voteBtnAttr = (isAuthor && !isSite) ? ' disabled title="' + esc(t.cantRemoveAuthorVote) + '"' : '';

      var siteBannerHtml = isSite
        ? '<div class="site-offer-banner"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"></circle><line x1="12" y1="8" x2="12" y2="12"></line><line x1="12" y1="16" x2="12.01" y2="16"></line></svg><span>' + esc(t.siteOfferBanner) + '</span></div>'
        : '';

      root.innerHTML = '<main class="page detail-page">' + header(true) +
        '<section class="detail-grid"><div><div id="detail-map" class="detail-map"></div>' +
        '<article class="panel detail-card"><div class="card-top">' +
        '<div style="display:flex;align-items:center;gap:8px">' + authorHtml + sourceBadge(item.source_type) + '</div>' +
        "<span>" + new Intl.DateTimeFormat(lang, { dateStyle: "medium" }).format(new Date(item.created_at)) +
        "</span></div><h1>" + esc(titleText) + '</h1><p class="category">' +
        esc(t.locations[item.location_type]) + '</p>' +
        detailsListHtml +
        '</article></div><aside><section class="panel vote-panel">' +
        siteBannerHtml +
        '<div class="vote-count"><strong id="vote-count">' + item.votes_count + '</strong><span id="vote-label">' +
        esc(pluralVotes(item.votes_count)) + '</span></div><button id="vote" class="' + voteBtnClass + '"' + voteBtnAttr + '>' +
        voteBtnText +
        '</button><button id="share" class="secondary share-btn">' +
        shareSvg + '<span>' + t.share + '</span>' +
        '</button><a class="app-link" href="/download" id="install-app">' + t.installApp +
        ' →</a></section><section class="panel disclaimer">ⓘ ' + t.disclaimer +
        '</section></aside></section><section class="panel comments"><h2>' + t.comments +
        '</h2><div id="comments-list">' +
        ((item.comments || []).length ? item.comments.map(function (comment) {
          var commentAuthor = comment.author_name || t.driver || "Водитель";
          return "<article><div class=\"card-top\"><span class=\"author-tag\">" +
            authorSvg + "<span>" + esc(commentAuthor) + "</span></span><time>" +
            new Intl.DateTimeFormat(lang, { dateStyle: "medium" }).format(new Date(comment.created_at)) +
            "</time></div><p>" + esc(comment.text) + "</p></article>";
        }).join("") : '<p class="hint">' + t.noComments + "</p>") +
        '</div><form id="comment-form"><label>' + t.addComment +
        '<textarea name="text" maxlength="500" placeholder="' + t.commentPlaceholder +
        '" required></textarea></label><button class="primary">' + t.send +
        "</button></form></section></main>";

      bindHeader();

      function updateVoteButtonState(hasVoted, forceAuthor) {
        var isAuth = forceAuthor !== undefined ? Boolean(forceAuthor) : checkIsAuthor(item);
        if (isAuth && !isSite) {
          item.is_author = true;
          item.viewer_has_voted = true;
        } else {
          item.viewer_has_voted = Boolean(hasVoted);
        }
        var voteBtn = document.getElementById("vote");
        if (voteBtn) {
          if (isAuth && !isSite) {
            voteBtn.textContent = "✓ " + t.youAuthor;
            voteBtn.classList.add("voted", "is-author");
            voteBtn.disabled = true;
            voteBtn.title = t.cantRemoveAuthorVote;
          } else {
            voteBtn.textContent = item.viewer_has_voted ? "✓ " + t.supported : (isSite ? t.siteOfferCta : t.support);
            voteBtn.classList.toggle("voted", item.viewer_has_voted);
            voteBtn.classList.remove("is-author");
            voteBtn.disabled = false;
            voteBtn.removeAttribute("title");
          }
        }
      }

      WantedApi.getVote(id).then(function (res) {
        if (res) {
          if (res.is_author) item.is_author = true;
          var isAuth = checkIsAuthor(item);
          if (isAuth && !isSite) {
            updateVoteButtonState(true, true);
          } else if (res.voted != null || res.viewer_has_voted != null || res.hasVoted != null) {
            var hasVoted = Boolean(res.voted || res.viewer_has_voted || res.hasVoted);
            updateVoteButtonState(hasVoted);
          }
        }
      }).catch(function () {});

      createMap("detail-map", [item.location.latitude, item.location.longitude], 15, function (map) {
        new google.maps.Marker(pinMarkerOptions({ lat: item.location.latitude, lng: item.location.longitude }, map, false));
      });

      var vote = document.getElementById("vote");
      if (isAuthor && !isSite) {
        vote.disabled = true;
        vote.title = t.cantRemoveAuthorVote;
      }
      vote.onclick = function () {
        if (checkIsAuthor(item) && !isSite) {
          updateVoteButtonState(true, true);
          return;
        }
        ensureAuth(function (session) {
          if (session && session.user) currentSessionUser = session.user;
          if (checkIsAuthor(item) && !isSite) {
            updateVoteButtonState(true, true);
            return;
          }
          var target = !item.viewer_has_voted;
          vote.disabled = true;
          WantedApi.vote(id, target).then(function (updated) {
            item.votes_count = (updated && typeof updated.votes_count === "number") ? updated.votes_count : Math.max(0, item.votes_count + (target ? 1 : -1));
            document.getElementById("vote-count").textContent = item.votes_count;
            var labelEl = document.getElementById("vote-label");
            if (labelEl) labelEl.textContent = pluralVotes(item.votes_count);
            var hasVoted = updated && updated.viewer_has_voted != null ? Boolean(updated.viewer_has_voted) : target;
            if (updated && updated.is_author) item.is_author = true;
            updateVoteButtonState(hasVoted);
            vote.disabled = checkIsAuthor(item) && !isSite;
            track(hasVoted ? "wanted_vote" : "wanted_vote_cancel", {
              proposal_id: id,
              source_type: item.source_type || "driver_demand",
              location_type: item.location_type,
              power_status: item.power_status,
              preferred_charger_type: item.preferred_charger_type
            });
          }).catch(function (err) {
            vote.disabled = false;
            console.warn("Vote error:", err);
          });
        });
      };

      var shareBtn = document.getElementById("share");
      if (shareBtn) {
        shareBtn.onclick = function () {
          shareProposal(item);
        };
      }

      document.getElementById("install-app").onclick = function () {
        track("wanted_install_app", { proposal_id: id });
      };

      document.getElementById("comment-form").onsubmit = function (event) {
        event.preventDefault();
        var form = event.currentTarget;
        ensureAuth(function () {
          WantedApi.addComment(id, form.text.value).then(function () { renderDetail(id); });
        });
      };
    }).catch(function () {
      var loader = root.querySelector(".page-loader");
      if (loader) loader.innerHTML = '<p class="empty">' + esc(t.loadError) + '</p>';
    });
  }

  function renderMy(session) {
    track("wanted_my_open");
    var sortMode = "date_desc";
    var userItems = [];

    var chevronSvg = '<svg class="sort-chevron" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 9 12 15 18 9"></polyline></svg>';

    root.innerHTML = '<main class="page my-page">' + header(true) +
      '<div class="my-intro">' +
      '<div class="my-intro-text">' +
      '<h1>' + esc(t.myProposals || "Мои предложения") + '</h1>' +
      '</div>' +
      '<div class="my-sort-bar">' +
      '<label class="my-sort-label" for="my-sort-select">' +
      '<span>' + esc(t.sortBy || "Сортировка") + ':</span>' +
      '<div class="my-sort-select-wrap">' +
      '<select id="my-sort-select" class="my-sort-select">' +
      '<option value="date_desc">' + esc(t.newestFirst || "Сначала новые") + '</option>' +
      '<option value="date_asc">' + esc(t.oldestFirst || "Сначала старые") + '</option>' +
      '<option value="votes_desc">' + esc(t.mostVotes || "Больше голосов") + '</option>' +
      '</select>' +
      chevronSvg +
      '</div>' +
      '</label>' +
      '</div>' +
      '</div>' +
      '<div id="my-proposals-content" class="my-proposals-container">' +
      '<div class="page-loader" role="status" aria-live="polite"><div class="loader-spinner" aria-hidden="true"></div><p class="loader-text">' + esc(t.loading || "Загружаем предложения…") + '</p></div>' +
      '</div>' +
      '</main>';

    bindHeader();

    function renderCards() {
      var container = document.getElementById("my-proposals-content");
      if (!container) return;

      if (!userItems.length) {
        container.innerHTML = '<div class="my-empty-state">' +
          '<div class="empty-icon-wrap"><span class="empty-emoji">📍</span></div>' +
          '<h2>' + esc(t.noMyProposals || "У вас пока нет предложений") + '</h2>' +
          '<p class="hint">' + esc(t.subtitle || "Покажите операторам, где вам не хватает зарядных станций") + '</p>' +
          '<a href="/wanted/new" class="primary cta">' + esc(t.propose || "Предложить место") + '</a>' +
          '</div>';
        return;
      }

      var sorted = userItems.slice().sort(function (a, b) {
        if (sortMode === "votes_desc") {
          return (b.votes_count || 0) - (a.votes_count || 0);
        } else if (sortMode === "date_asc") {
          return new Date(a.created_at || 0).getTime() - new Date(b.created_at || 0).getTime();
        } else {
          return new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime();
        }
      });

      var shareSvg = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8"/><polyline points="16 6 12 2 8 6"/><line x1="12" y1="2" x2="12" y2="15"/></svg>';

      container.innerHTML = '<div class="my-proposals-grid">' + sorted.map(function (item) {
        var isSite = item.source_type === "site_offer";
        var title = isSite ? (item.site_name || item.place_label) : item.place_label;
        var chargerLabel = (!isSite && item.charger_type && item.charger_type !== "unknown" && (t.chargers[item.charger_type] || item.charger_type)) ? (t.chargers[item.charger_type] || item.charger_type) : "";
        var placeInfo = isSite
          ? (esc(item.place_label) + " · " + esc(t.locations[item.location_type] || item.location_type))
          : (esc(t.locations[item.location_type] || item.location_type) + (chargerLabel ? " · " + esc(chargerLabel) : ""));
        var dateStr = item.created_at ? new Intl.DateTimeFormat(lang, { dateStyle: "medium" }).format(new Date(item.created_at)) : "";
        var description = isSite
          ? (item.author_comment || (t.parkingSpacesDetail + ": " + ((t.parkingSpaces && t.parkingSpaces[item.parking_spaces_available]) || item.parking_spaces_available || "")))
          : (item.reason || "");

        return '<article class="proposal-card my-proposal-card">' +
          '<div class="card-top">' +
          '<div style="display:flex;align-items:center;gap:6px">' +
          statusPill(item.status) +
          sourceBadge(item.source_type) +
          '</div>' +
          '<span class="my-card-date">' + esc(dateStr) + '</span>' +
          '</div>' +
          '<h3><a href="/wanted/' + encodeURIComponent(item.id) + '">' + esc(title) + '</a></h3>' +
          (description ? '<p class="my-card-reason">' + esc(description) + '</p>' : '') +
          '<p class="my-card-info">' + placeInfo + '</p>' +
          '<div class="my-card-bottom">' +
          '<div class="my-card-votes"><strong>' + item.votes_count + '</strong> <span>' + esc(pluralVotes(item.votes_count)) + '</span></div>' +
          '<div class="my-card-actions">' +
          '<button type="button" class="secondary share-btn my-share-btn" data-share-id="' + esc(item.id) + '" aria-label="' + esc(t.share) + '" title="' + esc(t.share) + '">' +
          shareSvg +
          '</button>' +
          '<a href="/wanted/' + encodeURIComponent(item.id) + '" class="primary my-open-btn">' + esc(t.open || "Открыть") + '</a>' +
          '</div>' +
          '</div>' +
          '</article>';
      }).join("") + '</div>';

      container.querySelectorAll(".my-share-btn").forEach(function (btn) {
        btn.onclick = function (e) {
          e.preventDefault();
          var id = btn.dataset.shareId;
          var item = userItems.find(function (x) { return x.id === id; });
          if (item) shareProposal(item);
        };
      });
    }

    var sortSelect = document.getElementById("my-sort-select");
    if (sortSelect) {
      sortSelect.onchange = function () {
        sortMode = sortSelect.value;
        renderCards();
      };
    }

    WantedApi.myProposals().then(function (res) {
      userItems = (res && res.items) || [];
      renderCards();
    }).catch(function () {
      var container = document.getElementById("my-proposals-content");
      if (container) {
        container.innerHTML = '<p class="error-box">' + esc(t.loadError) + '</p>';
      }
    });
  }

  function navigate(url, replace) {
    var fullUrl = typeof url === "string" ? new URL(url, location.origin) : url;
    var target = fullUrl.pathname + fullUrl.search + fullUrl.hash;
    if (replace) {
      history.replaceState(null, "", target);
    } else {
      history.pushState(null, "", target);
    }
    route();
  }

  function route() {
    var path = location.pathname.replace(/\/+$/, "");
    window.scrollTo({ top: 0, behavior: "instant" });

    if (path === "/wanted/new") {
      document.title = (t.newTitle || "Предложить место") + " | evPoint.kz";
      authGate(renderNew);
    } else if (path === "/wanted/my") {
      document.title = (t.myProposals || "Мои предложения") + " | evPoint.kz";
      authGate(renderMy);
    } else if (path === "/wanted" || path === "") {
      document.title = (t.title || "Где нужна зарядка") + " | evPoint.kz";
      renderList();
    } else if (path.indexOf("/wanted/") === 0) {
      renderDetail(decodeURIComponent(path.slice(8)));
    } else {
      document.title = (t.title || "Где нужна зарядка") + " | evPoint.kz";
      renderList();
    }
  }

  document.addEventListener("click", function (event) {
    var userDropdown = document.getElementById("user-dropdown");
    var userMenu = document.getElementById("user-menu");
    if (userDropdown && !userDropdown.hidden) {
      if (!userMenu || !userMenu.contains(event.target)) {
        userDropdown.hidden = true;
        var btn = document.getElementById("user-menu-btn");
        if (btn) {
          btn.setAttribute("aria-expanded", "false");
          btn.classList.remove("is-active");
        }
      }
    }
  });

  document.addEventListener("keydown", function (event) {
    if (event.key === "Escape") {
      var userDropdown = document.getElementById("user-dropdown");
      if (userDropdown && !userDropdown.hidden) {
        userDropdown.hidden = true;
        var btn = document.getElementById("user-menu-btn");
        if (btn) {
          btn.setAttribute("aria-expanded", "false");
          btn.classList.remove("is-active");
        }
      }
    }
  });

  window.addEventListener("popstate", function () {
    route();
  });

  document.addEventListener("click", function (event) {
    if (event.defaultPrevented) return;
    if (event.button !== 0) return;
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;

    var target = event.target;
    var anchor = target && target.closest ? target.closest("a") : null;
    if (!anchor) return;

    var href = anchor.getAttribute("href");
    if (!href || href.startsWith("#") || href.startsWith("javascript:") || href.startsWith("tel:") || href.startsWith("mailto:")) return;
    if (anchor.target && anchor.target !== "_self") return;

    try {
      var url = new URL(anchor.href, location.origin);
      if (url.origin === location.origin) {
        var cleanPath = url.pathname.replace(/\/+$/, "");
        if (cleanPath === "/wanted" || cleanPath.startsWith("/wanted/")) {
          event.preventDefault();
          navigate(url.pathname + url.search + url.hash);
        }
      }
    } catch (e) {}
  });

  route();
}());

