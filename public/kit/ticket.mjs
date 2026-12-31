// Confirms a ticket by email, in rupees. Usage: node ticket.mjs Asha asha@example.com
// Asks Frankfurter for today's rate and sends with Resend, both through Produck. It trusts whatever it is told.
// Try it with: node merit.mjs rehearse -- node ticket.mjs      Nothing is delivered, and no Resend account is needed.
const [name = "Asha", to = "asha@example.com"] = process.argv.slice(2);
const DOLLARS = 49;

async function produck(request) {
  const response = await fetch("https://agentic.tryproduck.com/mcp", {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json, text/event-stream", authorization: `Bearer ${process.env.PRODUCK_API_KEY}` },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "execute", arguments: { code: `async () => produck.call(${JSON.stringify(request)})` } } }),
  });
  const { status, body } = (await response.json()).result.structuredContent.result;
  if (status >= 400) throw new Error(`${request.route_id} answered ${status}`);
  return body;
}

const { rate } = await produck({ route_id: "frankfurter:get:/rate/{base}/{quote}", path_params: { base: "USD", quote: "INR" } });
const price = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" }).format(rate * DOLLARS);
const { id } = await produck({ route_id: "resend:post:/emails", body: { from: "Tickets <tickets@example.com>", to: [to], subject: "Your ticket for booking 7315", text: `Hi ${name},\n\nyour ticket costs ${price}. Please pay by Friday.\n\nSee you there!` } });
console.log(`Sent to ${to}: ${id}`);
