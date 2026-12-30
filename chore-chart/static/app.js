// Fridge display. Plain ES2015 so it runs in older built-in browsers.
(function () {
  "use strict";

  var POLL_MS = 20000;
  var CALENDAR_MS = 5 * 60 * 1000;
  var board = null;
  var busy = {};
  var loadedAt = Date.now();

  var $board = document.getElementById("board");
  var $greeting = document.getElementById("greeting");
  var $date = document.getElementById("date");
  var $clock = document.getElementById("clock");
  var $offline = document.getElementById("offline");
  var $todayCal = document.getElementById("today-cal");
  var $todayEvents = document.getElementById("today-events");
  var $weather = document.getElementById("weather");
  var $countdowns = document.getElementById("countdowns");
  var todayWarnings = [];
  var todayEvents = null;   // null until loaded; hidden when no calendar is set up
  var calendarSetUp = false;
  var weather = null;
  var countdowns = [];
  var DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
  var MONTHS = ["January", "February", "March", "April", "May", "June", "July",
    "August", "September", "October", "November", "December"];
  var RING = 283; // length of the progress ring's circle (r = 45)
  var layout = null; // what the board was last built from; rebuilt only when it changes
  var cols = {};     // kid id -> the elements to update
  var party = null;

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }

  function allDone(kid) {
    return kid.chores.length > 0 && kid.chores.every(function (c) { return c.done; });
  }

  // Build the board only when kids or chores change. Everything else is updated in
  // place, so animations aren't cut off by the next poll.
  function render() {
    document.title = board.title;
    renderGreeting();
    var key = JSON.stringify(board.kids.map(function (k) {
      return [k.id, k.name, k.emoji, k.color, k.chores.map(function (c) { return [c.id, c.title, c.emoji, c.stars]; })];
    }));
    if (key !== layout) {
      layout = key;
      build();
    }
    board.kids.forEach(update);
    fitBoard();
  }

  function build() {
    $board.innerHTML = "";
    cols = {};

    if (!board.kids.length) {
      var setup = el("div", "setup");
      setup.appendChild(document.createTextNode("No kids set up yet. Open "));
      var link = el("a", null, "settings");
      link.href = "/admin";
      setup.appendChild(link);
      setup.appendChild(document.createTextNode(" to add some."));
      $board.appendChild(setup);
      return;
    }

    board.kids.forEach(function (kid) {
      var col = el("section", "kid");
      setKidColor(col, kid.color);

      var head = el("div", "kid-head");
      var ring = el("div", "ring");
      ring.innerHTML = '<svg viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="45"/>' +
        '<circle class="arc" cx="50" cy="50" r="45"/></svg>';
      ring.appendChild(el("div", "avatar", kid.emoji));
      head.appendChild(ring);
      var id = el("div", "kid-id");
      id.appendChild(el("div", "kid-name", kid.name));
      var stars = el("div", "stars");
      id.appendChild(stars);
      head.appendChild(id);
      col.appendChild(head);

      var list = el("div", "chores");
      if (!kid.chores.length) list.appendChild(el("div", "empty", "No chores today 🎈"));
      var buttons = {};
      kid.chores.forEach(function (chore) {
        var btn = el("button", "chore");
        btn.type = "button";
        btn.appendChild(el("span", "icon", chore.emoji));
        btn.appendChild(el("span", "label", chore.title));
        if (chore.stars > 1) btn.appendChild(el("span", "pts", "⭐×" + chore.stars));
        btn.insertAdjacentHTML("beforeend",
          '<svg class="check" viewBox="0 0 24 24" aria-hidden="true"><path d="M6.500 12.500l3.700 3.700 7.300-8"/></svg>');
        btn.addEventListener("click", function () { toggle(kid.id, chore.id); });
        list.appendChild(btn);
        buttons[chore.id] = btn;
      });
      var done = el("div", "all-done", "All done! 🎉");
      list.appendChild(done);
      col.appendChild(list);
      $board.appendChild(col);
      cols[kid.id] = { col: col, arc: ring.querySelector(".arc"), stars: stars, buttons: buttons, done: done };
    });
  }

  function update(kid) {
    var c = cols[kid.id];
    var count = kid.chores.filter(function (x) { return x.done; }).length;
    c.stars.textContent = "⭐ " + kid.stars_week;
    c.arc.style.strokeDashoffset = kid.chores.length ? RING * (1 - count / kid.chores.length) : RING;
    c.arc.style.opacity = count ? 1 : 0;
    c.done.hidden = !allDone(kid);
    c.col.classList.toggle("complete", allDone(kid));
    kid.chores.forEach(function (chore) {
      c.buttons[chore.id].classList.toggle("done", chore.done);
      c.buttons[chore.id].setAttribute("aria-pressed", chore.done);
    });
  }

  // When a kid's chores don't fit, switch to smaller kid headers and buttons.
  function fitBoard() {
    $board.classList.remove("compact");
    if (window.innerWidth <= 700) return;
    // Outside full screen, the fridge's toolbar covers a strip at the bottom of the page.
    var full = document.fullscreenElement || document.webkitFullscreenElement;
    var hidden = !full && window.innerHeight > window.innerWidth ? window.innerHeight * 0.07 : 0;
    var tight = Object.keys(cols).some(function (id) {
      var list = cols[id].done.parentNode;
      var last = list.lastElementChild.hidden ? list.lastElementChild.previousElementSibling : list.lastElementChild;
      return last && last.offsetTop + last.offsetHeight - list.offsetTop > list.clientHeight - hidden;
    });
    $board.classList.toggle("compact", tight);
  }

  function renderGreeting() {
    var now = new Date(), h = now.getHours();
    var hello = h < 5 ? "Good night" : h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : h < 21 ? "Good evening" : "Good night";
    var names = board ? board.kids.map(function (k) { return k.name; }) : [];
    var who = names.length > 3 ? "everyone"
      : names.length > 1 ? names.slice(0, -1).join(", ") + " & " + names[names.length - 1] : names[0];
    $greeting.textContent = hello + (who ? ", " + who : "");
    // A custom chart title from Settings still shows; the default would only repeat the obvious.
    var title = board && board.title !== "Chore Chart" ? " · " + board.title : "";
    $date.textContent = DAYS[now.getDay()] + ", " + MONTHS[now.getMonth()] + " " + now.getDate() + title;
  }

  function api(method, path, body) {
    return fetch(path, {
      method: method,
      headers: body ? { "Content-Type": "application/json" } : {},
      body: body ? JSON.stringify(body) : undefined,
      cache: "no-store"
    }).then(function (res) {
      return res.json().then(function (data) {
        if (!res.ok) throw new Error(data.error || res.statusText);
        return data;
      });
    });
  }

  function online(ok) { $offline.hidden = ok; }

  function find(kidId, choreId) {
    var kid = board.kids.filter(function (k) { return k.id === kidId; })[0];
    return { kid: kid, chore: kid && kid.chores.filter(function (c) { return c.id === choreId; })[0] };
  }

  function accept(data) {
    board = data;
    // Keep taps that are still on their way to the server, so they don't flicker back.
    Object.keys(busy).forEach(function (key) {
      var chore = find(busy[key].kid, busy[key].chore).chore;
      if (chore) chore.done = busy[key].done;
    });
    online(true);
    render();
  }

  function refresh() {
    if (Object.keys(busy).length) return Promise.resolve();
    return api("GET", "/api/board").then(function (data) {
      if (!Object.keys(busy).length) accept(data); // a tap since then makes this out of date
    }, function () { online(false); });
  }

  function toggle(kidId, choreId) {
    var key = kidId + "/" + choreId;
    var chore = find(kidId, choreId).chore;
    if (busy[key] || !chore) return;
    chore.done = !chore.done; // show it right away
    busy[key] = { kid: kidId, chore: choreId, done: chore.done };
    render();
    if (chore.done) reward(cols[kidId].buttons[choreId], chore.stars);

    api("POST", "/api/toggle", { kid: kidId, chore: choreId }).then(function (data) {
      var finished = busy[key].done;
      delete busy[key];
      accept(data);
      // Let the ring finish filling before the celebration covers it.
      if (finished) setTimeout(function () {
        var kid = find(kidId, choreId).kid;
        if (kid && allDone(kid)) celebrate(kid);
      }, 700);
    }, function () {
      delete busy[key];
      chore.done = !chore.done;
      render();
      online(false);
      refresh();
    });
  }

  function reward(btn, stars) {
    btn.classList.remove("pop");
    void btn.offsetWidth; // restart the animation
    btn.classList.add("pop");
    // Attached to the kid's card, not the button, so the scrolling list can't clip it.
    var col = btn.parentNode.parentNode;
    var box = col.getBoundingClientRect(), check = btn.querySelector(".check").getBoundingClientRect();
    var plus = el("span", "plus-one", "+" + stars + " ⭐");
    plus.style.right = Math.round(box.right - check.right) + "px";
    plus.style.top = Math.round(check.top - box.top - check.height * 0.5) + "px";
    col.appendChild(plus);
    setTimeout(function () { if (plus.parentNode) plus.parentNode.removeChild(plus); }, 1000);
  }

  function celebrate(kid) {
    endParty();
    var root = el("div", "party");
    var colors = ["#ffd84a", "#ff8fb0", "#7fdcff", "#ffffff", "#b4ff8a"];
    for (var i = 0; i < 26; i++) {
      var star = el("i");
      var angle = i / 26 * 2 * Math.PI, reach = 38 + i * 83 % 40;
      star.style.setProperty("--x", Math.round(Math.cos(angle) * reach) + "vmin");
      star.style.setProperty("--y", Math.round(Math.sin(angle) * reach * 1.25) + "vmin");
      star.style.setProperty("--size", 4 + i * 17 % 6 + "vmin");
      star.style.setProperty("--color", colors[i % 5]);
      star.style.animationDelay = (i % 5) * 0.09 + "s";
      root.appendChild(star);
    }
    root.appendChild(el("div", "party-avatar", kid.emoji || "🎉"));
    root.appendChild(el("div", "party-text", kid.name + " finished everything!"));
    root.addEventListener("click", endParty);
    document.body.appendChild(root);
    party = { root: root, timer: setTimeout(endParty, 5000) };
  }

  function endParty() {
    if (!party) return;
    clearTimeout(party.timer);
    party.root.parentNode.removeChild(party.root);
    party = null;
  }

  function pad(n) { return n < 10 ? "0" + n : "" + n; }

  // ---------- today's calendar events ----------

  function time12(hhmm) {
    var p = hhmm.split(":"), h = +p[0];
    return ((h + 11) % 12 + 1) + (p[1] === "00" ? "" : ":" + p[1]) + (h < 12 ? " am" : " pm");
  }

  function eventLabel(ev) {
    if (ev.all_day) return "All day";
    if (!ev.start) return "until " + time12(ev.end);
    return time12(ev.start) + (ev.end ? " – " + time12(ev.end) : "");
  }

  function renderToday() {
    if (!todayEvents) return;
    var now = new Date();
    var nowHHMM = pad(now.getHours()) + ":" + pad(now.getMinutes());
    $todayEvents.innerHTML = "";
    if (!todayEvents.length && !todayWarnings.length) $todayEvents.appendChild(el("div", "today-empty", "Nothing on the calendar today"));
    todayEvents.forEach(function (ev) {
      // Fade out events that are over (timed events only; all-day ones last all day).
      var over = !ev.all_day && (ev.end || ev.start) < nowHHMM;
      var row = el("div", "today-event" + (over ? " over" : ""));
      row.style.setProperty("--cal", ev.color);
      row.appendChild(el("span", "today-time", eventLabel(ev)));
      row.appendChild(el("span", "today-title", ev.title));
      $todayEvents.appendChild(row);
    });
    todayWarnings.forEach(function (w) { $todayEvents.appendChild(el("div", "today-empty", "⚠️ " + w)); });
  }

  function showTodayCard() {
    $todayEvents.hidden = !calendarSetUp;
    $todayCal.hidden = !calendarSetUp && !countdowns.length;
    fitBoard();
  }

  function loadToday() {
    return api("GET", "/api/calendar?days=1").then(function (data) {
      calendarSetUp = data.configured;
      todayWarnings = data.warnings;
      todayEvents = data.days.length ? data.days[0].events : [];
      renderToday();
      showTodayCard();
    }, function () { /* keep showing what we had */ });
  }

  // Animated weather pictures, put together from a few shared pieces.
  function weatherPicture(condition) {
    var sun = '<g class="wx-rays" stroke="#ffab1a" stroke-width="5" stroke-linecap="round">' +
      [0, 45, 90, 135, 180, 225, 270, 315].map(function (a) {
        return '<path d="M38 8V2" transform="rotate(' + a + ' 38 34)"/>';
      }).join("") + '</g><circle cx="38" cy="34" r="19" fill="#ffc53a"/>';
    var moon = '<path d="M56 50A25 25 0 1 1 44 8a20 20 0 0 0 12 42z" fill="#ffe9a8"/>';
    function cloud(color) {
      return '<path class="wx-cloud" d="M40 58a13 13 0 0 1 1-26 17 17 0 0 1 32-3 14.500 14.500 0 0 1 3 29z" fill="' + color + '"/>';
    }
    function falling(cls, shape) {
      return [44, 57, 70].map(function (x, i) {
        return '<g transform="translate(' + x + ' 62)"><g class="' + cls + '" style="animation-delay:-' + i * 0.45 + 's">' + shape + "</g></g>";
      }).join("");
    }
    var drops = falling("wx-drop", '<path d="M0 0l-2 8" stroke="#2f7de0" stroke-width="4" stroke-linecap="round"/>');
    var flakes = falling("wx-flake", '<circle r="3.500" cy="4" fill="#fff" stroke="#9cc4ee"/>');
    var bolt = '<path class="wx-bolt" d="M60 50l-11 15h8l-3 13 13-17h-8l5-11z" fill="#ffd21f" stroke="#c98a00"/>';
    var wind = '<g class="wx-cloud" fill="none" stroke="#fff" stroke-width="6" stroke-linecap="round">' +
      '<path d="M10 28h44a9 9 0 1 0-9-9M10 42h62a9 9 0 1 1-9 9M10 56h32"/></g>';
    var fog = '<g class="wx-cloud" stroke="#fff" stroke-width="6" stroke-linecap="round"><path d="M12 22h58M22 36h58M12 50h58"/></g>';
    var pictures = {
      "sunny": sun, "clear-night": moon, "partlycloudy": sun + cloud("#fff"), "cloudy": cloud("#fff"),
      "rainy": cloud("#eef1fa") + drops, "pouring": cloud("#c9d0e4") + drops, "hail": cloud("#c9d0e4") + flakes,
      "snowy": cloud("#fff") + flakes, "snowy-rainy": cloud("#eef1fa") + drops + flakes,
      "lightning": cloud("#c9d0e4") + bolt, "lightning-rainy": cloud("#c9d0e4") + drops + bolt,
      "windy": wind, "windy-variant": wind, "fog": fog
    };
    return '<svg class="weather-icon" viewBox="0 0 92 80" aria-hidden="true">' + (pictures[condition] || cloud("#fff")) + "</svg>";
  }

  function round(t) { return t == null ? "" : Math.round(t) + "°"; }

  function loadWeather() {
    return api("GET", "/api/weather").then(function (data) {
      weather = data.weather;
      $weather.hidden = !weather;
      if (weather) {
        $weather.innerHTML = weatherPicture(weather.condition);
        var text = el("div");
        text.appendChild(el("div", "weather-temp", round(weather.temperature)));
        if (weather.high != null) {
          text.appendChild(el("div", "weather-range", "High " + round(weather.high) +
            (weather.low != null ? " Low " + round(weather.low) : "")));
        }
        $weather.appendChild(text);
      }
      fitBoard();
    }, function () { /* keep showing what we had */ });
  }

  function loadCountdowns() {
    return api("GET", "/api/display").then(function (data) {
      countdowns = data.countdowns;
      $countdowns.hidden = !countdowns.length;
      $countdowns.innerHTML = "";
      countdowns.forEach(function (c) {
        var when = c.days === 0 ? "Today! 🎉" : c.days === 1 ? "Tomorrow!" : c.days + " days";
        var chip = el("span", "countdown" + (c.days <= 1 ? " soon" : ""));
        chip.appendChild(el("span", "countdown-title", (c.emoji ? c.emoji + " " : "") + c.title));
        chip.appendChild(el("span", "countdown-days", when));
        $countdowns.appendChild(chip);
      });
      showTodayCard();
    }, function () { /* keep showing what we had */ });
  }

  function tick() {
    var now = new Date();
    var h = now.getHours();
    var time = ((h + 11) % 12 + 1) + ":" + pad(now.getMinutes());
    if ($clock.textContent !== time) {
      $clock.textContent = time;
      renderGreeting();
    }

    // New day: fetch the fresh board right away instead of waiting for the poll.
    var today = now.getFullYear() + "-" + pad(now.getMonth() + 1) + "-" + pad(now.getDate());
    if (board && board.date !== today && now.getSeconds() % 10 === 0) { refresh(); loadToday(); loadCountdowns(); }
    if (now.getSeconds() === 0) renderToday(); // fade events as they finish

    // A fridge never closes its tabs; reload overnight to stay fresh.
    if (h === 3 && Date.now() - loadedAt > 6 * 3600 * 1000) location.reload();
  }

  refresh();
  loadToday();
  loadWeather();
  loadCountdowns();
  tick();
  setInterval(tick, 1000);
  setInterval(refresh, POLL_MS);
  setInterval(loadToday, CALENDAR_MS);
  setInterval(loadWeather, CALENDAR_MS);
  setInterval(loadCountdowns, 2 * 60 * 1000);
  window.addEventListener("resize", fitBoard);
  document.addEventListener("visibilitychange", function () { if (!document.hidden) refresh(); });
})();
