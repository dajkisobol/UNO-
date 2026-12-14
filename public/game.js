const COLORS = ["red", "yellow", "green", "blue"];
const ACTIONS = ["skip", "reverse", "draw2"];

export function createDeck(random = Math.random) {
  const deck = [];
  const add = (color, value) => deck.push({ id: String(deck.length + 1), color, value });
  for (const color of COLORS) {
    add(color, "0");
    for (let n = 1; n <= 9; n++) {
      add(color, String(n));
      add(color, String(n));
    }
    for (const value of ACTIONS) {
      add(color, value);
      add(color, value);
    }
  }
  for (let i = 0; i < 4; i++) {
    add("wild", "wild");
    add("wild", "wild4");
  }
  for (let i = deck.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }
  return deck;
}

const nextIndex = (game, from = game.turn, steps = 1) =>
  (from + game.direction * steps + game.players.length * steps) % game.players.length;

function refill(game) {
  if (game.drawPile.length > 0 || game.discardPile.length <= 1) return;
  const top = game.discardPile.pop();
  game.drawPile = game.discardPile.splice(0);
  for (let i = game.drawPile.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [game.drawPile[i], game.drawPile[j]] = [game.drawPile[j], game.drawPile[i]];
  }
  game.discardPile = [top];
}

function drawCards(game, player, count) {
  const drawn = [];
  for (let i = 0; i < count; i++) {
    refill(game);
    if (!game.drawPile.length) break;
    const card = game.drawPile.pop();
    player.hand.push(card);
    player.saidUno = false;
    drawn.push(card);
  }
  return drawn;
}

export const MAX_PLAYERS = 10;
export const MATCH_POINTS = 500;

function chooseDealer(count) {
  const deck = createDeck();
  let tied = Array.from({ length: count }, (_, index) => index);
  while (tied.length > 1) {
    if (deck.length < tied.length) deck.push(...createDeck());
    const ranks = tied.map(() => Number(deck.pop().value) || 0);
    const highest = Math.max(...ranks);
    tied = tied.filter((_, index) => ranks[index] === highest);
  }
  return tied[0];
}

export function startGame(players, previous) {
  if (players.length < 2 || players.length > MAX_PLAYERS) {
    throw new Error("Hra potřebuje 2 až 10 hráčů.");
  }
  const dealer = previous ? (previous.dealer + 1) % players.length : chooseDealer(players.length);
  const game = {
    players: players.map((player) => ({ id: player.id, name: player.name, hand: [], score: player.score ?? 0, saidUno: false })),
    drawPile: createDeck(),
    discardPile: [],
    dealer,
    turn: (dealer + 1) % players.length,
    direction: 1,
    activeColor: null,
    phase: "playing",
    pendingWild4: null,
    drawnCardId: null,
    unoWindow: null,
    round: (previous?.round ?? 0) + 1,
    revision: 0,
    lastMove: null
  };
  for (const player of game.players) {
    player.hand = game.drawPile.splice(-7);
  }
  let first = game.drawPile.pop();
  while (first.value === "wild4") {
    game.drawPile.unshift(first);
    first = game.drawPile.pop();
  }
  game.discardPile.push(first);
  game.activeColor = first.color === "wild" ? null : first.color;
  if (first.value === "wild") game.phase = "opening-color";
  if (first.value === "draw2") {
    drawCards(game, game.players[game.turn], 2);
    game.turn = nextIndex(game);
  }
  if (first.value === "skip") game.turn = nextIndex(game);
  if (first.value === "reverse") {
    game.direction = -1;
    game.turn = dealer;
  }
  return game;
}

export function chooseOpeningColor(game, playerId, color) {
  if (game.phase !== "opening-color" || game.players[game.turn].id !== playerId) {
    throw new Error("Úvodní barvu teď nevybíráš.");
  }
  if (!COLORS.includes(color)) throw new Error("Vyber platnou barvu.");
  game.activeColor = color;
  game.phase = "playing";
}

export function nextRound(game) {
  if (game.phase !== "finished") throw new Error("Kolo ještě neskončilo.");
  if (game.matchWinnerId) return startGame(game.players.map(({ id, name }) => ({ id, name })));
  return startGame(game.players, game);
}

export function canPlay(game, player, card) {
  const top = game.discardPile.at(-1);
  if (!top || !card) return false;
  if (card.value === "wild") return true;
  if (card.value === "wild4") {
    return !player.hand.some((held) => held.id !== card.id && held.color === game.activeColor);
  }
  return card.color === game.activeColor || card.value === top.value;
}

