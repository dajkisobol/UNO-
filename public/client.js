const $ = (id) => document.getElementById(id);
const colors = { red: "Červená", yellow: "Žlutá", green: "Zelená", blue: "Modrá", wild: "Žolík" };
const symbols = { reverse: "⇄", skip: "⊘", draw2: "+2", wild: "✦", wild4: "+4" };
const labels = { reverse: "Změna směru", skip: "Stop", draw2: "Lízni dvě", wild: "Žolík", wild4: "Žolík +4" };
const SESSION = "uno-room-v2";

let socket;
let room;
let playerId;
let game;
let unity;
let waitingForResume = false;
let reconnectDelay = 600;
let previousTopId;
let colorAction;
let lastHandKey;

function notify(message) {
  $("notice").textContent = message;
}

function savedSession() {
  try { return JSON.parse(sessionStorage.getItem(SESSION)); }
  catch { return null; }
}

function connected() {
  return socket?.readyState === WebSocket.OPEN && !waitingForResume;
}

function syncControls() {
  for (const button of $("lobby").querySelectorAll("button")) button.disabled = !connected();
  if (game) renderGame();
  else if (room) renderRoom();
}

function connect() {
  const protocol = location.protocol === "https:" ? "wss:" : "ws:";
  socket = new WebSocket(protocol + "//" + location.host);
  socket.onopen = () => {
    reconnectDelay = 600;
    const saved = savedSession();
    waitingForResume = !!saved;
    $("connection").textContent = saved ? "Obnovuji místo…" : "Připojeno";
    if (saved) socket.send(JSON.stringify({ type: "resume", code: saved.code, token: saved.token }));
    syncControls();
  };
  socket.onclose = (event) => {
    $("connection").textContent = event.code === 4000 ? "Místo je otevřené jinde" : "Obnovuji spojení…";
    syncControls();
    if (event.code !== 4000) {
      setTimeout(connect, reconnectDelay);
      reconnectDelay = Math.min(8000, reconnectDelay * 2);
    }
  };
  socket.onmessage = ({ data }) => {
    const message = JSON.parse(data);
    switch (message.type) {
      case "joined":
        room = message.room;
        playerId = message.playerId;
        try { sessionStorage.setItem(SESSION, JSON.stringify({ code: room.code, token: message.token })); } catch {}
        waitingForResume = false;
        $("connection").textContent = "Připojeno";
        notify("");
        syncControls();
        break;
      case "room":
        room = message.room;
        syncControls();
        break;
      case "state":
        if (game?.round !== message.state.round || previousTopId !== message.state.topCard.id) {
          $("reveal").hidden = true;
        }
        if (game?.phase === "finished" && message.state.phase !== "finished") $("declare").checked = true;
        game = message.state;
        renderGame();
        break;
      case "resume-failed":
        try { sessionStorage.removeItem(SESSION); } catch {}
        room = game = playerId = undefined;
        waitingForResume = false;
        $("connection").textContent = "Připojeno";
        $("lobby").hidden = false;
        $("waiting").hidden = $("playing").hidden = $("hand-panel").hidden = true;
        $("seats").replaceChildren();
        $("table-status").textContent = "2–10 hráčů";
        $("layout").classList.remove("in-game");
        notify("Tvoje předchozí místo už vypršelo.");
        syncControls();
        break;
      case "challenge-result":
        $("reveal-summary").textContent = message.illegal
          ? "Výzva uspěla. Soupeř měl kartu původní barvy a líže čtyři."
          : "Výzva neuspěla. Lížeš šest karet.";
        $("reveal-cards").replaceChildren(...message.hand.map((card) => {
          const label = document.createElement("span");
          label.dataset.color = card.color;
          label.textContent = describe(card);
          return label;
        }));
        $("reveal").hidden = false;
        break;
      case "error":
        notify(message.message);
        break;
    }
  };
}

function send(type, extra = {}) {
  if (!connected()) return notify("Počkej na připojení k serveru.");
  notify("");
  socket.send(JSON.stringify({ type, ...extra }));
}

function describe(card) {
  return card.color === "wild" ? labels[card.value] : colors[card.color] + " · " + (labels[card.value] ?? card.value);
}

function showColors(action) {
  colorAction = action;
  if (!$("colors").open) $("colors").showModal();
}

function renderRoom() {
  $("lobby").hidden = true;
  $("waiting").hidden = room.status !== "lobby";
  $("invite").textContent = room.code;
  $("table-status").textContent = room.players.length + " / " + room.maxPlayers + " hráčů";
  $("waiting-players").replaceChildren(...room.players.map((player) => {
    const li = document.createElement("li");
    li.textContent = player.name + (player.id === playerId ? " (ty)" : "");
    return li;
  }));
  const host = room.hostId === playerId;
  $("start").disabled = !connected() || !host || room.players.length < 2;
  $("waiting-status").textContent = host ? "Ke startu stačí dva hráči." : "Hru spustí hostitel.";
}

