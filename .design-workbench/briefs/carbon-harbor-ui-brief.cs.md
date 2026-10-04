# Zadání: Carbon Harbor — interaktivní 3D prostředí pro CBAM, které je zároveň prezentací řešení

> Stav: návrh k odsouhlasení, nikoli schválený realizační kontrakt.
> Uloženo: 2026-10-02.
> Lokální návrhový podklad. Uložení nespouští generování obrázků ani framework loop.

## 1. Role a cíl

Navrhni vizuálně výjimečné, ale skutečně použitelné prostředí pro **řízení CBAM compliance u dovozce cementu, slínku a dusíkatých hnojiv**, působícího v Portugalsku a Španělsku a nakupujícího od dodavatelů například v Maroku, Turecku, Egyptě a na Ukrajině.

Pracovní název je **Carbon Harbor**.

Spoj roli produktového designéra, návrháře prostorových rozhraní a architekta opakovaně použitelného UI frameworku. Název, paleta a jednotlivé vizuální prostředky jsou návrhy k odsouhlasení, nikoli již schválená specifikace.

Cílem není:

- Přenést běžný dashboard na stěny 3D místnosti.
- Vytvořit hru, ve které uživatel hledá funkce mezi budovami.
- Ukázat pět chatovacích oken reprezentujících agenty.
- Vyrobit působivou animaci bez funkční aplikace.

**Cílem je prostorově vysvětlit vztah mezi obchodní sítí, zásilkou, důkazy, regulatorním výpočtem a finančním rozhodnutím.**

Stejná aplikace musí sloužit každodenní práci i vedené prezentaci před CEO, CFO a CTO. Prezentace nesmí být oddělený deck ani série předrenderovaných obrazovek.

## 2. Business problém a příběh hodnoty

Dodavatelská data přicházejí jako různorodé tabulky a PDF. Je nutné je propojit s výrobní instalací, produktem, dovozem a celními záznamy. Neúplné nebo nezpůsobilé podklady mohou ovlivnit použitou výpočetní metodu, finanční povinnost a náročnost zpracování.

Systém má pomoci odpovědět:

- Co dovážíme, od koho, kam a v jakém objemu?
- Kterým údajům můžeme důvěřovat a o jaké důkazy se opírají?
- Jaký závazek očekáváme a jaká část zůstává nejistá?
- Která výjimka si zaslouží pozornost jako první?
- Co brání schválení konkrétního výpočtu nebo deklarace?
- Kdo může provést následující krok a co po něm zůstane za důkaz?

Finanční prioritizace je důležitější než pouhý počet chyb. Chybějící podklad u významného dodavatele může být důležitější než mnoho drobných nedostatků.

Zadání pracuje se scénářem **40 mil. EUR roční expozice, potenciálem 10–15 % zlepšení a cílem snížení administrativní práce o 70 %**. Tyto hodnoty zobrazuj výhradně jako vstupní hypotézy nebo cíle, dokud nejsou doloženy měřením.

Nevytvářej dojem, že AI sama ověřuje emise, garantuje úspory nebo odstraňuje právní odpovědnost.

## 3. Základní návrhový princip

**3D používáme pro porozumění souvislostem. 2D používáme pro přesnou práci.**

Prostorové prostředí má dobře vysvětlovat geografii, vazby, koncentraci expozice, cestu zásilky a návaznost důkazů.

Tabulky, dokumenty, hodnoty, formuláře a schvalování mají zůstat v ostrých, stabilních HTML panelech. Nepokládej dlouhý text ani důležité ovládací prvky na perspektivně zkreslené plochy.

Každý podstatný prostorový výběr musí mít rovnocennou cestu přes seznam, tabulku nebo hledání. 3D není povinná překážka při práci.

**Test smysluplnosti:** Pokud prostorový efekt nepomáhá pochopení vztahu, orientaci nebo rozhodnutí, zjednoduš ho nebo vynech.

## 4. Vizuální směr a kompozice

Preferovaným směrem je **prémiový interaktivní obchodní atlas s architektonickým dioramatem**.

Navrhni plastickou, geograficky srozumitelnou mapu relevantních obchodních oblastí. Portugalsko a Španělsko představují hlavní odběratelskou oblast; dodavatelské uzly a trasy rozšiřují scénu podle vybraného portfolia.

