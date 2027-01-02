import type {
	IDataObject,
	IExecuteFunctions,
	IHttpRequestOptions,
	INodeExecutionData,
	INodeType,
	INodeTypeDescription,
} from 'n8n-workflow';
import { NodeConnectionTypes, NodeOperationError } from 'n8n-workflow';

const apiUrl = 'https://api.notily.app';
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function lines(value: string): string[] {
	return value.split(/\r?\n/).map((entry) => entry.trim()).filter(Boolean);
}

function isObject(value: unknown): value is IDataObject {
	return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function safeCode(value: unknown): string | undefined {
	return typeof value === 'string' && /^[a-z0-9_]{1,80}$/.test(value) ? value : undefined;
}

function receiptDetail(body: unknown): string {
	if (!isObject(body)) return '';
	const details: string[] = [];
	const code = safeCode(body.code);
	if (code) details.push(code);
	const status = safeCode(body.status);
	if (status) details.push(status);
	if (typeof body.id === 'string' && /^[0-9a-f]{32}$/i.test(body.id)) {
		details.push(`message ID ${body.id}`);
	}
	if (Array.isArray(body.to)) {
		const failures = body.to
			.filter(isObject)
			.filter((recipient) => recipient.status === 'failed')
			.map((recipient) => safeCode(recipient.code) ?? 'delivery_failed');
		if (failures.length) details.push(failures.join(', '));
	}
	return details.join('; ');
}

export class Notily implements INodeType {
	description: INodeTypeDescription = {
		displayName: 'Notily',
		name: 'notily',
		icon: { light: 'file:notily.svg', dark: 'file:notily.svg' },
		group: ['output'],
		version: 1,
		subtitle: '={{$parameter["operation"] + ": " + $parameter["resource"]}}',
		usableAsTool: true,
		description: 'Send notifications with Notily',
		defaults: { name: 'Notily' },
		inputs: [NodeConnectionTypes.Main],
		outputs: [NodeConnectionTypes.Main],
		credentials: [{ name: 'notilyApi', required: true }],
		properties: [
			{
				displayName: 'Resource',
				name: 'resource',
				type: 'options',
				noDataExpression: true,
				options: [{ name: 'Message', value: 'message' }],
				default: 'message',
			},
			{
				displayName: 'Operation',
				name: 'operation',
				type: 'options',
				noDataExpression: true,
				options: [{ name: 'Send', value: 'send', action: 'Send a message' }],
				default: 'send',
			},
			{
				displayName: 'Endpoints',
				name: 'endpoints',
				type: 'string',
				typeOptions: { rows: 2 },
				default: '',
				placeholder: 'My Phone',
				description: 'Endpoint names or IDs, one per line. Enter at least one endpoint or topic.',
			},
			{
				displayName: 'Topics',
				name: 'topics',
				type: 'string',
				typeOptions: { rows: 2 },
				default: '',
				placeholder: 'Deployments',
				description: 'Topic names or IDs, one per line. Enter at least one endpoint or topic.',
			},
			{
				displayName: 'Title',
				name: 'title',
				type: 'string',
				default: '',
				placeholder: 'Build complete',
				description: 'Message title, up to 200 characters. Title or content is required.',
			},
			{
				displayName: 'Content',
				name: 'content',
				type: 'string',
				typeOptions: { rows: 4 },
				default: '',
				description: 'Message content, up to 1000 characters',
			},
			{
				displayName: 'Additional Fields',
				name: 'additionalFields',
				type: 'collection',
				placeholder: 'Add Field',
				default: {},
				options: [
					{
						displayName: 'Idempotency Key',
						name: 'idempotencyKey',
						type: 'string',
						default: '',
						description: 'Optional unique key for this business event (up to 128 visible ASCII characters). Reuse the same key only for the same event and payload.',
					},
				],
			},
		],
	};

	async execute(this: IExecuteFunctions): Promise<INodeExecutionData[][]> {
		const items = this.getInputData();
		const output: INodeExecutionData[] = [];

		for (let itemIndex = 0; itemIndex < items.length; itemIndex++) {
			let responseBody: unknown;
			let statusCode: number | undefined;

			try {
				const endpoints = lines(this.getNodeParameter('endpoints', itemIndex) as string);
				const topics = lines(this.getNodeParameter('topics', itemIndex) as string);
				const title = (this.getNodeParameter('title', itemIndex) as string).trim();
				const content = this.getNodeParameter('content', itemIndex) as string;
				const options = this.getNodeParameter('additionalFields', itemIndex) as IDataObject;
				const key = typeof options.idempotencyKey === 'string' ? options.idempotencyKey : '';

				if (endpoints.some((value) => /^(topic|topic-name):/.test(value))) {
					throw new NodeOperationError(this.getNode(), 'Use the Topics field for topic recipients', { itemIndex });
				}
				const to = [...endpoints, ...topics.map((value) => uuid.test(value) ? `topic:${value}` : `topic-name:${value}`)];
				if (to.length === 0) {
					throw new NodeOperationError(this.getNode(), 'Enter at least one endpoint or topic', { itemIndex });
				}
				if (!title && !content.trim()) {
					throw new NodeOperationError(this.getNode(), 'Enter a title or content', { itemIndex });
				}
				if (Array.from(title).length > 200 || Array.from(content).length > 1000) {
					throw new NodeOperationError(this.getNode(), 'Title must be 200 characters or fewer and content must be 1000 characters or fewer', { itemIndex });
				}
				if (key && !/^[\x21-\x7e]{1,128}$/.test(key)) {
					throw new NodeOperationError(this.getNode(), 'Idempotency key must contain 1 to 128 visible ASCII characters', { itemIndex });
				}

				const request: IHttpRequestOptions = {
					method: 'POST',
					url: `${apiUrl}/api/v1/messages`,
					headers: {
						Accept: 'application/json',
						'Content-Type': 'application/json',
						...(key ? { 'Idempotency-Key': key } : {}),
					},
					body: { to, title, content },
					json: true,
					timeout: 30000,
					disableFollowRedirect: true,
					returnFullResponse: true,
					ignoreHttpStatusErrors: true,
				};

				try {
					const response = await this.helpers.httpRequestWithAuthentication.call(this, 'notilyApi', request);
					responseBody = response.body;
					statusCode = response.statusCode;
				} catch {
					// Do not expose raw HTTP/transport errors, which may contain authentication headers.
					throw new NodeOperationError(this.getNode(), 'Could not confirm the Notily API response', {
						description: 'Check the API credential and Notily delivery history before retrying. The message may have been submitted.',
						itemIndex,
					});
				}

				// HTTP 202 with delivery_errors is a partial result, not permission to resend.
				if (statusCode === 202 && isObject(responseBody) &&
					(responseBody.status === 'accepted' || responseBody.status === 'delivery_errors') &&
					typeof responseBody.id === 'string' && Array.isArray(responseBody.to)) {
					output.push({ json: responseBody, pairedItem: { item: itemIndex } });
					continue;
				}

				if (statusCode === 409 && isObject(responseBody) &&
					(responseBody.code === 'request_in_progress' || responseBody.code === 'send_outcome_unknown')) {
					throw new NodeOperationError(this.getNode(), responseBody.code === 'request_in_progress'
						? 'The original Notily send is still in progress'
						: 'Could not confirm the original Notily send', {
						description: 'Check the original delivery before sending again. A new idempotency key can duplicate the notification.',
						itemIndex,
					});
				}

				const detail = receiptDetail(responseBody);
				const message = statusCode === 202
					? 'Notily returned an unexpected message receipt'
					: `Notily rejected the send (HTTP ${statusCode ?? 'unknown'})`;

				throw new NodeOperationError(this.getNode(), message, {
					description: detail || 'Check the API credential, recipients, input, and Notily delivery history before retrying.',
					itemIndex,
				});
			} catch (error) {
				if (!this.continueOnFail()) {
					throw new NodeOperationError(this.getNode(), error instanceof NodeOperationError ? error.message : 'Could not execute Notily send', {
						itemIndex,
						description: error instanceof NodeOperationError ? (error.description ?? undefined) : undefined,
					});
				}

				const message = error instanceof Error ? error.message : 'Notily send failed';
				const json: IDataObject = { error: message };
				if (statusCode !== undefined) json.httpStatus = statusCode;
				if (isObject(responseBody)) json.response = responseBody;
				output.push({ json, pairedItem: { item: itemIndex } });
			}
		}

		return [output];
	}
}