function isPlayable(card) {
  return connected() && game.phase === "playing" && game.turnPlayerId === playerId
    && (!game.drawnCardId || game.drawnCardId === card.id)
    && (card.color === "wild" || card.color === game.activeColor || card.value === game.topCard.value);
}

function play(card) {
  if (!card || !isPlayable(card)) return;
  const me = game.players.find((player) => player.id === playerId);
  const uno = me.hand.length === 2 && $("declare").checked;
  if (card.color !== "wild") return send("play", { cardId: card.id, uno });
  const bluff = card.value === "wild4" && me.hand.some((held) => held.color === game.activeColor);
  $("colors").querySelector("h2").textContent = bluff
    ? "Máš kartu platné barvy. Soupeř může +4 napadnout."
    : "Jakou barvou pokračujeme?";
  showColors((color) => send("play", { cardId: card.id, color, uno }));
}

function renderGame() {
  const me = game.players.find((player) => player.id === playerId);
  if (!me) return;
  const turn = game.players.find((player) => player.id === game.turnPlayerId);
  const winner = game.players.find((player) => player.id === game.winnerId);
  const myTurn = turn?.id === playerId;
  const playing = game.phase === "playing";
  const opening = game.phase === "opening-color";
  const challenged = game.phase === "challenge";
  const finished = game.phase === "finished";
  const canAct = myTurn && playing && connected();
  const canDraw = canAct && !game.drawnCardId;
  const myUnoWindow = game.unoPending?.playerId === playerId;
  const currentColor = game.activeColor ?? "wild";
  const offlineTurn = room?.players.find((player) => player.id === turn?.id)?.connected === false;

  $("lobby").hidden = $("waiting").hidden = true;
  $("playing").hidden = $("hand-panel").hidden = false;
  $("layout").classList.add("in-game");
  $("round").textContent = "Kolo " + game.round + " · hra do 500 bodů";
  $("turn").textContent = finished
    ? winner.name + (game.matchWinnerId ? " vyhrává partii" : " vyhrává kolo")
    : offlineTurn ? "Čeká se na hráče " + turn.name
    : challenged ? (myTurn ? "Rozhodni o +4" : turn.name + " rozhoduje o +4")
    : opening ? (myTurn ? "Vyber úvodní barvu" : turn.name + " vybírá barvu")
    : myTurn ? "Jsi na tahu" : "Hraje " + turn.name;
  $("top").textContent = describe(game.topCard);
  $("color-dot").dataset.color = currentColor;
  $("direction").textContent = finished ? "+" + game.pointsAwarded + " bodů za kolo"
    : (game.activeColor ? "Barva: " + colors[currentColor] + " · " : "") + (game.direction === 1 ? "Po směru ↻" : "Proti směru ↺");
  $("draw").disabled = $("pile-button").disabled = !canDraw;
  $("pass").disabled = !canAct || !game.drawnCardId;
  $("uno").disabled = !connected() || !myUnoWindow;
  $("catch").hidden = !game.unoPending || myUnoWindow;
  $("challenge").hidden = $("accept").hidden = !(myTurn && challenged);
  $("opening").hidden = !(myTurn && opening);
  $("next").hidden = !finished || room?.hostId !== playerId;
  $("next").textContent = game.matchWinnerId ? "Nová partie" : "Další kolo";
  for (const id of ["catch", "challenge", "accept", "opening", "next"]) $(id).disabled = !connected();
  $("table-status").textContent = game.drawCount + " v balíčku · " + (room?.code ?? "");
  $("hand-title").textContent = "Tvoje karty · " + me.hand.length;
  $("declare-wrap").hidden = me.hand.length !== 2;

  $("seats").replaceChildren(...game.players.map((player) => {
    const seat = document.createElement("div");
    const offline = room?.players.find((member) => member.id === player.id)?.connected === false;
    seat.className = "seat" + (player.id === turn?.id && !finished ? " current" : "") + (offline ? " offline" : "");
    seat.textContent = (player.id === playerId ? "Ty" : player.name) + " · " + player.cardCount + " k. · " +
      player.score + " b." + (player.saidUno ? " · UNO!" : "") + (offline ? " · odpojen" : "");
    return seat;
  }));

  const hand = me.hand.map((card) => ({ ...card, playable: isPlayable(card) }));
  const handKey = JSON.stringify(hand);
  if (handKey !== lastHandKey) {
    lastHandKey = handKey;
    const scrollLeft = $("hand").scrollLeft;
    const selected = document.activeElement?.dataset.card;
    $("hand").replaceChildren(...hand.map((card) => {
      const button = document.createElement("button");
      const symbol = document.createElement("strong");
      const name = document.createElement("small");
      button.type = "button";
      button.dataset.card = card.id;
      button.dataset.color = card.color;
      button.disabled = !card.playable;
      button.setAttribute("aria-label", describe(card));
      symbol.textContent = symbols[card.value] ?? card.value;
      name.textContent = card.color === "wild" ? "Žolík" : colors[card.color];
      button.append(symbol, name);
      button.onclick = () => play(card);
      return button;
    }));
    $("hand").scrollLeft = scrollLeft;
    if (selected) Array.from($("hand").children).find((button) => button.dataset.card === selected)?.focus({ preventScroll: true });
  }
  if (previousTopId !== game.topCard.id) {
    previousTopId = game.topCard.id;
    const card = document.createElement("div");
    card.className = "table-card";
    card.dataset.color = game.topCard.color;
    card.textContent = symbols[game.topCard.value] ?? game.topCard.value;
    $("discard").replaceChildren(card);
  }
  unity?.SendMessage("CardTable", "ApplyBoard", JSON.stringify({
    hand, topCard: game.topCard, drawCount: game.drawCount, canDraw,
    opponents: game.players.filter((player) => player.id !== playerId).map((player) => ({
      count: player.cardCount, active: player.id === turn?.id && !finished
    })),
    activeColor: currentColor,
    reduceMotion: matchMedia("(prefers-reduced-motion: reduce)").matches
  }));
}