Preferovaný vizuální jazyk:

- Matný světlý terén a kvalitní měkké stíny.
- Hluboká modř moře.
- Střídmé měděné nebo teplé akcenty.
- Rozpoznatelné miniatury přístavu, cementárny, závodu na hnojiva a skladu.
- Výrazná typografická hierarchie.
- Jemná, účelová animace a minimum vizuálního šumu.

Vyhni se generickému neonovému sci-fi, přehnanému bloom efektu, dekorativním částicím a nepřetržitému blikání.

Geografie má být srozumitelná. Stylizace nesmí vytvářet falešná tvrzení o poloze nebo trase. Schématické propojení musí být označené jako schématické.

Základní obrazovka má obsahovat:

- **Nahoře:** portfolio, právního dovozce, období a několik klíčových ukazatelů.
- **Vlevo:** navigaci, hledání, filtry a výběr informační vrstvy.
- **Uprostřed:** hlavní 3D svět.
- **Vpravo:** kontextový pracovní panel vybrané entity.
- **Dole:** časovou osu, případně kapitoly prezentačního režimu.

Při přesné práci může panel zabrat větší část obrazovky a svět ustoupit. Neudržuj 3D dominantní za každou cenu.

## 5. Jeden svět, tři informační vrstvy

### A. Obchodní tok — co a odkud dovážíme

Zobraz dodavatele, výrobní instalace, přístavy, cílová místa a zásilky.

Na přehledu seskupuj velké množství zásilek do srozumitelných toků. Při přiblížení nebo filtrování je rozbal na jednotlivé zásilky. Zabraň překrytí popisků a nepřehledné změti tras.

Výběr zásilky zobrazí:

- Produkt, množství a jednotku.
- Dodavatele a výrobní instalaci.
- Místo odeslání, přepravní milníky a cíl.
- Celní původ jako samostatný údaj.
- Právního dovozce a relevantní celní vazby.
- Poslední známý přepravní stav.
- Finanční a compliance souvislosti.

**Důvod:** Uživatel musí nejprve porozumět reálnému obchodu, nikoli internímu uspořádání agentů.

### B. Důkazní tok — čemu věříme a proč

Pro vybranou zásilku zobraz propojení:

**Dokument → extrahované údaje → validace a ověřovací důkazy → výpočet → celní reconciliace → schválení → deklarace a potvrzení.**

Tuto vrstvu může tvořit přehledný prostorový graf navázaný na vybranou entitu. Nevkládej všechny důkazy všech zásilek do celé mapy současně.

Každý uzel musí otevřít konkrétní obsah. U dokumentu zobraz originál a zvýrazněnou stránku nebo buňku. U výpočtu ukaž vstupy, použitou metodiku, jednotky, verzi a výsledek.

Odlišuj:

- Extrahováno.
- Technicky validováno.
- Doloženo způsobilým ověřením.
- Schváleno.
- Podáno.

**Důvod:** Jedna zelená značka nesmí zaměnit kvalitu extrakce za právní způsobilost podkladů.

### C. Finanční pohled — kde je expozice a co řešit

Zobraz rozdělení finanční expozice podle dodavatelů, produktů nebo vybraných dovozů. Používej srovnatelné a čitelné značky; přesné hodnoty musí být dostupné v panelu a tabulce.

Umožni porovnání základního stavu a scénáře s lepšími podklady na stejném portfoliu.

Každé srovnání musí uvést:

- Rozsah a období.
- Zdrojové údaje.
- Předpoklady a dostupnost ověřovacích důkazů.
- Cenovou referenci.
- Zohledněné úpravy.
- Nejistoty a nepodporované položky.

Scénář není zaúčtovaný výsledek a nesmí přepsat provozní data.

**Důvod:** Hodnota systému spočívá ve finančně podloženém rozhodování, nikoli v automatickém vykreslení slibované úspory.

## 6. Dynamika, kamera a manipulace se světem

Prostor musí být skutečně interaktivní, ne obrázek s klikacími oblastmi.

Požadované schopnosti:

