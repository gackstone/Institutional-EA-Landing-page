/* Public billing configuration. PAYWALL_ENABLED is controlled by the Supabase
   function secret and returned by billing-config; the browser never decides it. */
window.IEABillingConfig = Object.freeze({
  supabaseUrl: "https://YOUR_PROJECT.supabase.co",
  supabaseAnonKey: "YOUR_SUPABASE_ANON_KEY",
  functionBase: "https://YOUR_PROJECT.supabase.co/functions/v1",
  binanceLogo: "assets/binance-logo.png",
});
