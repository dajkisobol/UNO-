# UNO · Noční stůl

Česká webová hra pro 2–10 hráčů. Vytvoř místnost, pošli ostatním šestimístný kód a spusť hru. Server přes WebSocket ověřuje tahy a každému klientovi posílá jeho vlastní karty. Výsledek výzvy proti +4 a odkryté karty dostává pouze vyzyvatel.

## Spuštění webu

Vyžaduje Node.js 20 nebo novější.

```bash
npm install
npm test
npm start
```

Otevři <http://localhost:3001> a pro místní multiplayer připoj dalšího hráče ze samostatné karty nebo okna. Webový 3D stůl funguje i bez exportu z Unity. Po přidání sestavení server automaticky zobrazí Unity scénu. Karty a akce zůstávají dostupné přes HTML ovládací prvky.

Při výpadku spojení se otevřená karta snaží obnovit své místo v rozehrané hře. Pokud odejdou všichni hráči, server místnost drží 15 minut. Restart serveru rozehrané místnosti vymaže.

## Unity 6 a export pro web

1. V Unity Hub nainstaluj Unity **6000.0.58f2** s modulem Web Build Support a otevři složku `unity/`.
2. Přes **Noční stůl → Otevřít scénu** zapni scénu a v režimu Play prohlédni 3D stůl s ukázkovými kartami.
3. Přes **Noční stůl → Sestavit webový klient** vyexportuj Web build. Export vytvoří soubory v `public/unity/`, které server nabízí na `/unity/`. Spusť Node a otevři jeho adresu pro skutečnou hru.
4. Pro spuštění na hostingu zabal hotový export z `public/unity/` spolu s Node serverem. Na běžné Node instalaci se Unity webový export sám nevytváří.

Stejné sestavení lze spustit v již aktivovaném Editoru z příkazové řádky:

```bash
Unity -batchmode -quit -projectPath "$PWD/unity" -buildTarget WebGL -executeMethod TableBuild.BuildWeb -logFile -
```

Unity vykresluje geometrii a osvětlení stolu, balíčky, karty, animaci rozdávání i zvýraznění interaktivních karet. Web předává aktuální stav přes `CardTable.ApplyBoard`. Unity vrací výběr karty nebo líznutí přes `TableBridge.jslib`. Pravidla zůstávají na serveru.

## Pravidla

Hrajeme standardní bodovanou variantu s balíčkem 108 karet. Kola začínají se sedmi kartami a partie končí při dosažení 500 bodů. Platí zahajovací efekty akčních karet, volitelný tah z dobíracího balíčku, výzva proti +4 a postih za neohlášené UNO. Karty +2 a +4 se neskládají. V duelu funguje změna směru jako Stop.

- [Klasická pravidla Mattel W2085](https://service.mattel.com/instruction_sheets/W2085.pdf)
- [Pravidla duelu Mattel 42001](https://service.mattel.com/instruction_sheets/42001.pdf#page=4)

## Nasazení

Hosting musí podporovat trvale běžící Node server a WebSocket na stejné adrese. Render konfiguraci poskytuje `render.yaml`. GitHub Pages slouží pouze ke statickému hostování a pro tento multiplayer nemůže nahradit Node server.

## Ověření Unity na GitHubu

Workflow **Unity WebGL** sestaví stejný export v Unity, načte jej ve dvou samostatných relacích Chromium a ověří dobrání karty kliknutím na 3D balíček. Po úspěchu přiloží export jako artefakt `uno-unity-webgl`. Jeho obsah patří při nasazení do `public/unity/`.

Workflow potřebuje aktivaci Unity. V repozitáři otevři **Settings → Secrets and variables → Actions** a ulož údaje podle [návodu k aktivaci GameCI](https://game.ci/docs/github/activation/). Pro Personal použij `UNITY_LICENSE`, `UNITY_EMAIL` a `UNITY_PASSWORD`. Pro Pro použij `UNITY_SERIAL`, `UNITY_EMAIL` a `UNITY_PASSWORD`. Po nastavení znovu spusť neúspěšný běh v [Actions](https://github.com/dajkisobol/UNO-/actions).