window.unoUnityAction = (action) => {
  if (!game) return;
  if (action === "draw" && !$("draw").disabled) send("draw");
  if (action.startsWith("card:")) play(game.players.find((player) => player.id === playerId)?.hand.find((card) => card.id === action.slice(5)));
};

async function loadUnity() {
  try {
    const base = "./unity";
    const ready = await fetch(base + "/ready.json");
    if (!ready.ok) return;
    if (!(await ready.json()).ready) return;
    const canvas = $("unity-canvas");
    const build = base + "/Build/Table";
    await new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = build + ".loader.js";
      script.onload = resolve;
      script.onerror = reject;
      document.head.append(script);
    });
    canvas.hidden = false;
    const readySignal = AbortSignal.timeout(60000);
    const sceneReady = new Promise((resolve, reject) => {
      window.addEventListener("uno:unity-ready", resolve, { once: true, signal: readySignal });
      readySignal.addEventListener("abort", () => reject(new Error("Unity scene did not become ready.")), { once: true });
    });
    const [instance] = await Promise.all([window.createUnityInstance(canvas, {
      dataUrl: build + ".data",
      frameworkUrl: build + ".framework.js",
      codeUrl: build + ".wasm",
      companyName: "Noční stůl",
      productName: "Noční stůl",
      productVersion: "1.0",
      devicePixelRatio: Math.min(window.devicePixelRatio || 1, 1.5),
      showBanner: (message, type) => { if (type === "error") console.error(message); }
    }), sceneReady]);
    unity = instance;
    $("engine").hidden = false;
    canvas.classList.add("ready");
    $("scene").hidden = true;
    if (game) renderGame();
  } catch (error) {
    $("unity-canvas").hidden = true;
    $("scene").hidden = false;
    $("engine").hidden = true;
    unity = undefined;
    console.warn("Unity 3D initialization failed.", error);
  }
}

$("create-form").onsubmit = (event) => {
  event.preventDefault();
  send("create", { name: $("nickname").value });
};
$("join-form").onsubmit = (event) => {
  event.preventDefault();
  send("join", { code: $("room-code").value, name: $("nickname").value });
};
$("copy").onclick = async () => {
  try {
    await navigator.clipboard.writeText(room.code);
    notify("Kód místnosti je zkopírovaný.");
  } catch { notify("Kód místnosti: " + room.code); }
};
for (const action of ["start", "draw", "pass", "uno", "catch", "challenge", "accept", "next"]) {
  $(action).onclick = () => send(action);
}
$("pile-button").onclick = () => send("draw");
$("rules-button").onclick = () => $("rules").showModal();
$("opening").onclick = () => {
  $("colors").querySelector("h2").textContent = "Vyber úvodní barvu";
  showColors((color) => send("opening-color", { color }));
};
for (const [color, label] of Object.entries(colors)) {
  if (color === "wild") continue;
  const button = document.createElement("button");
  button.type = "button";
  button.dataset.color = color;
  button.textContent = label;
  button.onclick = () => {
    $("colors").close();
    colorAction(color);
  };
  $("color-buttons").append(button);
}
syncControls();
connect();
loadUnity();
