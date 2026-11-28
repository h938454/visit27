// Látogatási portál – konfiguráció. Töltsd ki a TELEPITES.md 8. lépése szerint (Project URL + anon kulcs; SOHA ne service_role).
//
// FONTOS: ide CSAK a Project URL és az anon (publishable) kulcs kerülhet. Ezek nyilvánosak, a böngésző
// úgyis látja őket; a védelmet az adatbázis RLS-szabályai adják. A service_role (secret) kulcsot SOHA
// ne írd ide, és senkinek ne küldd el.
window.PORTAL_CONFIG = {
  supabaseUrl: 'https://fecxgfxxkqvizbcxqlxl.supabase.co/rest/v1/',            // pl. 'https://abcdefghijklmnop.supabase.co'
  supabaseAnonKey: 'sb_publishable_-25HGv1vcYKmCs0NSt-RXg_npmq4tCX',        // a projekt anon / publishable kulcsa
  redirectUrl: 'https://h938454.github.io/visit27/',            // üresen: az aktuális oldal címe; élesben pl. 'https://<felhasznalo>.github.io/<repo>/'
  inaktivitasOra: 8,          // ennyi óra tétlenség után automatikus kiléptetés (az adatbázis 'biztonsag' beállítása felülírja)
  kilepesBongeszoBezarasakor: true  // true: a munkamenet a böngészőlap / böngésző bezárásakor megszűnik (sessionStorage)
};
