(() => {
  "use strict";

  const config = window.LIVESCORE_CONFIG;
  const matchContainer = document.getElementById("match-container");
  const refreshIntervalSelect = document.getElementById("refresh-interval");
  const scheduleFilter = document.getElementById("schedule-filter");
  const includeFinishedFilter = document.getElementById("include-finished-filter");
  const categoryFilter = document.getElementById("category-filter");
  const siteTitle = document.getElementById("site-title");
  const tournamentPeriod = document.getElementById("tournament-period");
  const tournamentVenue = document.getElementById("tournament-venue");
  const lastUpdated = document.getElementById("last-updated");
  const connectionMessage = document.getElementById("connection-message");
  const statusDot = document.getElementById("status-dot");
  const matchFilters = scheduleFilter.parentElement;
  const publicationCheckEnabled = Boolean(
    config && (config.managementApiUrl || config.tournamentId),
  );
  let refreshInProgress = false;
  let refreshTimerId = null;
  let hasLoadedData = false;
  let allMatches = [];
  let selectedScheduleDate = "";

  if (config && typeof config.tournamentName === "string" && config.tournamentName.trim()) {
    const title = config.tournamentName.trim();
    siteTitle.textContent = title;
    document.title = `${title} | 試合結果・速報`;
  }
  if (config && typeof config.venue === "string" && config.venue.trim()) {
    tournamentVenue.textContent = config.venue.trim();
    tournamentVenue.hidden = false;
  }

  function parseCSV(text) {
    const rows = [];
    let row = [];
    let value = "";
    let insideQuotes = false;

    for (let index = 0; index < text.length; index += 1) {
      const character = text[index];
      const nextCharacter = text[index + 1];

      if (insideQuotes) {
        if (character === '"' && nextCharacter === '"') {
          value += '"';
          index += 1;
        } else if (character === '"') {
          insideQuotes = false;
        } else {
          value += character;
        }
      } else if (character === '"' && value.length === 0) {
        insideQuotes = true;
      } else if (character === ",") {
        row.push(value.trim());
        value = "";
      } else if (character === "\n" || character === "\r") {
        if (character === "\r" && nextCharacter === "\n") {
          index += 1;
        }
        row.push(value.trim());
        rows.push(row);
        row = [];
        value = "";
      } else {
        value += character;
      }
    }

    if (insideQuotes) {
      throw new Error("CSVの引用符が閉じられていません。");
    }
    if (value.length > 0 || row.length > 0) {
      row.push(value.trim());
      rows.push(row);
    }

    return rows;
  }

  function readMatches(csvText) {
    const rows = parseCSV(csvText.replace(/^\uFEFF/, ""));
    if (rows.length === 0 || rows[0].every((header) => header === "")) {
      throw new Error("CSVにヘッダー行がありません。");
    }

    const headers = rows[0];
    if (headers.some((header) => header === "")) {
      throw new Error("CSVのヘッダーに空の列名があります。");
    }
    if (new Set(headers).size !== headers.length) {
      throw new Error("CSVのヘッダーに重複した列名があります。");
    }

    return rows.slice(1).reduce((matches, row) => {
      if (row.every((cell) => cell === "")) {
        return matches;
      }
      const match = {};
      headers.forEach((header, index) => {
        match[header] = row[index] || "";
      });
      matches.push(match);
      return matches;
    }, []);
  }

  function element(tag, className, text) {
    const node = document.createElement(tag);
    if (className) {
      node.className = className;
    }
    if (text !== undefined) {
      node.textContent = text;
    }
    return node;
  }

  function appendBadge(parent, text, className) {
    parent.append(element("span", className, text));
  }

  function getScore(match, side, game) {
    return (match[`${side}Score${game}`] || "").trim();
  }

  function getGameWins(match) {
    let home = 0;
    let away = 0;
    let hasScore = false;

    for (let game = 1; game <= 3; game += 1) {
      const homeScore = getScore(match, "home", game);
      const awayScore = getScore(match, "away", game);
      if (homeScore === "" || awayScore === "") {
        continue;
      }

      hasScore = true;
      const homeValue = Number.parseInt(homeScore, 10);
      const awayValue = Number.parseInt(awayScore, 10);
      if (!Number.isFinite(homeValue) || !Number.isFinite(awayValue)) {
        continue;
      }
      if (homeValue > awayValue) {
        home += 1;
      } else if (awayValue > homeValue) {
        away += 1;
      }
    }

    return { home, away, hasScore };
  }

  function makeMatchHeader(match, affordance = null, finished = false) {
    const header = element(
      "div",
      "mb-2 flex items-center justify-between gap-2 border-b border-slate-50 pb-1 text-xs",
    );
    const labels = element("div", "flex w-full flex-wrap items-center gap-2");
    const category = match.category || "";
    const number = (match.matchNumber || "").trim();
    const order = match.tieOrder ? `【${match.tieOrder}】` : "";
    const matchLabel = category && number
      ? `${order} ${category}-${number}`
      : `${order} ${category || number}`;

    if (matchLabel.trim()) {
      appendBadge(labels, matchLabel.trim(), "text-xs font-bold text-slate-900 sm:text-sm");
    }
    if (match.round) {
      const roundBadge = element(
        "span",
        "rounded-md border border-slate-200 bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-600",
        match.round,
      );
      roundBadge.title = `ラウンド: ${match.round}`;
      labels.append(roundBadge);
    }
    const rightLabels = element("div", "ml-auto flex shrink-0 items-center gap-2");
    if (finished) {
      const finishedBadge = element(
        "span",
        "rounded-md border px-2 py-0.5 text-xs font-semibold text-white",
        "試合終了",
      );
      finishedBadge.style.backgroundColor = "#E91E63";
      finishedBadge.style.borderColor = "#E91E63";
      rightLabels.append(finishedBadge);
    }

    const court = (match.court || "").trim();
    const courtBadge = element(
      "span",
      "rounded-md border border-slate-200 bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-600",
      court ? (court.endsWith("コート") ? court : `${court}コート`) : "未定",
    );
    if (court) {
      courtBadge.title = `コート: ${court}`;
    }
    rightLabels.append(courtBadge);
    if (affordance) {
      rightLabels.append(affordance);
    }
    labels.append(rightLabels);
    header.append(labels);
    return header;
  }

  function makeMatchCard(match, isTeamMatch = false) {
    const { home, away, hasScore } = getGameWins(match);
    const finished = hasScore && (home >= 2 || away >= 2);
    const card = element(
      "article",
      isTeamMatch
        ? "py-1"
        : "rounded-lg border border-slate-100 bg-white p-3 shadow-sm",
    );
    if (isTeamMatch) {
      const header = element(
        "div",
        "mb-0 flex items-center justify-between gap-2 text-xs leading-none",
      );
      const labels = element("div", "flex flex-wrap items-center gap-2");
      const order = (match.tieOrder || "").trim();
      if (order) {
        const orderBadge = element(
          "span",
          "rounded-md border border-blue-200 bg-blue-50 px-1.5 py-0 text-[10px] font-bold leading-3 text-blue-700",
          order,
        );
        orderBadge.title = `団体戦のオーダー: ${order}`;
        labels.append(orderBadge);
      }
      header.append(labels);
      card.append(header);
    } else {
      card.append(makeMatchHeader(match, null, finished));
    }

    const content = element(
      "div",
      `grid grid-cols-12 items-center gap-1 sm:gap-2 ${isTeamMatch ? "py-0" : "py-1"}`,
    );
    const homeSide = element("div", "col-span-3 min-w-0 pr-1 text-left");
    const homeName = element(
      "div",
      `flex ${isTeamMatch ? "flex-col px-1" : "flex-wrap"} items-start justify-start`,
    );
    const homePlayers = isTeamMatch && (match.homePlayer || "").includes("・")
      ? match.homePlayer.split("・").map((player) => player.trim())
      : [match.homePlayer || "未定"];
    homePlayers.forEach((player) => {
      homeName.append(
        element(
          "span",
          `${isTeamMatch ? "text-[11px] leading-tight sm:text-sm" : "text-xs sm:text-sm"} ${finished && home > away ? "font-bold text-slate-900" : "text-slate-700"}`,
          player,
        ),
      );
    });
    homeSide.append(homeName);
    if (match.homeClub && !isTeamMatch) {
      homeSide.append(
        element(
          "div",
          `${isTeamMatch ? "text-[10px] sm:text-xs" : "text-xs"} mt-0.5 truncate text-slate-400`,
          match.homeClub,
        ),
      );
    }

    const scoreArea = element("div", "col-span-6 flex min-w-0 items-center justify-center gap-1 whitespace-nowrap sm:gap-2");
    const winsClass = `min-w-[26px] rounded-lg border text-center shadow-sm ${
      isTeamMatch ? "px-1.5 py-0.5 text-xs sm:px-2 sm:py-1 sm:text-base" : "px-2 py-1 text-sm sm:text-base"
    }`;
    const homeWinsClass = hasScore
      ? `${winsClass} border-slate-200 bg-slate-100 text-slate-800 ${home > away ? "font-bold" : "font-normal"}`
      : `${winsClass} border-slate-100 bg-slate-50 font-bold text-slate-300`;
    const awayWinsClass = hasScore
      ? `${winsClass} border-slate-200 bg-slate-100 text-slate-800 ${away > home ? "font-bold" : "font-normal"}`
      : `${winsClass} border-slate-100 bg-slate-50 font-bold text-slate-300`;
    scoreArea.append(element("span", homeWinsClass, hasScore ? String(home) : "-"));
    const scoreList = element(
      "div",
      `w-fit min-w-[4rem] flex-none rounded-lg border border-slate-100 bg-slate-50 text-center shadow-inner sm:min-w-[4.5rem] ${
        isTeamMatch ? "py-0 sm:py-1" : "py-1"
      }`,
    );
    const hasAnyGameScore = [1, 2, 3].some(
      (game) => getScore(match, "home", game) !== "" || getScore(match, "away", game) !== "",
    );
    if (hasAnyGameScore) {
      for (let game = 1; game <= 3; game += 1) {
        const homeScore = getScore(match, "home", game);
        const awayScore = getScore(match, "away", game);
        if (game > 1 && homeScore === "" && awayScore === "") {
          continue;
        }
        const isLastGame = ![game + 1, game + 2].some(
          (nextGame) => nextGame <= 3
            && (getScore(match, "home", nextGame) !== "" || getScore(match, "away", nextGame) !== ""),
        );
        const scoreRow = element(
          "div",
          `flex flex-nowrap items-center justify-center whitespace-nowrap px-1 text-xs font-bold text-slate-800 ${
            isTeamMatch ? "py-0 text-[11px] leading-[1.1] sm:py-0.5 sm:text-xs" : "py-0.5"
          } sm:px-2 ${isLastGame ? "" : "border-b border-slate-100"}`,
        );
        scoreRow.style.whiteSpace = "nowrap";
        scoreRow.append(
          element("span", "shrink-0", homeScore || "-"),
          element("span", "shrink-0 px-1", "-"),
          element("span", "shrink-0", awayScore || "-"),
        );
        scoreList.append(scoreRow);
      }
    } else {
      scoreList.append(
        element("div", `text-center text-xs text-slate-400 ${isTeamMatch ? "py-0 sm:py-1" : "py-1"}`, "-"),
      );
    }
    scoreArea.append(scoreList, element("span", awayWinsClass, hasScore ? String(away) : "-"));

    const awaySide = element("div", "col-span-3 min-w-0 pl-1 text-right");
    const awayName = element(
      "div",
      `flex ${isTeamMatch ? "flex-col px-1" : "flex-wrap"} items-end justify-end`,
    );
    const awayPlayers = isTeamMatch && (match.awayPlayer || "").includes("・")
      ? match.awayPlayer.split("・").map((player) => player.trim())
      : [match.awayPlayer || "未定"];
    awayPlayers.forEach((player) => {
      awayName.append(
        element(
          "span",
          `${isTeamMatch ? "text-[11px] leading-tight sm:text-sm" : "text-xs sm:text-sm"} ${finished && away > home ? "font-bold text-slate-900" : "text-slate-700"}`,
          player,
        ),
      );
    });
    awaySide.append(awayName);
    if (match.awayClub && !isTeamMatch) {
      awaySide.append(
        element(
          "div",
          `${isTeamMatch ? "text-[10px] sm:text-xs" : "text-xs"} mt-0.5 truncate text-slate-400`,
          match.awayClub,
        ),
      );
    }

    content.append(homeSide, scoreArea, awaySide);
    card.append(content);
    return card;
  }

  function makeTeamCard(group, expandedTeamIds) {
    const card = element("article", "rounded-xl border-2 border-slate-300 bg-white shadow-sm");
    const summary = group.matches.reduce(
      (result, match) => {
        const wins = getGameWins(match);
        if (wins.hasScore && wins.home > wins.away) {
          result.home += 1;
        } else if (wins.hasScore && wins.away > wins.home) {
          result.away += 1;
        }
        return result;
      },
      { home: 0, away: 0 },
    );
    const finished = summary.home >= 2 || summary.away >= 2;
    const isExpanded = expandedTeamIds.has(group.id);
    const summaryButton = element(
      "button",
      "w-full rounded-xl p-2 sm:p-4 text-left focus:outline-none focus:ring-2 focus:ring-inset focus:ring-blue-500",
    );
    summaryButton.type = "button";
    summaryButton.setAttribute("aria-expanded", String(isExpanded));
    summaryButton.setAttribute(
      "aria-label",
      isExpanded ? "対戦スコアの詳細を閉じる" : `対戦スコアの詳細を表示 (${group.matches.length}試合)`,
    );
    const detailsId = `team-details-${group.id}`;
    summaryButton.setAttribute("aria-controls", detailsId);
    const affordance = element(
      "span",
      isExpanded
        ? "ml-1 h-0 w-0 shrink-0 border-x-[5px] border-b-[7px] border-x-transparent border-b-slate-500"
        : "ml-1 h-0 w-0 shrink-0 border-x-[5px] border-t-[7px] border-x-transparent border-t-slate-500",
    );
    summaryButton.append(makeMatchHeader(group, affordance, finished));
    const homeWon = summary.home > summary.away;
    const awayWon = summary.away > summary.home;
    const teams = element("div", "grid min-w-0 flex-1 grid-cols-12 items-center gap-1 py-1 sm:gap-2 sm:py-2");
    const homeTeam = element("div", "col-span-5 flex min-w-0 items-center gap-1 text-left");
    homeTeam.append(
      element(
        "span",
        `text-sm ${homeWon ? "font-bold text-slate-900" : "text-slate-700"}`,
        group.homeTeam || "ホームチーム",
      ),
    );
    const teamScore = element("div", "col-span-2 flex items-center justify-center gap-1");
    const teamScoreClass =
      "min-w-[28px] rounded-lg border border-slate-200 bg-slate-100 px-2 py-1 text-center text-sm text-slate-800";
    teamScore.append(
      element("span", `${teamScoreClass} ${homeWon ? "font-bold" : "font-normal"}`, String(summary.home)),
      element("span", "text-xs text-slate-400", "-"),
      element("span", `${teamScoreClass} ${awayWon ? "font-bold" : "font-normal"}`, String(summary.away)),
    );
    const awayTeam = element("div", "col-span-5 flex min-w-0 items-center justify-end gap-1 text-right");
    awayTeam.append(
      element(
        "span",
        `text-sm ${awayWon ? "font-bold text-slate-900" : "text-slate-700"}`,
        group.awayTeam || "アウェイチーム",
      ),
    );
    teams.append(homeTeam, teamScore, awayTeam);
    summaryButton.append(teams);

    const details = element(
      "div",
      `grid overflow-hidden transition-[grid-template-rows] duration-300 ease-in-out motion-reduce:transition-none ${
        isExpanded ? "grid-rows-[1fr]" : "grid-rows-[0fr]"
      }`,
    );
    details.id = detailsId;
    details.setAttribute("aria-hidden", String(!isExpanded));
    const detailsContent = element("div", "min-h-0 overflow-hidden");
    const detailsPanel = element(
      "div",
      "space-y-0.5 border-t border-dashed border-slate-200 px-1 pb-1 pt-1 sm:space-y-2 sm:px-4 sm:pb-4 sm:pt-3",
    );
    group.matches.forEach((match, index) => {
      if (index > 0) {
        detailsPanel.append(element("div", "mx-2 border-t border-slate-300", undefined));
      }
      detailsPanel.append(makeMatchCard(match, true));
    });
    detailsContent.append(detailsPanel);
    details.append(detailsContent);
    summaryButton.addEventListener("click", () => {
      const nowExpanded = summaryButton.getAttribute("aria-expanded") !== "true";
      details.classList.toggle("grid-rows-[1fr]", nowExpanded);
      details.classList.toggle("grid-rows-[0fr]", !nowExpanded);
      details.setAttribute("aria-hidden", String(!nowExpanded));
      summaryButton.setAttribute("aria-expanded", String(nowExpanded));
      summaryButton.setAttribute(
        "aria-label",
        nowExpanded ? "対戦スコアの詳細を閉じる" : `対戦スコアの詳細を表示 (${group.matches.length}試合)`,
      );
      affordance.classList.toggle("border-t-[7px]", !nowExpanded);
      affordance.classList.toggle("border-t-slate-500", !nowExpanded);
      affordance.classList.toggle("border-t-0", nowExpanded);
      affordance.classList.toggle("border-b-[7px]", nowExpanded);
      affordance.classList.toggle("border-b-slate-500", nowExpanded);
      if (nowExpanded) {
        expandedTeamIds.add(group.id);
      } else {
        expandedTeamIds.delete(group.id);
      }
    });
    card.append(summaryButton, details);
    return card;
  }

  function renderMatches(matches) {
    const expandedTeamIds = new Set(
      Array.from(matchContainer.querySelectorAll("[data-team-id]"))
        .filter((card) => card.querySelector('button[aria-expanded="true"]'))
        .map((card) => card.dataset.teamId),
    );
    const items = [];
    const groups = new Map();

    matches.forEach((match) => {
      const teamMatchId = (match.teamMatchId || "").trim();
      if (!teamMatchId) {
        items.push({ type: "match", match });
        return;
      }
      if (!groups.has(teamMatchId)) {
        const group = {
          id: teamMatchId,
          homeTeam: match.homeTeam,
          awayTeam: match.awayTeam,
          category: match.category,
          matchNumber: match.matchNumber,
          round: match.round,
          court: match.court,
          matches: [],
        };
        groups.set(teamMatchId, group);
        items.push({ type: "team", group });
      }
      groups.get(teamMatchId).matches.push(match);
    });

    const fragment = document.createDocumentFragment();
    if (items.length === 0) {
      fragment.append(
        element(
          "div",
          "rounded-xl border border-slate-100 bg-white p-6 text-center text-sm text-slate-400 shadow-sm",
          "現在、予定されている試合データはありません。",
        ),
      );
    } else {
      items.forEach((item) => {
        if (item.type === "match") {
          fragment.append(makeMatchCard(item.match));
        } else {
          const card = makeTeamCard(item.group, expandedTeamIds);
          card.dataset.teamId = item.group.id;
          fragment.append(card);
        }
      });
    }
    matchContainer.replaceChildren(fragment);
  }

  function formatScheduleDate(date) {
    const match = date.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/);
    return match ? `${Number(match[2])}/${Number(match[3])}` : date;
  }

  function formatTournamentDate(date) {
    const match = date.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/);
    return match
      ? `${match[1]}年${Number(match[2])}月${Number(match[3])}日`
      : date;
  }

  function updateTournamentPeriod(matches) {
    const dates = [...new Set(matches.map((match) => (match.date || "").trim()).filter(Boolean))]
      .sort((left, right) => left.localeCompare(right, "ja"));
    let period = "";
    if (config && typeof config.tournamentPeriod === "string" && config.tournamentPeriod.trim()) {
      period = config.tournamentPeriod.trim();
    } else if (dates.length === 1) {
      period = formatTournamentDate(dates[0]);
    } else if (dates.length > 1) {
      period = `${formatTournamentDate(dates[0])}〜${formatTournamentDate(dates[dates.length - 1])}`;
    }
    tournamentPeriod.textContent = period;
    tournamentPeriod.hidden = !period;
  }

  function updateScheduleFilter(matches) {
    const dates = [...new Set(matches.map((match) => (match.date || "").trim()).filter(Boolean))]
      .sort((left, right) => left.localeCompare(right, "ja"));
    if (!dates.includes(selectedScheduleDate)) {
      selectedScheduleDate = dates[0] || "";
    }

    scheduleFilter.replaceChildren(
      ...dates.map((date) => new Option(formatScheduleDate(date), date)),
    );
    scheduleFilter.value = selectedScheduleDate;
  }

  function updateCategoryFilter(matches) {
    const selectedCategory = categoryFilter.value;
    const categories = [...new Set(
      matches.map((match) => (match.category || "").trim()).filter(Boolean),
    )].sort((left, right) => left.localeCompare(right, "ja"));

    const options = [new Option("すべて", ""), ...categories.map((category) => new Option(category, category))];
    categoryFilter.replaceChildren(...options);
    categoryFilter.value = categories.includes(selectedCategory) ? selectedCategory : "";
  }

  function renderSelectedMatches() {
    const selectedCategory = categoryFilter.value;
    const teamSetCounts = new Map();
    allMatches.forEach((match) => {
      const teamMatchId = (match.teamMatchId || "").trim();
      if (!teamMatchId) {
        return;
      }
      const setCounts = teamSetCounts.get(teamMatchId) || { home: 0, away: 0 };
      const wins = getGameWins(match);
      if (wins.hasScore && wins.home > wins.away) {
        setCounts.home += 1;
      } else if (wins.hasScore && wins.away > wins.home) {
        setCounts.away += 1;
      }
      teamSetCounts.set(teamMatchId, setCounts);
    });
    const isFinished = (match) => {
      const teamMatchId = (match.teamMatchId || "").trim();
      const counts = teamMatchId
        ? teamSetCounts.get(teamMatchId)
        : getGameWins(match);
      return counts ? counts.home >= 2 || counts.away >= 2 : false;
    };

    renderMatches(
      allMatches.filter((match) => (
        (!selectedScheduleDate || (match.date || "").trim() === selectedScheduleDate)
        && (!selectedCategory || (match.category || "").trim() === selectedCategory)
        && (includeFinishedFilter.checked || !isFinished(match))
      )),
    );
  }

  function setConnectionState(state, message) {
    connectionMessage.textContent = message;
    statusDot.className = state === "connected"
      ? "inline-block h-2.5 w-2.5 rounded-full bg-emerald-500 animate-pulse"
      : "inline-block h-2.5 w-2.5 rounded-full bg-amber-400";
  }

  function buildFreshCsvUrl(csvUrl) {
    const url = new URL(csvUrl, window.location.href);
    url.searchParams.set("_livescore", `${Date.now()}-${Math.random().toString(36).slice(2)}`);
    return url.href;
  }

  async function fetchTournamentIsActive(signal) {
    if (
      typeof config.managementApiUrl !== "string"
      || !config.managementApiUrl.trim()
      || typeof config.tournamentId !== "string"
      || !config.tournamentId.trim()
    ) {
      throw new Error("公開状態の確認設定が不正です。config.js を確認してください。");
    }

    const response = await fetch(config.managementApiUrl.trim(), {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify({
        action: "getIsActive",
        tournamentId: config.tournamentId.trim(),
      }),
      cache: "no-store",
      signal,
    });
    if (!response.ok) {
      throw new Error(`公開状態の取得に失敗しました (HTTP ${response.status})`);
    }

    const result = await response.json();
    if (
      !result
      || result.status !== "success"
      || result.tournamentId !== config.tournamentId.trim()
      || typeof result.isActive !== "boolean"
    ) {
      const message = result && typeof result.message === "string"
        ? result.message
        : "公開状態の応答が不正です。";
      throw new Error(message);
    }
    return result.isActive;
  }

  function showPublicationUnavailable(message, error = false) {
    allMatches = [];
    hasLoadedData = false;
    matchFilters.hidden = true;
    matchContainer.replaceChildren(
      element(
        "div",
        "rounded-xl border border-slate-100 bg-white p-6 text-center text-sm text-slate-500 shadow-sm",
        message,
      ),
    );
    lastUpdated.textContent = error ? "確認できません" : "公開停止中";
    setConnectionState(
      "waiting",
      error ? "公開状態を確認できないため、スコアを表示していません。" : "",
    );
  }

  async function fetchMatchData() {
    if (refreshInProgress) {
      return;
    }
    if (!config || !config.csvUrl || !config.csvUrl.trim()) {
      setConnectionState("waiting", "公開CSVのURLを config.js に設定してください。");
      lastUpdated.textContent = "未設定";
      if (!hasLoadedData) {
        matchContainer.replaceChildren(
          element(
            "div",
            "rounded-xl border border-slate-100 bg-white p-6 text-center text-sm text-slate-500 shadow-sm",
            "試合データの公開CSV URLが設定されていません。",
          ),
        );
      }
      return;
    }

    refreshInProgress = true;
    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => controller.abort(), 15000);
    let checkingPublicationStatus = publicationCheckEnabled;
    try {
      if (publicationCheckEnabled) {
        const isActive = await fetchTournamentIsActive(controller.signal);
        if (!isActive) {
          showPublicationUnavailable("この大会は現在公開されていません。");
          return;
        }
        matchFilters.hidden = false;
      }

      checkingPublicationStatus = false;
      const response = await fetch(buildFreshCsvUrl(config.csvUrl.trim()), {
        cache: "no-store",
        signal: controller.signal,
      });
      if (!response.ok) {
        throw new Error(`CSVの取得に失敗しました (HTTP ${response.status})`);
      }
      const matches = readMatches(await response.text());
      allMatches = matches;
      updateTournamentPeriod(allMatches);
      updateScheduleFilter(allMatches);
      updateCategoryFilter(allMatches);
      renderSelectedMatches();
      hasLoadedData = true;
      lastUpdated.textContent = `最終更新: ${new Intl.DateTimeFormat("ja-JP", {
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
      }).format(new Date())}`;
      setConnectionState("connected", "");
    } catch (error) {
      if (checkingPublicationStatus) {
        console.error("大会の公開状態を確認できません:", error);
        showPublicationUnavailable(
          "大会の公開状態を確認できません。時間をおいて再読み込みしてください。",
          true,
        );
        return;
      }
      console.error("試合データの取得に失敗しました:", error);
      setConnectionState("waiting", error.message || "試合データを取得できません。");
      lastUpdated.textContent = hasLoadedData ? lastUpdated.textContent : "接続待機中";
      if (!hasLoadedData) {
        matchContainer.replaceChildren(
          element(
            "div",
            "rounded-xl border border-amber-100 bg-white p-6 text-center text-sm text-slate-500 shadow-sm",
            "試合データに接続できません。時間をおいて再読み込みしてください。",
          ),
        );
      }
    } finally {
      window.clearTimeout(timeoutId);
      refreshInProgress = false;
    }
  }

  function updateRefreshInterval() {
    if (refreshTimerId !== null) {
      window.clearTimeout(refreshTimerId);
      refreshTimerId = null;
    }

    const interval = Number(refreshIntervalSelect.value);
    if (interval > 0 && !document.hidden) {
      refreshTimerId = window.setTimeout(() => {
        refreshTimerId = null;
        fetchMatchData().finally(updateRefreshInterval);
      }, interval);
    }
  }

  categoryFilter.addEventListener("change", renderSelectedMatches);
  scheduleFilter.addEventListener("change", () => {
    selectedScheduleDate = scheduleFilter.value;
    renderSelectedMatches();
  });
  includeFinishedFilter.addEventListener("change", renderSelectedMatches);
  refreshIntervalSelect.addEventListener("change", updateRefreshInterval);
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) {
      if (refreshTimerId !== null) {
        window.clearTimeout(refreshTimerId);
        refreshTimerId = null;
      }
    } else {
      fetchMatchData().finally(updateRefreshInterval);
    }
  });
  fetchMatchData();
  updateRefreshInterval();
})();
