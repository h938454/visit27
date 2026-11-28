# Látogatási portál – fejlesztői leírás

Többfelhasználós, szerkeszthető webes felület a 2027. I. félévi látogatási tervhez. Statikus oldal (GitHub Pages),
háttér: Supabase (Postgres + Auth). Futásidőben nincs build-lépés és nincs CDN-függőség.

> **A repó nem tartalmaz tervadatot.** Az adatok csak az adatbázisban és a `seed/seed.sql`-ben vannak,
> ez utóbbi a `.gitignore` miatt nem kerül fel. A `demo-data.js` és a `shots/` szintén nem.

## Szerkezet

```
index.html            az alkalmazás váza (belépés + fülek)
style.css             stílusok (világos/sötét téma, mobil, nyomtatás)
app.js                felület: térképek, idővonal, szűrők, szerkesztés, export, admin
api.js                adatelérési réteg: egy interfész, két megvalósítás (supabase | demo)
config.example.js     konfigurációs minta; a config.js-t ebből kell kitölteni
config.js             üres supabaseUrl = DEMO mód
vendor/supabase.js    @supabase/supabase-js 2.119.0 UMD build (npm pack-ből, sha256: a867edbc…7bce)
assets/terkep-geo.js  térkép-geometria (Eurostat GISCO; nem tervadat)
supabase/schema.sql   egyetlen, idempotens migráció (táblák, RLS, audit, auth hook, RPC)
supabase/tests/       helyi Postgres-teszt: auth-csonk + RLS-forgatókönyvek
tools/gen_seed.py     seed-generátor (a régi interaktív változat adataiból + egynapos ütemezés)
seed/                 GENERÁLT, BIZALMAS: seed.sql, adatok.json (gitignore)
demo-data.js          GENERÁLT, BIZALMAS: helyi DEMO-adat (gitignore)
TELEPITES.md          lépésenkénti telepítési útmutató Petinek
```

## Helyi futtatás (DEMO mód)

```bash
python3 tools/gen_seed.py          # seed/seed.sql + demo-data.js (a ../latogatasi-terv/ anyagából)
python3 -m http.server 8000        # majd: http://localhost:8000/
```

A `config.js`-ben üres a `supabaseUrl`. Helyi gépen (`file://`, `localhost`), ha van generált `demo-data.js`, a portál
DEMO módban indul: böngészőn belüli adatbázis
(localStorage), tetszőleges e-mail és jelszó, a kétlépcsős kód `000000`, a belépésnél választható szerep
(admin / szerkesztő / olvasó). A narancs „DEMO MÓD” sáv mindig látszik. Az adatlapon az „Ütközés szimulálása”
gomb egy másik felhasználó módosítását utánozza, így a „ütközés, töltsd újra” üzenet kipróbálható.
Fájlként (`file://`) megnyitva is működik. Éles címen (pl. GitHub Pages) üres `config.js` mellett a portál nem indul
DEMO-ban és nem is próbál `demo-data.js`-t betölteni: „A portál még nincs összekötve az adatbázissal” üzenetet mutat.

A térképek (Áttekintés fül) egymás alatt, teljes szélességben jelennek meg; görgővel, két ujjal vagy a +/−/⟲
gombokkal nagyíthatók, húzással mozgathatók. A fejlécben „Ugrás a térképekhez” gomb van.

## Telepítőcsomag

`dist/latogatasi-portal-telepites.zip` = `latogatasi-portal/` (a GitHubra kerülő statikus oldal) + `NEM-GITHUBRA/seed.sql`
(bizalmas, soha nem kerülhet a repóba) + `TELEPITES.md`. Újragenerálás: `python3 tools/gen_seed.py`, majd a csomag
újraépítése (lásd a zárójelentést / `tools/`).

## Adatelérés (`api.js`)

`API.auth.state() / signIn / signUp / resetPassword / updatePassword / enroll / verifyEnroll / verify / signOut`,
`API.login()`, `API.list(tabla)`, `API.insert`, `API.update(tabla, id, valtozas, updated_at)`, `API.remove(tabla, id, updated_at)`,
`API.exportAll()`. Az `update` és a `remove` optimista ütközéskezelést végez: csak akkor ír, ha az `updated_at`
nem változott; különben `ConflictError` jön, és a felület „Ütközés … Újratöltés” üzenetet mutat.

## Biztonsági modell

- Belépés: e-mail + jelszó, majd **kötelező TOTP** (hitelesítő alkalmazás). Adatot csak `aal2` munkamenet lát.
- Csak meghívottak: a `public.portal_before_user_created` auth hook elutasít minden regisztrációt, amelynek
  e-mail-címe nincs aktív tagként a `members` táblában.
- RLS minden táblán. Olvasás: `aal2` + aktív tag. Írás: `aal2` + admin vagy szerkesztő. Tagkezelés és audit-napló: csak admin.
- Audit-napló: csak trigger írja (ki, mikor, tábla, sor, régi/új JSON); módosítani, törölni, üríteni nem lehet.
- Tétlenségi kiléptetés (alapból 8 óra, a `biztonsag` beállításban), és a munkamenet a böngésző bezárásakor
  megszűnik (sessionStorage; a `config.js`-ben kikapcsolható).
- Szigorú CSP a `index.html`-ben; csak saját szkriptek, kapcsolat csak a `*.supabase.co` felé.
- **Service_role kulcs sehol.** A kliens csak az anon kulccsal dolgozik.

## Tesztelés

- SQL: `supabase/tests/auth_stub.sql` (Supabase `auth` séma és szerepek csonkja), majd `schema.sql` (kétszer, az
  idempotencia miatt), `seed/seed.sql`, végül `supabase/tests/rls_test.sql`. Egy eldobható, helyi Postgres 16-on fut.
- Felület: DEMO módban böngészőben; képernyőképek a `shots/` mappában (nem commitolandó).

## Az egynapos ütemezés szabályai (tools/gen_seed.py)

Belföld: hetente egy nap, alapból kedd. Külföld: a páros heteken, szerda este indulás (0. nap), csütörtök
programnap (1. nap), aznap este hazaút. Kivételek: 22. hét (EU-csúcs jún. 17–18.) hétfő este + kedd, belföld szerda;
24. hét (az elnökség jún. 30-án zárul) kedd este + szerda, belföld hétfő. A generátor ellenőrzi, hogy semmi ne essen
ünnepre vagy EU-csúcsra, és a belföldi nap ne essen egybe a külföldi út egyik napjával sem.
