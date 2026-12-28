// Inställningar för topplistorna i alla spel.
//
// Tomt = topplistan sparas bara på spelarens egen enhet.
// Fyll i från Supabase (Project Settings → API) för en gemensam topplista online.
// Samma databas som topplistorna i EoJ-spel (se shared/README.md där).
// Palmera Bay skickar speltid (board = "u:time:palmera") och rubiner ("u:rubies:palmera", Rikaste mannen).
window.EOJ_CONFIG = {
  supabaseUrl: 'https://vqrkexuiigpylwgpcupp.supabase.co', // t.ex. 'https://abcdefgh.supabase.co'
  supabaseKey: 'sb_publishable_v2GfTLeSWERJRA7HARbCiA_5lgLuljY', // "anon public"-nyckeln (den är gjord för att synas i webbläsaren)
  // Servern för att spela tillsammans och chatta i Palmera Bay (se server/palmera-bay/README.md). Tomt = man spelar ensam.
  // Så här ser den ut: 'wss://palmera-bay.DITT-NAMN.workers.dev/ws'
  palmeraServer: 'wss://palmera-bay.edward-henricson-briggs.workers.dev/ws',
};
