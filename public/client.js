import { startPractice } from "./practice.js";

const $ = (id) => document.getElementById(id);
const colors = { red: "Červená", yellow: "Žlutá", green: "Zelená", blue: "Modrá", wild: "Žolík" };
const symbols = { reverse: "⇄", skip: "⊘", draw2: "+2", wild: "✦", wild4: "+4" };
const labels = { reverse: "Změna směru", skip: "Stop", draw2: "Lízni dvě", wild: "Žolík", wild4: "Žolík +4" };
const moveText = { draw: "dobírá", pass: "končí tah", uno: "hlásí UNO!", catch: "chytá neohlášené UNO",
  challenge: "napadá +4", accept: "přijímá +4", "opening-color": "vybírá barvu" };
const sessionKey = "uno-karty-na-stul";

let socket;
let connecting;
let reconnectTimer;
let online = false;
let room;
let game;
let playerId;
let cardKey;
let handKey;
let colorAction;
let noticeTimer;
let challenge;
let mode = "online";
let practice;

function tell(text) {
  $("notice").textContent = text;
  clearTimeout(noticeTimer);
  if (text) noticeTimer = setTimeout(() => { $("notice").textContent = ""; }, 6500);
}

function session(value) {
  try {
    if (value === null) return sessionStorage.removeItem(sessionKey);
    if (value) return sessionStorage.setItem(sessionKey, JSON.stringify(value));
    return JSON.parse(sessionStorage.getItem(sessionKey));
  } catch { return null; }
}

function syncConnection() {
  const available = mode === "local" || online;
  $("connection").dataset.online = String(available);
  $("connection").textContent = mode === "local" ? "Hra s počítačem"
    : online ? "Online" : connecting ? "Připojuji…" : "Server nepřipojen";
  for (const id of ["create-form", "join-form"]) $(id).querySelector("button").disabled = !online;
}

async function connect() {
  if (mode === "local" || connecting || socket) return;
  connecting = true;
  show();
  try {
    const endpoint = new URL("./health", location.href);
    const response = await fetch(endpoint, { cache: "no-store" });
    if (!response.ok || !(await response.json()).status || mode === "local") return;
    endpoint.protocol = endpoint.protocol === "https:" ? "wss:" : "ws:";
    endpoint.pathname = new URL("./", location.href).pathname;
    const connection = new WebSocket(endpoint);
    socket = connection;
    connection.onopen = () => {
      const previous = session();
      if (previous) connection.send(JSON.stringify({ type: "resume", ...previous }));
      else {
        online = true;
        show();
      }
    };
    connection.onmessage = ({ data }) => {
      if (mode === "online") receive(JSON.parse(data));
    };
    connection.onclose = ({ code }) => {
      if (socket !== connection) return;
      socket = undefined;
      online = false;
      if (code !== 4000) reconnectTimer = setTimeout(connect, 1300);
      else {
        session(null);
        tell("Místnost je otevřená v jiné kartě.");
      }
      show();
    };
  } catch {
    // Solo play remains available when the page is hosted without a game server.
  } finally {
    connecting = false;
    show();
  }
}

function receive(message) {
  switch (message.type) {
    case "joined":
      playerId = message.playerId;
      room = message.room;
      if (mode === "online") {
        online = true;
        session({ code: room.code, token: message.token });
      }
      break;
    case "room": room = message.room; break;
    case "state": {
      const next = message.state;
      if (!game || next.round !== game.round || next.topCard.id !== game.topCard.id) challenge = undefined;
      if (game?.phase === "finished" && next.phase !== "finished") $("declare").checked = true;
      if (game && (next.round !== game.round || next.revision !== game.revision) && $("colors").open) $("colors").close();
      game = next;
      break;
    }
    case "challenge-result": challenge = message; break;
    case "round-abandoned":
      resetBoard();
      room.status = "lobby";
      tell(message.name + " opustil/a partii. Můžeš rozdat novou.");
      break;
    case "left":
    case "resume-failed":
      session(null);
      room = playerId = undefined;
      resetBoard();
      online = true;
      if (message.type === "resume-failed") tell("Původní místo ve hře vypršelo.");
      break;
    case "error":
      tell(message.message);
      break;
  }
  show();
}

function send(type, extra = {}) {
  if (mode === "local") return practice?.send({ type, ...extra });
  if (!online || socket?.readyState !== WebSocket.OPEN) return tell("Počkej na připojení k serveru.");
  socket.send(JSON.stringify({ type, ...extra }));
}

function describe(card) {
  const face = labels[card.value] ?? card.value;
  return card.color === "wild" ? face : colors[card.color] + " · " + face;
}

