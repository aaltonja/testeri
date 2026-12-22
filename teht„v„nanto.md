# Ryhmittelyhaaste

Ohesta löydät `users.json` ja `tasks.json` datatiedostot. Tehtävänä on kirjoittaa NodeJS-konsolisovellus, joka jalostaa datan ja tulostaa sen seuraavassa formaatissa:

```
[
  {
    "<Yrityksen nimi>": {
      "Valmiit työt": [
        "<taskId>. <taskTitle> -<userName>",
        ...],
      "Keskeneräiset työt": [
         "<taskId>. <taskTitle> -<userName>",
         ...
      ]
    },
    ...
]
```

Esimerkki

```
[
  {
    "Dyme Solutions Oy": {
      "Valmiit työt": [
        "4. et porro tempora -Leanne Graham",
        "8. quo adipisci enim quam ut ab -Leanne Graham"
      ],
      "Keskeneräiset työt": [
         "1. delectus aut autem -Leanne Graham",
         "2. quis ut nam facilis et officia qui -Leanne Graham"
      ]
    }
]
```

Huomioi lisäksi seuraavat seikat:
* Käytä TypeScriptiä ja tyypitä tarvittaessa järkevästi
* Kirjoita toteutus index.ts-tiedostoon
* Ohjelma on pystyttävä suorittamaan ajamalla vain seuraavat komennot: 1. `npm install` ja 2. `npm start`
* Älä kirjoita uudelleen logiikkaa, joka löytyy __lodash__-kirjastosta
* Suosi __map__, __filter__ ja __reduce__ käyttöä
* Yrityksen nimi tulee olla lopputuloksessa vain kerran ja kaikkien sen käyttäjien tehtävät listattuna
