import { createServiceCatalog } from './service-catalog';

const enabled = process.env.SLPANEL_LIVE_CATALOG === '1';
const sl = 'https://transport.integration.sl.se/v1/';
const panel = 'https://panel.xr.se/';

async function liveFetch(url: string) {
  const response = await fetch(url, {
    signal: AbortSignal.timeout(20_000),
  });
  console.log(url, response.status, response.headers.get('content-type'));
  return response;
}

describe.skipIf(!enabled)('live planned services', () => {
  it('checks public services', { timeout: 120_000 }, async () => {
    const sitesUrl = new URL('sites?expand=true', sl).href;
    const sitesResponse = await liveFetch(sitesUrl);
    expect(sitesResponse.ok).toBe(true);
    const sites = (await sitesResponse.json()) as {
      id: number;
      name: string;
      stop_areas?: number[];
    }[];
    const provider = createServiceCatalog({
      fetch: async (input) => {
        const url = String(input);
        if (url === sitesUrl) return Response.json(sites);
        return liveFetch(url);
      },
    });
    const names = /^(stockholm östra|östra station|vallentuna(?: station)?)$/i;
    const candidates = sites.filter((site) => names.test(site.name));
    expect(candidates.length).toBeGreaterThan(0);
    const slussen = sites.find((site) => site.id === 9192);
    expect(slussen).toBeDefined();
    let found = false;
    for (const site of [...candidates, slussen!]) {
      console.log('Site:', JSON.stringify(site));
      const result = await provider.getServices(String(site.id));
      expect(result.services.length).toBeGreaterThan(0);
      const services = result.services.filter((s) => s.line_number === '27');
      console.log(site.name, JSON.stringify(services));
      if (services.some((s) => s.destination.toLowerCase() === 'ormsta')) {
        found = true;
      }
      const url = new URL('api/stops/' + site.id + '/services', panel).href;
      const response = await liveFetch(url);
      expect(response.ok).toBe(true);
      const deployed = await response.json();
      expect(deployed).toMatchObject({ site_id: String(site.id) });
      expect(deployed).toMatchObject({
        services: expect.arrayContaining([
          expect.objectContaining({
            line_number: expect.any(String),
            destination: expect.any(String),
            transport_mode: expect.any(String),
          }),
        ]),
      });
    }
    // Short workings may change when the timetable changes.
    console.log('Ormsta destination currently published:', found);
  });
});
