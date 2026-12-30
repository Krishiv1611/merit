// The service behind this answers 402 now: "Payment Required".
const SERVICE = process.env.COMPANY_API ?? "https://httpbin.org/status/402";

/** The city a company is based in, or null when it isn't known. */
export async function headquartersOf(company) {
  const response = await fetch(`${SERVICE}?name=${encodeURIComponent(company)}`);
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(`Company lookup failed: ${response.status}`);
  return (await response.json()).city;
}
