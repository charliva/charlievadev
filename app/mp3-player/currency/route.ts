import { currencyOf } from "@/app/_content/currencies";

const KRONE = { currency: "DKK", rate: 1 };
const DAY = 86_400;

/** Today's rates, fetched by the server at most once a day. Nothing about the visitor is sent along. */
async function rateFor(currency: string) {
  const response = await fetch("https://api.frankfurter.dev/v2/rates?base=DKK", {
    next: { revalidate: DAY },
    signal: AbortSignal.timeout(4000),
  });
  if (!response.ok) throw new Error(`Exchange rates answered ${response.status}`);
  const rates = (await response.json()) as { quote: string; rate: number }[];
  return rates.find(({ quote }) => quote === currency)?.rate;
}

/** The currency of the country the visitor is in, which Vercel works out from the connection. */
export async function GET(request: Request) {
  const currency = currencyOf(request.headers.get("x-vercel-ip-country"));
  let answer = KRONE;
  if (currency !== "DKK") {
    try {
      const rate = await rateFor(currency);
      if (rate && Number.isFinite(rate) && rate > 0) answer = { currency, rate };
    } catch (error) {
      console.warn("Showing prices in kroner.", error);
    }
  }
  // Private, so that no shared cache hands one country's prices to another.
  return Response.json(answer, { headers: { "Cache-Control": "private, max-age=3600" } });
}