| Interakce | Požadované chování |
|---|---|
| **Natáčení** | Orbit kolem rozumného středu nebo vybrané entity; omezené úhly zabraňující ztrátě orientace a pohledu pod terén. |
| **Posun** | Pan myší i alternativním ovládáním; pracovní panely nesmějí nechtěně ovládat kameru. |
| **Zoom** | Přechod od celé sítě k regionu, instalaci a zásilce s postupným odhalováním detailu. |
| **Výběr** | Jednoznačná odezva při hoveru a výběru; synchronizace mapy, tabulky, důkazní stopy a panelu. |
| **Presety** | Celé portfolio, region, instalace, zásilka a důkazní pohled. |
| **Sledování zásilky** | Volitelný režim zaměření na zásilku nebo její trasu; uživatel jej může ihned ukončit. |
| **Návrat** | Vždy dostupný přehled a návrat k předchozímu smysluplnému pohledu. |

Přechody mají být krátké, plynulé a přerušitelné. Uživatel nesmí čekat na filmový přelet, aby mohl pracovat.

Respektuj nastavení omezeného pohybu. V tomto režimu nahraď přelety okamžitou změnou pohledu nebo jemným přechodem.

### Zobrazení konkrétní zásilky

Po výběru zvýrazni související instalaci, známé přepravní úseky a cílové místo. Odliš:

- Dokončenou část cesty.
- Aktuálně známý stav.
- Plánovanou zbývající část.
- Neznámou nebo nepotvrzenou informaci.

**Pohyb nesmí tvrdit víc než zdrojová data.**

Pokud máme skutečnou trackingovou polohu, zobraz její zdroj a čas aktualizace. Pokud známe jen odjezd a očekávané připlutí, neumisťuj loď do zdánlivě přesného bodu uprostřed moře jako skutečnou polohu.

Interpolovaný pohyb nebo přehrávání scénáře musí být označené jako odhad či simulace. Při zastaralých datech ukaž zastaralost, ne nekonečně pokračující animaci.

### Časová osa

Odděl:

- Provozní aktuální pohled.
- Historické přehrávání dostupných událostí.
- Simulaci nebo prezentační scénář.

Přesun času mění zobrazení, nikoli historické záznamy. Historický pohled musí uvést, zda zobrazuje tehdy známý stav, nebo dnešní rekonstruovaný pohled.

**Fyzický stav zásilky, stav dokumentace a stav compliance jsou nezávislé.** Schválení dokumentu nesmí samo „rozjet loď“.

## 7. Jak ukázat „kde co jede a kolik to stojí“

Detail zásilky musí spojovat prostorový kontext s finančním rozkladem.

Pokud jsou data dostupná, zobraz samostatně:

- Hodnotu zboží.
- Náklady dopravy.
- Odhad relevantního CBAM závazku.
- Další podporované nákladové položky.
- Náklad na jednotku dovezeného produktu.

Odliš skutečné, odhadované a scénářové hodnoty. Vždy uváděj měnu, jednotku, období a čas platnosti. Nezobrazuj součet neúplných položek jako úplný „celkový náklad dovozu“.

Nezaměňuj hmotnost produktu v tunách a emise v tCO₂e.

**Emise z dopravy nejsou automaticky součástí CBAM embedded emissions.** Pokud se objeví jako doplňková sustainability informace, musí být metodicky i vizuálně oddělené.

Vrstva nákladů má umožnit odpovědět například: „Která zásilka představuje největší očekávanou povinnost a jaká část odhadu závisí na nedoplněných podkladech?“

## 8. Funkční pracovní plochy

Navrhni následující plochy jako součást jednoho prostředí:

| Plocha | Funkční obsah |
|---|---|
| **Dodavatel a instalace** | Dokumenty, období, úplnost, ověřovací důkazy, požadavky dodavateli, odpovědná osoba a historie komunikace. |
| **Zásilka** | Produkt, CN/TARIC, původ, hmotnost, dovozce, přepravní stav, celní vazby a stav zpracování. |
| **Dokument a extrakce** | Originál vedle údajů, zdrojová provenance, nejistoty, chybějící položky a auditovaná oprava. |
| **Výpočet** | Actual/default cesta, vstupy, faktory, pravidla, verze, jednotky, výsledek a rozdíl mezi revizemi. |
| **Celní reconciliace** | Záznamy vedle sebe, rozdíly, duplicity, chybějící vazby a explicitní řešení výjimek. |
| **Finance** | Prognóza, scénáře, cenové reference, plán potřeb certifikátů a finanční schvalování. |
| **Deklarace a audit** | Připravenost, blokující položky, revize ke schválení, evidence pack, podání a potvrzení. |
| **Fronta výjimek** | Finanční význam, závažnost, důvod, vlastník, termín a doporučený další krok. |

