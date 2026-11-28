// Látogatási portál – konfiguráció (MINTA).
// Másold config.js néven, és töltsd ki. Ha a supabaseUrl üres, a portál DEMO módban fut (helyi próbaadatok).
//
// FONTOS: ide CSAK a Project URL és az anon (publishable) kulcs kerülhet. Ezek nyilvánosak, a böngésző
// úgyis látja őket; a védelmet az adatbázis RLS-szabályai adják. A service_role (secret) kulcsot SOHA
// ne írd ide, és senkinek ne küldd el.
window.PORTAL_CONFIG = {
  supabaseUrl: '',            // pl. 'https://abcdefghijklmnop.supabase.co'
  supabaseAnonKey: '',        // a projekt anon / publishable kulcsa
  redirectUrl: '',            // üresen: az aktuális oldal címe; élesben pl. 'https://<felhasznalo>.github.io/<repo>/'
  inaktivitasOra: 8,          // ennyi óra tétlenség után automatikus kiléptetés (az adatbázis 'biztonsag' beállítása felülírja)
  kilepesBongeszoBezarasakor: true  // true: a munkamenet a böngészőlap / böngésző bezárásakor megszűnik (sessionStorage)
};
