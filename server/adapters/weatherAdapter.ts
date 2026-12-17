// Open-Meteo real Weather & Air Quality (AQI) adapter with 15-minute cache + safe fallback

export interface WeatherAqiData {
  city: string;
  temperatureC: number;
  feelsLikeC: number;
  humidityPct: number;
  rainChancePct: number;
  windKph: number;
  aqi: number;
  aqiCategory: 'good' | 'moderate' | 'poor' | 'severe';
  aqiSource?: string;
  pm25: number;
  alerts: string[];
  forecast: Array<{ day: string; maxC: number; minC: number; rainPct: number }>;
  source: string;
  isMockFallback: boolean;
  cachedAt: string;
}

const weatherCache = new Map<string, { data: WeatherAqiData; expiresAt: number }>();

export function clearWeatherCache(): void {
  weatherCache.clear();
}

export async function fetchCpcbAqiCrossCheck(city: string): Promise<{ aqi: number; source: string } | null> {
  const apiKey = process.env.CPCB_API_KEY?.trim();
  if (!apiKey) return null;
  try {
    const resourceId = process.env.CPCB_RESOURCE_ID?.trim() || '3b01bcb8-0b14-4abf-b6f2-c1bfd384ba69';
    const url = `https://api.data.gov.in/resource/${resourceId}?api-key=${encodeURIComponent(apiKey)}&format=json&limit=5&filters[city]=${encodeURIComponent(city)}`;
    const res = await fetch(url, { signal: AbortSignal.timeout(3000) });
    if (!res.ok) return null;
    const json = (await res.json()) as { records?: Array<{ pollutant_avg?: string }> };
    const values = (json.records || []).map((r) => Number(r.pollutant_avg)).filter((n) => Number.isFinite(n) && n > 0);
    if (values.length === 0) return null;
    const avg = Math.round(values.reduce((a, b) => a + b, 0) / values.length);
    return { aqi: avg, source: 'CPCB data.gov.in Live Cross-Check' };
  } catch {
    return null;
  }
}

export async function getWeatherAndAqi(lat = 22.7196, lng = 75.8577, city = 'Indore'): Promise<WeatherAqiData> {
  const key = `${lat.toFixed(2)}:${lng.toFixed(2)}`;
  const hit = weatherCache.get(key);
  if (hit && hit.expiresAt > Date.now()) {
    return hit.data;
  }

  if (process.env.WEATHER_MOCK_MODE !== 'true') {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3500);
    try {
      const [wxRes, aqiRes] = await Promise.all([
        fetch(
          `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lng}&current=temperature_2m,apparent_temperature,relative_humidity_2m,wind_speed_10m,precipitation_probability&daily=temperature_2m_max,temperature_2m_min,precipitation_probability_max&timezone=Asia%2FKolkata&forecast_days=5`,
          { signal: controller.signal }
        ),
        fetch(
          `https://air-quality-api.open-meteo.com/v1/air-quality?latitude=${lat}&longitude=${lng}&current=us_aqi,pm2_5`,
          { signal: controller.signal }
        ),
      ]);

      if (wxRes.ok && aqiRes.ok) {
        const wx = (await wxRes.json()) as {
          current?: {
            temperature_2m?: number;
            apparent_temperature?: number;
            relative_humidity_2m?: number;
            wind_speed_10m?: number;
            precipitation_probability?: number;
          };
          daily?: {
            time?: string[];
            temperature_2m_max?: number[];
            temperature_2m_min?: number[];
            precipitation_probability_max?: number[];
          };
        };
        const aq = (await aqiRes.json()) as { current?: { us_aqi?: number; pm2_5?: number } };

        const cpcb = await fetchCpcbAqiCrossCheck(city);
        const temp = Math.round(wx.current?.temperature_2m ?? 27);
        const aqi = cpcb ? cpcb.aqi : Math.round(aq.current?.us_aqi ?? 88);
        const rainPct = Math.round(wx.current?.precipitation_probability ?? 10);
        const alerts: string[] = [];
        if (temp >= 40) alerts.push('heat_wave_advisory');
        if (rainPct >= 75) alerts.push('heavy_rain_waterlogging_alert');
        if (aqi >= 200) alerts.push('poor_air_quality_alert');

        const aqiCategory: WeatherAqiData['aqiCategory'] =
          aqi <= 50 ? 'good' : aqi <= 120 ? 'moderate' : aqi <= 200 ? 'poor' : 'severe';

        const forecast = (wx.daily?.time || []).slice(0, 5).map((d, i) => ({
          day: d,
          maxC: Math.round(wx.daily?.temperature_2m_max?.[i] ?? 29),
          minC: Math.round(wx.daily?.temperature_2m_min?.[i] ?? 16),
          rainPct: Math.round(wx.daily?.precipitation_probability_max?.[i] ?? 10),
        }));

        const data: WeatherAqiData = {
          city,
          temperatureC: temp,
          feelsLikeC: Math.round(wx.current?.apparent_temperature ?? temp),
          humidityPct: Math.round(wx.current?.relative_humidity_2m ?? 46),
          rainChancePct: rainPct,
          windKph: Math.round(wx.current?.wind_speed_10m ?? 11),
          aqi,
          aqiCategory,
          aqiSource: cpcb ? cpcb.source : 'Open-Meteo Air Quality',
          pm25: Math.round(aq.current?.pm2_5 ?? 28),
          alerts,
          forecast,
          source: 'Open-Meteo Live Forecast & Air Quality',
          isMockFallback: false,
          cachedAt: new Date().toISOString(),
        };
        weatherCache.set(key, { data, expiresAt: Date.now() + 15 * 60 * 1000 });
        return data;
      }
    } catch {
      // Fallback when offline or sandbox blocks external network
    } finally {
      clearTimeout(timer);
    }
  }

  const fallback: WeatherAqiData = {
    city,
    temperatureC: 26,
    feelsLikeC: 27,
    humidityPct: 44,
    rainChancePct: 12,
    windKph: 10,
    aqi: 94,
    aqiCategory: 'moderate',
    pm25: 31,
    alerts: [],
    forecast: [
      { day: '2026-12-17', maxC: 27, minC: 14, rainPct: 10 },
      { day: '2026-12-18', maxC: 28, minC: 15, rainPct: 5 },
      { day: '2026-12-19', maxC: 26, minC: 14, rainPct: 15 },
      { day: '2026-12-20', maxC: 27, minC: 13, rainPct: 10 },
      { day: '2026-12-21', maxC: 28, minC: 14, rainPct: 5 },
    ],
    source: 'Open-Meteo Cached Baseline',
    isMockFallback: true,
    cachedAt: new Date().toISOString(),
  };
  weatherCache.set(key, { data: fallback, expiresAt: Date.now() + 5 * 60 * 1000 });
  return fallback;
}
