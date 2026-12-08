# UNO — The Card Table

Browserová 3D karetní hra UNO s online multiplayerem pro 2–4 hráče. Klient používá Three.js (načítaný z CDN), server je autoritou pro pravidla, karty i tahy.

## Stav projektu

- 3D stůl a 3D karty v prohlížeči.
- Čekárna, vytvoření místnosti, připojení šestimístným kódem a spuštění hry.
- WebSocket komunikace a oddělený soukromý stav ruky pro každého hráče.
- Základní engine klasického UNO a automatické testy pravidel.
- Projekt je stále ve vývoji; před veřejným vydáním je potřeba dokončit a otestovat UNO penalizaci/časové okno, znovupřipojení hráče, bezpečnost a kompletní UX.

## Spuštění lokálně

Vyžaduje Node.js 20 nebo novější.

```bash
npm install
npm test
npm start
```

Otevři http://localhost:3001. Server poskytuje webovou aplikaci na `/`, health check na `/health` a WebSocket na stejném hostu. Pro lokální multiplayer otevři stránku ve dvou až čtyřech oknech/prohlížečích.

## Multiplayer protokol

- `{ "type": "create", "name": "Jméno" }`
- `{ "type": "join", "code": "ABC123", "name": "Jméno" }`
- `{ "type": "start" }`
- `{ "type": "play", "cardId": "…", "color": "red" }`
- `{ "type": "draw" }`, `{ "type": "pass" }`, `{ "type": "uno" }`, `{ "type": "catch" }`
- `{ "type": "challenge" }` nebo `{ "type": "accept" }`

Server nikdy neposílá hráči karty ostatních hráčů. Klient posílá pouze požadovanou akci; server ověřuje, zda je legální.

## Nasazení online

Nejjednodušší je nasadit celý Node.js projekt jako jednu službu na hosting, který podporuje dlouho běžící Node.js procesy a WebSockety (například Render, Railway nebo Fly.io):

1. Připoj GitHub repozitář.
2. Build command: `npm install`.
3. Start command: `npm start`.
4. Použij Node.js 20+; hosting předá port přes proměnnou `PORT`.
5. Otevři veřejnou HTTPS adresu služby. Klient se připojí k WebSocketu na stejném hostu.

GitHub Pages umí hostovat pouze statický klient. Samotné GitHub Pages multiplayer server nespustí; pokud chceš Pages používat pro klienta odděleně, musí se klient doplnit o adresu samostatně nasazeného WebSocket serveru.

## Pravidla

Výchozí režim je klasické UNO: balíček 108 karet, 7 karet na hráče, bez skládání +2/+4. Wild Draw Four lze napadnout. Hráč s jednou kartou může zahlásit UNO; ostatní ho mohou před začátkem následujícího tahu chytit a přinutit dobrat dvě karty. Pravidla jsou zamýšlena podle oficiálního návodu Mattelu pro balíček W2085; edice a případné odlišnosti je potřeba uvést v nastavení.

Oficiální návod: https://service.mattel.com/instruction_sheets/W2085-UNO.pdf