function makeCard(card, action) {
  const face = document.createElement("div");
  const symbol = symbols[card.value] ?? card.value;
  face.className = "card";
  face.dataset.color = card.color;
  face.setAttribute("aria-hidden", "true");
  const corner = document.createElement("small");
  const center = document.createElement("span");
  corner.textContent = center.textContent = symbol;
  face.append(corner, center);
  if (!action) return face;

  const button = document.createElement("button");
  button.type = "button";
  button.className = "card-hit";
  button.dataset.card = card.id;
  button.setAttribute("aria-label", describe(card));
  button.onclick = action;
  button.append(face);
  return button;
}

function show() {
  syncConnection();
  $("lobby").hidden = !!room;
  $("waiting").hidden = room?.status !== "lobby";
  $("layout").classList.toggle("in-game", !!game);
  $("demo").hidden = !!game;
  $("hand-panel").hidden = $("playing").hidden = !game;
  if (game) return showGame();
  $("table-status").textContent = "Klasická hra · 108 karet";
  if (!room || room.status !== "lobby") return;
  $("invite").textContent = room.code;
  $("waiting-players").replaceChildren(...room.players.map((member) => {
    const line = document.createElement("li");
    line.textContent = member.name + (member.id === playerId ? " (ty)" : "");
    return line;
  }));
  const host = room.hostId === playerId;
  $("start").disabled = !online || !host || room.players.filter((member) => member.connected).length < 2;
  $("waiting-status").textContent = host ? "Ke startu stačí dva hráči." : "Hru spustí hostitel.";
}

function showGame() {
  const me = game.players.find((player) => player.id === playerId);
  const turn = game.players.find((player) => player.id === game.turnPlayerId);
  const winner = game.players.find((player) => player.id === game.winnerId);
  const offlineTurn = room.players.some((member) => member.id === turn?.id && !member.connected);
  const myTurn = turn?.id === playerId;
  const available = mode === "local" || online;
  const playing = game.phase === "playing";
  const opening = game.phase === "opening-color";
  const responding = game.phase === "challenge";
  const finished = game.phase === "finished";
  const canAct = myTurn && playing && available;
  const canDraw = canAct && !game.drawnCardId;
  const myUnoWindow = game.unoPending?.playerId === playerId;
  const activeColor = game.activeColor ?? "wild";

  $("round").textContent = "Kolo " + game.round + " · do 500 bodů";
  $("turn").textContent = finished ? winner.name + (game.matchWinnerId ? " vyhrává partii" : " vyhrává kolo")
    : offlineTurn ? "Čeká se na hráče " + turn.name
    : responding ? (myTurn ? "Rozhodni o +4" : turn.name + " rozhoduje o +4")
    : opening ? (myTurn ? "Vyber úvodní barvu" : turn.name + " vybírá barvu")
    : myTurn ? "Jsi na tahu" : "Hraje " + turn.name;
  $("turn-hint").textContent = finished ? "+" + game.pointsAwarded + " bodů za kolo"
    : canAct ? (game.drawnCardId ? "Zahraj dobranou kartu nebo ukonči tah." : "Zahraj kartu z ruky nebo si lízni.")
    : responding && myTurn ? "Můžeš si líznout čtyři karty nebo zahrání napadnout."
    : "";
  $("top").textContent = describe(game.topCard);
  $("draw-count").textContent = "Balíček · " + game.drawCount;
  $("table-status").textContent = mode === "local" ? "Tréninková partie" : "Místnost " + room.code;
  $("color-dot").dataset.color = activeColor;
  $("active-color").textContent = game.activeColor ? colors[activeColor] : "Barva čeká";
  $("direction").textContent = game.direction === 1 ? "↻ Po směru" : "↺ Proti směru";
  $("draw").hidden = !canDraw;
  $("pile-button").disabled = !canDraw;
  $("pass").hidden = !canAct || !game.drawnCardId;
  $("uno").hidden = !available || !myUnoWindow;
  $("catch").hidden = !available || !game.unoPending || myUnoWindow;
  $("challenge").hidden = $("accept").hidden = !(available && myTurn && responding);
  $("opening").hidden = !(available && myTurn && opening);
  $("next").hidden = !finished || !available || room.hostId !== playerId;
  $("next").textContent = game.matchWinnerId ? "Nová partie" : "Další kolo";
  $("hand-title").textContent = "Tvoje karty · " + me.hand.length;
  $("declare-wrap").hidden = me.hand.length !== 2;

  $("seats").replaceChildren(...game.players.map((player) => {
    const seat = document.createElement("div");
    const name = document.createElement("b");
    const stats = document.createElement("small");
    const offline = room.players.some((member) => member.id === player.id && !member.connected);
    seat.className = "seat" + (player.id === turn?.id && !finished ? " current" : "") + (offline ? " offline" : "");
    name.textContent = player.id === playerId ? "Ty" : player.name;
    stats.textContent = player.cardCount + " k. · " + player.score + " b." + (player.saidUno ? " · UNO!" : "") + (offline ? " · odpojen" : "");
    seat.append(name, stats);
    return seat;
  }));

  const cards = me.hand;
  const currentHand = JSON.stringify([cards, canAct ? game.playable : [], game.drawnCardId]);
  if (currentHand !== handKey) {
    handKey = currentHand;
    const hand = $("hand");
    const oldFocus = document.activeElement?.dataset.card;
    hand.closest(".hand-view").style.setProperty("--n", cards.length);
    hand.replaceChildren(...cards.map((card, index) => {
      const item = makeCard(card, () => play(card));
      const position = index - (cards.length - 1) / 2;
      item.style.setProperty("--index", index);
      item.style.setProperty("--angle", Math.max(-14, Math.min(14, position * 4)));
      item.style.setProperty("--curve", Math.min(23, position ** 2 * 1.65));
      item.disabled = !canAct || !game.playable.includes(card.id);
      if (card.id === game.drawnCardId) item.classList.add("drawn");
      if (oldFocus === card.id && !item.disabled) queueMicrotask(() => item.focus({ preventScroll: true }));
      return item;
    }));
    if (game.drawnCardId) {
      const drawn = hand.lastElementChild;
      if (drawn?.dataset.card === game.drawnCardId) drawn.scrollIntoView({ block: "nearest", inline: "nearest" });
    }
  }

  const newCardKey = game.round + ":" + game.topCard.id + ":" + game.topCard.color + ":" + game.topCard.value;
  if (newCardKey !== cardKey) {
    cardKey = newCardKey;
    $("discard").replaceChildren(makeCard(game.topCard));
  }

  const move = game.lastMove;
  const actor = move && game.players.find((player) => player.id === move.playerId);
  $("last-action").textContent = actor ? actor.name + " " + (move.type === "play"
    ? "hraje " + (symbols[move.value] ?? move.value) : moveText[move.type]) + "." : "";
  $("reveal").hidden = !challenge;
  if (challenge) {
    $("reveal-summary").textContent = challenge.illegal
      ? "Výzva uspěla. Soupeř měl kartu původní barvy a líže čtyři."
      : "Výzva neuspěla. Lížeš šest karet.";
    $("reveal-cards").replaceChildren(...challenge.hand.map((card) => {
      const label = document.createElement("span");
      label.dataset.color = card.color;
      label.textContent = describe(card);
      return label;
    }));
  }
}