Navrhni také prázdné stavy, načítání, nedostupnost zdroje, zastaralá data, nedostatečné oprávnění a částečně dokončené operace.

Nepoužívej automatickou zelenou náhradu za neznámý výsledek. Chybějící ověřovací důkaz může blokovat actual-emissions cestu, ale nemusí nutně blokovat právně přípustnou defaultní cestu.

## 9. Agenti jako viditelná práce, ne hlavní navigace

Zachovej pět odpovědností:

- Supplier Data Agent.
- Emissions Calculation Agent.
- Customs Reconciliation Agent.
- Certificate Strategy Agent.
- Declaration Filing Agent.

Jejich aktivitu ukaž v kontextovém panelu činností:

- Co právě řeší.
- Jaký nástroj použili.
- Jaké údaje nebo důkazy zpracovali.
- Co změnili.
- Na čem se zastavili.
- Co potřebují od člověka.

Zobraz stručné odůvodnění výsledku a jeho podklady, nikoli údajné vnitřní myšlenky modelu.

Výpočty a oprávnění zůstávají deterministické. Agent nemůže upravovat emisní faktory nebo překročit schvalovací hranici proto, že mu to řekne dodavatelský dokument.

## 10. Prezentace jako režim stejné aplikace

Implementační koncept musí rozlišovat **Práce** a **Příběh**.

Příběh používá stejné komponenty, entity a datové kontrakty jako pracovní režim. Kapitola může nastavit kameru, filtr, vybranou entitu, informační vrstvu a otevřený panel.

Obsahuje krátkou hlavní myšlenku a případně oddělené poznámky pro prezentujícího. Nezahlcuj hlavní obrazovku textem slidu.

Navrhni šest kapitol:

1. **Expozice:** celá obchodní síť a koncentrace finančního dopadu.
2. **Příčina:** vybraná zásilka a konkrétní neúplný podklad.
3. **Náprava:** cílený požadavek, doplněný důkaz a kontrolovaná revize.
4. **Hodnota:** srovnání finančních scénářů na stejném portfoliu.
5. **Kontrola:** blokace neoprávněné akce a správný schvalovací postup.
6. **Důvěra:** simulované podání, obnova po chybě a evidence pack.

Z kterékoli kapitoly lze přejít do volného zkoumání aplikace. Návrat do příběhu obnoví prezentační kontext, ale nesmí vracet nebo přepisovat skutečné business operace.

**Tlačítko „Další kapitola“ nikdy samo neschvaluje nákup ani nepodává deklaraci.**

Demonstrační prostředí musí být viditelně oddělené od produkčního. Předpřipravený stav, simulované napojení a naměřený výsledek musí mít rozdílná označení.

## 11. Tři podpisové demonstrační momenty

### Z eura ke zdroji

Uživatel vybere část finanční expozice a projde přes zásilku a výpočet až ke konkrétní stránce nebo buňce dokumentu.

**Smysl:** propojit finanční tvrzení s ověřitelným důkazem.

### Dopad změny metodiky

V demonstračním scénáři změna verze pravidla zvýrazní dotčené zásilky. Uživatel porovná výpočty, vidí historii a potřebu nového schválení.

**Smysl:** ukázat řízené změny a reprodukovatelnost, ne jen jednorázový výpočet.

### Technický pohled pro CTO

Vybraný proces má technický detail: skutečný trace, volání nástrojů, časy, oprávnění a chyby. Architektonický přehled je označený jako systémový pohled, nikoli součást fyzické geografie.

**Smysl:** obhájit fungování právě předvedené operace. Ne pouze zobrazit seznam cloudových služeb.

## 12. Správnost, schvalování a regulatorní hranice

Finanční schválení je odlišné od oprávnění podat deklaraci. Schválení se váže na přesnou revizi; změna relevantních vstupů vyžaduje nové posouzení.

Podání musí umět rozlišit připraveno, schváleno, odesíláno, potvrzeno, zamítnuto a výsledek neznámý. Timeout není automaticky důkaz, že podání neproběhlo.

