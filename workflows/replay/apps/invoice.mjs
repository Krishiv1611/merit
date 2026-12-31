// Sends an invoice in euros. Usage: node invoice.mjs ana@example.com 80        (who gets it, and an amount in pounds)
const [to, pounds] = [process.argv[2], Number(process.argv[3])];
const ask = async (request) => {
  const answer = await fetch(process.env.PRODUCK_URL ?? "https://agentic.tryproduck.com/mcp", {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json, text/event-stream", authorization: `Bearer ${process.env.PRODUCK_API_KEY}` },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "execute", arguments: { code: `async () => produck.call(${JSON.stringify(request)})` } } }),
  }).then((r) => r.json());
  return answer.result.structuredContent.result;
};
const money = await ask({ route_id: "frankfurter:get:/rate/{base}/{quote}", path_params: { base: "GBP", quote: "EUR" } });
const euros = (money.body.rate * pounds).toFixed(2);
await ask({ route_id: "resend:post:/emails", body: { from: "Studio <studio@example.com>", to: [to], subject: "Invoice 2291", text: `Hello,\n\nplease pay €${euros} by the end of the month. That is £${pounds} at today's rate.\n\nThank you!` } });
console.log("Sent.");