function scoreCard(card) {
  if (card.value === "wild" || card.value === "wild4") return 50;
  if (ACTIONS.includes(card.value)) return 20;
  return Number(card.value);
}

function finishIfEmpty(game, player) {
  if (player.hand.length !== 0) return false;
  game.phase = "finished";
  game.winnerId = player.id;
  game.pointsAwarded = game.players
    .filter((other) => other.id !== player.id)
    .flatMap((other) => other.hand)
    .reduce((sum, card) => sum + scoreCard(card), 0);
  player.score += game.pointsAwarded;
  if (player.score >= MATCH_POINTS) game.matchWinnerId = player.id;
  return true;
}

export function playCard(game, playerId, cardId, chosenColor, declareUno = false) {
  if (game.phase !== "playing") throw new Error("Hra právě nepřijímá tahy.");
  const player = game.players[game.turn];
  if (!player || player.id !== playerId) throw new Error("Teď nejsi na tahu.");
  const index = player.hand.findIndex((card) => card.id === cardId);
  if (index < 0) throw new Error("Tuto kartu nemáš v ruce.");
  const card = player.hand[index];
  if (game.drawnCardId && game.drawnCardId !== card.id) throw new Error("Po dobrání můžeš zahrát pouze právě dobranou kartu.");
  if (card.value !== "wild4" && !canPlay(game, player, card)) throw new Error("Tuto kartu teď nelze zahrát.");
  if ((card.value === "wild" || card.value === "wild4") && !COLORS.includes(chosenColor)) {
    throw new Error("Vyber platnou barvu.");
  }

  const previousColor = game.activeColor;
  player.hand.splice(index, 1);
  player.saidUno = declareUno === true && player.hand.length === 1;
  game.discardPile.push(card);
  game.activeColor = card.color === "wild" ? chosenColor : card.color;
  game.drawnCardId = null;

  if (card.value === "wild4") {
    game.pendingWild4 = {
      playerId,
      targetId: game.players[nextIndex(game)].id,
      handAtPlay: [...player.hand],
      illegal: player.hand.some((held) => held.color === previousColor)
    };
    game.phase = "challenge";
    if (player.hand.length === 1 && !player.saidUno) {
      game.unoWindow = { playerId, catchBeforePlayerId: game.pendingWild4.targetId };
    }
    return { type: "wild4", targetId: game.pendingWild4.targetId };
  }
  if (card.value === "draw2") {
    const target = game.players[nextIndex(game)];
    drawCards(game, target, 2);
    game.turn = nextIndex(game, game.turn, 2);
  } else if (card.value === "skip") {
    game.turn = nextIndex(game, game.turn, 2);
  } else if (card.value === "reverse") {
    game.direction *= -1;
    game.turn = nextIndex(game, game.turn, game.players.length === 2 ? 2 : 1);
  } else {
    game.turn = nextIndex(game);
  }
  if (player.hand.length === 1 && !player.saidUno) {
    game.unoWindow = { playerId, catchBeforePlayerId: game.players[game.turn]?.id };
  }
  finishIfEmpty(game, player);
  return { type: "played", card };
}

export function drawOne(game, playerId) {
  if (game.phase !== "playing") throw new Error("Hra právě nepřijímá tahy.");
  const player = game.players[game.turn];
  if (!player || player.id !== playerId) throw new Error("Teď nejsi na tahu.");
  if (game.drawnCardId) throw new Error("V tomto tahu už jsi lízl kartu.");
  const card = drawCards(game, player, 1)[0];
  if (card && (card.value === "wild4" || canPlay(game, player, card))) game.drawnCardId = card.id;
  else game.turn = nextIndex(game);
  return card;
}

export function passAfterDraw(game, playerId) {
  const player = game.players[game.turn];
  if (!player || player.id !== playerId || !game.drawnCardId) throw new Error("Tah nelze ukončit.");
  game.drawnCardId = null;
  game.turn = nextIndex(game);
}

export function callUno(game, playerId) {
  const player = game.players.find((item) => item.id === playerId);
  if (!player || player.hand.length !== 1 || game.unoWindow?.playerId !== playerId) {
    throw new Error("UNO můžeš zahlásit pouze bezprostředně po zahrání karty, když ti zbývá jedna.");
  }
  player.saidUno = true;
  game.unoWindow = null;
}

