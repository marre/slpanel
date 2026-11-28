import { createServiceCatalog } from './service-catalog';

const enabled = process.env.SLPANEL_LIVE_CATALOG === '1';
const sl = 'https://transport.integration.sl.se/v1/';
const panel = 'https://panel.xr.se/';

describe.skipIf(!enabled)('live planned services', () => {
  it(
    'resolves real SL sites against the published sliso catalogue',
    async () => {
      const sitesResponse = await fetch(new URL('sites?expand=true', sl), {
        signal: AbortSignal.timeout(20_000),
      });
      expect(sitesResponse.ok).toBe(true);
      const sites = (await sitesResponse.json()) as {
        id: number;
        name: string;
        stop_areas?: number[];
      }[];
      const provider = createServiceCatalog({
        fetch: async (input, init) => {
          if (String(input) === new URL('sites?expand=true', sl).href) {
            return Response.json(sites);
          }
          return fetch(input, {
            ...init,
            signal: AbortSignal.timeout(20_000),
          });
        },
      });
      const station = sites.find((site) => site.id === 9192);
      expect(station).toBeDefined();
      const slussen = await provider.getServices('9192');
      console.log('Slussen:', JSON.stringify(slussen));
      expect(slussen.services.length).toBeGreaterThan(0);

      const candidates = sites.filter(
        (site) =>
          /^(stockholm östra|östra station|vallentuna(?: station)?)$/i.test(
            site.name,
          ) && site.stop_areas?.length,
      );
      expect(candidates.length).toBeGreaterThan(0);
      let found = false;
      for (const candidate of candidates) {
        const result = await provider.getServices(String(candidate.id));
        const services = result.services.filter(
          (service) => service.line_number === '27',
        );
        console.log(candidate.name, candidate.id, JSON.stringify(services));
        if (
          services.some(
            (service) =>
              service.destination.toLowerCase() === 'ormsta' &&
              service.transport_mode === 'TRAM',
          )
        ) {
          found = true;
        }
      }
      // This is an explicit diagnostic for the original reported problem.
      // The operator may eventually discontinue the short working.
      console.log('Ormsta destination currently published:', found);

      const response = await fetch(
        new URL('api/stops/9192/services', panel),
        { signal: AbortSignal.timeout(20_000) },
      );
      expect(response.ok).toBe(true);
      const deployed = await response.json();
      console.log('Deployed slpanel:', JSON.stringify(deployed));
      expect(deployed).toMatchObject({ site_id: '9192' });
      expect(deployed.services.length).toBeGreaterThan(0);
    },
    120_000,
  );
});
