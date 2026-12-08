import { randomUUID } from "node:crypto";

const COLORS = ["red", "yellow", "green", "blue"];
const ACTIONS = ["skip", "reverse", "draw2"];

export function createDeck(random = Math.random) {
  const deck = [];
  for (const color of COLORS) {
    deck.push({ id: randomUUID(), color, value: "0" });
    for (let n = 1; n <= 9; n++) {
      deck.push({ id: randomUUID(), color, value: String(n) });
      deck.push({ id: randomUUID(), color, value: String(n) });
    }
    for (const value of ACTIONS) {
      deck.push({ id: randomUUID(), color, value });
      deck.push({ id: randomUUID(), color, value });
    }
  }
  for (let i = 0; i < 4; i++) {
    deck.push({ id: randomUUID(), color: "wild", value: "wild" });
    deck.push({ id: randomUUID(), color: "wild", value: "wild4" });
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
    drawn.push(card);
  }
  return drawn;
}

export function startGame(players) {
  if (players.length < 2 || players.length > 4) {
    throw new Error("Hra potřebuje 2 až 4 hráče.");
  }
  const game = {
    players: players.map((player) => ({ id: player.id, name: player.name, hand: [], score: player.score ?? 0, saidUno: false })),
    drawPile: createDeck(),
    discardPile: [],
    turn: 0,
    direction: 1,
    activeColor: null,
    phase: "playing",
    pendingWild4: null,
    drawnCardId: null,
    unoWindow: null,
    round: 1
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
  game.activeColor = first.color === "wild" ? COLORS[Math.floor(Math.random() * COLORS.length)] : first.color;
  if (first.value === "draw2") {
    drawCards(game, game.players[0], 2);
    game.turn = 1;
  }
  if (first.value === "skip") game.turn = 1;
  if (first.value === "reverse") {
    game.direction = -1;
    game.turn = game.players.length === 2 ? 0 : game.players.length - 1;
  }
  return game;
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
  return true;
}

export function playCard(game, playerId, cardId, chosenColor) {
  if (game.phase !== "playing") throw new Error("Hra právě nepřijímá tahy.");
  const player = game.players[game.turn];
  if (!player || player.id !== playerId) throw new Error("Teď nejsi na tahu.");
  const index = player.hand.findIndex((card) => card.id === cardId);
  if (index < 0) throw new Error("Tuto kartu nemáš v ruce.");
  const card = player.hand[index];
  if (game.drawnCardId && game.drawnCardId !== card.id) throw new Error("Po dobrání můžeš zahrát pouze právě dobranou kartu.");
  if (!canPlay(game, player, card)) throw new Error("Tuto kartu teď nelze zahrát.");
  if ((card.value === "wild" || card.value === "wild4") && !COLORS.includes(chosenColor)) {
    throw new Error("Vyber platnou barvu.");
  }

  const previousColor = game.activeColor;
  player.hand.splice(index, 1);
  player.saidUno = false;
  game.discardPile.push(card);
  game.activeColor = card.color === "wild" ? chosenColor : card.color;
  game.drawnCardId = null;

  if (card.value === "wild4") {
    game.pendingWild4 = {
      playerId,
      targetId: game.players[nextIndex(game)].id,
      previousColor,
      illegal: player.hand.some((held) => held.color === previousColor)
    };
    game.phase = "challenge";
    if (player.hand.length === 1) {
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
    game.turn = nextIndex(game);
  } else {
    game.turn = nextIndex(game);
  }
  if (player.hand.length === 1) {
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
  if (!card) throw new Error("Dobírací balíček je prázdný.");
  game.drawnCardId = card.id;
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

export function publicState(game, viewerId) {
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
    turnPlayerId: game.players[game.turn]?.id,
    direction: game.direction,
    phase: game.phase,
    pendingWild4: game.pendingWild4 ? { targetId: game.pendingWild4.targetId } : null,
    drawnCardId: game.drawnCardId,
    unoPending: game.unoWindow ? { ...game.unoWindow } : null,
    winnerId: game.winnerId ?? null,
    pointsAwarded: game.pointsAwarded ?? 0,
    round: game.round
  };
}

export const UNO_COLORS = COLORS;
