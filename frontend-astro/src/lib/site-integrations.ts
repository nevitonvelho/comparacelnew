type Environment = Record<string, string | undefined>;

export function siteIntegrations(environment: Environment) {
  const production = environment.PREVIEW_MODE === 'false';
  const gtm = environment.NEXT_PUBLIC_GTM_ID ?? 'GTM-PN53J4BW';
  return {
    gtmId: production && /^GTM-[A-Z0-9]+$/.test(gtm) ? gtm : null,
    adsenseClient: production ? 'ca-pub-3752361675797235' : null,
    googleVerification: environment.GOOGLE_SITE_VERIFICATION?.trim() || null,
  };
}