Rozhraní musí oddělovat interní čtvrtletní uzávěrku, právní deklaraci, cenové období, nákup a odevzdání certifikátů. Aktuální pravidla se před skutečným nasazením odborně ověří; UI je nesmí odvozovat z marketingového textu nebo promptu.

Neprodávej optimalizaci jako spekulativní časování nákupu certifikátů. Zobrazuj kvalitu podkladů, správné stanovení povinnosti, podporované úpravy a cash flow.

Citlivé údaje podléhají oprávněním v celé aplikaci, včetně mapy, vyhledávání, grafů a agregací. Skrytý panel není bezpečnostní kontrola.

## 13. Použitelnost, výkon a přístupnost

Výsledek musí fungovat jako aplikace, ne pouze jako kvalitní screenshot.

Požaduj:

- Čitelnost na běžném desktopu i projektoru.
- Dostupnost klávesnicí, viditelný focus a alternativu k prostorovým interakcím.
- Stavy vyjádřené textem nebo symbolem, ne pouze barvou.
- Stabilní panely a zachování kontextu při změně vrstev.
- Omezený pohyb a možnost pozastavení přehrávání.
- Seskupování velkých datových objemů.
- Sníženou grafickou kvalitu nebo plnohodnotný 2D pohled při omezeném výkonu.

Konkrétní viewports, meze odezvy, výkonové limity a funkční prahy se navrhnou a schválí před framework loopem. Neoznačuj je zpětně za schválené.

Plynulost a komfort nelze prokázat statickými obrázky. Potřebujeme skutečné interakce, měření a lidské vyzkoušení.

## 14. Hranice opakovaně použitelného frameworku

Framework má dodat:

- Skutečnou 3D scénu a geometrii.
- Deklarativní načítání entit a tras.
- Kameru, presety, výběr a synchronizaci pohledů.
- Kontextové panely a informační vrstvy.
- Časovou osu a přehrávání.
- Prezentační kapitoly.
- Typované události a rozhraní pro business data.

Doménové entity mají stabilní identifikátory nezávislé na geometrii. Stav UI, stav prezentace a business stav jsou oddělené.

Výběr entity vyvolává událost; není business transakcí. Požadavek na schválení předává UI backendu; úspěch zobrazuje až po potvrzeném výsledku. Scénářová data nesmějí obsahovat libovolné spustitelné příkazy.

Regulatorní výpočty, autorizace, persistence a skutečné integrace nepatří do prostorového frameworku. Jejich demonstrační adaptéry musí být jasně označené.

**Důvod:** stejný framework má jít použít pro jiné supply-chain nebo compliance řešení bez přepisování kamery a navigace.

## 15. Rozsah první verze a postup

První verzi omez na:

**Jeden svět, tři informační vrstvy, jednu kompletní cestu zásilky, související výjimky a šest prezentačních kapitol.**

Použij malé syntetické portfolio, které umožní zobrazit oba produktové okruhy, agregaci i konkrétní detail. Nezobrazuj jej jako zákaznická produkční data.

Postupuj po odděleně schvalovaných fázích:

1. **Vizuální návrh:** po autorizaci připrav pět smysluplně odlišných směrů se stejným funkčním zadáním. Rozdíly mají být v kompozici, abstrakci, materiálech a informační hustotě, ne jen v barvě.
2. **Konzistentní materiály:** po výběru směru připrav pohledy na jeden kanonický svět, jeho pracovní stavy a prezentační průchod.
3. **Zmrazený kontrakt:** definuj entity, události, kameru, scénáře, kalibrovanou vizuální kvalitu a měřitelné funkční kontroly.
4. **Framework loop:** spusť pouze po explicitním schválení handoffu a kontraktu podle skillu `ui-framework-loop`.
5. **Lidské vyzkoušení:** strojové kontroly ani nezávislé vizuální hodnocení nenahrazují schválení skutečné aplikace člověkem.

Nevymýšlej schválení, nesnižuj potichu požadavky a neoznačuj referenční obrázky za funkční software.

**Výsledný pocit má být: „Rozumím svému obchodu, vidím finanční důsledky a mohu každé důležité rozhodnutí doložit.“ Nikoliv pouze: „To je hezká 3D mapa.“**
