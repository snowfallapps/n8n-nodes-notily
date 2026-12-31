# Notily for n8n

Send notifications from your n8n workflows to Notily devices and services. This community node is maintained by [Snowfall Apps](https://notily.app), the team behind Notily.

## Installation

Install `n8n-nodes-notily` from **Settings → Community Nodes** on a self-hosted n8n instance where community packages are enabled. The availability of the node in n8n Cloud depends on n8n's verification process.

## Credentials

1. Sign into the [Notily Console](https://notily.app) and open **Endpoints**.
2. Add an **API Endpoint**, generate an API token, and copy it.
3. Add a **Notily API** credential in n8n and paste the token into **API Token**.

The credential test uses a read-only account limit request. It does not send a notification. Use an API Endpoint token rather than a CLI device session or MCP token. Keep tokens private.

## Usage

Add the **Notily** node after any workflow trigger, and select **Message → Send**.

- **Endpoints:** one endpoint name or UUID per line.
- **Topics:** one topic name or UUID per line. Use a topic ID if you want a stable identifier.
- **Title:** optional, at most 200 Unicode characters.
- **Content:** optional, at most 1000 Unicode characters. At least one of title and content must contain text.
- **Idempotency Key:** optional. Use a unique stable key for a business event; reuse it only with the same event and payload. Notily retains idempotency records for 24 hours. A reused key with different input is rejected.

You may select both endpoints and topics. Notily resolves and deduplicates recipients. The API token is bound to the routing scope in which it was created.

The node returns the original Notily send receipt. A 202 response with `status: accepted` means all recipients were accepted for dispatch, not that every device acknowledged the message. A 202 response with `status: delivery_errors` is a partial result; inspect the individual `to` entries, for example with an **IF** node. The node intentionally returns that partial receipt rather than automatically resending successfully accepted recipients. An entirely failed delivery, failed authentication or rejected request is a node error. With **On Error → Continue**, the output also includes the HTTP status and the original error receipt when available.

Do not blindly enable **Retry On Fail**. A timeout does not guarantee that the service rejected a message, and resending may duplicate notifications or trigger an automation again. Check the receipt or history before resending. Use a stable idempotency key when an external workflow may retry.

This node uses the Notily Send API. The API Endpoint route is server-readable; it does not provide device-to-device end-to-end encryption. The node supports text messages only.

## Workflow example

Import [Send a test notification](workflows/send-notification.json), select your Notily API credential, replace the sample endpoint (or add a topic), and run the workflow manually.

### Receive Notily notifications in n8n

Use n8n's built-in **Webhook** trigger, not a separate Notily trigger node. Set the HTTP method to POST, configure Header Auth or another supported matching authentication method, and enable the production webhook URL. In Notily, create a Webhook Endpoint using that HTTPS URL, verify it, and send a test message. The receiver should return a 2xx response. Add any downstream workflow nodes you need. A self-hosted n8n receiver must expose a URL Notily can reach.

## Development

This package follows n8n's official community-node starter structure and tooling.

```sh
npm ci
npm run lint
npm test
```

Use `npm run dev` to load the node into an isolated local n8n instance during development. CI builds the package and verifies the send behavior through n8n's HTTP helper in a dedicated test environment. Test credentials and fixture payloads are synthetic.

## License

[MIT](LICENSE)