function pickColor(title, action) {
  colorAction = action;
  $("colors").querySelector("h2").textContent = title;
  if (!$("colors").open) $("colors").showModal();
}

function play(card) {
  const uno = game.players.find((player) => player.id === playerId).hand.length === 2 && $("declare").checked;
  if (card.color !== "wild") return send("play", { cardId: card.id, uno });
  const held = game.players.find((player) => player.id === playerId).hand;
  const bluff = card.value === "wild4" && held.some((other) => other.color === game.activeColor);
  pickColor(bluff ? "Máš kartu platné barvy. Soupeř může +4 napadnout." : "Jakou barvou pokračujeme?",
    (color) => send("play", { cardId: card.id, color, uno }));
}

function resetBoard() {
  game = handKey = cardKey = challenge = undefined;
  if ($("colors").open) $("colors").close();
  $("declare").checked = true;
  $("seats").replaceChildren();
  const card = document.createElement("div");
  card.className = "card face-down";
  card.append(Object.assign(document.createElement("span"), { textContent: "◇" }));
  $("discard").replaceChildren(card);
  $("top").textContent = "Odkládací balíček";
  $("draw-count").textContent = "Dobírací balíček";
  $("pile-button").disabled = true;
}

function exitTable() {
  if (mode === "local") {
    practice.close();
    practice = undefined;
    mode = "online";
    room = playerId = undefined;
    resetBoard();
    show();
    connect();
  } else if (online) {
    send("leave");
  } else {
    session(null);
    location.reload();
  }
}

$("practice").hidden = false;
$("practice").onclick = () => {
  mode = "local";
  online = false;
  clearTimeout(reconnectTimer);
  const oldSocket = socket;
  socket = undefined;
  oldSocket?.close();
  practice = startPractice($("nickname").value, receive);
};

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
    tell("Kód místnosti je zkopírovaný.");
  } catch { tell("Kód místnosti: " + room.code); }
};
for (const action of ["start", "draw", "pass", "uno", "catch", "challenge", "accept", "next"]) {
  $(action).onclick = () => send(action);
}
$("pile-button").onclick = () => send("draw");
$("rules-button").onclick = () => $("rules").showModal();
$("opening").onclick = () => pickColor("Vyber úvodní barvu", (color) => send("opening-color", { color }));
$("exit").onclick = $("leave").onclick = exitTable;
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
show();
connect();
