# UNO — The Card Table

Digitální klasická karetní hra UNO pro jednoho hráče proti třem počítačovým soupeřům.

## Spuštění
- Otevři index.html v prohlížeči, nebo zapni GitHub Pages (Settings → Pages → Source: GitHub Actions).
- Workflow v .github/workflows/pages.yml nasazuje web automaticky při každém pushi do větve main.

## Co hra obsahuje
- Klasický balíček 108 karet, 7 karet pro každého hráče.
- Hraní podle barvy, čísla nebo symbolu; dobírání jedné karty.
- Akční karty Stop, Změna směru, +2, Změna barvy a +4.
- Pravidlo +4 včetně možnosti napadnout nelegální zahrání.
- Hlásení UNO a trest 2 karty při zapomenutí.
- Skórování kol až do 500 bodů.
- Tři CPU soupeře, automatické dobírání a zamíchání odhazovacího balíčku.
- Responzivní rozhraní s pohledem na stůl a vlastní kartou hráče.

## Pravidla
Implementace vychází z klasického návodu Mattel. Nejsou zapnutá domácí pravidla jako skládání +2/+4.

- [Oficiální pravidla UNO od Mattel (PDF)](https://service.mattel.com/instruction_sheets/W2085-Eng.pdf)
- [Oficiální pravidla UNO – Mattel, novější vydání (PDF)](https://service.mattel.com/instruction-sheets/files/JFT29_UNO_DC_%5BEnglish_French_German_Dutch_Italian_Spanish_Portuguese%5D%20%5B7LA%5D.pdf)

## Poznámka
Hra je samostatná statická webová aplikace — nepotřebuje účet, databázi ani server.