export function catchUno(game, playerId) {
  const pending = game.unoWindow;
  const offender = game.players.find((player) => player.id === pending?.playerId);
  const catcher = game.players.find((player) => player.id === playerId);
  const activeTargetId = game.pendingWild4?.targetId ?? game.players[game.turn]?.id;
  if (!pending || !offender || !catcher || catcher.id === offender.id ||
      activeTargetId !== pending.catchBeforePlayerId || offender.hand.length !== 1) {
    throw new Error("Teď už nikoho za nezahlášení UNO chytit nemůžeš.");
  }
  drawCards(game, offender, 2);
  offender.saidUno = false;
  game.unoWindow = null;
}

export function challengeWild4(game, playerId) {
  if (game.phase !== "challenge" || game.pendingWild4?.targetId !== playerId) {
    throw new Error("Tuto kartu teď nemůžeš napadnout.");
  }
  const pending = game.pendingWild4;
  const offender = game.players.find((player) => player.id === pending.playerId);
  const challenger = game.players.find((player) => player.id === playerId);
  if (pending.illegal) {
    drawCards(game, offender, 4);
    game.turn = game.players.indexOf(challenger);
  } else {
    drawCards(game, challenger, 6);
    game.turn = nextIndex(game, game.players.indexOf(challenger));
  }
  game.pendingWild4 = null;
  game.phase = "playing";
  finishIfEmpty(game, offender);
  return { illegal: pending.illegal, hand: pending.handAtPlay.map(({ color, value }) => ({ color, value })) };
}

export function acceptWild4(game, playerId) {
  if (game.phase !== "challenge" || game.pendingWild4?.targetId !== playerId) {
    throw new Error("Tuto kartu teď nemůžeš přijmout.");
  }
  const pending = game.pendingWild4;
  const targetIndex = game.players.findIndex((player) => player.id === playerId);
  const target = game.players[targetIndex];
  const offender = game.players.find((player) => player.id === pending.playerId);
  drawCards(game, target, 4);
  game.turn = nextIndex(game, targetIndex);
  game.pendingWild4 = null;
  game.phase = "playing";
  finishIfEmpty(game, offender);
}

// Shared by the server and the local practice table.
export function applyAction(game, playerId, action) {
  const priorWindow = game.unoWindow;
  let result;
  let cardValue;
  switch (action?.type) {
    case "play": {
      cardValue = game.players[game.turn]?.hand.find((card) => card.id === action.cardId)?.value;
      playCard(game, playerId, action.cardId, action.color, action.uno);
      break;
    }
    case "opening-color": chooseOpeningColor(game, playerId, action.color); break;
    case "draw": drawOne(game, playerId); break;
    case "pass": passAfterDraw(game, playerId); break;
    case "uno": callUno(game, playerId); break;
    case "catch": catchUno(game, playerId); break;
    case "challenge": result = challengeWild4(game, playerId); break;
    case "accept": acceptWild4(game, playerId); break;
    default: throw new Error("Neznámý typ akce.");
  }
  if (action.type !== "catch" && action.type !== "uno" &&
      priorWindow?.catchBeforePlayerId === playerId && game.unoWindow === priorWindow) {
    game.unoWindow = null;
  }
  game.lastMove = { playerId, type: action.type, value: cardValue, color: action.color };
  game.revision += 1;
  return result;
}

export function publicState(game, viewerId) {
  const me = game.players.find((player) => player.id === viewerId);
  const isPlaying = game.phase === "playing" && game.players[game.turn] === me;
  const eligible = isPlaying ? me.hand.filter((card) =>
    (!game.drawnCardId || game.drawnCardId === card.id) &&
    (card.value === "wild4" || canPlay(game, me, card))
  ).map((card) => card.id) : [];

  return {
    players: game.players.map((player) => ({
      id: player.id,
      name: player.name,
      cardCount: player.hand.length,
      hand: player.id === viewerId ? player.hand : undefined,
      score: player.score,
      saidUno: player.saidUno
    })),
    topCard: game.discardPile.at(-1),
    activeColor: game.activeColor,
    drawCount: game.drawPile.length,
    turnPlayerId: game.pendingWild4?.targetId ?? game.players[game.turn]?.id,
    direction: game.direction,
    phase: game.phase,
    pendingWild4: game.pendingWild4 ? { targetId: game.pendingWild4.targetId } : null,
    drawnCardId: game.players[game.turn]?.id === viewerId ? game.drawnCardId : null,
    unoPending: game.unoWindow ? { ...game.unoWindow } : null,
    winnerId: game.winnerId ?? null,
    pointsAwarded: game.pointsAwarded ?? 0,
    matchWinnerId: game.matchWinnerId ?? null,
    playable: eligible,
    lastMove: game.lastMove,
    revision: game.revision,
    round: game.round
  };
}

export const UNO_COLORS = COLORS;
